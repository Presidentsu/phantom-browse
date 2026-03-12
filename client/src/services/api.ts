import axios from 'axios';

const api = axios.create({
  baseURL: '/api',
  headers: { 'Content-Type': 'application/json' },
});

// Set API key from localStorage
const savedKey = localStorage.getItem('apiKey');
if (savedKey) {
  api.defaults.headers.common['X-API-Key'] = savedKey;
}

export function setApiKey(key: string) {
  localStorage.setItem('apiKey', key);
  api.defaults.headers.common['X-API-Key'] = key;
}

export function getApiKey(): string | null {
  return localStorage.getItem('apiKey');
}

export function clearApiKey() {
  localStorage.removeItem('apiKey');
  delete api.defaults.headers.common['X-API-Key'];
}

export default api;
