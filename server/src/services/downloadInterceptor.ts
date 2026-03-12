import Docker from 'dockerode';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { v4 as uuidv4 } from 'uuid';
import { config } from '../config';
import { insertDownload } from '../db/queries';
import { logger } from '../logger';
import type { DownloadEvent } from '../types';
import type { Server as SocketIOServer } from 'socket.io';

export class DownloadInterceptor {
  private sessionId: string;
  private containerId: string;
  private downloadDir: string;
  private docker: Docker;
  private io: SocketIOServer;
  private pendingDownloads: Map<string, { url: string; suggestedFilename: string; startTime: number }> = new Map();
  private lastClickTime: number = 0;
  private onDownloadComplete?: (download: DownloadEvent) => void;

  constructor(sessionId: string, containerId: string, io: SocketIOServer) {
    this.sessionId = sessionId;
    this.containerId = containerId;
    this.io = io;
    this.docker = new Docker({ socketPath: '/var/run/docker.sock' });
    this.downloadDir = path.join(config.dataDir, 'sessions', sessionId, 'downloads');
    fs.mkdirSync(this.downloadDir, { recursive: true });
  }

  setDownloadCompleteHandler(handler: (download: DownloadEvent) => void) {
    this.onDownloadComplete = handler;
  }

  recordClick() {
    this.lastClickTime = Date.now();
  }

  onDownloadStart(params: any) {
    logger.info({ sessionId: this.sessionId, guid: params.guid, url: params.url }, 'Download started');
    this.pendingDownloads.set(params.guid, {
      url: params.url,
      suggestedFilename: params.suggestedFilename || 'unknown',
      startTime: Date.now(),
    });
  }

  async onDownloadProgress(params: any) {
    if (params.state !== 'completed') return;

    const pending = this.pendingDownloads.get(params.guid);
    if (!pending) return;

    this.pendingDownloads.delete(params.guid);
    logger.info({ sessionId: this.sessionId, guid: params.guid, filename: pending.suggestedFilename }, 'Download completed');

    try {
      // Extract file from container
      const container = this.docker.getContainer(this.containerId);
      const containerPath = `/tmp/downloads/${params.guid}`;

      let fileBuffer: Buffer;
      try {
        const stream = await container.getArchive({ path: containerPath });
        fileBuffer = await this.streamToBuffer(stream);
        // getArchive returns a tar stream, extract the file
        fileBuffer = this.extractFromTar(fileBuffer);
      } catch (err) {
        logger.error({ err, sessionId: this.sessionId }, 'Failed to extract download from container');
        return;
      }

      // Save to disk
      const localPath = path.join(this.downloadDir, pending.suggestedFilename);
      fs.writeFileSync(localPath, fileBuffer);

      // Compute hashes
      const sha256 = crypto.createHash('sha256').update(fileBuffer).digest('hex');
      const md5 = crypto.createHash('md5').update(fileBuffer).digest('hex');
      const sha1 = crypto.createHash('sha1').update(fileBuffer).digest('hex');

      // Determine trigger type
      const timeSinceClick = Date.now() - this.lastClickTime;
      const triggeredBy = timeSinceClick < 3000 ? 'user_click' : 'automatic';

      const download: DownloadEvent = {
        id: uuidv4(),
        sessionId: this.sessionId,
        filename: pending.suggestedFilename,
        sourceUrl: pending.url,
        mimeType: this.guessMimeType(pending.suggestedFilename),
        sizeBytes: fileBuffer.length,
        sha256,
        md5,
        sha1,
        vtVerdict: 'pending',
        vtDetections: 0,
        vtTotal: 0,
        vtLink: '',
        triggeredBy: triggeredBy as any,
        timestamp: new Date().toISOString(),
      };

      insertDownload(download);
      this.io.to(`session:${this.sessionId}`).emit('session:download', download);

      if (this.onDownloadComplete) {
        this.onDownloadComplete(download);
      }
    } catch (err) {
      logger.error({ err, sessionId: this.sessionId }, 'Failed to process download');
    }
  }

  private async streamToBuffer(stream: NodeJS.ReadableStream): Promise<Buffer> {
    const chunks: Buffer[] = [];
    return new Promise((resolve, reject) => {
      stream.on('data', (chunk: Buffer) => chunks.push(chunk));
      stream.on('end', () => resolve(Buffer.concat(chunks)));
      stream.on('error', reject);
    });
  }

  private extractFromTar(tarBuffer: Buffer): Buffer {
    // Simple tar extraction: skip the 512-byte header, read file size from header
    // Tar header: bytes 124-135 contain the file size in octal
    if (tarBuffer.length < 512) return tarBuffer;

    const sizeStr = tarBuffer.subarray(124, 136).toString().trim().replace(/\0/g, '');
    const fileSize = parseInt(sizeStr, 8);

    if (isNaN(fileSize) || fileSize <= 0) return tarBuffer;

    return tarBuffer.subarray(512, 512 + fileSize);
  }

  private guessMimeType(filename: string): string {
    const ext = path.extname(filename).toLowerCase();
    const mimeTypes: Record<string, string> = {
      '.exe': 'application/x-msdownload',
      '.dll': 'application/x-msdownload',
      '.pdf': 'application/pdf',
      '.zip': 'application/zip',
      '.js': 'application/javascript',
      '.html': 'text/html',
      '.doc': 'application/msword',
      '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      '.xls': 'application/vnd.ms-excel',
      '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      '.png': 'image/png',
      '.jpg': 'image/jpeg',
      '.gif': 'image/gif',
      '.svg': 'image/svg+xml',
      '.iso': 'application/x-iso-image',
      '.dmg': 'application/x-apple-diskimage',
      '.msi': 'application/x-msi',
      '.bat': 'application/x-bat',
      '.ps1': 'application/x-powershell',
      '.sh': 'application/x-sh',
    };
    return mimeTypes[ext] || 'application/octet-stream';
  }
}
