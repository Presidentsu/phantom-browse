export interface HAREntry {
  startedDateTime: string;
  time: number;
  request: {
    method: string;
    url: string;
    httpVersion: string;
    headers: Array<{ name: string; value: string }>;
    queryString: Array<{ name: string; value: string }>;
    postData?: { mimeType: string; text: string };
    headersSize: number;
    bodySize: number;
  };
  response: {
    status: number;
    statusText: string;
    httpVersion: string;
    headers: Array<{ name: string; value: string }>;
    content: { size: number; mimeType: string };
    headersSize: number;
    bodySize: number;
    redirectURL: string;
  };
  timings: {
    send: number;
    wait: number;
    receive: number;
  };
}

interface PendingRequest {
  entry: HAREntry;
  wallTime: number;
  requestId: string;
}

export class HARBuilder {
  private entries: Map<string, PendingRequest> = new Map();
  private completedEntries: HAREntry[] = [];
  private pageRef: string;

  constructor(pageUrl: string) {
    this.pageRef = pageUrl;
  }

  onRequest(params: any) {
    const entry: HAREntry = {
      startedDateTime: params.wallTime
        ? new Date(params.wallTime * 1000).toISOString()
        : new Date().toISOString(),
      time: 0,
      request: {
        method: params.request.method,
        url: params.request.url,
        httpVersion: 'HTTP/1.1',
        headers: this.convertHeaders(params.request.headers),
        queryString: this.parseQueryString(params.request.url),
        ...(params.request.postData ? {
          postData: {
            mimeType: params.request.headers?.['Content-Type'] || params.request.headers?.['content-type'] || 'application/octet-stream',
            text: params.request.postData,
          },
        } : {}),
        headersSize: -1,
        bodySize: params.request.postData ? params.request.postData.length : 0,
      },
      response: {
        status: 0,
        statusText: '',
        httpVersion: 'HTTP/1.1',
        headers: [],
        content: { size: 0, mimeType: '' },
        headersSize: -1,
        bodySize: -1,
        redirectURL: '',
      },
      timings: { send: 0, wait: 0, receive: 0 },
    };

    this.entries.set(params.requestId, {
      entry,
      wallTime: params.wallTime || Date.now() / 1000,
      requestId: params.requestId,
    });
  }

  onResponse(params: any) {
    const pending = this.entries.get(params.requestId);
    if (!pending) return;

    pending.entry.response.status = params.response.status;
    pending.entry.response.statusText = params.response.statusText || '';
    pending.entry.response.httpVersion = params.response.protocol || 'HTTP/1.1';
    pending.entry.response.headers = this.convertHeaders(params.response.headers);
    pending.entry.response.content.mimeType = params.response.mimeType || '';
    pending.entry.response.redirectURL = params.response.headers?.location || '';

    if (params.response.timing) {
      const t = params.response.timing;
      pending.entry.timings.send = Math.max(0, t.sendEnd - t.sendStart);
      pending.entry.timings.wait = Math.max(0, t.receiveHeadersEnd - t.sendEnd);
    }
  }

  onLoadingFinished(params: any) {
    const pending = this.entries.get(params.requestId);
    if (!pending) return;

    pending.entry.response.content.size = params.encodedDataLength || 0;
    pending.entry.response.bodySize = params.encodedDataLength || 0;

    const elapsed = (params.timestamp || 0) - pending.wallTime;
    pending.entry.time = Math.max(0, elapsed * 1000);

    this.completedEntries.push(pending.entry);
    this.entries.delete(params.requestId);
  }

  onLoadingFailed(params: any) {
    const pending = this.entries.get(params.requestId);
    if (!pending) return;

    pending.entry.response.status = 0;
    pending.entry.response.statusText = params.errorText || 'Failed';
    this.completedEntries.push(pending.entry);
    this.entries.delete(params.requestId);
  }

  getHAR() {
    return {
      log: {
        version: '1.2',
        creator: { name: 'URL Sandbox', version: '1.0.0' },
        pages: [{
          startedDateTime: new Date().toISOString(),
          id: 'page_1',
          title: this.pageRef,
          pageTimings: { onContentLoad: -1, onLoad: -1 },
        }],
        entries: [...this.completedEntries],
      },
    };
  }

  getRequestCount(): number {
    return this.completedEntries.length + this.entries.size;
  }

  getTotalBytes(): number {
    return this.completedEntries.reduce((sum, e) => sum + (e.response.content.size || 0), 0);
  }

  getRedirectCount(): number {
    let count = 0;
    for (const e of this.completedEntries) {
      if (e.response.status >= 300 && e.response.status < 400) count++;
    }
    return count;
  }

  private convertHeaders(headers: Record<string, string> | undefined): Array<{ name: string; value: string }> {
    if (!headers) return [];
    return Object.entries(headers).map(([name, value]) => ({ name, value: String(value) }));
  }

  private parseQueryString(url: string): Array<{ name: string; value: string }> {
    try {
      const u = new URL(url);
      return Array.from(u.searchParams.entries()).map(([name, value]) => ({ name, value }));
    } catch {
      return [];
    }
  }
}
