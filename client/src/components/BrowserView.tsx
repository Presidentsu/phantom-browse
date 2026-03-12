import { useEffect, useRef, useState } from 'react';
import type { Socket } from 'socket.io-client';
import { Loader2, WifiOff } from 'lucide-react';

interface Props {
  sessionId: string;
  socket: Socket | null;
}

export default function BrowserView({ sessionId, socket }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const rfbRef = useRef<any>(null);
  const [status, setStatus] = useState<'connecting' | 'connected' | 'disconnected'>('connecting');

  useEffect(() => {
    if (!containerRef.current || !sessionId) return;

    setStatus('connecting');

    // Clear previous
    while (containerRef.current.firstChild) {
      containerRef.current.removeChild(containerRef.current.firstChild);
    }

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/api/sessions/${sessionId}/vnc`;

    let cancelled = false;
    let checkCanvasInterval: ReturnType<typeof setInterval> | null = null;
    let canvasEl: HTMLCanvasElement | null = null;
    let mouseHandler: ((e: MouseEvent) => void) | null = null;

    // Dynamically import noVNC to avoid Rollup bundling issues
    const timer = setTimeout(async () => {
      if (!containerRef.current || cancelled) return;

      try {
        // @ts-ignore - dynamic import for noVNC
        const { default: RFB } = await import('@novnc/novnc/lib/rfb.js');

        if (cancelled || !containerRef.current) return;

        const rfb = new RFB(containerRef.current, wsUrl);
        rfb.scaleViewport = true;
        rfb.resizeSession = false;
        rfb.qualityLevel = 6;
        rfb.compressionLevel = 2;
        rfb.focusOnClick = true;

        rfb.addEventListener('connect', () => {
          setStatus('connected');
        });

        rfb.addEventListener('disconnect', () => {
          setStatus('disconnected');
        });

        rfbRef.current = rfb;

        // Listen for clicks on the canvas for screenshot triggers
        checkCanvasInterval = setInterval(() => {
          if (cancelled) {
            if (checkCanvasInterval) clearInterval(checkCanvasInterval);
            return;
          }
          const canvas = containerRef.current?.querySelector('canvas');
          if (canvas) {
            if (checkCanvasInterval) clearInterval(checkCanvasInterval);
            checkCanvasInterval = null;
            canvasEl = canvas;
            mouseHandler = (e: MouseEvent) => {
              if (socket) {
                const rect = canvas.getBoundingClientRect();
                const scaleX = 1280 / rect.width;
                const scaleY = 900 / rect.height;
                const x = Math.round((e.clientX - rect.left) * scaleX);
                const y = Math.round((e.clientY - rect.top) * scaleY);

                socket.emit('analyst:click', { sessionId, x, y, button: e.button });
              }
            };
            canvas.addEventListener('mousedown', mouseHandler);
          }
        }, 500);
      } catch (err) {
        console.error('Failed to create RFB connection:', err);
        setStatus('disconnected');
      }
    }, 1000);

    return () => {
      cancelled = true;
      clearTimeout(timer);
      if (checkCanvasInterval) clearInterval(checkCanvasInterval);
      if (canvasEl && mouseHandler) {
        canvasEl.removeEventListener('mousedown', mouseHandler);
      }
      if (rfbRef.current) {
        try {
          rfbRef.current.disconnect();
        } catch {}
        rfbRef.current = null;
      }
    };
  }, [sessionId, socket]);

  return (
    <div className="relative w-full h-full bg-gray-950 flex flex-col">
      {status !== 'connected' && (
        <div className="absolute inset-0 flex items-center justify-center bg-gray-950 bg-opacity-80 z-10">
          {status === 'connecting' ? (
            <div className="flex flex-col items-center gap-3 text-gray-400">
              <Loader2 className="w-8 h-8 animate-spin" />
              <span>Connecting to sandbox...</span>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-3 text-gray-400">
              <WifiOff className="w-8 h-8" />
              <span>Disconnected from sandbox</span>
            </div>
          )}
        </div>
      )}
      <div
        ref={containerRef}
        className="flex-1 w-full"
        tabIndex={0}
        style={{ minHeight: '400px' }}
      />
    </div>
  );
}
