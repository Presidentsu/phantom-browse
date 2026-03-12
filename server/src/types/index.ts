export interface SandboxSession {
  id: string;
  url: string;
  containerId: string;
  vncPort: number;
  cdpPort: number;
  status: 'starting' | 'running' | 'stopping' | 'stopped' | 'error';
  riskScore: number;
  createdAt: string;
  expiresAt: string;
  stoppedAt?: string;
}

export interface DownloadEvent {
  id: string;
  sessionId: string;
  filename: string;
  sourceUrl: string;
  mimeType: string;
  sizeBytes: number;
  sha256: string;
  md5: string;
  sha1: string;
  vtVerdict: 'pending' | 'clean' | 'malicious' | 'suspicious' | 'unknown';
  vtDetections: number;
  vtTotal: number;
  vtLink: string;
  triggeredBy: 'user_click' | 'automatic' | 'redirect';
  timestamp: string;
}

export interface ThreatSignal {
  id?: number;
  sessionId: string;
  signalType: string;
  severity: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';
  description: string;
  rawData?: string;
  timestamp: string;
}

export interface ScreenshotRecord {
  id?: number;
  sessionId: string;
  filename: string;
  triggerType: 'click' | 'periodic' | 'manual';
  clickX?: number;
  clickY?: number;
  timestamp: string;
}

export interface SessionConfig {
  timeout: number;
  screenshotInterval: number;
  viewport: { width: number; height: number };
}

export interface NetworkRequest {
  id?: number;
  sessionId: string;
  requestId: string;
  method: string;
  url: string;
  status: number;
  mimeType: string;
  responseSize: number;
  durationMs: number;
  isRedirect: boolean;
  redirectUrl?: string;
  requestBody?: string;
  timestamp: string;
}

export interface ConsoleEvent {
  sessionId: string;
  type: 'log' | 'warn' | 'error' | 'info' | 'debug';
  message: string;
  timestamp: string;
}

export interface AIAnalysis {
  sessionId: string;
  summary: string;
  riskAssessment: string;
  findings: Array<{ title: string; severity: string; details: string }>;
  iocs: Array<{ type: string; value: string; context: string }>;
  recommendation: string;
  analyzedAt: string;
}
