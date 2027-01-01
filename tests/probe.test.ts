import { afterEach, describe, expect, it, vi } from 'vitest';
import { runAudit } from '../src/lib/audit';
import { buildProbePrompt, CACHEABLE_PREFIX } from '../src/lib/prompt';
import { runProbe, usesMaxCompletionTokens, type RunProbeOptions } from '../src/lib/probe';

const encoder = new TextEncoder();
const KEY = 'sk-test-secret-1234567890';

function sseResponse(chunks: string[] | Array<{ text: string; delayMs?: number }>, status = 200): Response {
  const normalized = chunks.map((item) => (typeof item === 'string' ? { text: item } : item));
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      for (const item of normalized) {
        if (item.delayMs) await new Promise((resolve) => setTimeout(resolve, item.delayMs));
        controller.enqueue(encoder.encode(item.text));
      }
      controller.close();
    },
  });
  return new Response(stream, {
    status,
    headers: { 'content-type': 'text/event-stream; charset=utf-8', 'x-request-id': 'req-test-1' },
  });
}

function jsonResponse(body: unknown, status = 200, extraHeaders: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...extraHeaders },
  });
}

function options(overrides: Partial<RunProbeOptions> = {}): RunProbeOptions {
  const prompt = buildProbePrompt(false);
  return {
    baseUrl: 'https://relay.example.com/v1',
    apiKey: KEY,
    model: 'gpt-4o-mini',
    protocol: 'openai-chat',
    prompt,
    maxTokens: 128,
    timeoutMs: 10000,
    stream: true,
    ...overrides,
  };
}

const chatChunks = [
  ': keepalive\n\n',
  'data: {"id":"chatcmpl-1","model":"gpt-4o-mini-2024-07-18","choices":[{"index":0,"delta":{"role":"assistant","content":""}}]}\n\n',
  'data: {"id":"chatcmpl-1","model":"gpt-4o-mini-2024-07-18","choices":[{"index":0,"delta":{"content":"OK 1 2"}}]}\n\n',
  'data: {"id":"chatcmpl-1","model":"gpt-4o-mini-2024-07-18","choices":[{"index":0,"delta":{"content":" 3 4"},"finish_reason":"stop"}]}\n\n',
  'data: {"id":"chatcmpl-1","model":"gpt-4o-mini-2024-07-18","choices":[],"usage":{"prompt_tokens":120,"completion_tokens":8,"total_tokens":128,"prompt_tokens_details":{"cached_tokens":64}}}\n\n',
  'data: [DONE]\n\n',
];

describe('runProbe — OpenAI Chat Completions streaming', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('parses SSE split across arbitrary chunks, records usage and cache counters', async () => {
    const fetchMock = vi.fn().mockResolvedValue(sseResponse(chatChunks));
    vi.stubGlobal('fetch', fetchMock);
    const result = await runProbe(options());
    expect(result.ok).toBe(true);
    expect(result.httpStatus).toBe(200);
    expect(result.streamDetected).toBe(true);
    expect(result.streamSupported).toBe(true);
    expect(result.streamInterrupted).toBe(false);
    expect(result.finishReason).toBe('stop');
    expect(result.responseModel).toBe('gpt-4o-mini-2024-07-18');
    expect(result.outputPreview).toBe('OK 1 2 3 4');
    expect(result.chunkCount).toBe(2);
    expect(result.timeline).toHaveLength(2);
    expect(result.ttftMs).not.toBeNull();
    expect(result.usage).toMatchObject({
      promptTokens: 120,
      completionTokens: 8,
      totalTokens: 128,
      cachedTokens: 64,
      hasCacheField: true,
    });
    expect(result.usageFrom).toBe('stream');
    expect(result.requestId).toBe('req-test-1');
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://relay.example.com/v1/chat/completions');
    expect((init.headers as Record<string, string>).Authorization).toBe(`Bearer ${KEY}`);
    const body = JSON.parse(String(init.body));
    expect(body.stream).toBe(true);
    expect(body.stream_options).toEqual({ include_usage: true });
    expect(body.max_tokens).toBe(128);
  });

  it('uses max_completion_tokens for GPT-5 and o-series models', () => {
    expect(usesMaxCompletionTokens('gpt-5-mini')).toBe(true);
    expect(usesMaxCompletionTokens('o3-mini')).toBe(true);
    expect(usesMaxCompletionTokens('gpt-4o-mini')).toBe(false);
    expect(usesMaxCompletionTokens('openai/gpt-5')).toBe(false);
  });

  it('accepts finish_reason followed by a clean EOF even when the relay omits [DONE]', async () => {
    const noDoneMarker = [
      chatChunks[1],
      chatChunks[2],
      'data: {"model":"gpt-4o-mini-2024-07-18","choices":[{"index":0,"delta":{"content":" 3 4"},"finish_reason":"stop"}]}\n\n',
    ];
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(sseResponse(noDoneMarker)));
    const result = await runProbe(options());
    expect(result.ok).toBe(true);
    expect(result.streamInterrupted).toBe(false);
    expect(result.finishReason).toBe('stop');
    expect(result.outputPreview).toBe('OK 1 2 3 4');
    expect(result.usage).toBeNull();
  });
});

describe('runProbe — Anthropic Messages streaming', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('merges input/cache/output usage and sends explicit cache_control', async () => {
    const events = [
      'event: message_start\ndata: {"type":"message_start","message":{"id":"msg_1","model":"claude-sonnet-4-5","usage":{"input_tokens":100,"cache_creation_input_tokens":40,"cache_read_input_tokens":5200,"output_tokens":1}}}\n\n',
      'event: content_block_delta\ndata: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"OK 1"}}\n\n',
      'event: content_block_delta\ndata: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":" 2 3"}}\n\n',
      'event: message_delta\ndata: {"type":"message_delta","delta":{"stop_reason":"end_turn"},"usage":{"output_tokens":12}}\n\n',
      'event: message_stop\ndata: {"type":"message_stop"}\n\n',
    ];
    const fetchMock = vi.fn().mockResolvedValue(sseResponse(events));
    vi.stubGlobal('fetch', fetchMock);
    const result = await runProbe(
      options({
        protocol: 'anthropic',
        model: 'claude-sonnet-4-5',
        prompt: buildProbePrompt(true),
      }),
    );
    expect(result.ok).toBe(true);
    expect(result.outputPreview).toBe('OK 1 2 3');
    expect(result.responseModel).toBe('claude-sonnet-4-5');
    expect(result.finishReason).toBe('end_turn');
    expect(result.usage).toMatchObject({
      promptTokens: 5340,
      completionTokens: 12,
      totalTokens: 5352,
      cachedTokens: 5200,
      cacheCreationTokens: 40,
      hasCacheField: true,
    });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://relay.example.com/v1/messages');
    const headers = init.headers as Record<string, string>;
    expect(headers['x-api-key']).toBe(KEY);
    expect(headers['anthropic-version']).toBe('2023-06-01');
    expect(headers['anthropic-dangerous-direct-browser-access']).toBe('true');
    const body = JSON.parse(String(init.body));
    expect(body.system[0].cache_control).toEqual({ type: 'ephemeral' });
    expect(body.system[0].text).toContain('END OF REFERENCE PREFIX');
    expect(body.messages[0].role).toBe('user');
  });
});

describe('runProbe — OpenAI Responses streaming', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('reads output_text.delta and usage from response.completed', async () => {
    const events = [
      'event: response.created\ndata: {"type":"response.created","response":{"id":"resp_1","model":"gpt-5-mini","status":"in_progress"}}\n\n',
      'event: response.output_text.delta\ndata: {"type":"response.output_text.delta","delta":"OK 1 2"}\n\n',
      'event: response.output_text.delta\ndata: {"type":"response.output_text.delta","delta":" 3 4"}\n\n',
      'event: response.completed\ndata: {"type":"response.completed","response":{"id":"resp_1","model":"gpt-5-mini","status":"completed","usage":{"input_tokens":200,"output_tokens":20,"total_tokens":220,"input_tokens_details":{"cached_tokens":128}}}}\n\n',
    ];
    const fetchMock = vi.fn().mockResolvedValue(sseResponse(events));
    vi.stubGlobal('fetch', fetchMock);
    const result = await runProbe(
      options({ protocol: 'openai-responses', model: 'gpt-5-mini' }),
    );
    expect(result.ok).toBe(true);
    expect(result.outputPreview).toBe('OK 1 2 3 4');
    expect(result.responseModel).toBe('gpt-5-mini');
    expect(result.finishReason).toBe('completed');
    expect(result.usage).toMatchObject({
      promptTokens: 200,
      completionTokens: 20,
      totalTokens: 220,
      cachedTokens: 128,
      hasCacheField: true,
    });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://relay.example.com/v1/responses');
    const body = JSON.parse(String(init.body));
    expect(body).toHaveProperty('instructions');
    expect(body).toHaveProperty('input');
    expect(body.max_output_tokens).toBe(128);
    expect(body.stream).toBe(true);
  });
});

describe('failure handling', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('detects a stream that ends before any terminal event', async () => {
    const truncated = [chatChunks[0], chatChunks[1], chatChunks[2]];
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(sseResponse(truncated)));
    const result = await runProbe(options());
    expect(result.ok).toBe(false);
    expect(result.httpStatus).toBe(200);
    expect(result.streamDetected).toBe(true);
    expect(result.streamInterrupted).toBe(true);
    expect(result.failure?.code).toBe('stream_interrupted');
    expect(result.outputPreview).toBe('OK 1 2');
    expect(result.chunkCount).toBe(1);
  });

  it('detects a mid-stream transport error and keeps partial output', async () => {
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        setTimeout(() => {
          controller.enqueue(encoder.encode(chatChunks[1] + chatChunks[2]));
          setTimeout(() => controller.error(new Error('socket reset')), 5);
        }, 0);
      },
    });
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(stream, { status: 200, headers: { 'content-type': 'text/event-stream' } }),
      ),
    );
    const result = await runProbe(options());
    expect(result.ok).toBe(false);
    expect(result.streamInterrupted).toBe(true);
    expect(result.failure?.code).toBe('stream_interrupted');
    expect(result.httpStatus).toBe(200);
    expect(result.outputPreview).toBe('OK 1 2');
  });

  it('recognizes an HTML 200 response as an error page', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response('<!doctype html><html><head><title>Just a moment...</title></head><body>challenge</body></html>', {
          status: 200,
          headers: { 'content-type': 'text/html; charset=utf-8' },
        }),
      ),
    );
    const result = await runProbe(options());
    expect(result.ok).toBe(false);
    expect(result.htmlError).toBe(true);
    expect(result.failure?.kind).toBe('html');
    expect(result.failure?.code).toBe('html_response');
    expect(result.failure?.htmlTitle).toBe('Just a moment...');
  });

  it('classifies HTTP errors and redacts an echoed API key', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        jsonResponse(
          { error: { message: `rate limited for key ${KEY}`, type: 'rate_limit_error' } },
          429,
        ),
      ),
    );
    const result = await runProbe(options());
    expect(result.ok).toBe(false);
    expect(result.httpStatus).toBe(429);
    expect(result.failure?.code).toBe('http_429');
    expect(result.failure?.message).not.toContain(KEY);
    expect(result.failure?.message).toContain('[REDACTED]');
    expect(result.failure?.rawExcerpt).not.toContain(KEY);
  });

  it('classifies fetch rejections as network errors', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    const result = await runProbe(options());
    expect(result.ok).toBe(false);
    expect(result.failure?.kind).toBe('network');
    expect(result.failure?.code).toBe('network');
    expect(result.httpStatus).toBeNull();
  });

  it('reports a non-stream JSON body when the endpoint ignores stream=true', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        jsonResponse({
          id: 'chatcmpl-2',
          model: 'gpt-4o-mini',
          choices: [{ index: 0, message: { role: 'assistant', content: 'OK 1 2 3' }, finish_reason: 'stop' }],
          usage: { prompt_tokens: 80, completion_tokens: 4, total_tokens: 84 },
        }),
      ),
    );
    const result = await runProbe(options());
    expect(result.ok).toBe(true);
    expect(result.streamDetected).toBe(false);
    expect(result.ttftMs).toBeNull();
    expect(result.outputPreview).toBe('OK 1 2 3');
    expect(result.usage?.promptTokens).toBe(80);
  });
});

describe('runAudit orchestration', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('falls back from Chat to Responses on 404 and runs a non-stream cache probe', async () => {
    const calls: Array<{ url: string; body: Record<string, unknown> }> = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
      calls.push({ url, body });
      if (url.endsWith('/chat/completions')) {
        return jsonResponse({ error: { message: 'not found' } }, 404);
      }
      if (url.endsWith('/responses') && body.stream === true) {
        return sseResponse([
          'data: {"type":"response.created","response":{"id":"resp_1","model":"gpt-5-mini","status":"in_progress"}}\n\n',
          'data: {"type":"response.output_text.delta","delta":"OK 1 2 3 4"}\n\n',
          'data: {"type":"response.completed","response":{"id":"resp_1","model":"gpt-5-mini","status":"completed","usage":{"input_tokens":4200,"output_tokens":18,"total_tokens":4218,"input_tokens_details":{"cached_tokens":0}}}}\n\n',
        ]);
      }
      if (url.endsWith('/responses') && body.stream === false) {
        return jsonResponse({
          id: 'resp_2',
          model: 'gpt-5-mini',
          status: 'completed',
          output: [{ type: 'message', content: [{ type: 'output_text', text: 'OK 1 2 3 4' }] }],
          usage: {
            input_tokens: 4200,
            output_tokens: 18,
            total_tokens: 4218,
            input_tokens_details: { cached_tokens: 3800 },
          },
        });
      }
      return jsonResponse({ error: { message: 'unexpected route' } }, 500);
    });
    vi.stubGlobal('fetch', fetchMock);

    const observation = await runAudit({
      baseUrl: 'https://relay.example.com',
      apiKey: KEY,
      model: 'gpt-5-mini',
      protocol: 'auto',
      cacheProbe: true,
      maxTokens: 192,
      timeoutMs: 12000,
    });

    expect(observation.target.protocol).toBe('openai-responses');
    expect(observation.target.baseUrl).toBe('https://relay.example.com/v1');
    expect(observation.cacheProbeEnabled).toBe(true);
    expect(observation.attempts.map((item) => [item.protocol, item.httpStatus])).toEqual([
      ['openai-chat', 404],
      ['openai-responses', 200],
    ]);
    expect(observation.cache.attempted).toBe(true);
    expect(observation.cache.result?.ok).toBe(true);
    expect(observation.cache.result?.usage?.cachedTokens).toBe(3800);
    expect(calls).toHaveLength(3);
    expect(calls[2].body.stream).toBe(false);
    expect(JSON.stringify(observation)).not.toContain(KEY);
  });

  it('does not fall back on 401 and does not run a cache probe after failure', async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ error: { message: 'invalid api key' } }, 401));
    vi.stubGlobal('fetch', fetchMock);
    const observation = await runAudit({
      baseUrl: 'https://relay.example.com/v1',
      apiKey: KEY,
      model: 'gpt-4o-mini',
      protocol: 'auto',
      cacheProbe: true,
      maxTokens: 192,
      timeoutMs: 12000,
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(observation.target.protocol).toBe('openai-chat');
    expect(observation.main.ok).toBe(false);
    expect(observation.cache.attempted).toBe(false);
    expect(observation.cache.result).toBeNull();
  });

  it('uses a cacheable prefix long enough for common provider thresholds', () => {
    expect(CACHEABLE_PREFIX.length).toBeGreaterThan(16000);
    const prompt = buildProbePrompt(true);
    expect(prompt.system).toContain('END OF REFERENCE PREFIX');
  });
});
