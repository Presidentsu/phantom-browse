import { useRef, useEffect, useState } from 'react';
import { Terminal } from 'lucide-react';
import type { ConsoleMessage } from '../hooks/useSession';

interface Props {
  messages: ConsoleMessage[];
}

const typeColors: Record<string, string> = {
  log: 'text-gray-400',
  info: 'text-blue-400',
  warn: 'text-amber-400',
  error: 'text-red-400',
  debug: 'text-gray-500',
};

export default function ConsoleTab({ messages }: Props) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [filter, setFilter] = useState('');
  const [pinned, setPinned] = useState(false);

  useEffect(() => {
    if (!pinned && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages.length, pinned]);

  const filtered = filter
    ? messages.filter(m => m.message.toLowerCase().includes(filter.toLowerCase()))
    : messages;

  return (
    <div className="flex flex-col h-full">
      <div className="flex items-center gap-2 px-3 py-2 bg-gray-800 border-b border-gray-700">
        <input
          type="text"
          value={filter}
          onChange={e => setFilter(e.target.value)}
          placeholder="Filter..."
          className="flex-1 px-2 py-1 bg-gray-900 border border-gray-700 rounded text-xs text-white focus:outline-none focus:border-blue-500"
        />
        <button
          onClick={() => setPinned(!pinned)}
          className={`text-xs px-2 py-1 rounded ${pinned ? 'bg-blue-600 text-white' : 'bg-gray-700 text-gray-400'}`}
        >
          {pinned ? 'Pinned' : 'Auto-scroll'}
        </button>
      </div>

      <div ref={scrollRef} className="flex-1 overflow-auto font-mono text-xs p-2 space-y-0.5">
        {filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-32 text-gray-500">
            <Terminal className="w-6 h-6 mb-2" />
            <span>No console output</span>
          </div>
        ) : (
          filtered.map((msg, i) => (
            <div key={i} className={`flex gap-2 ${typeColors[msg.type] || typeColors.log}`}>
              <span className="text-gray-600 flex-shrink-0">
                {new Date(msg.timestamp).toLocaleTimeString()}
              </span>
              <span className="font-medium w-10 flex-shrink-0">[{msg.type}]</span>
              <span className="break-all">{msg.message}</span>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
