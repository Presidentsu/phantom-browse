import Anthropic from '@anthropic-ai/sdk';
import { config } from '../config';
import { logger } from '../logger';
import type { AIAnalysis } from '../types';

const SYSTEM_PROMPT = `You are a senior cybersecurity threat analyst. You analyze Remote Browser Isolation (RBI) session data to identify threats, malicious behavior, and indicators of compromise (IOCs).

Given session data including network requests (with POST bodies), downloads with VirusTotal verdicts, threat signals, and console messages, produce a structured JSON threat analysis.

Your response MUST be valid JSON matching this exact schema:
{
  "summary": "Brief 2-3 sentence summary of the session and key findings",
  "riskAssessment": "Overall risk level (CRITICAL/HIGH/MEDIUM/LOW/CLEAN) with justification",
  "findings": [
    {
      "title": "Short finding title",
      "severity": "CRITICAL|HIGH|MEDIUM|LOW|INFO",
      "details": "Detailed explanation of the finding"
    }
  ],
  "iocs": [
    {
      "type": "domain|ip|url|hash|email|api_key|bot_token",
      "value": "The actual IOC value",
      "context": "Where/how this IOC was observed"
    }
  ],
  "recommendation": "Actionable recommendations for the analyst"
}

Analysis guidelines:
- Identify data exfiltration patterns (POST requests to messaging APIs, external endpoints)
- Flag credential harvesting (forms submitting to suspicious domains)
- Detect command and control (C2) communication patterns
- Extract all IOCs (domains, IPs, URLs, hashes, API keys, bot tokens)
- Analyze POST request bodies for sensitive data being exfiltrated
- Cross-reference VirusTotal verdicts with observed behavior
- Note any obfuscation techniques (eval, atob, fromCharCode, document.write)
- Identify drive-by downloads and automatic file downloads
- Check TLS/SSL security issues
- Analyze redirect chains for malicious redirection

Respond ONLY with the JSON object. No markdown code fences, no explanation text.`;

export class ClaudeClient {
  private client: Anthropic | null = null;
  private queue: Array<() => Promise<void>> = [];
  private processing = false;
  private drainInterval = 10000; // 1 request per 10 seconds

  constructor() {
    if (config.claude.apiKey) {
      this.client = new Anthropic({ apiKey: config.claude.apiKey });
      logger.info('Claude client initialized');
    } else {
      logger.info('Claude API key not configured — AI analysis disabled');
    }
  }

  isConfigured(): boolean {
    return !!this.client;
  }

  async analyzeSession(sessionData: {
    sessionId: string;
    url: string;
    riskScore: number;
    networkRequests: any[];
    downloads: any[];
    threatSignals: any[];
    consoleMessages: any[];
    events: any[];
  }): Promise<AIAnalysis | null> {
    if (!this.client) return null;

    return this.enqueue(async () => {
      // Build the prompt with session data
      const prompt = this.buildPrompt(sessionData);

      try {
        const response = await this.client!.messages.create({
          model: config.claude.model,
          max_tokens: config.claude.maxTokens,
          system: SYSTEM_PROMPT,
          messages: [{ role: 'user', content: prompt }],
        });

        // Extract text from response
        const text = response.content
          .filter((block): block is Anthropic.TextBlock => block.type === 'text')
          .map(block => block.text)
          .join('');

        return this.parseResponse(text, sessionData.sessionId);
      } catch (err: any) {
        logger.error({ err: err.message, sessionId: sessionData.sessionId }, 'Claude analysis failed');
        throw err;
      }
    });
  }

  async chat(messages: Array<{ role: 'user' | 'assistant'; content: string }>, sessionContext?: {
    url: string;
    riskScore: number;
    networkRequests: any[];
    downloads: any[];
    threatSignals: any[];
    consoleMessages: any[];
    events: any[];
  }): Promise<string> {
    if (!this.client) throw new Error('Claude API key not configured');

    return this.enqueue(async () => {
      // Build system prompt — general security analyst, optionally with session context
      let system = `You are a senior cybersecurity threat analyst assistant integrated into a Remote Browser Isolation (RBI) tool called URL Sandbox. You help security analysts investigate threats, analyze IOCs, explain attack patterns, and provide actionable intelligence.

Be concise but thorough. Use bullet points for lists. When analyzing IOCs (domains, IPs, hashes, tokens), explain what they are, the risk they pose, and what an attacker could do with them.`;

      // If session context is provided, append it
      if (sessionContext) {
        system += `\n\nYou currently have context from a sandbox session. Here is the session data:\n\n`;
        system += this.buildPrompt(sessionContext);
      }

      try {
        const response = await this.client!.messages.create({
          model: config.claude.model,
          max_tokens: config.claude.maxTokens,
          system,
          messages,
        });

        return response.content
          .filter((block): block is Anthropic.TextBlock => block.type === 'text')
          .map(block => block.text)
          .join('');
      } catch (err: any) {
        logger.error({ err: err.message }, 'Claude chat failed');
        throw err;
      }
    });
  }

  private buildPrompt(data: {
    url: string;
    riskScore: number;
    networkRequests: any[];
    downloads: any[];
    threatSignals: any[];
    consoleMessages: any[];
    events: any[];
  }): string {
    const sections: string[] = [];

    sections.push(`## Target URL\n${data.url}\n\n## Current Risk Score\n${data.riskScore}/100`);

    // Network requests (limit to 100 most relevant)
    if (data.networkRequests.length > 0) {
      const requests = data.networkRequests.slice(0, 100).map(r => {
        let entry = `${r.method} ${r.url} → ${r.status} (${r.mimeType || 'unknown'}, ${r.responseSize || 0} bytes)`;
        if (r.requestBody) {
          entry += `\n  POST Body: ${r.requestBody.slice(0, 2000)}`;
        }
        return entry;
      });
      sections.push(`## Network Requests (${data.networkRequests.length} total, showing ${requests.length})\n${requests.join('\n')}`);
    }

    // Downloads
    if (data.downloads.length > 0) {
      const downloads = data.downloads.map(d =>
        `- ${d.filename} (${d.sizeBytes} bytes)\n  Source: ${d.sourceUrl}\n  SHA256: ${d.sha256}\n  VT Verdict: ${d.vtVerdict} (${d.vtDetections}/${d.vtTotal})\n  Triggered by: ${d.triggeredBy}`
      );
      sections.push(`## Downloads\n${downloads.join('\n')}`);
    }

    // Threat signals
    if (data.threatSignals.length > 0) {
      const signals = data.threatSignals.map(s =>
        `- [${s.severity}] ${s.signalType}: ${s.description}`
      );
      sections.push(`## Threat Signals\n${signals.join('\n')}`);
    }

    // Console messages (limit to 50 most relevant)
    if (data.consoleMessages.length > 0) {
      const messages = data.consoleMessages.slice(0, 50).map(m => {
        const parsed = typeof m === 'string' ? m : (m.message || m.data || JSON.stringify(m));
        return `[${m.type || 'log'}] ${typeof parsed === 'string' ? parsed.slice(0, 500) : JSON.stringify(parsed).slice(0, 500)}`;
      });
      sections.push(`## Console Messages (${data.consoleMessages.length} total, showing ${messages.length})\n${messages.join('\n')}`);
    }

    // Page events (navigations, popups, dialogs)
    if (data.events.length > 0) {
      const events = data.events.slice(0, 30).map(e => {
        try {
          const parsed = typeof e.data === 'string' ? JSON.parse(e.data) : e.data;
          return `[${e.eventType}] ${JSON.stringify(parsed)}`;
        } catch {
          return `[${e.eventType}] ${e.data}`;
        }
      });
      sections.push(`## Page Events\n${events.join('\n')}`);
    }

    return sections.join('\n\n');
  }

  private parseResponse(text: string, sessionId: string): AIAnalysis {
    try {
      // Try to parse the response as JSON directly
      const parsed = JSON.parse(text);
      return {
        sessionId,
        summary: parsed.summary || 'Analysis completed',
        riskAssessment: parsed.riskAssessment || 'UNKNOWN',
        findings: Array.isArray(parsed.findings) ? parsed.findings : [],
        iocs: Array.isArray(parsed.iocs) ? parsed.iocs : [],
        recommendation: parsed.recommendation || 'No specific recommendations',
        analyzedAt: new Date().toISOString(),
      };
    } catch {
      // Try to extract JSON from the text (in case Claude wrapped it in markdown)
      const jsonMatch = text.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        try {
          const parsed = JSON.parse(jsonMatch[0]);
          return {
            sessionId,
            summary: parsed.summary || 'Analysis completed',
            riskAssessment: parsed.riskAssessment || 'UNKNOWN',
            findings: Array.isArray(parsed.findings) ? parsed.findings : [],
            iocs: Array.isArray(parsed.iocs) ? parsed.iocs : [],
            recommendation: parsed.recommendation || 'No specific recommendations',
            analyzedAt: new Date().toISOString(),
          };
        } catch {}
      }

      // Fallback: wrap raw text as a single finding
      logger.warn({ sessionId }, 'Failed to parse Claude response as JSON, using fallback');
      return {
        sessionId,
        summary: text.slice(0, 500),
        riskAssessment: 'UNKNOWN',
        findings: [{ title: 'Raw Analysis', severity: 'INFO', details: text }],
        iocs: [],
        recommendation: 'Manual review recommended — AI response could not be structured.',
        analyzedAt: new Date().toISOString(),
      };
    }
  }

  private enqueue<T>(fn: () => Promise<T>): Promise<T> {
    return new Promise((resolve, reject) => {
      this.queue.push(async () => {
        try {
          resolve(await fn());
        } catch (err) {
          reject(err);
        }
      });

      if (this.queue.length > 10) {
        this.queue.shift();
      }

      if (!this.processing) {
        this.processQueue();
      }
    });
  }

  private async processQueue() {
    this.processing = true;
    while (this.queue.length > 0) {
      const task = this.queue.shift();
      if (task) {
        await task();
        if (this.queue.length > 0) {
          await new Promise(r => setTimeout(r, this.drainInterval));
        }
      }
    }
    this.processing = false;
  }
}
