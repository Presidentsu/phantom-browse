import dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

export const config = {
  port: parseInt(process.env.PORT || '3001'),
  apiKey: process.env.API_KEY || '',
  dataDir: process.env.DATA_DIR || path.resolve(__dirname, '../../data'),
  dbPath: process.env.DB_PATH || path.resolve(__dirname, '../../data/sandbox.db'),

  sandbox: {
    image: process.env.SANDBOX_IMAGE || 'url-sandbox-browser',
    maxSessions: parseInt(process.env.SANDBOX_MAX_SESSIONS || '2'),
    defaultTimeout: parseInt(process.env.SANDBOX_DEFAULT_TIMEOUT || '900'),
    cpuLimit: parseFloat(process.env.SANDBOX_CPU_LIMIT || '1.5'),
    memLimit: process.env.SANDBOX_MEM_LIMIT || '2g',
    vncPortStart: 5901,
    cdpPortStart: 9223,
  },

  vt: {
    apiKey: process.env.VT_API_KEY || '',
    uploadUnknown: process.env.VT_UPLOAD_UNKNOWN === 'true',
    rateLimit: parseInt(process.env.VT_RATE_LIMIT || '4'),
  },

  metrics: {
    screenshotInterval: parseInt(process.env.SCREENSHOT_INTERVAL || '3000'),
    screenshotClickDelay: parseInt(process.env.SCREENSHOT_CLICK_DELAY || '500'),
  },

  claude: {
    apiKey: process.env.CLAUDE_API_KEY || '',
    model: process.env.CLAUDE_MODEL || 'claude-sonnet-4-20250514',
    maxTokens: parseInt(process.env.CLAUDE_MAX_TOKENS || '4096'),
  },
};
