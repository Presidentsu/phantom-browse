import { Request, Response, NextFunction } from 'express';
import { config } from '../config';

export function authMiddleware(req: Request, res: Response, next: NextFunction) {
  // Skip auth for health check
  if (req.path === '/api/health') {
    next();
    return;
  }

  // Skip auth for screenshot/download file serving (browser img/a tags can't send headers)
  const fileServePattern = /^\/api\/sessions\/[^/]+\/(screenshots|downloads)\/[^/]+$/;
  if (fileServePattern.test(req.path) && req.method === 'GET') {
    next();
    return;
  }

  // Skip auth for static files and non-API routes
  if (!req.path.startsWith('/api/')) {
    next();
    return;
  }

  if (!config.apiKey) {
    res.status(500).json({ error: 'Server API key not configured' });
    return;
  }

  const apiKey = req.headers['x-api-key'] as string;
  if (!apiKey || apiKey !== config.apiKey) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }

  next();
}
