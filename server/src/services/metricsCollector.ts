import CDP from 'chrome-remote-interface';
import { HARBuilder } from './harBuilder';
import { ScreenshotService } from './screenshotService';
import { DownloadInterceptor } from './downloadInterceptor';
import { ThreatEngine } from './threatEngine';
import { VTClient } from './vtClient';
import { config } from '../config';
import { logger } from '../logger';
import { insertEvent, insertNetworkRequest } from '../db/queries';
import type { Server as SocketIOServer } from 'socket.io';

export class MetricsCollector {
  private client: any = null;
  private sessionId: string;
  private cdpPort: number;
  private containerId: string;
  private url: string;
  private io: SocketIOServer;
  private harBuilder: HARBuilder;
  private screenshotService: ScreenshotService;
  private downloadInterceptor: DownloadInterceptor;
  private threatEngine: ThreatEngine;
  private metricsTimer: NodeJS.Timeout | null = null;
  private connected = false;
  private pendingPostData: Map<string, string> = new Map();

  constructor(
    sessionId: string,
    cdpPort: number,
    containerId: string,
    url: string,
    io: SocketIOServer,
    vtClient: VTClient,
  ) {
    this.sessionId = sessionId;
    this.cdpPort = cdpPort;
    this.containerId = containerId;
    this.url = url;
    this.io = io;
    this.harBuilder = new HARBuilder(url);
    this.screenshotService = new ScreenshotService(sessionId, io);
    this.downloadInterceptor = new DownloadInterceptor(sessionId, containerId, io);
    this.threatEngine = new ThreatEngine(sessionId, vtClient, io);

    // Wire download -> threat evaluation pipeline
    this.downloadInterceptor.setDownloadCompleteHandler((download) => {
      this.threatEngine.evaluateDownload(download).catch(err =>
        logger.error({ err, sessionId }, 'Failed to evaluate download')
      );
    });
  }

  async connect(): Promise<void> {
    let lastError: Error | null = null;

    // Retry CDP connection up to 5 times
    for (let i = 0; i < 5; i++) {
      try {
        this.client = await CDP({ host: '127.0.0.1', port: this.cdpPort });
        break;
      } catch (err: any) {
        lastError = err;
        logger.warn({ attempt: i + 1, cdpPort: this.cdpPort }, 'CDP connection failed, retrying...');
        await new Promise(r => setTimeout(r, 2000));
      }
    }

    if (!this.client) {
      throw lastError || new Error('Failed to connect to CDP');
    }

    const { Network, Page, Runtime, Security, Browser } = this.client;

    // Enable all domains
    await Network.enable();
    await Page.enable();
    await Runtime.enable();

    // Security.enable may fail on some Chromium versions
    try { await Security.enable(); } catch {}

    // Set download behavior
    try {
      await Browser.setDownloadBehavior({
        behavior: 'allowAndName',
        downloadPath: '/tmp/downloads',
        eventsEnabled: true,
      });
    } catch (err) {
      logger.warn({ err }, 'Failed to set download behavior, trying Page domain');
      try {
        await Page.setDownloadBehavior({
          behavior: 'allow',
          downloadPath: '/tmp/downloads',
        });
      } catch {}
    }

    // Wire up screenshot capture function
    this.screenshotService.setCaptureFunction(async () => {
      if (!this.client) return null;
      try {
        const result = await Page.captureScreenshot({ format: 'png' });
        return result.data;
      } catch {
        return null;
      }
    });

    // Network events -> HAR builder + Socket.IO
    Network.requestWillBeSent((params: any) => {
      this.harBuilder.onRequest(params);

      // Capture POST/PUT/PATCH request bodies for text-based content types
      if (params.request?.postData) {
        const contentType = (params.request.headers?.['Content-Type'] || params.request.headers?.['content-type'] || '').toLowerCase();
        const isTextBased = contentType.includes('application/json')
          || contentType.includes('application/x-www-form-urlencoded')
          || contentType.includes('text/')
          || contentType.includes('application/xml');

        if (isTextBased || !contentType) {
          // Store up to 10KB of body, keyed by requestId
          this.pendingPostData.set(params.requestId, params.request.postData.slice(0, 10240));
        }
      }

      // Detect redirects
      if (params.redirectResponse) {
        this.threatEngine.onRedirect(params.request.url);
      }
    });

    Network.responseReceived((params: any) => {
      this.harBuilder.onResponse(params);

      // Retrieve and consume any captured POST body
      const requestBody = this.pendingPostData.get(params.requestId);
      if (requestBody !== undefined) {
        this.pendingPostData.delete(params.requestId);
      }

      // Emit individual network request to frontend
      const req = {
        sessionId: this.sessionId,
        requestId: params.requestId,
        method: params.response?.requestHeaders?.[':method'] || 'GET',
        url: params.response?.url || '',
        status: params.response?.status || 0,
        mimeType: params.response?.mimeType || '',
        responseSize: params.response?.encodedDataLength || 0,
        durationMs: 0,
        isRedirect: params.response?.status >= 300 && params.response?.status < 400,
        redirectUrl: params.response?.headers?.location || undefined,
        requestBody: requestBody || undefined,
        timestamp: new Date().toISOString(),
      };

      this.io.to(`session:${this.sessionId}`).emit('session:network', { sessionId: this.sessionId, request: req });

      // Persist to DB
      insertNetworkRequest(req);
    });

    Network.loadingFinished((params: any) => {
      this.harBuilder.onLoadingFinished(params);
      this.pendingPostData.delete(params.requestId);
    });

    Network.loadingFailed((params: any) => {
      this.harBuilder.onLoadingFailed(params);
      this.pendingPostData.delete(params.requestId);
    });

    // Page events
    Page.loadEventFired(() => {
      insertEvent(this.sessionId, 'page_load', JSON.stringify({ timestamp: new Date().toISOString() }));
    });

    Page.javascriptDialogOpening((params: any) => {
      this.threatEngine.onDialog(params.type, params.message);
      insertEvent(this.sessionId, 'dialog', JSON.stringify({ type: params.type, message: params.message }));

      // Auto-dismiss dialogs to prevent blocking
      Page.handleJavaScriptDialog({ accept: false }).catch(() => {});
    });

    Page.frameNavigated((params: any) => {
      if (params.frame?.parentId) return; // Only track main frame
      insertEvent(this.sessionId, 'navigation', JSON.stringify({ url: params.frame?.url }));
    });

    // Popup detection
    try {
      Page.windowOpen((params: any) => {
        this.threatEngine.onPopup(params.url);
        insertEvent(this.sessionId, 'popup', JSON.stringify({ url: params.url }));
      });
    } catch {}

    // Download events
    try {
      Browser.downloadWillBegin((params: any) => this.downloadInterceptor.onDownloadStart(params));
      Browser.downloadProgress((params: any) => this.downloadInterceptor.onDownloadProgress(params));
    } catch {
      logger.warn('Browser download events not available');
    }

    // Console events
    Runtime.consoleAPICalled((params: any) => {
      const message = params.args?.map((a: any) => a.value || a.description || '').join(' ') || '';
      const type = params.type || 'log';

      this.threatEngine.onConsoleMessage(message);

      const timestamp = new Date().toISOString();
      this.io.to(`session:${this.sessionId}`).emit('session:console', {
        sessionId: this.sessionId,
        type,
        message: message.slice(0, 2000),
        timestamp,
      });

      insertEvent(this.sessionId, 'console', JSON.stringify({ type, message: message.slice(0, 2000), timestamp }));
    });

    Runtime.exceptionThrown((params: any) => {
      const message = params.exceptionDetails?.text || 'Unknown exception';
      const timestamp = new Date().toISOString();
      this.io.to(`session:${this.sessionId}`).emit('session:console', {
        sessionId: this.sessionId,
        type: 'error',
        message: message.slice(0, 2000),
        timestamp,
      });

      insertEvent(this.sessionId, 'console', JSON.stringify({ type: 'error', message: message.slice(0, 2000), timestamp }));
    });

    // Security state
    try {
      Security.securityStateChanged((params: any) => {
        this.threatEngine.onSecurityChange(params.securityState);
      });
    } catch {}

    // Start periodic screenshots
    this.screenshotService.startPeriodic();

    // Start periodic metrics push (every 2 seconds)
    this.metricsTimer = setInterval(() => {
      this.io.to(`session:${this.sessionId}`).emit('session:metrics', {
        sessionId: this.sessionId,
        requestCount: this.harBuilder.getRequestCount(),
        bytesTotal: this.harBuilder.getTotalBytes(),
        riskScore: this.threatEngine.getRiskScore(),
      });
    }, 2000);

    this.connected = true;

    // Evaluate the initial URL against VT (non-blocking)
    this.threatEngine.evaluateUrl(this.url).catch(() => {});

    logger.info({ sessionId: this.sessionId, cdpPort: this.cdpPort }, 'Metrics collector connected');
  }

  onAnalystClick(x: number, y: number) {
    this.downloadInterceptor.recordClick();
    this.screenshotService.onAnalystClick(x, y);
  }

  async captureScreenshot(triggerType: 'click' | 'periodic' | 'manual'): Promise<string> {
    const filename = await this.screenshotService.captureScreenshot(triggerType);
    return filename || '';
  }

  getHar() {
    return this.harBuilder.getHAR();
  }

  getRiskScore(): number {
    return this.threatEngine.getRiskScore();
  }

  async disconnect(): Promise<void> {
    this.connected = false;
    this.pendingPostData.clear();
    this.screenshotService.stopPeriodic();
    if (this.metricsTimer) {
      clearInterval(this.metricsTimer);
      this.metricsTimer = null;
    }
    if (this.client) {
      try {
        await this.client.close();
      } catch {}
      this.client = null;
    }
    logger.info({ sessionId: this.sessionId }, 'Metrics collector disconnected');
  }
}
