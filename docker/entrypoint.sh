#!/bin/bash
set -e

# Start virtual framebuffer
Xvfb :99 -screen 0 1280x900x24 -ac +extension GLX +render -noreset &
sleep 2

# Start minimal window manager
fluxbox &
sleep 1

# Start VNC server (no password, listen on all interfaces)
x11vnc -display :99 -nopw -listen 0.0.0.0 -forever -shared -rfbport 5900 &
sleep 1

# Start Chromium with remote debugging
chromium \
    --no-first-run \
    --disable-default-apps \
    --disable-extensions \
    --disable-sync \
    --disable-translate \
    --disable-background-networking \
    --disable-component-update \
    --no-sandbox \
    --disable-gpu \
    --disable-dev-shm-usage \
    --remote-debugging-port=9222 \
    --remote-debugging-address=127.0.0.1 \
    --window-size=1280,900 \
    --user-data-dir=/tmp/chrome-profile \
    "${TARGET_URL:-about:blank}" &

sleep 2

# Relay CDP from 127.0.0.1:9222 to 0.0.0.0:9223 so Docker port mapping works
socat TCP-LISTEN:9223,fork,bind=0.0.0.0,reuseaddr TCP:127.0.0.1:9222 &

# Keep container alive
wait -n
