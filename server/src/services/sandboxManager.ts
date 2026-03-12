import Docker from 'dockerode';
import { v4 as uuidv4 } from 'uuid';
import axios from 'axios';
import { config } from '../config';
import { logger } from '../logger';
import { insertSession, updateSessionStatus, getSession, listActiveSessions } from '../db/queries';
import { getDb } from '../db';
import type { SandboxSession, SessionConfig } from '../types';

export class SandboxManager {
  private docker: Docker;
  private sessions: Map<string, SandboxSession> = new Map();
  private allocatedVncPorts: Set<number> = new Set();
  private allocatedCdpPorts: Set<number> = new Set();
  private cleanupTimer: NodeJS.Timeout | null = null;

  constructor() {
    this.docker = new Docker({ socketPath: '/var/run/docker.sock' });
  }

  async initialize(): Promise<void> {
    // Clean up orphaned containers from previous runs
    try {
      const containers = await this.docker.listContainers({
        all: true,
        filters: { label: ['url-sandbox=true'] },
      });
      for (const c of containers) {
        logger.info({ containerId: c.Id.slice(0, 12) }, 'Removing orphaned sandbox container');
        const container = this.docker.getContainer(c.Id);
        try {
          await container.stop({ t: 5 });
        } catch { /* already stopped */ }
        try {
          await container.remove({ force: true });
        } catch { /* already removed */ }
      }
    } catch (err) {
      logger.error({ err }, 'Failed to clean up orphaned containers');
    }

    // Mark any stale 'running'/'starting' sessions in DB as stopped
    try {
      const db = getDb();
      db.prepare("UPDATE sessions SET status = 'stopped', stopped_at = datetime('now') WHERE status IN ('starting', 'running')").run();
    } catch (err) {
      logger.error({ err }, 'Failed to mark stale sessions as stopped');
    }

    // Ensure sandbox-net network exists
    try {
      await this.docker.getNetwork('sandbox-net').inspect();
    } catch {
      await this.docker.createNetwork({
        Name: 'sandbox-net',
        Driver: 'bridge',
      });
      logger.info('Created sandbox-net Docker network');
    }

    // Start periodic cleanup timer (every 30 seconds)
    this.cleanupTimer = setInterval(() => this.cleanupExpiredSessions(), 30000);

    logger.info('SandboxManager initialized');
  }

  private allocatePort(start: number, allocated: Set<number>): number {
    for (let port = start; port < start + config.sandbox.maxSessions; port++) {
      if (!allocated.has(port)) {
        allocated.add(port);
        return port;
      }
    }
    throw new Error('No available ports');
  }

  private freePort(port: number, allocated: Set<number>) {
    allocated.delete(port);
  }

  async createSession(url: string, sessionConfig?: Partial<SessionConfig>): Promise<SandboxSession> {
    // Check max sessions
    const activeSessions = Array.from(this.sessions.values()).filter(
      s => s.status === 'starting' || s.status === 'running'
    );
    if (activeSessions.length >= config.sandbox.maxSessions) {
      throw new Error(`Maximum sessions (${config.sandbox.maxSessions}) reached`);
    }

    const sessionId = uuidv4();
    const vncPort = this.allocatePort(config.sandbox.vncPortStart, this.allocatedVncPorts);
    const cdpPort = this.allocatePort(config.sandbox.cdpPortStart, this.allocatedCdpPorts);
    const timeout = sessionConfig?.timeout || config.sandbox.defaultTimeout;

    const now = new Date();
    const expiresAt = new Date(now.getTime() + timeout * 1000);

    const session: SandboxSession = {
      id: sessionId,
      url,
      containerId: '',
      vncPort,
      cdpPort,
      status: 'starting',
      riskScore: 0,
      createdAt: now.toISOString(),
      expiresAt: expiresAt.toISOString(),
    };

    try {
      // Parse memory limit to bytes
      const memLimitStr = config.sandbox.memLimit;
      let memBytes = 2 * 1024 * 1024 * 1024; // 2GB default
      if (memLimitStr.endsWith('g')) {
        memBytes = parseFloat(memLimitStr) * 1024 * 1024 * 1024;
      } else if (memLimitStr.endsWith('m')) {
        memBytes = parseFloat(memLimitStr) * 1024 * 1024;
      }

      const container = await this.docker.createContainer({
        Image: config.sandbox.image,
        name: `sandbox-session-${sessionId.slice(0, 8)}`,
        Env: [`TARGET_URL=${url}`, `DISPLAY=:99`],
        Labels: {
          'url-sandbox': 'true',
          'session-id': sessionId,
        },
        ExposedPorts: {
          '5900/tcp': {},
          '9223/tcp': {},
        },
        HostConfig: {
          PortBindings: {
            '5900/tcp': [{ HostPort: String(vncPort) }],
            '9223/tcp': [{ HostPort: String(cdpPort) }],
          },
          CpuPeriod: 100000,
          CpuQuota: Math.floor(config.sandbox.cpuLimit * 100000),
          Memory: memBytes,
          PidsLimit: 256,
          ShmSize: 1024 * 1024 * 1024, // 1GB shared memory
          NetworkMode: 'sandbox-net',
        },
      });

      session.containerId = container.id;
      await container.start();

      // Wait for CDP to be ready (poll /json/version)
      let cdpReady = false;
      for (let i = 0; i < 15; i++) {
        try {
          await axios.get(`http://127.0.0.1:${cdpPort}/json/version`, { timeout: 2000 });
          cdpReady = true;
          break;
        } catch {
          await new Promise(r => setTimeout(r, 2000));
        }
      }

      if (!cdpReady) {
        logger.error({ sessionId }, 'CDP did not become ready in time');
        await container.stop({ t: 5 }).catch(() => {});
        await container.remove({ force: true }).catch(() => {});
        this.freePort(vncPort, this.allocatedVncPorts);
        this.freePort(cdpPort, this.allocatedCdpPorts);
        throw new Error('Container started but CDP never became ready');
      }

      session.status = 'running';
      this.sessions.set(sessionId, session);
      insertSession(session);

      logger.info({ sessionId, url, vncPort, cdpPort }, 'Session created');
      return session;
    } catch (err) {
      this.freePort(vncPort, this.allocatedVncPorts);
      this.freePort(cdpPort, this.allocatedCdpPorts);
      throw err;
    }
  }

  async destroySession(sessionId: string): Promise<void> {
    const session = this.sessions.get(sessionId);
    if (!session) {
      throw new Error(`Session ${sessionId} not found`);
    }

    session.status = 'stopping';

    try {
      const container = this.docker.getContainer(session.containerId);
      try {
        await container.stop({ t: 5 });
      } catch { /* already stopped */ }
      try {
        await container.remove({ force: true });
      } catch { /* already removed */ }
    } catch (err) {
      logger.error({ err, sessionId }, 'Error destroying container');
    }

    this.freePort(session.vncPort, this.allocatedVncPorts);
    this.freePort(session.cdpPort, this.allocatedCdpPorts);

    session.status = 'stopped';
    session.stoppedAt = new Date().toISOString();
    updateSessionStatus(sessionId, 'stopped', session.stoppedAt);
    this.sessions.delete(sessionId);

    logger.info({ sessionId }, 'Session destroyed');
  }

  getSession(sessionId: string): SandboxSession | undefined {
    return this.sessions.get(sessionId);
  }

  listSessions(): SandboxSession[] {
    return Array.from(this.sessions.values());
  }

  private async cleanupExpiredSessions() {
    const now = Date.now();
    for (const [id, session] of this.sessions) {
      if (session.status === 'running' && new Date(session.expiresAt).getTime() < now) {
        logger.info({ sessionId: id }, 'Session expired, destroying');
        await this.destroySession(id).catch(err =>
          logger.error({ err, sessionId: id }, 'Failed to destroy expired session')
        );
      }
    }
  }

  async shutdown() {
    if (this.cleanupTimer) clearInterval(this.cleanupTimer);
    const sessions = Array.from(this.sessions.keys());
    for (const id of sessions) {
      await this.destroySession(id).catch(() => {});
    }
  }
}
