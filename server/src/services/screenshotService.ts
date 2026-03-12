import fs from 'fs';
import path from 'path';
import { config } from '../config';
import { insertScreenshot } from '../db/queries';
import { logger } from '../logger';
import type { Server as SocketIOServer } from 'socket.io';

export class ScreenshotService {
  private sessionId: string;
  private screenshotDir: string;
  private periodicTimer: NodeJS.Timeout | null = null;
  private captureFunc: (() => Promise<string | null>) | null = null;
  private io: SocketIOServer;

  constructor(sessionId: string, io: SocketIOServer) {
    this.sessionId = sessionId;
    this.io = io;
    this.screenshotDir = path.join(config.dataDir, 'sessions', sessionId, 'screenshots');
    fs.mkdirSync(this.screenshotDir, { recursive: true });
  }

  setCaptureFunction(fn: () => Promise<string | null>) {
    this.captureFunc = fn;
  }

  async captureScreenshot(triggerType: 'click' | 'periodic' | 'manual', clickX?: number, clickY?: number): Promise<string | null> {
    if (!this.captureFunc) return null;

    try {
      const base64Data = await this.captureFunc();
      if (!base64Data) return null;

      const timestamp = Date.now();
      let filename: string;
      if (triggerType === 'click' && clickX !== undefined && clickY !== undefined) {
        filename = `click_${timestamp}_${clickX}_${clickY}.png`;
      } else {
        filename = `${triggerType}_${timestamp}.png`;
      }

      const filePath = path.join(this.screenshotDir, filename);
      fs.writeFileSync(filePath, Buffer.from(base64Data, 'base64'));

      const record = {
        sessionId: this.sessionId,
        filename,
        triggerType,
        clickX,
        clickY,
        timestamp: new Date().toISOString(),
      };

      insertScreenshot(record);
      this.io.to(`session:${this.sessionId}`).emit('session:screenshot', record);

      return filename;
    } catch (err) {
      logger.error({ err, sessionId: this.sessionId }, 'Failed to capture screenshot');
      return null;
    }
  }

  startPeriodic() {
    if (this.periodicTimer) return;
    this.periodicTimer = setInterval(() => {
      this.captureScreenshot('periodic').catch(() => {});
    }, config.metrics.screenshotInterval);
  }

  stopPeriodic() {
    if (this.periodicTimer) {
      clearInterval(this.periodicTimer);
      this.periodicTimer = null;
    }
  }

  async onAnalystClick(x: number, y: number) {
    // Delay slightly to capture the result of the click
    setTimeout(() => {
      this.captureScreenshot('click', x, y).catch(() => {});
    }, config.metrics.screenshotClickDelay);
  }
}
