import { Router } from 'express';
import type { SandboxManager } from '../services/sandboxManager';

export function createHealthRouter(sandboxManager: SandboxManager): Router {
  const router = Router();

  router.get('/health', (_req, res) => {
    res.json({
      status: 'ok',
      activeSessions: sandboxManager.listSessions().length,
      uptime: process.uptime(),
    });
  });

  return router;
}
