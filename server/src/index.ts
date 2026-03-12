import express from 'express';
import { createServer } from 'http';
import { Server as SocketIOServer } from 'socket.io';
import cors from 'cors';
import path from 'path';
import fs from 'fs';

import { config } from './config';
import { logger } from './logger';
import { initDb } from './db/index';
import { SandboxManager } from './services/sandboxManager';
import { MetricsCollector } from './services/metricsCollector';
import { VTClient } from './services/vtClient';
import { ClaudeClient } from './services/claudeClient';
import { authMiddleware } from './middleware/auth';
import { createHealthRouter } from './routes/health';
import { createSessionsRouter } from './routes/sessions';
import { createMetricsRouter } from './routes/metrics';
import { setupVncProxy } from './websocket/vncProxy';
import { setupSocketHandlers } from './websocket/socketHandlers';

async function main() {
  // Initialize database
  initDb();

  // Ensure data directories exist
  fs.mkdirSync(path.join(config.dataDir, 'sessions'), { recursive: true });

  // Initialize services
  const sandboxManager = new SandboxManager();
  await sandboxManager.initialize();

  const vtClient = new VTClient();
  const claudeClient = new ClaudeClient();

  // Track active metrics collectors
  const collectors = new Map<string, MetricsCollector>();

  function getCollector(sessionId: string): MetricsCollector | undefined {
    return collectors.get(sessionId);
  }

  async function startCollector(sessionId: string, cdpPort: number): Promise<void> {
    const session = sandboxManager.getSession(sessionId);
    if (!session) throw new Error('Session not found');

    const collector = new MetricsCollector(
      sessionId, cdpPort, session.containerId, session.url, io, vtClient
    );

    await collector.connect();
    collectors.set(sessionId, collector);
  }

  // Create Express app
  const app = express();
  const server = createServer(app);

  // Middleware
  app.use(cors());
  app.use(express.json({ limit: '10mb' }));
  app.use(authMiddleware);

  // Set up VNC proxy BEFORE Socket.IO (important for upgrade handling)
  setupVncProxy(server, (id) => sandboxManager.getSession(id));

  // Socket.IO
  const io = new SocketIOServer(server, {
    cors: { origin: '*', methods: ['GET', 'POST'] },
    path: '/socket.io',
  });

  // Socket.IO handlers
  setupSocketHandlers(io, getCollector);

  // API routes
  app.use('/api', createHealthRouter(sandboxManager));
  app.use('/api', createSessionsRouter(sandboxManager, getCollector, startCollector, io));
  app.use('/api', createMetricsRouter(getCollector, claudeClient));

  // Serve frontend in production
  const clientDist = path.join(__dirname, '../../client/dist');
  if (fs.existsSync(clientDist)) {
    app.use(express.static(clientDist));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(clientDist, 'index.html'));
    });
  }

  // Session data cleanup (every hour, delete artifacts older than 24h)
  setInterval(() => {
    const sessionsDir = path.join(config.dataDir, 'sessions');
    if (!fs.existsSync(sessionsDir)) return;

    const cutoff = Date.now() - 24 * 60 * 60 * 1000;
    try {
      for (const dir of fs.readdirSync(sessionsDir)) {
        const dirPath = path.join(sessionsDir, dir);
        const stat = fs.statSync(dirPath);
        if (stat.isDirectory() && stat.mtimeMs < cutoff) {
          // Only delete if session is not active
          if (!collectors.has(dir)) {
            fs.rmSync(dirPath, { recursive: true, force: true });
            logger.info({ sessionId: dir }, 'Cleaned up old session data');
          }
        }
      }
    } catch (err) {
      logger.error({ err }, 'Session cleanup error');
    }
  }, 60 * 60 * 1000);

  // Start server
  server.listen(config.port, () => {
    logger.info({ port: config.port }, 'Phantom Browse server started');
  });

  // Graceful shutdown
  async function shutdown() {
    logger.info('Shutting down...');
    for (const [id, collector] of collectors) {
      await collector.disconnect().catch(() => {});
    }
    await sandboxManager.shutdown();
    server.close();
    process.exit(0);
  }

  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

main().catch(err => {
  logger.error({ err }, 'Failed to start server');
  process.exit(1);
});
