import { useState, useEffect } from 'react';
import { useSocket } from './hooks/useSocket';
import { useSession } from './hooks/useSession';
import { getApiKey, clearApiKey } from './services/api';
import api from './services/api';
import LoginPage from './components/LoginPage';
import SessionControl from './components/SessionControl';
import BrowserView from './components/BrowserView';
import MetricsPanel from './components/MetricsPanel';
import ThreatAlertBar from './components/ThreatAlertBar';
import SessionHistory from './components/SessionHistory';
import ChatPanel from './components/ChatPanel';
import { Shield, Clock } from 'lucide-react';

export default function App() {
  const [authenticated, setAuthenticated] = useState(false);
  const [checking, setChecking] = useState(true);
  const { socket, connected } = useSocket();
  const {
    sessions,
    activeSession,
    createSession,
    destroySession,
    loadHistoricalSession,
    clearSession,
    networkRequests,
    screenshots,
    downloads,
    threats,
    consoleMessages,
    riskScore,
    metrics,
    analysis,
    loadAnalysis,
  } = useSession(socket);

  // Check if already authenticated
  useEffect(() => {
    const key = getApiKey();
    if (!key) {
      setChecking(false);
      return;
    }

    api.get('/sessions')
      .then(() => {
        setAuthenticated(true);
        setChecking(false);
      })
      .catch(() => {
        clearApiKey();
        setChecking(false);
      });
  }, []);

  if (checking) {
    return (
      <div className="min-h-screen bg-gray-950 flex items-center justify-center">
        <Shield className="w-8 h-8 text-blue-500 animate-pulse" />
      </div>
    );
  }

  if (!authenticated) {
    return <LoginPage onLogin={() => setAuthenticated(true)} />;
  }

  return (
    <div className="h-screen flex flex-col bg-gray-950 text-gray-100">
      {/* Header */}
      <SessionControl
        activeSession={activeSession}
        riskScore={riskScore}
        onCreateSession={createSession}
        onDestroySession={destroySession}
        onClearSession={clearSession}
      />

      {/* Main content */}
      <div className="flex-1 flex overflow-hidden">
        {activeSession && activeSession.status === 'running' ? (
          <>
            {/* Browser view - 65% */}
            <div className="w-[65%] flex-shrink-0">
              <BrowserView sessionId={activeSession.id} socket={socket} />
            </div>

            {/* Metrics panel - 35% */}
            <div className="w-[35%] flex-shrink-0">
              <MetricsPanel
                sessionId={activeSession.id}
                networkRequests={networkRequests}
                screenshots={screenshots}
                downloads={downloads}
                threats={threats}
                consoleMessages={consoleMessages}
                riskScore={riskScore}
                metrics={metrics}
                analysis={analysis}
                onAnalyze={() => loadAnalysis(activeSession.id)}
                onRefreshAnalysis={() => loadAnalysis(activeSession.id, true)}
              />
            </div>
          </>
        ) : activeSession && activeSession.status !== 'running' ? (
          <>
            {/* Stopped session — chat with context + compact history */}
            <div className="w-[65%] flex-shrink-0 flex flex-col">
              <div className="p-4 text-center border-b border-gray-800">
                <h2 className="text-sm font-semibold text-gray-400 mb-0.5">Session Ended</h2>
                <p className="text-gray-500 text-xs truncate max-w-lg mx-auto">{activeSession.url}</p>
              </div>
              <div className="flex-1 overflow-hidden flex flex-col">
                {/* Chat panel with session context */}
                <div className="flex-1 p-3 overflow-hidden">
                  <ChatPanel sessionId={activeSession.id} sessionUrl={activeSession.url} />
                </div>
                {/* Compact session history below */}
                <div className="border-t border-gray-800 p-3 max-h-40 overflow-auto">
                  <div className="flex items-center gap-2 mb-2">
                    <Clock className="w-3 h-3 text-gray-600" />
                    <h3 className="text-xs font-medium text-gray-500">Previous Sessions</h3>
                  </div>
                  <SessionHistory
                    sessions={sessions}
                    onSelectSession={loadHistoricalSession}
                    compact
                  />
                </div>
              </div>
            </div>

            {/* Metrics panel - 35% */}
            <div className="w-[35%] flex-shrink-0">
              <MetricsPanel
                sessionId={activeSession.id}
                networkRequests={networkRequests}
                screenshots={screenshots}
                downloads={downloads}
                threats={threats}
                consoleMessages={consoleMessages}
                riskScore={riskScore}
                metrics={metrics}
                analysis={analysis}
                onAnalyze={() => loadAnalysis(activeSession.id)}
                onRefreshAnalysis={() => loadAnalysis(activeSession.id, true)}
              />
            </div>
          </>
        ) : (
          <div className="flex-1 flex overflow-hidden">
            {/* Left side — info + session history */}
            <div className="w-1/2 flex flex-col overflow-hidden border-r border-gray-800">
              <div className="flex items-center justify-center py-10">
                <div className="text-center">
                  <Shield className="w-14 h-14 text-gray-700 mx-auto mb-3" />
                  <h2 className="text-lg font-semibold text-gray-400 mb-1">Ready to Analyze</h2>
                  <p className="text-gray-500 text-xs max-w-sm">
                    Enter a suspicious URL above to start a sandboxed browser session,
                    or chat with the AI about any threat intelligence topic.
                  </p>
                </div>
              </div>
              <div className="flex-1 overflow-auto px-5 pb-5">
                <div className="flex items-center gap-2 mb-3">
                  <Clock className="w-4 h-4 text-gray-500" />
                  <h3 className="text-sm font-medium text-gray-400">Previous Sessions</h3>
                </div>
                <SessionHistory
                  sessions={sessions}
                  onSelectSession={loadHistoricalSession}
                />
              </div>
            </div>

            {/* Right side — AI chat */}
            <div className="w-1/2 p-3">
              <ChatPanel />
            </div>
          </div>
        )}
      </div>

      {/* Threat alert overlay */}
      <ThreatAlertBar threats={threats} />
    </div>
  );
}
