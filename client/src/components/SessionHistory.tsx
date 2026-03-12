import { Clock, ShieldAlert, FileDown } from 'lucide-react';
import type { SessionWithCounts } from '../hooks/useSession';
import RiskScoreBadge from './RiskScoreBadge';

interface Props {
  sessions: SessionWithCounts[];
  onSelectSession: (session: SessionWithCounts) => void;
  compact?: boolean;
}

function StatusBadge({ status }: { status: string }) {
  const styles: Record<string, string> = {
    running: 'bg-green-900 text-green-300 border-green-700',
    stopped: 'bg-gray-800 text-gray-400 border-gray-700',
    error: 'bg-red-900 text-red-300 border-red-700',
    starting: 'bg-blue-900 text-blue-300 border-blue-700',
  };
  return (
    <span className={`px-2 py-0.5 rounded text-xs border font-medium ${styles[status] || styles.stopped}`}>
      {status}
    </span>
  );
}

function timeAgo(dateStr: string): string {
  const seconds = Math.floor((Date.now() - new Date(dateStr).getTime()) / 1000);
  if (seconds < 60) return 'just now';
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
  return `${Math.floor(seconds / 86400)}d ago`;
}

export default function SessionHistory({ sessions, onSelectSession, compact }: Props) {
  const pastSessions = sessions.filter(s => s.status === 'stopped' || s.status === 'error');

  if (pastSessions.length === 0) {
    return (
      <div className="text-center text-gray-500 text-sm py-8">
        No previous sessions
      </div>
    );
  }

  return (
    <div className={compact ? 'max-h-64 overflow-auto' : ''}>
      <div className="divide-y divide-gray-800">
        {pastSessions.map(session => (
          <button
            key={session.id}
            onClick={() => onSelectSession(session)}
            className="w-full text-left p-3 hover:bg-gray-800/50 transition-colors"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0 flex-1">
                <StatusBadge status={session.status} />
                <span className="text-sm text-gray-300 truncate">
                  {session.url}
                </span>
              </div>
              <RiskScoreBadge score={session.riskScore} />
            </div>
            <div className="mt-1 flex items-center gap-3 text-xs text-gray-500">
              <span className="flex items-center gap-1">
                <Clock className="w-3 h-3" />
                {timeAgo(session.createdAt)}
              </span>
              {(session.threatCount || 0) > 0 && (
                <span className="flex items-center gap-1 text-red-400">
                  <ShieldAlert className="w-3 h-3" />
                  {session.threatCount} threats
                </span>
              )}
              {(session.downloadCount || 0) > 0 && (
                <span className="flex items-center gap-1">
                  <FileDown className="w-3 h-3" />
                  {session.downloadCount} downloads
                </span>
              )}
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}
