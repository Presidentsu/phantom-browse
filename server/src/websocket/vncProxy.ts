import { Server as HTTPServer } from 'http';
import { WebSocketServer, WebSocket } from 'ws';
import net from 'net';
import { logger } from '../logger';
import type { SandboxSession } from '../types';

export function setupVncProxy(
  server: HTTPServer,
  getSession: (id: string) => SandboxSession | undefined
) {
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (req, socket, head) => {
    // Only handle VNC WebSocket paths
    const match = req.url?.match(/\/api\/sessions\/([^/]+)\/vnc/);
    if (!match) return; // Let Socket.IO or others handle it

    const sessionId = match[1];
    const session = getSession(sessionId);

    if (!session || session.status !== 'running') {
      logger.warn({ sessionId }, 'VNC upgrade rejected: session not running');
      socket.destroy();
      return;
    }

    wss.handleUpgrade(req, socket, head, (ws) => {
      logger.info({ sessionId, vncPort: session.vncPort }, 'VNC WebSocket connected');

      const vncSocket = net.connect(session.vncPort, '127.0.0.1', () => {
        // Bidirectional pipe
        ws.on('message', (data: Buffer) => {
          if (vncSocket.writable) {
            vncSocket.write(data);
          }
        });

        vncSocket.on('data', (data: Buffer) => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(data);
          }
        });
      });

      ws.on('close', () => {
        logger.info({ sessionId }, 'VNC WebSocket closed');
        vncSocket.destroy();
      });

      ws.on('error', (err) => {
        logger.error({ err, sessionId }, 'VNC WebSocket error');
        vncSocket.destroy();
      });

      vncSocket.on('close', () => {
        if (ws.readyState === WebSocket.OPEN) ws.close();
      });

      vncSocket.on('error', (err) => {
        logger.error({ err, sessionId }, 'VNC TCP socket error');
        if (ws.readyState === WebSocket.OPEN) ws.close();
      });
    });
  });

  logger.info('VNC proxy initialized');
}
