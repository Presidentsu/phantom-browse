# Phantom Browse - AI-Powered Remote Browser Isolation

Phantom Browse is a security tool that isolates suspicious URL browsing inside ephemeral Docker containers. It captures full network telemetry via Chrome DevTools Protocol, scans downloads with VirusTotal, detects threat signals in real time, and lets you interrogate session data with an AI-powered threat intelligence assistant.

Built for SOC analysts, threat researchers, and anyone who needs to safely detonate suspicious URLs.

## Features

- **Sandboxed browsing** — Each URL opens in a disposable Docker container with Chromium, Xvfb, and VNC
- **Live VNC stream** — Watch the page render in real time via noVNC in the browser
- **Network capture** — Full HTTP request/response logging including POST bodies (credential exfiltration visibility)
- **VirusTotal integration** — Automatic hash lookup and optional file upload for downloaded files
- **Threat detection** — Real-time signals for suspicious patterns (redirects, obfuscated JS, crypto miners, C2 beacons, etc.)
- **Screenshot timeline** — Periodic + click-triggered screenshots with full visual timeline
- **AI analysis** — One-click Claude-powered threat report with structured findings, IOCs, and risk assessment
- **AI chat** — Freeform threat intelligence assistant with optional session context attachment
- **Session history** — Browse and review past sessions with all captured data
- **REST API** — Full API for headless/automated analysis workflows

## Architecture

```
┌─────────────┐     WebSocket/VNC      ┌──────────────────┐
│   Browser    │◄──────────────────────►│   Express API    │
│   (React)    │     Socket.IO          │   + Socket.IO    │
└─────────────┘                        └────────┬─────────┘
                                                │
                                    ┌───────────┼───────────┐
                                    ▼           ▼           ▼
                              ┌──────────┐ ┌────────┐ ┌──────────┐
                              │  Docker  │ │ SQLite │ │  Claude  │
                              │ (Sandbox)│ │   DB   │ │   API    │
                              └──────────┘ └────────┘ └──────────┘
```

Each sandbox container runs:
- **Xvfb** — Virtual X11 display (1280x900)
- **Fluxbox** — Minimal window manager
- **Chromium** — With CDP remote debugging
- **x11vnc** — VNC server for live streaming
- **socat** — CDP port relay

## Prerequisites

- **Docker** — Running and accessible (the server uses the Docker API via `dockerode`)
- **Node.js 20+** — For building and running the server/client
- **VirusTotal API key** (optional) — For download scanning
- **Claude API key** (optional) — For AI analysis and chat

## Quick Start

### 1. Clone and configure

```bash
git clone https://github.com/YOUR_USERNAME/phantom-browse.git
cd phantom-browse
cp .env.example .env
# Edit .env — set API_KEY to a strong secret
```

### 2. Build the sandbox container

```bash
docker build -t url-sandbox-browser -f docker/Dockerfile.browser docker/
```

### 3. Install dependencies and start

```bash
# Server
cd server
npm install
npm run dev

# Client (in another terminal)
cd client
npm install
npm run dev
```

The client runs on `http://localhost:5173` and the API on `http://localhost:3001`.

### Production build

```bash
cd client && npm run build
cd ../server && npm run build && npm start
```

The server serves the built client from `client/dist/` automatically.

## Configuration

All configuration is via environment variables (`.env` file):

| Variable | Default | Description |
|---|---|---|
| `API_KEY` | *(required)* | API key for authenticating requests |
| `PORT` | `3001` | Server port |
| `SANDBOX_IMAGE` | `url-sandbox-browser` | Docker image name for sandbox containers |
| `SANDBOX_MAX_SESSIONS` | `2` | Maximum concurrent sandbox sessions |
| `SANDBOX_DEFAULT_TIMEOUT` | `900` | Session timeout in seconds (15 min) |
| `SANDBOX_CPU_LIMIT` | `1.5` | CPU limit per container |
| `SANDBOX_MEM_LIMIT` | `2g` | Memory limit per container |
| `VT_API_KEY` | *(empty)* | VirusTotal API key (leave empty to disable) |
| `CLAUDE_API_KEY` | *(empty)* | Anthropic API key for AI features (leave empty to disable) |
| `CLAUDE_MODEL` | `claude-sonnet-4-20250514` | Claude model for analysis |
| `SCREENSHOT_INTERVAL` | `3000` | Screenshot capture interval (ms) |

## API Reference

All endpoints require `X-API-Key` header (except `/api/health`).

### Sessions
- `POST /api/sessions` — Create a sandbox session `{ url, timeout?, viewport? }`
- `GET /api/sessions` — List all sessions with summary counts
- `GET /api/sessions/:id` — Get session details
- `DELETE /api/sessions/:id` — Destroy a session

### Telemetry
- `GET /api/sessions/:id/network-requests` — Network requests (including POST bodies)
- `GET /api/sessions/:id/screenshots` — Screenshot list
- `GET /api/sessions/:id/downloads` — Downloaded files with VT verdicts
- `GET /api/sessions/:id/threats` — Threat signals and risk score
- `GET /api/sessions/:id/har` — HAR 1.2 export
- `GET /api/sessions/:id/report` — Full session report (all data)

### AI
- `GET /api/sessions/:id/analysis` — AI threat analysis (cached; add `?refresh=true` to re-run)
- `POST /api/chat` — Freeform AI chat `{ messages: [{role, content}], sessionId? }`

See [API_REFERENCE.md](API_REFERENCE.md) for full details.

## Security Notes

- The sandbox runs as a non-root user inside the container
- Containers are resource-limited (CPU, memory) and auto-destroyed on timeout
- Network requests, downloads, and POST bodies are captured for analysis only — no data leaves the sandbox
- VirusTotal and Claude API calls are optional and rate-limited
- The API requires authentication via `X-API-Key` header
- URL validation restricts sandbox navigation to `http://https:` schemes only

## Tech Stack

**Server:** Node.js, TypeScript, Express, Socket.IO, Dockerode, better-sqlite3, chrome-remote-interface, Pino

**Client:** React, TypeScript, Vite, Tailwind CSS, noVNC, Socket.IO, Recharts, Lucide

**Sandbox:** Debian bookworm-slim, Chromium, Xvfb, Fluxbox, x11vnc, socat

## License

MIT
