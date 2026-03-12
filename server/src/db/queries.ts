import { getDb } from './index';
import type { SandboxSession, DownloadEvent, ThreatSignal, ScreenshotRecord, NetworkRequest, AIAnalysis } from '../types';

// Sessions
export function insertSession(session: SandboxSession) {
  const db = getDb();
  db.prepare(`
    INSERT INTO sessions (id, url, container_id, vnc_port, cdp_port, status, risk_score, created_at, expires_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    session.id, session.url, session.containerId, session.vncPort,
    session.cdpPort, session.status, session.riskScore, session.createdAt, session.expiresAt
  );
}

export function updateSessionStatus(id: string, status: string, stoppedAt?: string) {
  const db = getDb();
  if (stoppedAt) {
    db.prepare('UPDATE sessions SET status = ?, stopped_at = ? WHERE id = ?').run(status, stoppedAt, id);
  } else {
    db.prepare('UPDATE sessions SET status = ? WHERE id = ?').run(status, id);
  }
}

export function updateSessionRiskScore(id: string, score: number) {
  const db = getDb();
  db.prepare('UPDATE sessions SET risk_score = ? WHERE id = ?').run(score, id);
}

export function getSession(id: string): SandboxSession | undefined {
  const db = getDb();
  const row = db.prepare('SELECT * FROM sessions WHERE id = ?').get(id) as any;
  if (!row) return undefined;
  return mapSessionRow(row);
}

export function listActiveSessions(): SandboxSession[] {
  const db = getDb();
  const rows = db.prepare("SELECT * FROM sessions WHERE status IN ('starting', 'running') ORDER BY created_at DESC").all() as any[];
  return rows.map(mapSessionRow);
}

export function listAllSessions(): SandboxSession[] {
  const db = getDb();
  const rows = db.prepare('SELECT * FROM sessions ORDER BY created_at DESC LIMIT 50').all() as any[];
  return rows.map(mapSessionRow);
}

function mapSessionRow(row: any): SandboxSession {
  return {
    id: row.id,
    url: row.url,
    containerId: row.container_id,
    vncPort: row.vnc_port,
    cdpPort: row.cdp_port,
    status: row.status,
    riskScore: row.risk_score,
    createdAt: row.created_at,
    expiresAt: row.expires_at,
    stoppedAt: row.stopped_at || undefined,
  };
}

// Downloads
export function insertDownload(dl: DownloadEvent) {
  const db = getDb();
  db.prepare(`
    INSERT INTO downloads (id, session_id, filename, source_url, mime_type, size_bytes, sha256, md5, sha1, vt_verdict, vt_detections, vt_total, vt_link, triggered_by)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    dl.id, dl.sessionId, dl.filename, dl.sourceUrl, dl.mimeType,
    dl.sizeBytes, dl.sha256, dl.md5, dl.sha1, dl.vtVerdict,
    dl.vtDetections, dl.vtTotal, dl.vtLink, dl.triggeredBy
  );
}

export function updateDownloadVerdict(id: string, verdict: string, detections: number, total: number, link: string) {
  const db = getDb();
  db.prepare('UPDATE downloads SET vt_verdict = ?, vt_detections = ?, vt_total = ?, vt_link = ? WHERE id = ?')
    .run(verdict, detections, total, link, id);
}

export function getDownloads(sessionId: string): DownloadEvent[] {
  const db = getDb();
  const rows = db.prepare('SELECT * FROM downloads WHERE session_id = ? ORDER BY timestamp DESC').all(sessionId) as any[];
  return rows.map(row => ({
    id: row.id,
    sessionId: row.session_id,
    filename: row.filename,
    sourceUrl: row.source_url,
    mimeType: row.mime_type,
    sizeBytes: row.size_bytes,
    sha256: row.sha256,
    md5: row.md5,
    sha1: row.sha1,
    vtVerdict: row.vt_verdict,
    vtDetections: row.vt_detections,
    vtTotal: row.vt_total,
    vtLink: row.vt_link,
    triggeredBy: row.triggered_by,
    timestamp: row.timestamp,
  }));
}

// Threat Signals
export function insertThreatSignal(signal: ThreatSignal) {
  const db = getDb();
  db.prepare(`
    INSERT INTO threat_signals (session_id, signal_type, severity, description, raw_data)
    VALUES (?, ?, ?, ?, ?)
  `).run(signal.sessionId, signal.signalType, signal.severity, signal.description, signal.rawData || null);
}

export function getThreatSignals(sessionId: string): ThreatSignal[] {
  const db = getDb();
  const rows = db.prepare('SELECT * FROM threat_signals WHERE session_id = ? ORDER BY timestamp DESC').all(sessionId) as any[];
  return rows.map(row => ({
    id: row.id,
    sessionId: row.session_id,
    signalType: row.signal_type,
    severity: row.severity,
    description: row.description,
    rawData: row.raw_data,
    timestamp: row.timestamp,
  }));
}

// Screenshots
export function insertScreenshot(record: ScreenshotRecord) {
  const db = getDb();
  db.prepare(`
    INSERT INTO screenshots (session_id, filename, trigger_type, click_x, click_y)
    VALUES (?, ?, ?, ?, ?)
  `).run(record.sessionId, record.filename, record.triggerType, record.clickX || null, record.clickY || null);
}

export function getScreenshots(sessionId: string): ScreenshotRecord[] {
  const db = getDb();
  const rows = db.prepare('SELECT * FROM screenshots WHERE session_id = ? ORDER BY timestamp DESC').all(sessionId) as any[];
  return rows.map(row => ({
    id: row.id,
    sessionId: row.session_id,
    filename: row.filename,
    triggerType: row.trigger_type,
    clickX: row.click_x,
    clickY: row.click_y,
    timestamp: row.timestamp,
  }));
}

// Events
export function insertEvent(sessionId: string, eventType: string, data: string) {
  const db = getDb();
  db.prepare('INSERT INTO events (session_id, event_type, data) VALUES (?, ?, ?)').run(sessionId, eventType, data);
}

export function getEvents(sessionId: string, eventType?: string) {
  const db = getDb();
  let rows: any[];
  if (eventType) {
    rows = db.prepare('SELECT * FROM events WHERE session_id = ? AND event_type = ? ORDER BY timestamp DESC LIMIT 200').all(sessionId, eventType) as any[];
  } else {
    rows = db.prepare('SELECT * FROM events WHERE session_id = ? ORDER BY timestamp DESC LIMIT 200').all(sessionId) as any[];
  }
  return rows.map(row => ({
    id: row.id,
    sessionId: row.session_id,
    eventType: row.event_type,
    data: row.data,
    timestamp: row.timestamp,
  }));
}

// Network Requests
export function insertNetworkRequest(req: any) {
  const db = getDb();
  db.prepare(`
    INSERT INTO network_requests (session_id, request_id, method, url, status, mime_type, response_size, duration_ms, is_redirect, redirect_url, request_body)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    req.sessionId, req.requestId, req.method, req.url, req.status,
    req.mimeType, req.responseSize, req.durationMs, req.isRedirect ? 1 : 0, req.redirectUrl || null,
    req.requestBody || null
  );
}

export function getNetworkRequests(sessionId: string): NetworkRequest[] {
  const db = getDb();
  const rows = db.prepare('SELECT * FROM network_requests WHERE session_id = ? ORDER BY timestamp DESC LIMIT 1000').all(sessionId) as any[];
  return rows.map(row => ({
    id: row.id,
    sessionId: row.session_id,
    requestId: row.request_id,
    method: row.method,
    url: row.url,
    status: row.status,
    mimeType: row.mime_type,
    responseSize: row.response_size,
    durationMs: row.duration_ms,
    isRedirect: !!row.is_redirect,
    redirectUrl: row.redirect_url,
    requestBody: row.request_body || undefined,
    timestamp: row.timestamp,
  }));
}

// AI Analysis (stored in events table with event_type = 'ai_analysis')
export function getAIAnalysis(sessionId: string): AIAnalysis | null {
  const db = getDb();
  const row = db.prepare(
    "SELECT * FROM events WHERE session_id = ? AND event_type = 'ai_analysis' ORDER BY timestamp DESC LIMIT 1"
  ).get(sessionId) as any;
  if (!row) return null;
  try {
    const parsed = JSON.parse(row.data);
    return { sessionId, ...parsed };
  } catch {
    return null;
  }
}

export function insertAIAnalysis(sessionId: string, analysis: AIAnalysis) {
  const db = getDb();
  const data = JSON.stringify({
    summary: analysis.summary,
    riskAssessment: analysis.riskAssessment,
    findings: analysis.findings,
    iocs: analysis.iocs,
    recommendation: analysis.recommendation,
    analyzedAt: analysis.analyzedAt,
  });
  db.prepare('INSERT INTO events (session_id, event_type, data) VALUES (?, ?, ?)').run(sessionId, 'ai_analysis', data);
}

export function getSessionSummaryCounts(sessionId: string): { threatCount: number; downloadCount: number } {
  const db = getDb();
  const threats = db.prepare('SELECT COUNT(*) as count FROM threat_signals WHERE session_id = ?').get(sessionId) as any;
  const downloads = db.prepare('SELECT COUNT(*) as count FROM downloads WHERE session_id = ?').get(sessionId) as any;
  return {
    threatCount: threats?.count || 0,
    downloadCount: downloads?.count || 0,
  };
}
