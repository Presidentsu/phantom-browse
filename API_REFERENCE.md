# API Reference — URL Sandbox (Remote Browser Isolation)

Base URL: `https://your-server:3001/api`

---

## Authentication

All API endpoints (except health check and file serving) require the `X-API-Key` header.

```
X-API-Key: your-api-key-here
```

Unauthorized requests return:

```json
{ "error": "Unauthorized" }
```

---

## 1. Health Check

### `GET /api/health`

**Auth Required**: No

**Response** `200 OK`:

```json
{
  "status": "ok",
  "activeSessions": 1,
  "uptime": 3600
}
```

| Field | Type | Description |
|---|---|---|
| `status` | string | Always `"ok"` |
| `activeSessions` | number | Currently running sandbox sessions |
| `uptime` | number | Server uptime in seconds |

---

## 2. Sessions

### `POST /api/sessions` — Create Session

**Auth Required**: Yes

**Request Body**:

```json
{
  "url": "https://suspicious-site.com",
  "timeout": 900
}
```

| Field | Type | Required | Description |
|---|---|---|---|
| `url` | string | Yes | URL to analyze (auto-prefixed with `https://` if no protocol) |
| `timeout` | number | No | Session timeout in seconds (default: 900 / 15 min) |

**Response** `201 Created`:

```json
{
  "id": "a1b2c3d4-e5f6-7890-abcd-ef1234567890",
  "url": "https://suspicious-site.com",
  "containerId": "abc123def456...",
  "vncPort": 5901,
  "cdpPort": 9223,
  "status": "running",
  "riskScore": 0,
  "createdAt": "2025-01-15T10:30:00.000Z",
  "expiresAt": "2025-01-15T10:45:00.000Z"
}
```

**Errors**:

| Status | Error | Cause |
|---|---|---|
| 400 | `URL is required` | Missing or empty `url` field |
| 400 | `Invalid URL` | URL cannot be parsed |
| 500 | `Maximum sessions (N) reached` | Too many concurrent sessions |
| 500 | `Container started but CDP never became ready` | Container boot failure |

**Example**:

```bash
curl -X POST \
  -H "Content-Type: application/json" \
  -H "X-API-Key: your-key" \
  -d '{"url": "https://example.com"}' \
  https://your-server:3001/api/sessions
```

---

### `GET /api/sessions` — List All Sessions

**Auth Required**: Yes

**Response** `200 OK`:

```json
[
  {
    "id": "a1b2c3d4-...",
    "url": "https://suspicious-site.com",
    "containerId": "abc123...",
    "vncPort": 5901,
    "cdpPort": 9223,
    "status": "stopped",
    "riskScore": 45,
    "createdAt": "2025-01-15T10:30:00.000Z",
    "expiresAt": "2025-01-15T10:45:00.000Z",
    "stoppedAt": "2025-01-15T10:35:00.000Z",
    "threatCount": 3,
    "downloadCount": 1
  }
]
```

Returns up to 50 sessions, newest first. Each session includes `threatCount` and `downloadCount` for quick overview.

**Example**:

```bash
curl -H "X-API-Key: your-key" \
  https://your-server:3001/api/sessions
```

---

### `GET /api/sessions/:id` — Get Single Session

**Auth Required**: Yes

**Response** `200 OK`:

```json
{
  "id": "a1b2c3d4-...",
  "url": "https://suspicious-site.com",
  "status": "stopped",
  "riskScore": 45,
  "createdAt": "2025-01-15T10:30:00.000Z",
  "expiresAt": "2025-01-15T10:45:00.000Z",
  "stoppedAt": "2025-01-15T10:35:00.000Z"
}
```

**Errors**:

| Status | Error |
|---|---|
| 404 | `Session not found` |

**Example**:

```bash
curl -H "X-API-Key: your-key" \
  https://your-server:3001/api/sessions/a1b2c3d4-e5f6-7890-abcd-ef1234567890
```

---

### `DELETE /api/sessions/:id` — Stop & Destroy Session

**Auth Required**: Yes

Stops the running session, destroys the Docker container, and frees allocated ports.

**Response** `200 OK`:

```json
{ "success": true }
```

**Errors**:

| Status | Error |
|---|---|
| 500 | `Session <id> not found` (session not active / already stopped) |

**Example**:

```bash
curl -X DELETE \
  -H "X-API-Key: your-key" \
  https://your-server:3001/api/sessions/a1b2c3d4-e5f6-7890-abcd-ef1234567890
```

---

## 3. Network Requests

### `GET /api/sessions/:id/network-requests` — Get Network Requests

**Auth Required**: Yes

Returns all HTTP requests captured during the session (up to 1000).

**Response** `200 OK`:

```json
[
  {
    "id": 1,
    "sessionId": "a1b2c3d4-...",
    "requestId": "1000.2",
    "method": "GET",
    "url": "https://suspicious-site.com/",
    "status": 200,
    "mimeType": "text/html",
    "responseSize": 15234,
    "durationMs": 0,
    "isRedirect": false,
    "redirectUrl": null,
    "timestamp": "2025-01-15T10:30:01.000Z"
  },
  {
    "id": 2,
    "sessionId": "a1b2c3d4-...",
    "requestId": "1000.3",
    "method": "GET",
    "url": "https://suspicious-site.com/script.js",
    "status": 200,
    "mimeType": "application/javascript",
    "responseSize": 4567,
    "durationMs": 0,
    "isRedirect": false,
    "redirectUrl": null,
    "timestamp": "2025-01-15T10:30:01.500Z"
  }
]
```

| Field | Type | Description |
|---|---|---|
| `id` | number | Auto-incremented row ID |
| `sessionId` | string | Session UUID |
| `requestId` | string | CDP request identifier |
| `method` | string | HTTP method (GET, POST, etc.) |
| `url` | string | Full request URL |
| `status` | number | HTTP status code (0 = failed/cancelled) |
| `mimeType` | string | Response MIME type |
| `responseSize` | number | Response size in bytes |
| `durationMs` | number | Request duration in milliseconds |
| `isRedirect` | boolean | Whether this was a 3xx redirect |
| `redirectUrl` | string\|null | Redirect target URL (if applicable) |
| `timestamp` | string | ISO 8601 timestamp |

**Example**:

```bash
curl -H "X-API-Key: your-key" \
  https://your-server:3001/api/sessions/a1b2c3d4-.../network-requests
```

---

## 4. Downloads

### `GET /api/sessions/:id/downloads` — List Downloads

**Auth Required**: Yes

Returns all files downloaded during the session.

**Response** `200 OK`:

```json
[
  {
    "id": "dl-uuid-123",
    "sessionId": "a1b2c3d4-...",
    "filename": "update.exe",
    "sourceUrl": "https://suspicious-site.com/update.exe",
    "mimeType": "application/x-msdownload",
    "sizeBytes": 1048576,
    "sha256": "e3b0c44298fc1c149afbf4c8996fb924...",
    "md5": "d41d8cd98f00b204e9800998ecf8427e",
    "sha1": "da39a3ee5e6b4b0d3255bfef95601890afd80709",
    "vtVerdict": "malicious",
    "vtDetections": 42,
    "vtTotal": 72,
    "vtLink": "https://www.virustotal.com/gui/file/e3b0c44...",
    "triggeredBy": "automatic",
    "timestamp": "2025-01-15T10:31:00.000Z"
  }
]
```

| Field | Type | Description |
|---|---|---|
| `id` | string | Download UUID |
| `filename` | string | Downloaded file name |
| `sourceUrl` | string | URL the file was downloaded from |
| `mimeType` | string | File MIME type |
| `sizeBytes` | number | File size in bytes |
| `sha256` | string | SHA-256 hash |
| `md5` | string | MD5 hash |
| `sha1` | string | SHA-1 hash |
| `vtVerdict` | string | `pending`, `clean`, `malicious`, `suspicious`, or `unknown` |
| `vtDetections` | number | Number of VT engines flagging the file |
| `vtTotal` | number | Total VT engines that scanned the file |
| `vtLink` | string | Link to VirusTotal analysis page |
| `triggeredBy` | string | `user_click`, `automatic`, or `redirect` |
| `timestamp` | string | ISO 8601 timestamp |

---

### `GET /api/sessions/:id/downloads/:filename` — Download File

**Auth Required**: No (bypassed for browser file downloads)

Serves the actual downloaded file for analyst inspection.

**Response**: File download with appropriate Content-Disposition header.

**Errors**:

| Status | Error |
|---|---|
| 400 | `Invalid filename` (path traversal detected) |
| 404 | `Download not found` |

---

## 5. Threats

### `GET /api/sessions/:id/threats` — Get Threat Signals

**Auth Required**: Yes

**Response** `200 OK`:

```json
{
  "score": 90,
  "signals": [
    {
      "id": 1,
      "sessionId": "a1b2c3d4-...",
      "signalType": "DRIVE_BY_DOWNLOAD",
      "severity": "CRITICAL",
      "description": "Automatic download of update.exe without user interaction",
      "timestamp": "2025-01-15T10:31:00.000Z"
    },
    {
      "id": 2,
      "sessionId": "a1b2c3d4-...",
      "signalType": "VT_MALICIOUS",
      "severity": "HIGH",
      "description": "VirusTotal: 42/72 detections for update.exe",
      "timestamp": "2025-01-15T10:31:05.000Z"
    }
  ]
}
```

| Field | Type | Description |
|---|---|---|
| `score` | number | Risk score (0-100) |
| `signals` | array | List of threat signals |
| `signals[].signalType` | string | Signal type identifier |
| `signals[].severity` | string | `CRITICAL`, `HIGH`, `MEDIUM`, or `LOW` |
| `signals[].description` | string | Human-readable description |
| `signals[].timestamp` | string | ISO 8601 timestamp |

**Signal Types**:

| Signal | Severity | Description |
|---|---|---|
| `DRIVE_BY_DOWNLOAD` | CRITICAL | File downloaded without user click |
| `VT_MALICIOUS` | HIGH | File flagged as malicious by VirusTotal |
| `VT_URL_MALICIOUS` | HIGH | URL flagged as malicious by VirusTotal |
| `VT_SUSPICIOUS` | MEDIUM | File flagged as suspicious by VirusTotal |
| `VT_URL_SUSPICIOUS` | MEDIUM | URL flagged as suspicious by VirusTotal |
| `REDIRECT_CHAIN` | MEDIUM | More than 3 redirects detected |
| `JS_DIALOG_SPAM` | MEDIUM | Excessive JavaScript dialogs |
| `POPUP_ATTEMPT` | MEDIUM | window.open() call detected |
| `BAD_TLS` | LOW | Insecure TLS state |
| `SUSPICIOUS_CONSOLE` | LOW | Suspicious patterns in console output |

---

## 6. Screenshots

### `GET /api/sessions/:id/screenshots` — List Screenshots

**Auth Required**: Yes

**Response** `200 OK`:

```json
[
  {
    "id": 1,
    "sessionId": "a1b2c3d4-...",
    "filename": "periodic_1705312200000.png",
    "triggerType": "periodic",
    "clickX": null,
    "clickY": null,
    "timestamp": "2025-01-15T10:30:00.000Z"
  },
  {
    "id": 2,
    "sessionId": "a1b2c3d4-...",
    "filename": "click_1705312205000_640_450.png",
    "triggerType": "click",
    "clickX": 640,
    "clickY": 450,
    "timestamp": "2025-01-15T10:30:05.000Z"
  }
]
```

---

### `GET /api/sessions/:id/screenshots/:filename` — Get Screenshot Image

**Auth Required**: No (bypassed for browser `<img>` tag compatibility)

Serves the PNG screenshot file.

**Response**: `image/png` file.

**Errors**:

| Status | Error |
|---|---|
| 400 | `Invalid filename` (path traversal detected) |
| 404 | `Screenshot not found` |

**Usage in HTML**:

```html
<img src="/api/sessions/a1b2c3d4-.../screenshots/periodic_1705312200000.png" />
```

---

## 7. Console & Events

### `GET /api/sessions/:id/events` — Get Events

**Auth Required**: Yes

**Query Parameters**:

| Param | Type | Required | Description |
|---|---|---|---|
| `type` | string | No | Filter by event type (e.g. `console`, `navigation`, `dialog`, `popup`, `page_load`) |

**Response** `200 OK`:

```json
[
  {
    "id": 1,
    "sessionId": "a1b2c3d4-...",
    "eventType": "console",
    "data": "{\"type\":\"log\",\"message\":\"Page loaded\",\"timestamp\":\"2025-01-15T10:30:01.000Z\"}",
    "timestamp": "2025-01-15T10:30:01.000Z"
  },
  {
    "id": 2,
    "sessionId": "a1b2c3d4-...",
    "eventType": "navigation",
    "data": "{\"url\":\"https://suspicious-site.com/page2\"}",
    "timestamp": "2025-01-15T10:30:10.000Z"
  }
]
```

Returns up to 200 events, newest first.

**Event Types**:

| Type | Data Contents |
|---|---|
| `console` | `{ type, message, timestamp }` |
| `navigation` | `{ url }` |
| `dialog` | `{ type, message }` (alert, confirm, prompt, beforeunload) |
| `popup` | `{ url }` |
| `page_load` | `{ timestamp }` |

**Example — Get only console messages**:

```bash
curl -H "X-API-Key: your-key" \
  "https://your-server:3001/api/sessions/a1b2c3d4-.../events?type=console"
```

---

## 8. HAR Export

### `GET /api/sessions/:id/har` — Get HAR Data

**Auth Required**: Yes

Returns the full HAR 1.2 (HTTP Archive) data for the session.

**Response** `200 OK`:

```json
{
  "log": {
    "version": "1.2",
    "creator": { "name": "URL Sandbox", "version": "1.0.0" },
    "pages": [...],
    "entries": [
      {
        "startedDateTime": "2025-01-15T10:30:01.000Z",
        "time": 123,
        "request": {
          "method": "GET",
          "url": "https://suspicious-site.com/",
          "httpVersion": "HTTP/2.0",
          "headers": [...],
          "queryString": [],
          "bodySize": 0
        },
        "response": {
          "status": 200,
          "statusText": "OK",
          "httpVersion": "HTTP/2.0",
          "headers": [...],
          "content": { "size": 15234, "mimeType": "text/html" },
          "bodySize": 15234
        }
      }
    ]
  }
}
```

For stopped sessions, the HAR is served from disk if available.

**Errors**:

| Status | Error |
|---|---|
| 404 | `No HAR data available` |

---

## 9. Manual Screenshot

### `POST /api/sessions/:id/screenshot` — Trigger Screenshot

**Auth Required**: Yes

Triggers an immediate screenshot capture for a running session.

**Response** `200 OK`:

```json
{
  "filename": "manual_1705312200000.png"
}
```

**Errors**:

| Status | Error |
|---|---|
| 404 | `Session not active` |
| 500 | Error message from screenshot capture |

---

## 10. Full Session Report

### `GET /api/sessions/:id/report` — Comprehensive Report

**Auth Required**: Yes

Returns ALL session data aggregated into a single JSON response. This is the primary endpoint for programmatic data retrieval.

**Response** `200 OK`:

```json
{
  "session": {
    "id": "a1b2c3d4-...",
    "url": "https://suspicious-site.com",
    "status": "stopped",
    "riskScore": 90,
    "createdAt": "2025-01-15T10:30:00.000Z",
    "expiresAt": "2025-01-15T10:45:00.000Z",
    "stoppedAt": "2025-01-15T10:35:00.000Z"
  },
  "summary": {
    "networkRequestCount": 47,
    "downloadCount": 1,
    "threatCount": 3,
    "screenshotCount": 12,
    "consoleMessageCount": 8,
    "eventCount": 5
  },
  "networkRequests": [
    {
      "id": 1,
      "requestId": "1000.2",
      "method": "GET",
      "url": "https://suspicious-site.com/",
      "status": 200,
      "mimeType": "text/html",
      "responseSize": 15234,
      "timestamp": "2025-01-15T10:30:01.000Z"
    }
  ],
  "downloads": [
    {
      "id": "dl-uuid-123",
      "filename": "update.exe",
      "sha256": "e3b0c44...",
      "vtVerdict": "malicious",
      "vtDetections": 42,
      "vtTotal": 72,
      "triggeredBy": "automatic"
    }
  ],
  "threatSignals": [
    {
      "signalType": "DRIVE_BY_DOWNLOAD",
      "severity": "CRITICAL",
      "description": "Automatic download of update.exe"
    }
  ],
  "screenshots": [
    {
      "filename": "periodic_1705312200000.png",
      "triggerType": "periodic",
      "timestamp": "2025-01-15T10:30:00.000Z"
    }
  ],
  "consoleMessages": [
    {
      "type": "error",
      "message": "Uncaught TypeError: Cannot read property...",
      "timestamp": "2025-01-15T10:30:05.000Z"
    }
  ],
  "events": [
    {
      "eventType": "navigation",
      "data": "{\"url\":\"https://suspicious-site.com/page2\"}",
      "timestamp": "2025-01-15T10:30:10.000Z"
    }
  ]
}
```

**Summary Fields**:

| Field | Description |
|---|---|
| `networkRequestCount` | Total HTTP requests captured |
| `downloadCount` | Files downloaded during session |
| `threatCount` | Threat signals detected |
| `screenshotCount` | Screenshots captured |
| `consoleMessageCount` | Console log/error messages |
| `eventCount` | Other events (navigations, dialogs, popups) — excludes console |

**Errors**:

| Status | Error |
|---|---|
| 404 | `Session not found` |

**Example**:

```bash
curl -H "X-API-Key: your-key" \
  https://your-server:3001/api/sessions/a1b2c3d4-.../report
```

**Example — Save report to file**:

```bash
curl -H "X-API-Key: your-key" \
  https://your-server:3001/api/sessions/a1b2c3d4-.../report \
  -o session_report.json
```

**Example — Pretty print with jq**:

```bash
curl -s -H "X-API-Key: your-key" \
  https://your-server:3001/api/sessions/a1b2c3d4-.../report | jq .
```

---

## 11. Real-time Events (Socket.IO)

Connect to the Socket.IO server for real-time session data streaming.

### Connection

```javascript
import { io } from 'socket.io-client';

const socket = io('https://your-server:3001', {
  path: '/socket.io'
});
```

### Join a Session Room

```javascript
socket.emit('join', { sessionId: 'a1b2c3d4-...' });
```

### Leave a Session Room

```javascript
socket.emit('leave', { sessionId: 'a1b2c3d4-...' });
```

### Report Analyst Click

```javascript
socket.emit('analyst:click', {
  sessionId: 'a1b2c3d4-...',
  x: 640,
  y: 450,
  button: 0
});
```

### Listen for Events

```javascript
// Network request captured
socket.on('session:network', (data) => {
  // data.sessionId, data.request (NetworkRequest object)
});

// Screenshot taken
socket.on('session:screenshot', (data) => {
  // data.sessionId, data.filename, data.triggerType, data.timestamp
});

// File downloaded
socket.on('session:download', (data) => {
  // Full DownloadEvent object (updates when VT verdict arrives)
});

// Threat detected
socket.on('session:threat', (data) => {
  // data.sessionId, data.signal (ThreatSignal), data.score (updated risk score)
});

// Console message
socket.on('session:console', (data) => {
  // data.sessionId, data.type, data.message, data.timestamp
});

// Periodic metrics (every 2 seconds)
socket.on('session:metrics', (data) => {
  // data.sessionId, data.requestCount, data.bytesTotal, data.riskScore
});

// Session status change
socket.on('session:status', (data) => {
  // data.sessionId, data.status, data.message
});
```

---

## 12. VNC WebSocket

### `WS /api/sessions/:id/vnc` — Live Browser View

Bidirectional WebSocket proxy to the sandbox container's VNC server. Used by the noVNC client in the frontend.

**Protocol**: Raw VNC over WebSocket (binary frames)

**Usage with noVNC**:

```javascript
import RFB from '@novnc/novnc/lib/rfb.js';

const rfb = new RFB(
  document.getElementById('vnc-container'),
  'wss://your-server:3001/api/sessions/a1b2c3d4-.../vnc'
);
rfb.scaleViewport = true;
```

Only works while the session status is `running`. Connection is dropped when the session is stopped.

---

## 13. Quick Reference

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| GET | `/api/health` | No | Health check |
| POST | `/api/sessions` | Yes | Create new session |
| GET | `/api/sessions` | Yes | List all sessions |
| GET | `/api/sessions/:id` | Yes | Get single session |
| DELETE | `/api/sessions/:id` | Yes | Stop & destroy session |
| GET | `/api/sessions/:id/report` | Yes | Full session report (all data) |
| GET | `/api/sessions/:id/network-requests` | Yes | Network request log |
| GET | `/api/sessions/:id/downloads` | Yes | Downloaded files list |
| GET | `/api/sessions/:id/downloads/:filename` | No | Download file content |
| GET | `/api/sessions/:id/threats` | Yes | Threat signals + risk score |
| GET | `/api/sessions/:id/screenshots` | Yes | Screenshot metadata list |
| GET | `/api/sessions/:id/screenshots/:filename` | No | Screenshot image (PNG) |
| GET | `/api/sessions/:id/events` | Yes | Events (with optional `?type=` filter) |
| GET | `/api/sessions/:id/har` | Yes | HAR 1.2 export |
| POST | `/api/sessions/:id/screenshot` | Yes | Trigger manual screenshot |
| WS | `/api/sessions/:id/vnc` | No | Live VNC WebSocket stream |
| WS | `/socket.io` | No | Socket.IO real-time events |
