import { useState } from 'react';
import { Shield } from 'lucide-react';
import { setApiKey, clearApiKey } from '../services/api';
import api from '../services/api';

interface Props {
  onLogin: () => void;
}

export default function LoginPage({ onLogin }: Props) {
  const [key, setKey] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      setApiKey(key);
      await api.get('/sessions');
      onLogin();
    } catch {
      clearApiKey();
      setError('Invalid API key');
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-gray-950 flex items-center justify-center">
      <div className="bg-gray-900 border border-gray-800 rounded-lg p-8 w-full max-w-md">
        <div className="flex items-center justify-center mb-6">
          <Shield className="w-10 h-10 text-blue-500 mr-3" />
          <h1 className="text-2xl font-bold text-white">URL Sandbox</h1>
        </div>
        <p className="text-gray-400 text-center mb-6">Remote Browser Isolation</p>

        <form onSubmit={handleSubmit}>
          <label className="block text-sm font-medium text-gray-300 mb-2">API Key</label>
          <input
            type="password"
            value={key}
            onChange={e => setKey(e.target.value)}
            className="w-full px-4 py-2 bg-gray-800 border border-gray-700 rounded-lg text-white focus:outline-none focus:border-blue-500"
            placeholder="Enter your API key"
            autoFocus
          />
          {error && <p className="text-red-400 text-sm mt-2">{error}</p>}
          <button
            type="submit"
            disabled={loading || !key}
            className="w-full mt-4 px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:bg-gray-700 text-white rounded-lg font-medium transition-colors"
          >
            {loading ? 'Verifying...' : 'Sign In'}
          </button>
        </form>
      </div>
    </div>
  );
}
