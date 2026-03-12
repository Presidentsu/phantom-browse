import { useState, useRef, useEffect } from 'react';
import { Send, Brain, Loader2, Trash2, LinkIcon } from 'lucide-react';
import api from '../services/api';

interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

interface Props {
  sessionId?: string;
  sessionUrl?: string;
}

export default function ChatPanel({ sessionId, sessionUrl }: Props) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages]);

  // Auto-focus input
  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const sendMessage = async () => {
    const text = input.trim();
    if (!text || loading) return;

    setInput('');
    setError(null);

    const newMessages: ChatMessage[] = [...messages, { role: 'user', content: text }];
    setMessages(newMessages);
    setLoading(true);

    try {
      const res = await api.post('/chat', {
        messages: newMessages,
        sessionId: sessionId || undefined,
      });

      setMessages([...newMessages, { role: 'assistant', content: res.data.reply }]);
    } catch (err: any) {
      const msg = err?.response?.data?.error || err?.message || 'Chat failed';
      if (msg.includes('not configured')) {
        setError('Claude API key not configured. Add CLAUDE_API_KEY to your server .env file.');
      } else {
        setError(msg);
      }
    } finally {
      setLoading(false);
      inputRef.current?.focus();
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  const clearChat = () => {
    setMessages([]);
    setError(null);
  };

  return (
    <div className="flex flex-col h-full bg-gray-900 border border-gray-800 rounded-lg overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-2.5 bg-gray-800 border-b border-gray-700">
        <div className="flex items-center gap-2">
          <Brain className="w-4 h-4 text-blue-400" />
          <span className="text-sm font-medium text-gray-200">Threat Intelligence Chat</span>
          {sessionId && (
            <span className="flex items-center gap-1 text-[10px] px-1.5 py-0.5 bg-blue-900/40 text-blue-300 rounded border border-blue-800">
              <LinkIcon className="w-2.5 h-2.5" />
              Session attached
            </span>
          )}
        </div>
        {messages.length > 0 && (
          <button onClick={clearChat} className="text-gray-500 hover:text-gray-300 transition-colors" title="Clear chat">
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* Messages */}
      <div ref={scrollRef} className="flex-1 overflow-auto p-3 space-y-3">
        {messages.length === 0 && !error && (
          <div className="flex flex-col items-center justify-center h-full text-center gap-3 py-8">
            <Brain className="w-8 h-8 text-gray-700" />
            <div>
              <p className="text-sm text-gray-400 mb-1">Ask anything about threat analysis</p>
              <p className="text-xs text-gray-600 max-w-sm">
                {sessionId
                  ? 'Session data is attached — ask about the traffic, IOCs, or threat patterns observed.'
                  : 'No session attached — ask general security questions, analyze IOCs, or paste data for review.'}
              </p>
            </div>
            <div className="flex flex-wrap gap-2 mt-2 max-w-md justify-center">
              {sessionId ? (
                <>
                  <SuggestionChip text="Summarize the threats found" onClick={setInput} />
                  <SuggestionChip text="List all IOCs from this session" onClick={setInput} />
                  <SuggestionChip text="Is there any data exfiltration?" onClick={setInput} />
                </>
              ) : (
                <>
                  <SuggestionChip text="What can an attacker do with a Telegram bot token?" onClick={setInput} />
                  <SuggestionChip text="How does IPFS phishing work?" onClick={setInput} />
                  <SuggestionChip text="Explain credential harvesting via form POST" onClick={setInput} />
                </>
              )}
            </div>
          </div>
        )}

        {messages.map((msg, i) => (
          <div key={i} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
            <div className={`max-w-[85%] rounded-lg px-3 py-2 text-sm ${
              msg.role === 'user'
                ? 'bg-blue-600 text-white'
                : 'bg-gray-800 text-gray-200 border border-gray-700'
            }`}>
              {msg.role === 'assistant' ? (
                <div className="whitespace-pre-wrap leading-relaxed">{msg.content}</div>
              ) : (
                <div className="whitespace-pre-wrap">{msg.content}</div>
              )}
            </div>
          </div>
        ))}

        {loading && (
          <div className="flex justify-start">
            <div className="bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 flex items-center gap-2 text-sm text-gray-400">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              Thinking...
            </div>
          </div>
        )}

        {error && (
          <div className="bg-red-900/30 border border-red-800 rounded-lg px-3 py-2 text-sm text-red-300">
            {error}
          </div>
        )}
      </div>

      {/* Input */}
      <div className="p-3 border-t border-gray-800">
        <div className="flex gap-2">
          <textarea
            ref={inputRef}
            value={input}
            onChange={e => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={sessionId ? 'Ask about this session...' : 'Ask a security question...'}
            rows={1}
            className="flex-1 bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm text-gray-200 placeholder-gray-500 resize-none focus:outline-none focus:border-blue-500 transition-colors"
            style={{ minHeight: '36px', maxHeight: '120px' }}
            onInput={(e) => {
              const target = e.target as HTMLTextAreaElement;
              target.style.height = 'auto';
              target.style.height = Math.min(target.scrollHeight, 120) + 'px';
            }}
          />
          <button
            onClick={sendMessage}
            disabled={!input.trim() || loading}
            className="px-3 py-2 bg-blue-600 hover:bg-blue-500 disabled:bg-gray-700 disabled:text-gray-500 text-white rounded-lg transition-colors flex-shrink-0"
          >
            <Send className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}

function SuggestionChip({ text, onClick }: { text: string; onClick: (text: string) => void }) {
  return (
    <button
      onClick={() => onClick(text)}
      className="text-[11px] px-2.5 py-1 bg-gray-800 border border-gray-700 rounded-full text-gray-400 hover:text-gray-200 hover:border-gray-500 transition-colors"
    >
      {text}
    </button>
  );
}
