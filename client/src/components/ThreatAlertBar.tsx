import { useEffect, useState } from 'react';
import { AlertTriangle, X } from 'lucide-react';
import type { ThreatSignal } from '../hooks/useSession';

interface Props {
  threats: ThreatSignal[];
}

export default function ThreatAlertBar({ threats }: Props) {
  const [visible, setVisible] = useState(false);
  const [currentAlert, setCurrentAlert] = useState<ThreatSignal | null>(null);

  useEffect(() => {
    if (threats.length === 0) return;

    const latest = threats[0];
    if (latest.severity === 'CRITICAL' || latest.severity === 'HIGH') {
      setCurrentAlert(latest);
      setVisible(true);

      const timer = setTimeout(() => setVisible(false), 10000);
      return () => clearTimeout(timer);
    }
  }, [threats]);

  if (!visible || !currentAlert) return null;

  const isCritical = currentAlert.severity === 'CRITICAL';

  return (
    <div
      className={`fixed bottom-4 left-1/2 -translate-x-1/2 z-50 max-w-2xl w-full mx-4 px-4 py-3 rounded-lg shadow-xl border flex items-center gap-3 animate-slide-up ${
        isCritical
          ? 'bg-red-950 border-red-700 text-red-200'
          : 'bg-orange-950 border-orange-700 text-orange-200'
      }`}
    >
      <AlertTriangle className={`w-5 h-5 flex-shrink-0 ${isCritical ? 'text-red-400' : 'text-orange-400'}`} />
      <div className="flex-1">
        <div className="flex items-center gap-2">
          <span className={`text-xs font-bold px-1.5 py-0.5 rounded ${
            isCritical ? 'bg-red-800' : 'bg-orange-800'
          }`}>
            {currentAlert.severity}
          </span>
          <span className="text-xs font-mono">{currentAlert.signalType}</span>
        </div>
        <p className="text-sm mt-1">{currentAlert.description}</p>
      </div>
      <button onClick={() => setVisible(false)} className="p-1 hover:bg-white/10 rounded">
        <X className="w-4 h-4" />
      </button>

      <style>{`
        @keyframes slide-up {
          from { transform: translate(-50%, 100%); opacity: 0; }
          to { transform: translate(-50%, 0); opacity: 1; }
        }
        .animate-slide-up { animation: slide-up 0.3s ease-out; }
      `}</style>
    </div>
  );
}
