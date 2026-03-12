import { insertThreatSignal, updateSessionRiskScore, getThreatSignals, updateDownloadVerdict } from '../db/queries';
import { VTClient } from './vtClient';
import { logger } from '../logger';
import type { ThreatSignal, DownloadEvent } from '../types';
import type { Server as SocketIOServer } from 'socket.io';

const SIGNAL_WEIGHTS: Record<string, number> = {
  'DRIVE_BY_DOWNLOAD': 50,
  'VT_MALICIOUS': 25,
  'VT_SUSPICIOUS': 10,
  'REDIRECT_CHAIN': 10,
  'JS_DIALOG_SPAM': 10,
  'POPUP_ATTEMPT': 10,
  'BAD_TLS': 5,
  'SUSPICIOUS_CONSOLE': 5,
  'VT_URL_MALICIOUS': 20,
  'VT_URL_SUSPICIOUS': 10,
};

export class ThreatEngine {
  private sessionId: string;
  private vtClient: VTClient;
  private io: SocketIOServer;
  private riskScore: number = 0;
  private dialogTimestamps: number[] = [];
  private redirectCount: number = 0;

  constructor(sessionId: string, vtClient: VTClient, io: SocketIOServer) {
    this.sessionId = sessionId;
    this.vtClient = vtClient;
    this.io = io;
  }

  getRiskScore(): number {
    return this.riskScore;
  }

  async evaluateUrl(url: string): Promise<void> {
    try {
      const result = await this.vtClient.lookupUrl(url);
      if (result.verdict === 'malicious') {
        this.addSignal({
          sessionId: this.sessionId,
          signalType: 'VT_URL_MALICIOUS',
          severity: 'HIGH',
          description: `URL flagged as malicious by ${result.detections}/${result.total} engines`,
          rawData: JSON.stringify(result),
          timestamp: new Date().toISOString(),
        });
      } else if (result.verdict === 'suspicious') {
        this.addSignal({
          sessionId: this.sessionId,
          signalType: 'VT_URL_SUSPICIOUS',
          severity: 'MEDIUM',
          description: `URL flagged as suspicious by ${result.detections}/${result.total} engines`,
          rawData: JSON.stringify(result),
          timestamp: new Date().toISOString(),
        });
      }
    } catch (err) {
      logger.error({ err, sessionId: this.sessionId }, 'Failed to evaluate URL with VT');
    }
  }

  async evaluateDownload(download: DownloadEvent): Promise<void> {
    // Check for drive-by download
    if (download.triggeredBy === 'automatic') {
      this.addSignal({
        sessionId: this.sessionId,
        signalType: 'DRIVE_BY_DOWNLOAD',
        severity: 'CRITICAL',
        description: `Automatic download detected: ${download.filename} from ${download.sourceUrl}`,
        rawData: JSON.stringify({ filename: download.filename, sourceUrl: download.sourceUrl }),
        timestamp: new Date().toISOString(),
      });
    }

    // Lookup hash on VirusTotal
    try {
      const result = await this.vtClient.lookupHash(download.sha256);
      if (result.verdict === 'malicious') {
        this.addSignal({
          sessionId: this.sessionId,
          signalType: 'VT_MALICIOUS',
          severity: 'HIGH',
          description: `File ${download.filename} detected as malicious: ${result.detections}/${result.total} engines`,
          rawData: JSON.stringify(result),
          timestamp: new Date().toISOString(),
        });
      } else if (result.verdict === 'suspicious') {
        this.addSignal({
          sessionId: this.sessionId,
          signalType: 'VT_SUSPICIOUS',
          severity: 'MEDIUM',
          description: `File ${download.filename} flagged as suspicious: ${result.detections}/${result.total} engines`,
          rawData: JSON.stringify(result),
          timestamp: new Date().toISOString(),
        });
      }

      // Update download verdict in the event
      download.vtVerdict = result.verdict;
      download.vtDetections = result.detections;
      download.vtTotal = result.total;
      download.vtLink = result.link;

      // Emit updated download info
      this.io.to(`session:${this.sessionId}`).emit('session:download', download);

      // Update DB
      updateDownloadVerdict(download.id, result.verdict, result.detections, result.total, result.link);
    } catch (err) {
      logger.error({ err, sessionId: this.sessionId }, 'Failed to evaluate download with VT');
    }
  }

  onRedirect(url: string) {
    this.redirectCount++;
    if (this.redirectCount > 3) {
      this.addSignal({
        sessionId: this.sessionId,
        signalType: 'REDIRECT_CHAIN',
        severity: 'MEDIUM',
        description: `Redirect chain detected: ${this.redirectCount} consecutive redirects`,
        rawData: JSON.stringify({ count: this.redirectCount, lastUrl: url }),
        timestamp: new Date().toISOString(),
      });
    }
  }

  onDialog(type: string, message: string) {
    const now = Date.now();
    this.dialogTimestamps.push(now);
    // Clean old timestamps (older than 10 seconds)
    this.dialogTimestamps = this.dialogTimestamps.filter(t => now - t < 10000);

    if (this.dialogTimestamps.length > 3) {
      this.addSignal({
        sessionId: this.sessionId,
        signalType: 'JS_DIALOG_SPAM',
        severity: 'MEDIUM',
        description: `JavaScript dialog spam: ${this.dialogTimestamps.length} dialogs in 10 seconds`,
        rawData: JSON.stringify({ type, message }),
        timestamp: new Date().toISOString(),
      });
    }
  }

  onPopup(url: string) {
    this.addSignal({
      sessionId: this.sessionId,
      signalType: 'POPUP_ATTEMPT',
      severity: 'MEDIUM',
      description: `Popup attempt detected: ${url}`,
      rawData: JSON.stringify({ url }),
      timestamp: new Date().toISOString(),
    });
  }

  onSecurityChange(state: string) {
    if (state !== 'secure' && state !== 'neutral') {
      this.addSignal({
        sessionId: this.sessionId,
        signalType: 'BAD_TLS',
        severity: 'LOW',
        description: `Insecure TLS state: ${state}`,
        rawData: JSON.stringify({ state }),
        timestamp: new Date().toISOString(),
      });
    }
  }

  onConsoleMessage(message: string) {
    const suspiciousPatterns = ['eval(', 'atob(', 'document.write(', 'fromCharCode'];
    for (const pattern of suspiciousPatterns) {
      if (message.includes(pattern)) {
        this.addSignal({
          sessionId: this.sessionId,
          signalType: 'SUSPICIOUS_CONSOLE',
          severity: 'LOW',
          description: `Suspicious console activity: contains "${pattern}"`,
          rawData: JSON.stringify({ message: message.slice(0, 500) }),
          timestamp: new Date().toISOString(),
        });
        break;
      }
    }
  }

  private addSignal(signal: ThreatSignal) {
    insertThreatSignal(signal);
    this.recalculateScore();
    this.io.to(`session:${this.sessionId}`).emit('session:threat', {
      sessionId: this.sessionId,
      signal,
      score: this.riskScore,
    });

    logger.info({
      sessionId: this.sessionId,
      signalType: signal.signalType,
      severity: signal.severity,
      score: this.riskScore,
    }, 'Threat signal detected');
  }

  private recalculateScore() {
    const signals = getThreatSignals(this.sessionId);
    let score = 0;
    let hasCritical = false;

    // Count signals by type
    const signalCounts: Record<string, number> = {};
    for (const s of signals) {
      signalCounts[s.signalType] = (signalCounts[s.signalType] || 0) + 1;
      if (s.severity === 'CRITICAL') hasCritical = true;
    }

    for (const [type, count] of Object.entries(signalCounts)) {
      const weight = SIGNAL_WEIGHTS[type] || 5;
      score += weight * count;
    }

    if (hasCritical) score = Math.max(score, 90);
    this.riskScore = Math.min(100, score);

    updateSessionRiskScore(this.sessionId, this.riskScore);
  }
}
