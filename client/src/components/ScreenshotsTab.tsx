import { useState } from 'react';
import { X, Camera, MousePointer, Clock } from 'lucide-react';
import type { ScreenshotRecord } from '../hooks/useSession';

interface Props {
  screenshots: ScreenshotRecord[];
  sessionId: string;
}

export default function ScreenshotsTab({ screenshots, sessionId }: Props) {
  const [expanded, setExpanded] = useState<string | null>(null);

  const getTriggerIcon = (type: string) => {
    if (type === 'click') return <MousePointer className="w-3 h-3" />;
    if (type === 'periodic') return <Clock className="w-3 h-3" />;
    return <Camera className="w-3 h-3" />;
  };

  return (
    <div className="h-full overflow-auto p-2">
      {screenshots.length === 0 ? (
        <div className="flex items-center justify-center h-32 text-gray-500 text-sm">
          No screenshots yet
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          {screenshots.map((ss, i) => (
            <div
              key={i}
              className="bg-gray-800 rounded-lg overflow-hidden cursor-pointer hover:ring-2 hover:ring-blue-500 transition-all"
              onClick={() => setExpanded(ss.filename)}
            >
              <img
                src={`/api/sessions/${sessionId}/screenshots/${ss.filename}`}
                alt={ss.filename}
                className="w-full h-24 object-cover"
                loading="lazy"
              />
              <div className="px-2 py-1 flex items-center gap-1 text-xs text-gray-400">
                {getTriggerIcon(ss.triggerType)}
                <span>{new Date(ss.timestamp).toLocaleTimeString()}</span>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Expanded view */}
      {expanded && (
        <div
          className="fixed inset-0 bg-black bg-opacity-80 flex items-center justify-center z-50"
          onClick={() => setExpanded(null)}
        >
          <div className="relative max-w-4xl max-h-[90vh]">
            <button
              onClick={() => setExpanded(null)}
              className="absolute -top-3 -right-3 bg-gray-800 rounded-full p-1 hover:bg-gray-700"
            >
              <X className="w-5 h-5" />
            </button>
            <img
              src={`/api/sessions/${sessionId}/screenshots/${expanded}`}
              alt="Screenshot"
              className="max-w-full max-h-[90vh] rounded-lg"
            />
          </div>
        </div>
      )}
    </div>
  );
}
