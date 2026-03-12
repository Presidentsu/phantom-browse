# Technical Document — URL Sandbox (Remote Browser Isolation)

This document is intended for developers who want to understand, modify, or replicate this system. It describes the technology choices, project structure, data models, and key design decisions without prescribing the exact implementation.

---

## 1. System Concept

The system isolates suspicious URL browsing inside ephemeral Docker containers. A backend server orchestrates container lifecycle, captures telemetry via the Chrome DevTools Protocol (CDP), evaluates threats, and streams data to a web frontend in real time. All session data is persisted for historical review and API-based retrieval.

---

## 2. Technology Stack

### 2.1 Server

| Layer | Technology | Why |
|---|---|---|
| Runtime | Node.js 20+ | Async I/O, good Docker/WebSocket library ecosystem |
| Language | TypeScript 5.3 | Type safety across the codebase |
| HTTP Framework | Express 4.x | Simple, well-known, middleware-based |
| Real-time | Socket.IO 4.x | Reliable WebSocket abstraction with room-based broadcasting |
| Database | SQLite via `better-sqlite3` | Zero-config, single-file, synchronous API, sufficient for single-server use |
| Container Mgmt | `dockerode` | Programmatic Docker API — no shell-exec, no docker-compose dependency |
| Browser Protocol | `chrome-remote-interface` | Typed CDP client for controlling Chromium |
| VNC Proxy | `ws` (raw WebSocket) | Lightweight TCP-to-WebSocket bridge for noVNC |
| Threat Intel | VirusTotal API v3 via `axios` + `form-data` | File hash lookup, URL reputation, file upload |
| Logging | `pino` + `pino-pretty` | Structured JSON logs in production, colorized in dev |

### 2.2 Client

| Layer | Technology | Why |
|---|---|---|
| Framework | React 18 | Component model, hooks, wide ecosystem |
| Language | TypeScript 5.3 | Shared types with server concepts |
| Bundler | Vite 5 | Fast HMR, ESM-native, simple config |
| Styling | Tailwind CSS 3.4 | Utility-first, no custom CSS files needed |
| VNC Viewer | `@novnc/novnc` | Browser-native VNC client via WebSocket |
| HTTP Client | `axios` | Interceptors, default headers for API key |
| Icons | `lucide-react` | Lightweight, tree-shakeable icon set |
| Charts | `recharts` | React-native charting (available but minimally used currently) |

### 2.3 Sandbox Container

| Component | Technology | Purpose |
|---|---|---|
| Base Image | `debian:bookworm-slim` | Minimal Debian with real Chromium (not snap) |
| Virtual Display | Xvfb | Headless X11 framebuffer at 1280x900 |
| Window Manager | Fluxbox | Minimal WM so Chromium can render properly |
| Browser | Chromium | With `--remote-debugging-port` for CDP |
| VNC Server | x11vnc | Exposes the virtual display over VNC |
| Port Relay | socat | Bridges CDP from localhost-only to Docker-mappable port |

---

## 3. Project Structure

```
rbi2/
├── docker/
│   ├── Dockerfile.browser          # Sandbox container image
│   └── entrypoint.sh               # Container boot script
├── server/
│   ├── package.json
│   ├── tsconfig.json
│   └── src/
│       ├── index.ts                 # Entry point, boot sequence
│       ├── config.ts                # Environment config with defaults
│       ├── logger.ts                # Pino logger setup
│       ├── types/
│       │   ├── index.ts             # All TypeScript interfaces
│       │   └── chrome-remote-interface.d.ts
│       ├── middleware/
│       │   └── auth.ts              # API key auth
│       ├── db/
│       │   ├── index.ts             # DB init + table schemas
│       │   └── queries.ts           # All query functions
│       ├── routes/
│       │   ├── health.ts            # Health check
│       │   ├── sessions.ts          # Session CRUD
│       │   └── metrics.ts           # Data retrieval + report
│       ├── websocket/
│       │   ├── vncProxy.ts          # VNC WebSocket-to-TCP proxy
│       │   └── socketHandlers.ts    # Socket.IO event handlers
│       └── services/
│           ├── sandboxManager.ts    # Docker container lifecycle
│           ├── metricsCollector.ts  # CDP telemetry orchestrator
│           ├── threatEngine.ts      # Threat detection + scoring
│           ├── downloadInterceptor.ts # File extraction + hashing
│           ├── harBuilder.ts        # HAR 1.2 builder
│           ├── screenshotService.ts # Screenshot capture
│           └── vtClient.ts          # VirusTotal API client
├── client/
│   ├── package.json
│   ├── vite.config.ts
│   ├── tsconfig.json
│   ├── tailwind.config.js
│   ├── postcss.config.js
│   ├── index.html
│   └── src/
│       ├── main.tsx                 # React mount
│       ├── App.tsx                  # Root component + layout
│       ├── services/
│       │   └── api.ts               # Axios instance + API key mgmt
│       ├── hooks/
│       │   ├── useSocket.ts         # Socket.IO connection
│       │   └── useSession.ts        # Session state + data management
│       └── components/
│           ├── LoginPage.tsx
│           ├── SessionControl.tsx
│           ├── BrowserView.tsx
│           ├── MetricsPanel.tsx
│           ├── NetworkTab.tsx
│           ├── ScreenshotsTab.tsx
│           ├── DownloadsTab.tsx
│           ├── ThreatsTab.tsx
│           ├── ConsoleTab.tsx
│           ├── SessionHistory.tsx
│           ├── ThreatAlertBar.tsx
│           └── RiskScoreBadge.tsx
└── .env                             # Environment variables
```

---

## 4. Data Models

### 4.1 Session

```typescript
interface SandboxSession {
  id: string;              // UUID v4
  url: string;             // Target URL being analyzed
  containerId: string;     // Docker container ID
  vncPort: number;         // Allocated VNC port (5901+)
  cdpPort: number;         // Allocated CDP port (9223+)
  status: 'starting' | 'running' | 'stopping' | 'stopped' | 'error';
  riskScore: number;       // 0-100, calculated by ThreatEngine
  createdAt: string;       // ISO 8601 timestamp
  expiresAt: string;       // ISO 8601, session auto-destroyed after this
  stoppedAt?: string;      // ISO 8601, when session was stopped
}
```

### 4.2 Network Request

```typescript
interface NetworkRequest {
  id?: number;
  sessionId: string;
  requestId: string;       // CDP request ID
  method: string;          // HTTP method
  url: string;
  status: number;          // HTTP status code
  mimeType: string;
  responseSize: number;    // Bytes
  durationMs: number;
  isRedirect: boolean;
  redirectUrl?: string;
  timestamp: string;
}
```

### 4.3 Download

```typescript
interface DownloadEvent {
  id: string;              // UUID v4
  sessionId: string;
  filename: string;
  sourceUrl: string;
  mimeType: string;
  sizeBytes: number;
  sha256: string;
  md5: string;
  sha1: string;
  vtVerdict: 'pending' | 'clean' | 'malicious' | 'suspicious' | 'unknown';
  vtDetections: number;
  vtTotal: number;
  vtLink: string;          // VirusTotal analysis URL
  triggeredBy: 'user_click' | 'automatic' | 'redirect';
  timestamp: string;
}
```

### 4.4 Threat Signal

```typescript
interface ThreatSignal {
  id?: number;
  sessionId: string;
  signalType: string;      // e.g. DRIVE_BY_DOWNLOAD, VT_MALICIOUS
  severity: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';
  description: string;
  rawData?: string;        // JSON-encoded additional context
  timestamp: string;
}
```

### 4.5 Screenshot

```typescript
interface ScreenshotRecord {
  id?: number;
  sessionId: string;
  filename: string;        // e.g. click_1706123456789_640_450.png
  triggerType: 'click' | 'periodic' | 'manual';
  clickX?: number;
  clickY?: number;
  timestamp: string;
}
```

---

## 5. Database Schema

SQLite with WAL mode and foreign keys enabled. The database auto-creates on first run.

### Tables

| Table | Key Columns | Purpose |
|---|---|---|
| `sessions` | `id` (PK), `url`, `status`, `risk_score`, `created_at`, `stopped_at` | Session metadata |
| `network_requests` | `id` (auto), `session_id` (FK), `url`, `status`, `mime_type` | HTTP request log |
| `downloads` | `id` (PK), `session_id` (FK), `sha256`, `vt_verdict` | Downloaded files |
| `threat_signals` | `id` (auto), `session_id` (FK), `signal_type`, `severity` | Detected threats |
| `screenshots` | `id` (auto), `session_id` (FK), `filename`, `trigger_type` | Screenshot records |
| `events` | `id` (auto), `session_id` (FK), `event_type`, `data` (JSON) | Generic events (console, navigation, dialogs, popups) |

All columns use `snake_case` in the database. The query layer maps to `camelCase` TypeScript interfaces.

---

## 6. Key Design Decisions

### 6.1 Why Dockerode Instead of Docker Compose?

Programmatic control via `dockerode` allows:
- Dynamic port allocation from a pool
- Per-session resource limits
- Container lifecycle tied to session state
- Automatic cleanup of orphaned containers on server restart

### 6.2 Why SQLite Instead of PostgreSQL?

- Single-server deployment — no external DB process needed
- Synchronous API via `better-sqlite3` simplifies query code
- WAL mode provides good concurrent read performance
- Session data is naturally append-heavy, which SQLite handles well
- If scaling beyond a single server, swap to PostgreSQL — the query layer is isolated in `db/queries.ts`

### 6.3 Why VNC Instead of Headless Screenshots?

VNC provides a live, interactive browser view. Analysts can observe page behavior in real time — hover effects, animations, popups, dialog interactions. This is far more valuable for threat analysis than static screenshots alone.

### 6.4 Why socat for CDP Relay?

Chromium binds `--remote-debugging-port` to `127.0.0.1` inside the container for security. Docker port mapping requires a service bound to `0.0.0.0`. `socat` bridges the gap without modifying Chromium's security posture.

### 6.5 Why Auth Bypass on Screenshot/Download File URLs?

Browser `<img>` tags and file downloads cannot send custom HTTP headers like `X-API-Key`. The auth bypass for these specific file-serving routes allows the frontend to display screenshots and serve downloads. These routes include path traversal protection.

### 6.6 Session Data Persistence Strategy

- **Real-time data** streams via Socket.IO for live sessions
- **All data** is simultaneously persisted to SQLite
- **Historical access** reads from the database via REST API
- **File artifacts** (screenshots, downloads, HAR) stored on disk under `data/sessions/<id>/`

---

## 7. Communication Patterns

### 7.1 REST API

Used for CRUD operations and data retrieval:
- Session create/destroy
- Historical data loading (screenshots, downloads, threats, network requests, events)
- Full session reports
- HAR export
- Manual screenshot trigger

### 7.2 Socket.IO (Real-time)

Room-based broadcasting scoped to `session:<id>`:

| Event | Direction | Data |
|---|---|---|
| `join` / `leave` | Client → Server | Room membership |
| `analyst:click` | Client → Server | Click coordinates for screenshot |
| `session:status` | Server → Client | Session status changes |
| `session:network` | Server → Client | Individual network requests |
| `session:screenshot` | Server → Client | New screenshot metadata |
| `session:download` | Server → Client | Download records (+ VT updates) |
| `session:threat` | Server → Client | New threat signal + updated score |
| `session:console` | Server → Client | Console messages |
| `session:metrics` | Server → Client | Periodic stats (every 2s) |

### 7.3 WebSocket (VNC)

Raw WebSocket at `/api/sessions/:id/vnc` proxied to the container's VNC port. The `ws` library handles the HTTP upgrade and bidirectional TCP relay.

---

## 8. Security Considerations

### 8.1 Container Isolation

- Non-root user inside container
- CPU, memory, and PID limits
- Isolated Docker network (`sandbox-net`)
- Ephemeral — destroyed on stop or timeout
- No volume mounts to host filesystem

### 8.2 Path Traversal Protection

File-serving endpoints (`/screenshots/:filename`, `/downloads/:filename`) use `path.resolve()` + `startsWith()` to prevent directory traversal attacks.

### 8.3 API Authentication

All API endpoints require `X-API-Key` header except health check and file-serving routes. Keys are compared against the server's `API_KEY` environment variable.

### 8.4 Download Handling

Files are extracted from the container, hashed, and evaluated against VirusTotal. Drive-by downloads (no user click) automatically generate CRITICAL threat signals.

---

## 9. Replication Guide

To build a similar system from scratch, you need these core components:

### 9.1 Sandbox Container
- A Docker image with a headless browser (Chromium/Firefox), a virtual display (Xvfb), and a VNC server
- CDP or equivalent debugging protocol exposed for telemetry capture
- Resource limits to prevent abuse

### 9.2 Container Orchestrator
- A service that creates/destroys containers programmatically
- Port pool management for VNC and CDP
- Timeout-based auto-cleanup
- Orphan container recovery on restart

### 9.3 Telemetry Collector
- CDP client that subscribes to Network, Page, Runtime, and Security domains
- Event handlers that both emit to the frontend and persist to a database
- Screenshot capture via `Page.captureScreenshot`
- Download interception via `Browser.download*` events

### 9.4 Threat Engine
- A signal-based scoring system with configurable weights
- Integration with a threat intelligence API (VirusTotal, or alternatives like Hybrid Analysis, Joe Sandbox)
- Drive-by download detection (automatic vs user-initiated)
- Rate-limited API client to respect provider quotas

### 9.5 Frontend
- VNC viewer for live browser streaming (noVNC or similar)
- Real-time data display via WebSocket (Socket.IO or native WebSocket)
- Tabbed interface for different data types (network, screenshots, downloads, threats, console)
- Session history for reviewing past analyses

### 9.6 Alternative Technology Choices

| Component | This Project | Alternatives |
|---|---|---|
| Database | SQLite | PostgreSQL, MongoDB |
| Container Runtime | Docker | Podman, Firecracker |
| Browser | Chromium | Firefox (with Marionette), Playwright-managed browser |
| VNC | x11vnc + noVNC | Chrome's built-in screencast via CDP, Playwright screenshots |
| Threat Intel | VirusTotal | Hybrid Analysis, ANY.RUN, Joe Sandbox |
| Real-time Comms | Socket.IO | Native WebSocket, SSE (Server-Sent Events) |
| Auth | API Key | JWT, OAuth2, session-based |

---

## 10. Configuration Reference

| Variable | Default | Description |
|---|---|---|
| `PORT` | `3001` | Server listen port |
| `API_KEY` | `dev-key-change-me` | API authentication key |
| `DATA_DIR` | `../../data` | Artifact storage directory (use absolute path) |
| `DB_PATH` | `../../data/sandbox.db` | SQLite database file (use absolute path) |
| `SANDBOX_IMAGE` | `url-sandbox-browser` | Docker image name for sandbox containers |
| `SANDBOX_MAX_SESSIONS` | `2` | Maximum concurrent sessions |
| `SANDBOX_DEFAULT_TIMEOUT` | `900` | Session timeout in seconds (15 min) |
| `SANDBOX_CPU_LIMIT` | `1.5` | CPU cores per container |
| `SANDBOX_MEM_LIMIT` | `2g` | Memory limit per container |
| `VT_API_KEY` | (empty) | VirusTotal API key (disables VT if empty) |
| `VT_UPLOAD_UNKNOWN` | `false` | Upload unknown files to VT for analysis |
| `VT_RATE_LIMIT` | `4` | VT API requests per minute |
| `SCREENSHOT_INTERVAL` | `3000` | Periodic screenshot interval in ms |
| `SCREENSHOT_CLICK_DELAY` | `500` | Delay after click before capturing screenshot |
| `LOG_LEVEL` | `info` | Pino log level |
| `NODE_ENV` | (unset) | Set to `production` for JSON logs |
