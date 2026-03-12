import { ShieldAlert, ShieldCheck } from 'lucide-react';
import type { ThreatSignal } from '../hooks/useSession';
import RiskScoreBadge from './RiskScoreBadge';

interface Props {
  threats: ThreatSignal[];
  riskScore: number;
}

function SeverityBadge({ severity }: { severity: string }) {
  const styles: Record<string, string> = {
    CRITICAL: 'bg-red-900 text-red-300 border-red-700',
    HIGH: 'bg-orange-900 text-orange-300 border-orange-700',
    MEDIUM: 'bg-yellow-900 text-yellow-300 border-yellow-700',
    LOW: 'bg-blue-900 text-blue-300 border-blue-700',
  };

  return (
    <span className={`px-2 py-0.5 rounded text-xs border font-medium ${styles[severity] || styles.LOW}`}>
      {severity}
    </span>
  );
}

export default function ThreatsTab({ threats, riskScore }: Props) {
  return (
    <div className="h-full overflow-auto">
      {/* Risk score header */}
      <div className="p-4 bg-gray-800 border-b border-gray-700 flex items-center justify-between">
        <div className="flex items-center gap-2">
          {riskScore > 50 ? (
            <ShieldAlert className="w-5 h-5 text-red-400" />
          ) : (
            <ShieldCheck className="w-5 h-5 text-green-400" />
          )}
          <span className="text-sm font-medium text-gray-300">Risk Score</span>
        </div>
        <RiskScoreBadge score={riskScore} size="lg" />
      </div>

      {/* Signals timeline */}
      {threats.length === 0 ? (
        <div className="flex items-center justify-center h-32 text-gray-500 text-sm">
          No threat signals detected
        </div>
      ) : (
        <div className="divide-y divide-gray-800">
          {threats.map((signal, i) => (
            <div key={i} className="p-3 hover:bg-gray-800/50">
              <div className="flex items-start justify-between">
                <div className="flex-1">
                  <div className="flex items-center gap-2">
                    <SeverityBadge severity={signal.severity} />
                    <span className="text-xs font-mono text-gray-400">{signal.signalType}</span>
                  </div>
                  <p className="mt-1 text-sm text-gray-300">{signal.description}</p>
                </div>
                <span className="text-xs text-gray-500 ml-2 whitespace-nowrap">
                  {new Date(signal.timestamp).toLocaleTimeString()}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
