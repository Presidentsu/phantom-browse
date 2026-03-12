import type { Server as SocketIOServer, Socket } from 'socket.io';
import { logger } from '../logger';
import type { MetricsCollector } from '../services/metricsCollector';

export function setupSocketHandlers(
  io: SocketIOServer,
  getCollector: (sessionId: string) => MetricsCollector | undefined,
) {
  io.on('connection', (socket: Socket) => {
    logger.info({ socketId: socket.id }, 'Client connected');

    socket.on('join', ({ sessionId }: { sessionId: string }) => {
      socket.join(`session:${sessionId}`);
      logger.info({ socketId: socket.id, sessionId }, 'Client joined session room');
    });

    socket.on('leave', ({ sessionId }: { sessionId: string }) => {
      socket.leave(`session:${sessionId}`);
      logger.info({ socketId: socket.id, sessionId }, 'Client left session room');
    });

    socket.on('analyst:click', ({ sessionId, x, y, button }: { sessionId: string; x: number; y: number; button?: number }) => {
      const collector = getCollector(sessionId);
      if (collector) {
        collector.onAnalystClick(x, y);
      }
    });

    socket.on('disconnect', () => {
      logger.info({ socketId: socket.id }, 'Client disconnected');
    });
  });
}
