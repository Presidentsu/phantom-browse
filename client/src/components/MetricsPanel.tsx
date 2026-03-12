import { useState } from 'react';
import { Network, Camera, FileDown, ShieldAlert, Terminal, Brain } from 'lucide-react';
import NetworkTab from './NetworkTab';
import ScreenshotsTab from './ScreenshotsTab';
import DownloadsTab from './DownloadsTab';
import ThreatsTab from './ThreatsTab';
import ConsoleTab from './ConsoleTab';
import AnalysisTab from './AnalysisTab';
import type { NetworkRequest, ScreenshotRecord, DownloadRecord, ThreatSignal, ConsoleMessage } from '../hooks/useSession';
import type { AIAnalysis } from './AnalysisTab';

interface Props {
  sessionId: string;
  networkRequests: NetworkRequest[];
  screenshots: ScreenshotRecord[];
  downloads: DownloadRecord[];
  threats: ThreatSignal[];
  consoleMessages: ConsoleMessage[];
  riskScore: number;
  metrics: { requestCount: number; bytesTotal: number };
  analysis: AIAnalysis | null;
  onAnalyze: () => Promise<void>;
  onRefreshAnalysis: () => Promise<void>;
}

type Tab = 'network' | 'screenshots' | 'downloads' | 'threats' | 'console' | 'analysis';

export default function MetricsPanel({
  sessionId,
  networkRequests,
  screenshots,
  downloads,
  threats,
  consoleMessages,
  riskScore,
  metrics,
  analysis,
  onAnalyze,
  onRefreshAnalysis,
}: Props) {
  const [activeTab, setActiveTab] = useState<Tab>('network');

  const tabs: { id: Tab; label: string; icon: JSX.Element; badge?: number }[] = [
    { id: 'network', label: 'Network', icon: <Network className="w-3.5 h-3.5" />, badge: networkRequests.length },
    { id: 'screenshots', label: 'Screenshots', icon: <Camera className="w-3.5 h-3.5" />, badge: screenshots.length },
    { id: 'downloads', label: 'Downloads', icon: <FileDown className="w-3.5 h-3.5" />, badge: downloads.length },
    { id: 'threats', label: 'Threats', icon: <ShieldAlert className="w-3.5 h-3.5" />, badge: threats.length },
    { id: 'console', label: 'Console', icon: <Terminal className="w-3.5 h-3.5" />, badge: consoleMessages.length },
    { id: 'analysis', label: 'AI Analysis', icon: <Brain className="w-3.5 h-3.5" /> },
  ];

  return (
    <div className="flex flex-col h-full bg-gray-900 border-l border-gray-800">
      {/* Tab bar */}
      <div className="flex border-b border-gray-800 overflow-x-auto">
        {tabs.map(tab => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`flex items-center gap-1.5 px-3 py-2 text-xs font-medium whitespace-nowrap border-b-2 transition-colors ${
              activeTab === tab.id
                ? 'border-blue-500 text-blue-400'
                : 'border-transparent text-gray-500 hover:text-gray-300'
            }`}
          >
            {tab.icon}
            {tab.label}
            {tab.badge !== undefined && tab.badge > 0 && (
              <span className="ml-1 px-1.5 py-0.5 bg-gray-800 rounded-full text-[10px] text-gray-400">
                {tab.badge > 999 ? '999+' : tab.badge}
              </span>
            )}
            {tab.id === 'analysis' && analysis && (
              <span className="ml-1 w-1.5 h-1.5 bg-green-400 rounded-full" title="Analysis available"></span>
            )}
          </button>
        ))}
      </div>

      {/* Tab content */}
      <div className="flex-1 overflow-hidden">
        {activeTab === 'network' && <NetworkTab requests={networkRequests} sessionId={sessionId} />}
        {activeTab === 'screenshots' && <ScreenshotsTab screenshots={screenshots} sessionId={sessionId} />}
        {activeTab === 'downloads' && <DownloadsTab downloads={downloads} />}
        {activeTab === 'threats' && <ThreatsTab threats={threats} riskScore={riskScore} />}
        {activeTab === 'console' && <ConsoleTab messages={consoleMessages} />}
        {activeTab === 'analysis' && (
          <AnalysisTab
            sessionId={sessionId}
            analysis={analysis}
            onAnalyze={onAnalyze}
            onRefresh={onRefreshAnalysis}
          />
        )}
      </div>
    </div>
  );
}
