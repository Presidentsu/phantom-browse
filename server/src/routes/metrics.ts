import { Router } from 'express';
import path from 'path';
import fs from 'fs';
import { config } from '../config';
import { getScreenshots, getDownloads, getEvents, getThreatSignals, getNetworkRequests, getSession as getSessionFromDb, getAIAnalysis, insertAIAnalysis } from '../db/queries';
import type { MetricsCollector } from '../services/metricsCollector';
import type { ClaudeClient } from '../services/claudeClient';
import { logger } from '../logger';

export function createMetricsRouter(
  getCollector: (sessionId: string) => MetricsCollector | undefined,
  claudeClient: ClaudeClient,
): Router {
  const router = Router();

  // Get HAR for session
  router.get('/sessions/:id/har', (req, res) => {
    const collector = getCollector(req.params.id);
    if (!collector) {
      // Try loading from disk
      const harPath = path.join(config.dataDir, 'sessions', req.params.id, 'har.json');
      if (fs.existsSync(harPath)) {
        res.sendFile(harPath);
        return;
      }
      res.status(404).json({ error: 'No HAR data available' });
      return;
    }
    res.json(collector.getHar());
  });

  // List screenshots
  router.get('/sessions/:id/screenshots', (req, res) => {
    const screenshots = getScreenshots(req.params.id);
    res.json(screenshots);
  });

  // Serve screenshot image
  router.get('/sessions/:id/screenshots/:filename', (req, res) => {
    const baseDir = path.resolve(path.join(config.dataDir, 'sessions', req.params.id, 'screenshots'));
    const filePath = path.resolve(path.join(baseDir, req.params.filename));
    if (!filePath.startsWith(baseDir)) {
      res.status(400).json({ error: 'Invalid filename' });
      return;
    }
    if (!fs.existsSync(filePath)) {
      res.status(404).json({ error: 'Screenshot not found' });
      return;
    }
    res.sendFile(filePath);
  });

  // List downloads
  router.get('/sessions/:id/downloads', (req, res) => {
    const downloads = getDownloads(req.params.id);
    res.json(downloads);
  });

  // Serve download file
  router.get('/sessions/:id/downloads/:filename', (req, res) => {
    const baseDir = path.resolve(path.join(config.dataDir, 'sessions', req.params.id, 'downloads'));
    const filePath = path.resolve(path.join(baseDir, req.params.filename));
    if (!filePath.startsWith(baseDir)) {
      res.status(400).json({ error: 'Invalid filename' });
      return;
    }
    if (!fs.existsSync(filePath)) {
      res.status(404).json({ error: 'Download not found' });
      return;
    }
    res.download(filePath);
  });

  // Get threats
  router.get('/sessions/:id/threats', (req, res) => {
    const signals = getThreatSignals(req.params.id);
    const collector = getCollector(req.params.id);
    const session = getSessionFromDb(req.params.id);
    const score = collector ? collector.getRiskScore() : (session?.riskScore || 0);
    res.json({ score, signals });
  });

  // Get events
  router.get('/sessions/:id/events', (req, res) => {
    const eventType = req.query.type as string | undefined;
    const events = getEvents(req.params.id, eventType);
    res.json(events);
  });

  // Get network requests
  router.get('/sessions/:id/network-requests', (req, res) => {
    const requests = getNetworkRequests(req.params.id);
    res.json(requests);
  });

  // Full session report (all data aggregated)
  router.get('/sessions/:id/report', (req, res) => {
    const sessionId = req.params.id;
    const session = getSessionFromDb(sessionId);
    if (!session) {
      res.status(404).json({ error: 'Session not found' });
      return;
    }

    const collector = getCollector(sessionId);
    const networkRequests = getNetworkRequests(sessionId);
    const downloads = getDownloads(sessionId);
    const threatSignals = getThreatSignals(sessionId);
    const screenshots = getScreenshots(sessionId);
    const allEvents = getEvents(sessionId);
    const consoleEvents = getEvents(sessionId, 'console');

    const riskScore = collector ? collector.getRiskScore() : session.riskScore;

    const consoleMessages = consoleEvents.map(e => {
      try { return { ...JSON.parse(e.data), id: e.id }; } catch { return e; }
    });

    res.json({
      session: { ...session, riskScore },
      summary: {
        networkRequestCount: networkRequests.length,
        downloadCount: downloads.length,
        threatCount: threatSignals.length,
        screenshotCount: screenshots.length,
        consoleMessageCount: consoleMessages.length,
        eventCount: allEvents.filter(e => e.eventType !== 'console').length,
      },
      networkRequests,
      downloads,
      threatSignals,
      screenshots,
      consoleMessages,
      events: allEvents.filter(e => e.eventType !== 'console'),
    });
  });

  // AI Analysis
  router.get('/sessions/:id/analysis', async (req, res) => {
    const sessionId = req.params.id;
    const refresh = req.query.refresh === 'true';

    // Check if Claude is configured
    if (!claudeClient.isConfigured()) {
      res.status(503).json({ error: 'Claude API key not configured', configured: false });
      return;
    }

    // Check for cached analysis (unless refresh requested)
    if (!refresh) {
      const cached = getAIAnalysis(sessionId);
      if (cached) {
        res.json(cached);
        return;
      }
    }

    // Verify session exists
    const session = getSessionFromDb(sessionId);
    if (!session) {
      res.status(404).json({ error: 'Session not found' });
      return;
    }

    // Gather session data for analysis
    const networkRequests = getNetworkRequests(sessionId);
    const downloads = getDownloads(sessionId);
    const threatSignals = getThreatSignals(sessionId);
    const consoleEvents = getEvents(sessionId, 'console');
    const pageEvents = getEvents(sessionId).filter(e => e.eventType !== 'console' && e.eventType !== 'ai_analysis');

    const consoleMessages = consoleEvents.map(e => {
      try { return JSON.parse(e.data); } catch { return { type: 'log', message: e.data }; }
    });

    const collector = getCollector(sessionId);
    const riskScore = collector ? collector.getRiskScore() : session.riskScore;

    try {
      const analysis = await claudeClient.analyzeSession({
        sessionId,
        url: session.url,
        riskScore,
        networkRequests,
        downloads,
        threatSignals,
        consoleMessages,
        events: pageEvents,
      });

      if (!analysis) {
        res.status(500).json({ error: 'Analysis returned empty result' });
        return;
      }

      // Cache the analysis
      insertAIAnalysis(sessionId, analysis);

      res.json(analysis);
    } catch (err: any) {
      logger.error({ err: err.message, sessionId }, 'AI analysis request failed');
      res.status(500).json({ error: 'Analysis failed' });
    }
  });

  // Freeform AI Chat (works with or without session context)
  router.post('/chat', async (req, res) => {
    if (!claudeClient.isConfigured()) {
      res.status(503).json({ error: 'Claude API key not configured', configured: false });
      return;
    }

    const { messages, sessionId } = req.body;

    if (!messages || !Array.isArray(messages) || messages.length === 0) {
      res.status(400).json({ error: 'messages array is required' });
      return;
    }

    // Validate message format
    for (const msg of messages) {
      if (!msg.role || !msg.content || !['user', 'assistant'].includes(msg.role)) {
        res.status(400).json({ error: 'Each message must have role (user|assistant) and content' });
        return;
      }
    }

    // Optionally attach session context if sessionId provided
    let sessionContext: any = undefined;
    if (sessionId) {
      const session = getSessionFromDb(sessionId);
      if (session) {
        const networkRequests = getNetworkRequests(sessionId);
        const downloads = getDownloads(sessionId);
        const threatSignals = getThreatSignals(sessionId);
        const consoleEvents = getEvents(sessionId, 'console');
        const pageEvents = getEvents(sessionId).filter(e => e.eventType !== 'console' && e.eventType !== 'ai_analysis');

        const consoleMessages = consoleEvents.map(e => {
          try { return JSON.parse(e.data); } catch { return { type: 'log', message: e.data }; }
        });

        const collector = getCollector(sessionId);
        const riskScore = collector ? collector.getRiskScore() : session.riskScore;

        sessionContext = {
          url: session.url,
          riskScore,
          networkRequests,
          downloads,
          threatSignals,
          consoleMessages,
          events: pageEvents,
        };
      }
    }

    try {
      const reply = await claudeClient.chat(messages, sessionContext);
      res.json({ reply });
    } catch (err: any) {
      logger.error({ err: err.message }, 'AI chat request failed');
      res.status(500).json({ error: 'Chat request failed' });
    }
  });

  // Trigger manual screenshot
  router.post('/sessions/:id/screenshot', async (req, res) => {
    const collector = getCollector(req.params.id);
    if (!collector) {
      res.status(404).json({ error: 'Session not active' });
      return;
    }
    try {
      const filename = await collector.captureScreenshot('manual');
      res.json({ filename });
    } catch (err: any) {
      logger.error({ err }, 'Failed to capture screenshot');
      res.status(500).json({ error: err.message });
    }
  });

  return router;
}
