import { useState } from 'react';
import { Play, Square, Globe, Clock, AlertTriangle, ArrowLeft } from 'lucide-react';
import type { SessionWithCounts } from '../hooks/useSession';
import RiskScoreBadge from './RiskScoreBadge';

interface Props {
  activeSession: SessionWithCounts | null;
  riskScore: number;
  onCreateSession: (url: string) => Promise<any>;
  onDestroySession: (id: string) => Promise<void>;
  onClearSession?: () => void;
}

export default function SessionControl({
  activeSession,
  riskScore,
  onCreateSession,
  onDestroySession,
  onClearSession,
}: Props) {
  const [url, setUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!url.trim()) return;

    setError('');
    setLoading(true);

    try {
      let targetUrl = url.trim();
      if (!targetUrl.startsWith('http://') && !targetUrl.startsWith('https://')) {
        targetUrl = 'https://' + targetUrl;
      }
      await onCreateSession(targetUrl);
      setUrl('');
    } catch (err: any) {
      setError(err.response?.data?.error || err.message || 'Failed to create session');
    } finally {
      setLoading(false);
    }
  };

  const handleDestroy = async () => {
    if (!activeSession) return;
    try {
      await onDestroySession(activeSession.id);
    } catch (err: any) {
      setError(err.message);
    }
  };

  return (
    <div className="bg-gray-900 border-b border-gray-800 px-4 py-3">
      <div className="flex items-center gap-4">
        <div className="flex items-center gap-2">
          <Globe className="w-5 h-5 text-blue-400" />
          <span className="font-semibold text-white text-lg">URL Sandbox</span>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 flex gap-2">
          <input
            type="text"
            value={url}
            onChange={e => setUrl(e.target.value)}
            placeholder="Enter suspicious URL to analyze..."
            className="flex-1 px-4 py-2 bg-gray-800 border border-gray-700 rounded-lg text-white text-sm focus:outline-none focus:border-blue-500"
            disabled={loading}
          />
          <button
            type="submit"
            disabled={loading || !url.trim()}
            className="px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:bg-gray-700 text-white rounded-lg text-sm font-medium flex items-center gap-2 transition-colors"
          >
            <Play className="w-4 h-4" />
            {loading ? 'Starting...' : 'Analyze'}
          </button>
        </form>

        {activeSession && activeSession.status === 'running' && (
          <div className="flex items-center gap-3">
            <RiskScoreBadge score={riskScore} />
            <button
              onClick={handleDestroy}
              className="px-3 py-2 bg-red-600 hover:bg-red-700 text-white rounded-lg text-sm font-medium flex items-center gap-2 transition-colors"
            >
              <Square className="w-4 h-4" />
              Stop
            </button>
          </div>
        )}

        {activeSession && activeSession.status !== 'running' && (
          <div className="flex items-center gap-3">
            <RiskScoreBadge score={riskScore} />
            <button
              onClick={onClearSession}
              className="px-3 py-2 bg-gray-700 hover:bg-gray-600 text-white rounded-lg text-sm font-medium flex items-center gap-2 transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
              Back
            </button>
          </div>
        )}
      </div>

      {error && (
        <div className="mt-2 flex items-center gap-2 text-red-400 text-sm">
          <AlertTriangle className="w-4 h-4" />
          {error}
        </div>
      )}

      {activeSession && (
        <div className="mt-2 flex items-center gap-4 text-xs text-gray-400">
          <span className="flex items-center gap-1">
            <div className={`w-2 h-2 rounded-full ${activeSession.status === 'running' ? 'bg-green-500' : 'bg-gray-500'}`} />
            {activeSession.status}
          </span>
          <span className="truncate max-w-md">{activeSession.url}</span>
          <span className="flex items-center gap-1">
            <Clock className="w-3 h-3" />
            {new Date(activeSession.createdAt).toLocaleTimeString()}
          </span>
        </div>
      )}
    </div>
  );
}
