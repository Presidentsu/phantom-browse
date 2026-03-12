import { FileDown, ExternalLink, AlertTriangle, CheckCircle, HelpCircle, Loader2 } from 'lucide-react';
import type { DownloadRecord } from '../hooks/useSession';

interface Props {
  downloads: DownloadRecord[];
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(k)), sizes.length - 1);
  return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
}

function VerdictBadge({ verdict, detections, total }: { verdict: string; detections: number; total: number }) {
  const styles: Record<string, string> = {
    clean: 'bg-green-900 text-green-300 border-green-700',
    malicious: 'bg-red-900 text-red-300 border-red-700',
    suspicious: 'bg-yellow-900 text-yellow-300 border-yellow-700',
    pending: 'bg-gray-800 text-gray-400 border-gray-700',
    unknown: 'bg-gray-800 text-gray-400 border-gray-700',
  };

  const icons: Record<string, JSX.Element> = {
    clean: <CheckCircle className="w-3 h-3" />,
    malicious: <AlertTriangle className="w-3 h-3" />,
    suspicious: <AlertTriangle className="w-3 h-3" />,
    pending: <Loader2 className="w-3 h-3 animate-spin" />,
    unknown: <HelpCircle className="w-3 h-3" />,
  };

  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs border ${styles[verdict] || styles.unknown}`}>
      {icons[verdict] || icons.unknown}
      {verdict}
      {detections > 0 && ` (${detections}/${total})`}
    </span>
  );
}

export default function DownloadsTab({ downloads }: Props) {
  if (downloads.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center h-32 text-gray-500 text-sm">
        <FileDown className="w-8 h-8 mb-2" />
        No downloads detected
      </div>
    );
  }

  return (
    <div className="h-full overflow-auto">
      <div className="divide-y divide-gray-800">
        {downloads.map((dl) => (
          <div key={dl.id} className="p-3 hover:bg-gray-800/50">
            <div className="flex items-start justify-between">
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <FileDown className="w-4 h-4 text-gray-400 flex-shrink-0" />
                  <span className="text-sm text-white font-medium truncate">{dl.filename}</span>
                </div>
                <div className="mt-1 text-xs text-gray-500 truncate" title={dl.sourceUrl}>
                  {dl.sourceUrl}
                </div>
                <div className="mt-1 flex items-center gap-3 text-xs text-gray-500">
                  <span>{formatBytes(dl.sizeBytes)}</span>
                  <span className="font-mono">{dl.sha256?.slice(0, 16)}...</span>
                  <span className={dl.triggeredBy === 'automatic' ? 'text-red-400 font-medium' : ''}>
                    {dl.triggeredBy}
                  </span>
                </div>
              </div>
              <div className="flex flex-col items-end gap-1 ml-2">
                <VerdictBadge verdict={dl.vtVerdict} detections={dl.vtDetections} total={dl.vtTotal} />
                {dl.vtLink && (
                  <a
                    href={dl.vtLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs text-blue-400 hover:text-blue-300 flex items-center gap-1"
                  >
                    VT <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
