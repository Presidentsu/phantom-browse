import { useState, useEffect, useCallback } from 'react';
import type { Socket } from 'socket.io-client';
import api from '../services/api';
import type { AIAnalysis } from '../components/AnalysisTab';

export interface Session {
  id: string;
  url: string;
  containerId: string;
  vncPort: number;
  cdpPort: number;
  status: string;
  riskScore: number;
  createdAt: string;
  expiresAt: string;
}

export interface SessionWithCounts extends Session {
  stoppedAt?: string;
  threatCount?: number;
  downloadCount?: number;
}

export interface NetworkRequest {
  requestId: string;
  method: string;
  url: string;
  status: number;
  mimeType: string;
  responseSize: number;
  requestBody?: string;
  timestamp: string;
}

export interface ScreenshotRecord {
  filename: string;
  triggerType: string;
  clickX?: number;
  clickY?: number;
  timestamp: string;
}

export interface DownloadRecord {
  id: string;
  filename: string;
  sourceUrl: string;
  sizeBytes: number;
  sha256: string;
  vtVerdict: string;
  vtDetections: number;
  vtTotal: number;
  vtLink: string;
  triggeredBy: string;
  timestamp: string;
}

export interface ThreatSignal {
  signalType: string;
  severity: string;
  description: string;
  timestamp: string;
}

export interface ConsoleMessage {
  type: string;
  message: string;
  timestamp: string;
}

export function useSession(socket: Socket | null) {
  const [sessions, setSessions] = useState<SessionWithCounts[]>([]);
  const [activeSession, setActiveSession] = useState<SessionWithCounts | null>(null);
  const [networkRequests, setNetworkRequests] = useState<NetworkRequest[]>([]);
  const [screenshots, setScreenshots] = useState<ScreenshotRecord[]>([]);
  const [downloads, setDownloads] = useState<DownloadRecord[]>([]);
  const [threats, setThreats] = useState<ThreatSignal[]>([]);
  const [consoleMessages, setConsoleMessages] = useState<ConsoleMessage[]>([]);
  const [riskScore, setRiskScore] = useState(0);
  const [metrics, setMetrics] = useState({ requestCount: 0, bytesTotal: 0 });
  const [analysis, setAnalysis] = useState<AIAnalysis | null>(null);

  // Load sessions on mount
  useEffect(() => {
    api.get('/sessions').then(res => setSessions(res.data)).catch(() => {});
  }, []);

  // Subscribe to session events (only for running sessions)
  useEffect(() => {
    if (!socket || !activeSession || activeSession.status !== 'running') return;

    socket.emit('join', { sessionId: activeSession.id });

    const onNetwork = (data: any) => {
      setNetworkRequests(prev => [...prev, data.request].slice(-500));
    };
    const onScreenshot = (data: ScreenshotRecord) => {
      setScreenshots(prev => [data, ...prev].slice(0, 100));
    };
    const onDownload = (data: DownloadRecord) => {
      setDownloads(prev => {
        const existing = prev.findIndex(d => d.id === data.id);
        if (existing >= 0) {
          const updated = [...prev];
          updated[existing] = data;
          return updated;
        }
        return [data, ...prev];
      });
    };
    const onThreat = (data: any) => {
      setThreats(prev => [data.signal, ...prev].slice(0, 100));
      setRiskScore(data.score);
    };
    const onConsole = (data: ConsoleMessage) => {
      setConsoleMessages(prev => [...prev, data].slice(-500));
    };
    const onMetrics = (data: any) => {
      setMetrics({ requestCount: data.requestCount, bytesTotal: data.bytesTotal });
      if (data.riskScore !== undefined) setRiskScore(data.riskScore);
    };
    const onStatus = (data: any) => {
      if (data.sessionId === activeSession.id) {
        setActiveSession(prev => prev ? { ...prev, status: data.status } : null);
      }
    };

    socket.on('session:network', onNetwork);
    socket.on('session:screenshot', onScreenshot);
    socket.on('session:download', onDownload);
    socket.on('session:threat', onThreat);
    socket.on('session:console', onConsole);
    socket.on('session:metrics', onMetrics);
    socket.on('session:status', onStatus);

    return () => {
      socket.emit('leave', { sessionId: activeSession.id });
      socket.off('session:network', onNetwork);
      socket.off('session:screenshot', onScreenshot);
      socket.off('session:download', onDownload);
      socket.off('session:threat', onThreat);
      socket.off('session:console', onConsole);
      socket.off('session:metrics', onMetrics);
      socket.off('session:status', onStatus);
    };
  }, [socket, activeSession?.id, activeSession?.status]);

  const createSession = useCallback(async (url: string) => {
    const res = await api.post('/sessions', { url });
    const session = res.data;
    setActiveSession(session);
    setSessions(prev => [session, ...prev]);
    setNetworkRequests([]);
    setScreenshots([]);
    setDownloads([]);
    setThreats([]);
    setConsoleMessages([]);
    setRiskScore(0);
    setMetrics({ requestCount: 0, bytesTotal: 0 });
    setAnalysis(null);
    return session;
  }, []);

  const destroySession = useCallback(async (id: string) => {
    await api.delete(`/sessions/${id}`);
    setSessions(prev => prev.map(s => s.id === id ? { ...s, status: 'stopped' } : s));
    setActiveSession(prev => prev?.id === id ? { ...prev, status: 'stopped' } : prev);
  }, []);

  const loadHistoricalSession = useCallback(async (session: SessionWithCounts) => {
    setActiveSession(session);
    setAnalysis(null);

    try {
      const [screenshotRes, downloadRes, threatRes, consoleRes, networkRes] = await Promise.all([
        api.get(`/sessions/${session.id}/screenshots`),
        api.get(`/sessions/${session.id}/downloads`),
        api.get(`/sessions/${session.id}/threats`),
        api.get(`/sessions/${session.id}/events?type=console`),
        api.get(`/sessions/${session.id}/network-requests`),
      ]);

      setScreenshots(screenshotRes.data);
      setDownloads(downloadRes.data);
      setThreats(threatRes.data.signals || []);
      setRiskScore(threatRes.data.score || session.riskScore);

      const consoleMsgs = consoleRes.data.map((e: any) => {
        try {
          return JSON.parse(e.data);
        } catch {
          return { type: 'log', message: e.data, timestamp: e.timestamp };
        }
      });
      setConsoleMessages(consoleMsgs);

      setNetworkRequests(networkRes.data.map((r: any) => ({
        requestId: r.requestId,
        method: r.method,
        url: r.url,
        status: r.status,
        mimeType: r.mimeType,
        responseSize: r.responseSize,
        requestBody: r.requestBody || undefined,
        timestamp: r.timestamp,
      })));

      setMetrics({ requestCount: networkRes.data.length, bytesTotal: 0 });

      // Load cached analysis in background (non-blocking)
      api.get(`/sessions/${session.id}/analysis`)
        .then(res => { if (res.data && !res.data.error) setAnalysis(res.data); })
        .catch(() => {}); // Ignore — analysis might not exist or Claude not configured
    } catch (err) {
      console.error('Failed to load historical session data:', err);
    }
  }, []);

  const clearSession = useCallback(() => {
    setActiveSession(null);
    setNetworkRequests([]);
    setScreenshots([]);
    setDownloads([]);
    setThreats([]);
    setConsoleMessages([]);
    setRiskScore(0);
    setMetrics({ requestCount: 0, bytesTotal: 0 });
    setAnalysis(null);
  }, []);

  const loadAnalysis = useCallback(async (sessionId: string, refresh = false) => {
    const url = `/sessions/${sessionId}/analysis${refresh ? '?refresh=true' : ''}`;
    const res = await api.get(url);
    if (res.data && !res.data.error) {
      setAnalysis(res.data);
    } else {
      throw new Error(res.data?.error || 'Analysis failed');
    }
  }, []);

  return {
    sessions,
    activeSession,
    setActiveSession,
    createSession,
    destroySession,
    loadHistoricalSession,
    clearSession,
    networkRequests,
    screenshots,
    downloads,
    threats,
    consoleMessages,
    riskScore,
    metrics,
    analysis,
    loadAnalysis,
  };
}
