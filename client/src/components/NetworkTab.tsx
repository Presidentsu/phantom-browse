import { useRef, useEffect, useState } from 'react';
import { Download, ChevronRight, ChevronDown } from 'lucide-react';
import type { NetworkRequest } from '../hooks/useSession';

interface Props {
  requests: NetworkRequest[];
  sessionId: string;
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(k)), sizes.length - 1);
  return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
}

function getStatusColor(status: number): string {
  if (status === 0) return 'text-red-400';
  if (status < 300) return 'text-green-400';
  if (status < 400) return 'text-yellow-400';
  return 'text-red-400';
}

function getMimeTypeShort(mime: string): string {
  if (!mime) return '';
  if (mime.includes('html')) return 'html';
  if (mime.includes('javascript') || mime.includes('js')) return 'js';
  if (mime.includes('css')) return 'css';
  if (mime.includes('json')) return 'json';
  if (mime.includes('image')) return 'img';
  if (mime.includes('font')) return 'font';
  if (mime.includes('xml')) return 'xml';
  return mime.split('/').pop()?.slice(0, 6) || '';
}

function formatBody(body: string): string {
  try {
    const parsed = JSON.parse(body);
    return JSON.stringify(parsed, null, 2);
  } catch {
    return body;
  }
}

function hasBody(req: NetworkRequest): boolean {
  return !!(req.requestBody && ['POST', 'PUT', 'PATCH'].includes(req.method));
}

export default function NetworkTab({ requests, sessionId }: Props) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const autoScroll = useRef(true);
  const [expandedRows, setExpandedRows] = useState<Set<number>>(new Set());

  useEffect(() => {
    if (autoScroll.current && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [requests.length]);

  const totalBytes = requests.reduce((sum, r) => sum + (r.responseSize || 0), 0);

  const handleDownloadHar = () => {
    window.open(`/api/sessions/${sessionId}/har`, '_blank');
  };

  const toggleRow = (index: number) => {
    setExpandedRows(prev => {
      const next = new Set(prev);
      if (next.has(index)) {
        next.delete(index);
      } else {
        next.add(index);
      }
      return next;
    });
  };

  return (
    <div className="flex flex-col h-full">
      <div className="flex items-center justify-between px-3 py-2 bg-gray-800 border-b border-gray-700 text-xs">
        <span className="text-gray-400">
          {requests.length} requests | {formatBytes(totalBytes)}
        </span>
        <button
          onClick={handleDownloadHar}
          className="flex items-center gap-1 text-blue-400 hover:text-blue-300"
        >
          <Download className="w-3 h-3" /> HAR
        </button>
      </div>

      <div
        ref={scrollRef}
        className="flex-1 overflow-auto"
        onScroll={() => {
          if (scrollRef.current) {
            const { scrollTop, scrollHeight, clientHeight } = scrollRef.current;
            autoScroll.current = scrollHeight - scrollTop - clientHeight < 50;
          }
        }}
      >
        <table className="w-full text-xs">
          <thead className="sticky top-0 bg-gray-900">
            <tr className="text-gray-500 text-left">
              <th className="px-1 py-1 w-5"></th>
              <th className="px-2 py-1 w-12">Status</th>
              <th className="px-2 py-1 w-12">Method</th>
              <th className="px-2 py-1">URL</th>
              <th className="px-2 py-1 w-16 text-right">Size</th>
            </tr>
          </thead>
          <tbody>
            {requests.map((req, i) => (
              <>
                <tr
                  key={`row-${i}`}
                  className={`border-b border-gray-800 hover:bg-gray-800/50 ${hasBody(req) ? 'cursor-pointer' : ''}`}
                  onClick={() => hasBody(req) && toggleRow(i)}
                >
                  <td className="px-1 py-1 text-gray-600">
                    {hasBody(req) && (
                      expandedRows.has(i)
                        ? <ChevronDown className="w-3 h-3 text-blue-400" />
                        : <ChevronRight className="w-3 h-3" />
                    )}
                  </td>
                  <td className={`px-2 py-1 font-mono ${getStatusColor(req.status)}`}>
                    {req.status || '---'}
                  </td>
                  <td className={`px-2 py-1 font-mono ${['POST', 'PUT', 'PATCH'].includes(req.method) ? 'text-orange-400' : 'text-gray-500'}`}>
                    {req.method}
                  </td>
                  <td className="px-2 py-1 text-gray-300 truncate max-w-xs" title={req.url}>
                    {req.url}
                  </td>
                  <td className="px-2 py-1 text-right text-gray-500">
                    {req.responseSize ? formatBytes(req.responseSize) : ''}
                  </td>
                </tr>
                {expandedRows.has(i) && req.requestBody && (
                  <tr key={`body-${i}`} className="border-b border-gray-800">
                    <td colSpan={5} className="px-3 py-2">
                      <div className="bg-gray-950 border border-gray-700 rounded p-2 max-h-48 overflow-auto">
                        <div className="text-[10px] text-gray-500 mb-1 font-medium uppercase tracking-wider">Request Body</div>
                        <pre className="text-xs text-green-300 font-mono whitespace-pre-wrap break-all">
                          {formatBody(req.requestBody)}
                        </pre>
                      </div>
                    </td>
                  </tr>
                )}
              </>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
