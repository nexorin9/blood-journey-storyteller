import 'dotenv/config';
import type { LLMConfig } from '../types/index.js';

// Default configuration from environment variables
export function getDefaultLLMConfig(): LLMConfig {
  return {
    apiKey: process.env.OPENAI_API_KEY || '',
    baseURL: process.env.OPENAI_API_BASE_URL || 'https://api.openai.com/v1',
    model: process.env.LLM_MODEL || 'gpt-4o-mini',
    temperature: parseFloat(process.env.LLM_TEMPERATURE || '0.7'),
    maxTokens: parseInt(process.env.LLM_MAX_TOKENS || '2000', 10),
  };
}

// Merge user-provided config with defaults
export function mergeLLMConfig(userConfig?: Partial<LLMConfig>): LLMConfig {
  const defaults = getDefaultLLMConfig();
  if (!userConfig) {
    return defaults;
  }
  return {
    ...defaults,
    ...userConfig,
    // Ensure apiKey is always set
    apiKey: userConfig.apiKey || defaults.apiKey,
  };
}

// LLM API error class
export class LLMError extends Error {
  constructor(
    message: string,
    public statusCode?: number,
    public isRetryable: boolean = false
  ) {
    super(message);
    this.name = 'LLMError';
  }
}

// Retry configuration
const RETRY_CONFIG = {
  maxRetries: 3,
  baseDelayMs: 1000,
  maxDelayMs: 10000,
  retryableStatusCodes: [408, 429, 500, 502, 503, 504],
};

// Calculate delay with exponential backoff and jitter
function calculateRetryDelay(attempt: number): number {
  const exponentialDelay = RETRY_CONFIG.baseDelayMs * Math.pow(2, attempt);
  const jitter = Math.random() * 0.3 * exponentialDelay;
  return Math.min(exponentialDelay + jitter, RETRY_CONFIG.maxDelayMs);
}

// Check if error is retryable
function isRetryableError(statusCode?: number): boolean {
  return statusCode !== undefined && RETRY_CONFIG.retryableStatusCodes.includes(statusCode);
}

// Build OpenAI-compatible API URL
function buildAPIURL(baseURL: string, _model: string): string {
  const base = baseURL.endsWith('/') ? baseURL.slice(0, -1) : baseURL;
  return `${base}/chat/completions`;
}

// Call LLM with retry logic and timeout
export async function callLLM(
  prompt: string,
  config: LLMConfig,
  options?: {
    retry?: boolean;
    timeoutMs?: number;
  }
): Promise<string> {
  const { retry = true, timeoutMs = 60000 } = options || {};

  if (!config.apiKey) {
    throw new LLMError('API key is required. Set OPENAI_API_KEY in .env or pass --api-key');
  }

  const url = buildAPIURL(config.baseURL || 'https://api.openai.com/v1', config.model);

  const requestBody = {
    model: config.model,
    messages: [
      {
        role: 'user',
        content: prompt,
      },
    ],
    temperature: config.temperature ?? 0.7,
    max_tokens: config.maxTokens ?? 2000,
  };

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  let lastError: Error | undefined;

  for (let attempt = 0; attempt <= (retry ? RETRY_CONFIG.maxRetries : 0); attempt++) {
    if (attempt > 0) {
      // Wait before retry with exponential backoff
      const delay = calculateRetryDelay(attempt - 1);
      await new Promise((resolve) => setTimeout(resolve, delay));
    }

    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${config.apiKey}`,
        },
        body: JSON.stringify(requestBody),
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      if (!response.ok) {
        const errorBody = await response.text().catch(() => 'Unknown error');
        const retryable = isRetryableError(response.status);

        // Don't retry on auth errors
        if (response.status === 401 || response.status === 403) {
          throw new LLMError(
            `API authentication failed: ${response.status} ${response.statusText}`,
            response.status,
            false
          );
        }

        if (retryable && retry && attempt < RETRY_CONFIG.maxRetries) {
          lastError = new LLMError(
            `API request failed: ${response.status} ${response.statusText} - ${errorBody}`,
            response.status,
            true
          );
          continue;
        }

        throw new LLMError(
          `API request failed: ${response.status} ${response.statusText} - ${errorBody}`,
          response.status,
          retryable
        );
      }

      const data = (await response.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
        error?: { message?: string };
      };

      if (data.error) {
        throw new LLMError(`API error: ${data.error.message || 'Unknown error'}`);
      }

      const content = data.choices?.[0]?.message?.content;
      if (!content) {
        throw new LLMError('No content in API response');
      }

      return content;
    } catch (error) {
      clearTimeout(timeoutId);

      if (error instanceof Error) {
        if (error.name === 'AbortError') {
          throw new LLMError(`Request timeout after ${timeoutMs}ms`, undefined, true);
        }

        if (error instanceof LLMError) {
          throw error;
        }

        // Network errors are retryable
        if (retry && attempt < RETRY_CONFIG.maxRetries) {
          lastError = error;
          continue;
        }

        throw new LLMError(`Network error: ${error.message}`, undefined, true);
      }

      lastError = new LLMError('Unknown error occurred');
    }
  }

  throw lastError || new LLMError('Max retries exceeded');
}

// Streaming response handler type
export type StreamCallback = (chunk: string) => void | Promise<void>;

// Call LLM with streaming output
export async function callLLMStream(
  prompt: string,
  config: LLMConfig,
  onChunk: StreamCallback,
  options?: {
    retry?: boolean;
    timeoutMs?: number;
  }
): Promise<void> {
  const { retry = true, timeoutMs = 120000 } = options || {};

  if (!config.apiKey) {
    throw new LLMError('API key is required. Set OPENAI_API_KEY in .env or pass --api-key');
  }

  const url = buildAPIURL(config.baseURL || 'https://api.openai.com/v1', config.model);

  const requestBody = {
    model: config.model,
    messages: [
      {
        role: 'user',
        content: prompt,
      },
    ],
    temperature: config.temperature ?? 0.7,
    max_tokens: config.maxTokens ?? 2000,
    stream: true,
  };

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  let lastError: Error | undefined;

  for (let attempt = 0; attempt <= (retry ? RETRY_CONFIG.maxRetries : 0); attempt++) {
    if (attempt > 0) {
      const delay = calculateRetryDelay(attempt - 1);
      await new Promise((resolve) => setTimeout(resolve, delay));
    }

    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${config.apiKey}`,
        },
        body: JSON.stringify(requestBody),
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      if (!response.ok) {
        const errorBody = await response.text().catch(() => 'Unknown error');
        const retryable = isRetryableError(response.status);

        if (response.status === 401 || response.status === 403) {
          throw new LLMError(
            `API authentication failed: ${response.status} ${response.statusText}`,
            response.status,
            false
          );
        }

        if (retryable && retry && attempt < RETRY_CONFIG.maxRetries) {
          lastError = new LLMError(
            `API request failed: ${response.status} ${response.statusText} - ${errorBody}`,
            response.status,
            true
          );
          continue;
        }

        throw new LLMError(
          `API request failed: ${response.status} ${response.statusText} - ${errorBody}`,
          response.status,
          retryable
        );
      }

      if (!response.body) {
        throw new LLMError('Response body is null');
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();

        if (done) {
          break;
        }

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed || trimmed === 'data: [DONE]') {
            continue;
          }

          if (trimmed.startsWith('data: ')) {
            const jsonStr = trimmed.slice(6);
            try {
              const data = JSON.parse(jsonStr) as {
                choices?: Array<{
                  delta?: { content?: string };
                  finish_reason?: string;
                }>;
              };

              const content = data.choices?.[0]?.delta?.content;
              if (content) {
                await onChunk(content);
              }

              if (data.choices?.[0]?.finish_reason) {
                reader.cancel();
                return;
              }
            } catch {
              // Skip malformed JSON lines
            }
          }
        }
      }

      return;
    } catch (error) {
      clearTimeout(timeoutId);

      if (error instanceof Error) {
        if (error.name === 'AbortError') {
          throw new LLMError(`Request timeout after ${timeoutMs}ms`, undefined, true);
        }

        if (error instanceof LLMError) {
          throw error;
        }

        if (retry && attempt < RETRY_CONFIG.maxRetries) {
          lastError = error;
          continue;
        }

        throw new LLMError(`Network error: ${error.message}`, undefined, true);
      }

      lastError = new LLMError('Unknown error occurred');
    }
  }

  throw lastError || new LLMError('Max retries exceeded');
}

// Validate that the API key works by making a simple test call
export async function validateAPIKey(config: LLMConfig): Promise<boolean> {
  try {
    await callLLM('Reply with just the word "OK" if you can understand this.', config, {
      retry: false,
      timeoutMs: 10000,
    });
    return true;
  } catch {
    return false;
  }
}
