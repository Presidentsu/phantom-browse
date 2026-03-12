import { useState } from 'react';
import { Brain, RefreshCw, AlertTriangle, Shield, Search, Loader2 } from 'lucide-react';

export interface AIAnalysis {
  sessionId: string;
  summary: string;
  riskAssessment: string;
  findings: Array<{ title: string; severity: string; details: string }>;
  iocs: Array<{ type: string; value: string; context: string }>;
  recommendation: string;
  analyzedAt: string;
}

interface Props {
  sessionId: string;
  analysis: AIAnalysis | null;
  onAnalyze: () => Promise<void>;
  onRefresh: () => Promise<void>;
}

function getSeverityColor(severity: string): string {
  switch (severity.toUpperCase()) {
    case 'CRITICAL': return 'bg-red-900/50 text-red-300 border-red-700';
    case 'HIGH': return 'bg-orange-900/50 text-orange-300 border-orange-700';
    case 'MEDIUM': return 'bg-yellow-900/50 text-yellow-300 border-yellow-700';
    case 'LOW': return 'bg-blue-900/50 text-blue-300 border-blue-700';
    default: return 'bg-gray-800/50 text-gray-300 border-gray-600';
  }
}

function getSeverityBadge(severity: string): string {
  switch (severity.toUpperCase()) {
    case 'CRITICAL': return 'bg-red-600 text-white';
    case 'HIGH': return 'bg-orange-600 text-white';
    case 'MEDIUM': return 'bg-yellow-600 text-black';
    case 'LOW': return 'bg-blue-600 text-white';
    default: return 'bg-gray-600 text-white';
  }
}

function getRiskColor(assessment: string): string {
  const upper = assessment.toUpperCase();
  if (upper.includes('CRITICAL')) return 'text-red-400';
  if (upper.includes('HIGH')) return 'text-orange-400';
  if (upper.includes('MEDIUM')) return 'text-yellow-400';
  if (upper.includes('LOW')) return 'text-blue-400';
  if (upper.includes('CLEAN')) return 'text-green-400';
  return 'text-gray-400';
}

function getIOCTypeIcon(type: string): string {
  switch (type.toLowerCase()) {
    case 'domain': return '🌐';
    case 'ip': return '🔗';
    case 'url': return '🔗';
    case 'hash': return '#️⃣';
    case 'email': return '📧';
    case 'api_key': return '🔑';
    case 'bot_token': return '🤖';
    default: return '📌';
  }
}

export default function AnalysisTab({ sessionId, analysis, onAnalyze, onRefresh }: Props) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleAnalyze = async () => {
    setLoading(true);
    setError(null);
    try {
      await onAnalyze();
    } catch (err: any) {
      const msg = err?.response?.data?.error || err?.message || 'Analysis failed';
      if (msg.includes('not configured')) {
        setError('Claude API key not configured. Add CLAUDE_API_KEY to your .env file on the server.');
      } else {
        setError(msg);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleRefresh = async () => {
    setLoading(true);
    setError(null);
    try {
      await onRefresh();
    } catch (err: any) {
      setError(err?.response?.data?.error || err?.message || 'Re-analysis failed');
    } finally {
      setLoading(false);
    }
  };

  // Loading state
  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center h-full gap-4 text-gray-400">
        <Loader2 className="w-8 h-8 animate-spin text-blue-400" />
        <div className="text-sm">Analyzing session with AI...</div>
        <div className="text-xs text-gray-500">This may take 10-30 seconds</div>
      </div>
    );
  }

  // Error state
  if (error) {
    return (
      <div className="flex flex-col items-center justify-center h-full gap-4 px-6">
        <AlertTriangle className="w-8 h-8 text-red-400" />
        <div className="text-sm text-red-400 text-center">{error}</div>
        <button
          onClick={handleAnalyze}
          className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white text-xs rounded-lg flex items-center gap-2"
        >
          <Brain className="w-4 h-4" /> Try Again
        </button>
      </div>
    );
  }

  // No analysis yet
  if (!analysis) {
    return (
      <div className="flex flex-col items-center justify-center h-full gap-4">
        <Brain className="w-10 h-10 text-gray-600" />
        <div className="text-sm text-gray-400">No AI analysis yet</div>
        <button
          onClick={handleAnalyze}
          className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white text-sm rounded-lg flex items-center gap-2 transition-colors"
        >
          <Brain className="w-4 h-4" /> Analyze with AI
        </button>
        <p className="text-xs text-gray-600 text-center max-w-xs">
          Uses Claude to analyze network traffic, downloads, threats, and POST bodies for a comprehensive security report
        </p>
      </div>
    );
  }

  // Analysis results
  return (
    <div className="flex flex-col h-full overflow-auto">
      {/* Header with re-analyze button */}
      <div className="flex items-center justify-between px-3 py-2 bg-gray-800 border-b border-gray-700 text-xs">
        <span className="text-gray-400">
          Analyzed {new Date(analysis.analyzedAt).toLocaleString()}
        </span>
        <button
          onClick={handleRefresh}
          className="flex items-center gap-1 text-blue-400 hover:text-blue-300"
        >
          <RefreshCw className="w-3 h-3" /> Re-analyze
        </button>
      </div>

      <div className="p-3 space-y-4 overflow-auto flex-1">
        {/* Summary */}
        <div>
          <h3 className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-1 flex items-center gap-1">
            <Search className="w-3 h-3" /> Summary
          </h3>
          <p className="text-sm text-gray-200 leading-relaxed">{analysis.summary}</p>
        </div>

        {/* Risk Assessment */}
        <div>
          <h3 className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-1 flex items-center gap-1">
            <Shield className="w-3 h-3" /> Risk Assessment
          </h3>
          <p className={`text-sm font-medium ${getRiskColor(analysis.riskAssessment)}`}>
            {analysis.riskAssessment}
          </p>
        </div>

        {/* Findings */}
        {analysis.findings.length > 0 && (
          <div>
            <h3 className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2 flex items-center gap-1">
              <AlertTriangle className="w-3 h-3" /> Findings ({analysis.findings.length})
            </h3>
            <div className="space-y-2">
              {analysis.findings.map((finding, i) => (
                <div key={i} className={`border rounded-lg p-2 ${getSeverityColor(finding.severity)}`}>
                  <div className="flex items-center gap-2 mb-1">
                    <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${getSeverityBadge(finding.severity)}`}>
                      {finding.severity}
                    </span>
                    <span className="text-xs font-medium">{finding.title}</span>
                  </div>
                  <p className="text-xs leading-relaxed opacity-90">{finding.details}</p>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* IOCs */}
        {analysis.iocs.length > 0 && (
          <div>
            <h3 className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">
              Indicators of Compromise ({analysis.iocs.length})
            </h3>
            <div className="bg-gray-950 border border-gray-700 rounded-lg overflow-hidden">
              <table className="w-full text-xs">
                <thead>
                  <tr className="text-gray-500 text-left border-b border-gray-700">
                    <th className="px-2 py-1.5 w-8"></th>
                    <th className="px-2 py-1.5">Type</th>
                    <th className="px-2 py-1.5">Value</th>
                    <th className="px-2 py-1.5">Context</th>
                  </tr>
                </thead>
                <tbody>
                  {analysis.iocs.map((ioc, i) => (
                    <tr key={i} className="border-b border-gray-800 hover:bg-gray-800/50">
                      <td className="px-2 py-1.5">{getIOCTypeIcon(ioc.type)}</td>
                      <td className="px-2 py-1.5 text-gray-400 uppercase text-[10px] font-medium">{ioc.type}</td>
                      <td className="px-2 py-1.5 text-red-300 font-mono break-all">{ioc.value}</td>
                      <td className="px-2 py-1.5 text-gray-400">{ioc.context}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Recommendation */}
        <div>
          <h3 className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-1">
            Recommendation
          </h3>
          <p className="text-sm text-gray-200 leading-relaxed bg-gray-800/50 border border-gray-700 rounded-lg p-2">
            {analysis.recommendation}
          </p>
        </div>
      </div>
    </div>
  );
}
