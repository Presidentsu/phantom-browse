# Deployment Guide — URL Sandbox (Remote Browser Isolation)

Step-by-step instructions for deploying URL Sandbox on a fresh server.

---

## 1. Prerequisites

### 1.1 Server Requirements

| Requirement | Minimum | Recommended |
|---|---|---|
| OS | Ubuntu 22.04 LTS | Ubuntu 22.04/24.04 LTS |
| CPU | 2 cores | 4+ cores |
| RAM | 4 GB | 8+ GB (each sandbox container uses up to 2 GB) |
| Disk | 20 GB | 50+ GB (screenshots and downloads accumulate) |
| Docker | 24.x+ | Latest stable |
| Node.js | 20.x LTS | 20.x LTS |
| npm | 10.x | 10.x |

### 1.2 Network Requirements

| Port | Purpose | Access |
|---|---|---|
| 3001 (or custom) | Application server | Public (or behind reverse proxy) |
| 5901+ | VNC (container-to-host) | Localhost only |
| 9223+ | CDP (container-to-host) | Localhost only |

VNC and CDP ports only need localhost access — the server proxies them to the client via WebSocket.

---

## 2. Server Setup

### 2.1 Install Docker

```bash
# Update system
sudo apt update && sudo apt upgrade -y

# Install Docker
curl -fsSL https://get.docker.com | sh

# Add your user to the docker group (avoids needing sudo)
sudo usermod -aG docker $USER

# Log out and back in, then verify
docker --version
docker run hello-world
```

### 2.2 Install Node.js 20

```bash
# Install via NodeSource
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt install -y nodejs

# Verify
node --version   # Should be v20.x
npm --version    # Should be 10.x
```

### 2.3 Install Build Essentials

```bash
# Required for better-sqlite3 native compilation
sudo apt install -y build-essential python3
```

---

## 3. Deploy the Application

### 3.1 Copy the Project

Transfer the `rbi2` folder to your server. For example:

```bash
# From your local machine
scp -r rbi2/ user@your-server:/opt/url-sandbox/
```

Or clone from your Git repository if available.

### 3.2 Build the Docker Sandbox Image

```bash
cd /opt/url-sandbox/docker
docker build -t url-sandbox-browser -f Dockerfile.browser .
```

Verify the image was created:

```bash
docker images | grep url-sandbox-browser
```

### 3.3 Create the Environment File

```bash
cat > /opt/url-sandbox/.env << 'EOF'
# Server
PORT=3001
API_KEY=your-secure-api-key-here
LOG_LEVEL=info
NODE_ENV=production

# Data storage (MUST be absolute paths)
DATA_DIR=/opt/url-sandbox/server/data
DB_PATH=/opt/url-sandbox/server/data/sandbox.db

# Sandbox containers
SANDBOX_IMAGE=url-sandbox-browser
SANDBOX_MAX_SESSIONS=2
SANDBOX_DEFAULT_TIMEOUT=900
SANDBOX_CPU_LIMIT=1.5
SANDBOX_MEM_LIMIT=2g

# VirusTotal (optional — leave empty to disable)
VT_API_KEY=your-virustotal-api-key
VT_UPLOAD_UNKNOWN=false
VT_RATE_LIMIT=4

# Screenshots
SCREENSHOT_INTERVAL=3000
SCREENSHOT_CLICK_DELAY=500
EOF
```

> **Important**: Use a strong, random API key. Generate one with: `openssl rand -hex 32`

> **Important**: `DATA_DIR` and `DB_PATH` MUST be absolute paths. Relative paths cause issues because the working directory varies.

### 3.4 Create Data Directories

```bash
mkdir -p /opt/url-sandbox/server/data/sessions
```

### 3.5 Install and Build — Server

```bash
cd /opt/url-sandbox/server
npm install
npm run build
```

Expected output: TypeScript compiles to `dist/` with no errors.

### 3.6 Install and Build — Client

```bash
cd /opt/url-sandbox/client
npm install
npm run build
```

Expected output: Vite builds to `dist/` with a summary of bundled files. A couple of moderate npm audit warnings are acceptable.

### 3.7 Verify the Build

```bash
# Check server build output exists
ls /opt/url-sandbox/server/dist/index.js

# Check client build output exists
ls /opt/url-sandbox/client/dist/index.html
```

---

## 4. Run the Server

### 4.1 Quick Test

```bash
cd /opt/url-sandbox/server
node dist/index.js
```

You should see logs like:
```
SandboxManager initialized
Server listening on port 3001
```

Test with curl:
```bash
curl http://localhost:3001/api/health
# Should return: {"status":"ok","activeSessions":0,"uptime":...}

curl -H "X-API-Key: your-secure-api-key-here" http://localhost:3001/api/sessions
# Should return: []
```

### 4.2 Run as a systemd Service (Production)

Create the service file:

```bash
sudo cat > /etc/systemd/system/url-sandbox.service << 'EOF'
[Unit]
Description=URL Sandbox - Remote Browser Isolation
After=docker.service network.target
Requires=docker.service

[Service]
Type=simple
User=root
WorkingDirectory=/opt/url-sandbox/server
ExecStart=/usr/bin/node dist/index.js
Restart=always
RestartSec=10
Environment=NODE_ENV=production

# Logging
StandardOutput=journal
StandardError=journal
SyslogIdentifier=url-sandbox

# Resource limits
LimitNOFILE=65535

[Install]
WantedBy=multi-user.target
EOF
```

Enable and start:

```bash
sudo systemctl daemon-reload
sudo systemctl enable url-sandbox
sudo systemctl start url-sandbox

# Check status
sudo systemctl status url-sandbox

# View logs
sudo journalctl -u url-sandbox -f
```

> **Note**: The service runs as `root` because it needs Docker socket access (`/var/run/docker.sock`). Alternatively, ensure the service user is in the `docker` group.

---

## 5. Reverse Proxy Setup (Optional but Recommended)

### 5.1 Nginx with SSL

```bash
sudo apt install -y nginx certbot python3-certbot-nginx
```

Create the Nginx config:

```bash
sudo cat > /etc/nginx/sites-available/url-sandbox << 'EOF'
server {
    listen 80;
    server_name your-domain.com;

    location / {
        proxy_pass http://127.0.0.1:3001;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;

        # WebSocket timeout (for VNC and Socket.IO)
        proxy_read_timeout 3600s;
        proxy_send_timeout 3600s;
    }
}
EOF

sudo ln -s /etc/nginx/sites-available/url-sandbox /etc/nginx/sites-enabled/
sudo nginx -t
sudo systemctl reload nginx
```

Add SSL with Let's Encrypt:

```bash
sudo certbot --nginx -d your-domain.com
```

---

## 6. Firewall Configuration

```bash
# Allow SSH, HTTP, HTTPS
sudo ufw allow OpenSSH
sudo ufw allow 'Nginx Full'
sudo ufw enable

# If not using Nginx, allow the server port directly
# sudo ufw allow 3001/tcp
```

---

## 7. Verification Checklist

After deployment, verify each component:

```bash
# 1. Docker image exists
docker images | grep url-sandbox-browser

# 2. Server is running
curl http://localhost:3001/api/health

# 3. Auth works
curl -H "X-API-Key: your-key" http://localhost:3001/api/sessions

# 4. Create a test session
curl -X POST -H "Content-Type: application/json" \
     -H "X-API-Key: your-key" \
     -d '{"url":"https://example.com"}' \
     http://localhost:3001/api/sessions

# 5. Check the container was created
docker ps | grep sandbox-session

# 6. Access the web UI
# Open https://your-domain.com in a browser
# Enter your API key to log in
# The BrowserView should show the sandboxed Chromium

# 7. Stop the test session
curl -X DELETE -H "X-API-Key: your-key" \
     http://localhost:3001/api/sessions/<session-id>

# 8. Verify cleanup
docker ps | grep sandbox-session  # Should be empty
```

---

## 8. Maintenance

### 8.1 Log Monitoring

```bash
# Live logs
sudo journalctl -u url-sandbox -f

# Logs from the last hour
sudo journalctl -u url-sandbox --since "1 hour ago"
```

### 8.2 Disk Cleanup

The server automatically cleans up session artifact directories older than 24 hours (runs hourly). To manually clean:

```bash
# Check disk usage
du -sh /opt/url-sandbox/server/data/

# Manual cleanup of old session folders
find /opt/url-sandbox/server/data/sessions -type d -mtime +7 -exec rm -rf {} +
```

### 8.3 Database Maintenance

```bash
# Check database size
ls -lh /opt/url-sandbox/server/data/sandbox.db

# Optimize (run while server is stopped)
sqlite3 /opt/url-sandbox/server/data/sandbox.db "VACUUM;"
```

### 8.4 Docker Cleanup

```bash
# Remove dangling images
docker image prune -f

# Check for orphaned sandbox containers
docker ps -a --filter label=url-sandbox=true
```

### 8.5 Updating

```bash
# Stop the service
sudo systemctl stop url-sandbox

# Update the code (git pull, scp, etc.)

# Rebuild
cd /opt/url-sandbox/server && npm install && npm run build
cd /opt/url-sandbox/client && npm install && npm run build

# Restart
sudo systemctl start url-sandbox
```

To rebuild the Docker image (if entrypoint.sh or Dockerfile changed):

```bash
cd /opt/url-sandbox/docker
docker build -t url-sandbox-browser -f Dockerfile.browser .
```

---

## 9. Troubleshooting

| Problem | Likely Cause | Fix |
|---|---|---|
| `Cannot connect to Docker daemon` | Docker not running or user not in docker group | `sudo systemctl start docker` / `sudo usermod -aG docker $USER` |
| `No available ports` | Max sessions reached or ports stuck | Increase `SANDBOX_MAX_SESSIONS` or restart server (cleans orphaned containers) |
| `CDP did not become ready` | Container failed to start Chromium | Check container logs: `docker logs sandbox-session-<id>` |
| Screenshots not loading | `DATA_DIR` is a relative path | Use absolute paths in `.env` |
| `401 Unauthorized` | Wrong or missing API key | Check `API_KEY` in `.env` matches what you're sending |
| VNC not connecting | Container not running or port conflict | Check `docker ps` and port availability |
| Database locked | Concurrent access issue | Ensure only one server instance is running |
| `SQLITE_CANTOPEN` | `DB_PATH` directory doesn't exist | `mkdir -p` the parent directory |
| High memory usage | Too many concurrent sessions | Lower `SANDBOX_MAX_SESSIONS` or `SANDBOX_MEM_LIMIT` |
