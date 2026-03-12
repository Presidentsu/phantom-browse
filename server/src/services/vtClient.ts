import axios, { AxiosInstance } from 'axios';
import fs from 'fs';
import path from 'path';
import FormData from 'form-data';
import { config } from '../config';
import { logger } from '../logger';

export interface VTResult {
  verdict: 'clean' | 'malicious' | 'suspicious' | 'unknown';
  detections: number;
  total: number;
  link: string;
}

export class VTClient {
  private client: AxiosInstance;
  private queue: Array<() => Promise<void>> = [];
  private processing = false;
  private drainInterval: number;

  constructor() {
    this.client = axios.create({
      baseURL: 'https://www.virustotal.com/api/v3',
      headers: { 'x-apikey': config.vt.apiKey },
      timeout: 30000,
    });
    // Drain interval: space requests evenly across 60 seconds
    this.drainInterval = Math.ceil(60000 / config.vt.rateLimit);
  }

  async lookupHash(sha256: string): Promise<VTResult> {
    if (!config.vt.apiKey) {
      return { verdict: 'unknown', detections: 0, total: 0, link: '' };
    }

    return this.enqueue(async () => {
      try {
        const resp = await this.client.get(`/files/${sha256.toLowerCase()}`);
        return this.parseResult(resp.data);
      } catch (err: any) {
        if (err.response?.status === 404) {
          return { verdict: 'unknown' as const, detections: 0, total: 0, link: '' };
        }
        logger.error({ err: err.message }, 'VT hash lookup failed');
        return { verdict: 'unknown' as const, detections: 0, total: 0, link: '' };
      }
    });
  }

  async lookupUrl(url: string): Promise<VTResult> {
    if (!config.vt.apiKey) {
      return { verdict: 'unknown', detections: 0, total: 0, link: '' };
    }

    return this.enqueue(async () => {
      try {
        // Base64url encode the URL (no padding)
        const urlId = Buffer.from(url).toString('base64')
          .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

        const resp = await this.client.get(`/urls/${urlId}`);
        return this.parseResult(resp.data);
      } catch (err: any) {
        if (err.response?.status === 404) {
          return { verdict: 'unknown' as const, detections: 0, total: 0, link: '' };
        }
        logger.error({ err: err.message }, 'VT URL lookup failed');
        return { verdict: 'unknown' as const, detections: 0, total: 0, link: '' };
      }
    });
  }

  async uploadFile(filePath: string): Promise<string | null> {
    if (!config.vt.apiKey || !config.vt.uploadUnknown) return null;

    const stat = fs.statSync(filePath);
    if (stat.size > 32 * 1024 * 1024) {
      logger.warn({ filePath, size: stat.size }, 'File too large for VT upload (>32MB)');
      return null;
    }

    return this.enqueue(async () => {
      try {
        const form = new FormData();
        form.append('file', fs.createReadStream(filePath));

        const resp = await this.client.post('/files', form, {
          headers: form.getHeaders(),
        });
        return resp.data?.data?.id || null;
      } catch (err: any) {
        logger.error({ err: err.message }, 'VT file upload failed');
        return null;
      }
    });
  }

  private parseResult(data: any): VTResult {
    const attrs = data?.data?.attributes;
    if (!attrs?.last_analysis_stats) {
      return { verdict: 'unknown', detections: 0, total: 0, link: '' };
    }

    const stats = attrs.last_analysis_stats;
    const malicious = stats.malicious || 0;
    const suspicious = stats.suspicious || 0;
    const total = malicious + suspicious + (stats.undetected || 0) + (stats.harmless || 0);
    const detections = malicious + suspicious;

    let verdict: VTResult['verdict'] = 'clean';
    if (malicious > 5) verdict = 'malicious';
    else if (malicious > 0 || suspicious > 0) verdict = 'suspicious';

    const link = `https://www.virustotal.com/gui/file/${attrs.sha256 || data?.data?.id || ''}`;

    return { verdict, detections, total, link };
  }

  private enqueue<T>(fn: () => Promise<T>): Promise<T> {
    return new Promise((resolve, reject) => {
      this.queue.push(async () => {
        try {
          resolve(await fn());
        } catch (err) {
          reject(err);
        }
      });

      if (this.queue.length > 50) {
        // Drop oldest to prevent unbounded queue growth
        this.queue.shift();
      }

      if (!this.processing) {
        this.processQueue();
      }
    });
  }

  private async processQueue() {
    this.processing = true;
    while (this.queue.length > 0) {
      const task = this.queue.shift();
      if (task) {
        await task();
        if (this.queue.length > 0) {
          await new Promise(r => setTimeout(r, this.drainInterval));
        }
      }
    }
    this.processing = false;
  }
}
