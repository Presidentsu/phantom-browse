import { Router } from 'express';
import type { SandboxManager } from '../services/sandboxManager';
import type { MetricsCollector } from '../services/metricsCollector';
import type { Server as SocketIOServer } from 'socket.io';
import { listAllSessions, getSession as getSessionFromDb, getSessionSummaryCounts } from '../db/queries';
import { logger } from '../logger';

export function createSessionsRouter(
  sandboxManager: SandboxManager,
  getCollector: (sessionId: string) => MetricsCollector | undefined,
  startCollector: (sessionId: string, cdpPort: number) => Promise<void>,
  io: SocketIOServer,
): Router {
  const router = Router();

  // Create a new session
  router.post('/sessions', async (req, res) => {
    try {
      const { url, timeout, viewport } = req.body;

      if (!url || typeof url !== 'string') {
        res.status(400).json({ error: 'URL is required' });
        return;
      }

      // URL validation
      let parsedUrl: URL;
      try {
        parsedUrl = new URL(url);
      } catch {
        res.status(400).json({ error: 'Invalid URL format' });
        return;
      }

      // Only allow http/https schemes
      if (!['http:', 'https:'].includes(parsedUrl.protocol)) {
        res.status(400).json({ error: 'Only http and https URLs are allowed' });
        return;
      }

      const session = await sandboxManager.createSession(url, { timeout, viewport });

      // Start metrics collection (non-blocking)
      startCollector(session.id, session.cdpPort).catch(err =>
        logger.error({ err, sessionId: session.id }, 'Failed to start metrics collector')
      );

      // Notify connected clients
      io.emit('session:status', { sessionId: session.id, status: session.status, message: 'Session created' });

      res.status(201).json(session);
    } catch (err: any) {
      logger.error({ err }, 'Failed to create session');
      res.status(500).json({ error: err.message || 'Failed to create session' });
    }
  });

  // List sessions (with summary counts)
  router.get('/sessions', (_req, res) => {
    try {
      const active = sandboxManager.listSessions();
      const all = listAllSessions();
      const merged = all.map(dbSession => {
        const live = active.find(a => a.id === dbSession.id);
        const session = live || dbSession;
        const counts = getSessionSummaryCounts(session.id);
        return { ...session, ...counts };
      });
      res.json(merged);
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // Get single session (live or historical)
  router.get('/sessions/:id', (req, res) => {
    const session = sandboxManager.getSession(req.params.id) || getSessionFromDb(req.params.id);
    if (!session) {
      res.status(404).json({ error: 'Session not found' });
      return;
    }
    res.json(session);
  });

  // Destroy session
  router.delete('/sessions/:id', async (req, res) => {
    try {
      const sessionId = req.params.id;
      const collector = getCollector(sessionId);
      if (collector) {
        await collector.disconnect();
      }
      await sandboxManager.destroySession(sessionId);
      io.emit('session:status', { sessionId, status: 'stopped', message: 'Session destroyed' });
      res.json({ success: true });
    } catch (err: any) {
      logger.error({ err }, 'Failed to destroy session');
      res.status(500).json({ error: err.message });
    }
  });

  return router;
}
