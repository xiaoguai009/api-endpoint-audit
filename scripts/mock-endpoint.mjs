#!/usr/bin/env node
/**
 * Local mock relay for UI development and screenshots.
 * Usage: node scripts/mock-endpoint.mjs   (listens on http://127.0.0.1:8787/v1)
 *
 * Special model names:
 *   nocache   -> cache counters stay at 0 (warning)
 *   mismatch  -> response model is a different family (risk)
 *   interrupt -> SSE connection closes after the fifth content chunk (risk)
 * Keys containing "invalid" return 401; models containing "429" return 429.
 */
import http from 'node:http';

const PORT = Number(process.env.MOCK_PORT || 8787);
const OUTPUT = `OK ${Array.from({ length: 40 }, (_, index) => index + 1).join(' ')}`;
const CHUNKS = [];
for (let index = 0; index < OUTPUT.length; index += 11) {
  CHUNKS.push(OUTPUT.slice(index, index + 11));
}
const COMPLETION_TOKENS = 46;
const cacheSeen = new Map();
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function cors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, GET, OPTIONS');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'authorization, content-type, x-api-key, anthropic-version, anthropic-dangerous-direct-browser-access',
  );
}

function json(res, status, body) {
  cors(res);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(body));
}

async function readBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return Buffer.concat(chunks).toString('utf8');
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') {
    cors(res);
    res.writeHead(204);
    res.end();
    return;
  }
  if (req.method === 'GET' && req.url === '/health') {
    json(res, 200, { ok: true, service: 'api-endpoint-audit-mock' });
    return;
  }
  if (req.method !== 'POST' || req.url !== '/v1/chat/completions') {
    json(res, 404, { error: { message: 'mock: route not found', type: 'not_found' } });
    return;
  }

  const auth = String(req.headers.authorization || '');
  const key = auth.replace(/^Bearer\s+/i, '').trim();
  if (!key || key.includes('invalid')) {
    json(res, 401, { error: { message: 'mock: invalid API key', type: 'authentication_error' } });
    return;
  }

  let body;
  try {
    body = JSON.parse(await readBody(req));
  } catch {
    json(res, 400, { error: { message: 'mock: invalid JSON', type: 'invalid_request_error' } });
    return;
  }

  const model = String(body.model || 'gpt-4o-mini');
  if (model.includes('404')) {
    json(res, 404, { error: { message: 'mock: model or route not found', type: 'not_found' } });
    return;
  }
  if (model.includes('429')) {
    json(res, 429, { error: { message: 'mock: rate limit exceeded', type: 'rate_limit_error' } });
    return;
  }
  if (model.includes('html')) {
    cors(res);
    res.writeHead(502, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end('<!doctype html><html><head><title>Mock Upstream Error</title></head><body>Bad gateway</body></html>');
    return;
  }

  const messages = Array.isArray(body.messages) ? body.messages : [];
  let promptChars = 0;
  for (const message of messages) {
    if (typeof message.content === 'string') promptChars += message.content.length;
  }
  const promptTokens = Math.round(promptChars / 4) + 24;
  const totalTokens = promptTokens + COMPLETION_TOKENS;

  const wantsNoCache = model.includes('nocache');
  const isMismatch = model.includes('mismatch');
  const isInterrupt = model.includes('interrupt');
  const responseModel = isMismatch ? 'claude-3-5-sonnet-20241022' : model;
  const cacheKey = JSON.stringify(messages);
  const seen = cacheSeen.get(cacheKey) ?? 0;
  cacheSeen.set(cacheKey, seen + 1);
  const cachedTokens = wantsNoCache ? 0 : seen > 0 ? Math.floor(promptTokens * 0.82) : 0;

  if (!body.stream) {
    await sleep(180);
    json(res, 200, {
      id: `chatcmpl-mock-${Date.now()}`,
      object: 'chat.completion',
      created: Math.floor(Date.now() / 1000),
      model: responseModel,
      choices: [{ index: 0, message: { role: 'assistant', content: OUTPUT }, finish_reason: 'stop' }],
      usage: {
        prompt_tokens: promptTokens,
        completion_tokens: COMPLETION_TOKENS,
        total_tokens: totalTokens,
        prompt_tokens_details: { cached_tokens: cachedTokens },
      },
    });
    return;
  }

  cors(res);
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache',
    'X-Request-Id': `req-mock-${Date.now()}`,
  });
  const send = (payload) => res.write(`data: ${JSON.stringify(payload)}\n\n`);
  const id = `chatcmpl-mock-${Date.now()}`;

  send({
    id,
    object: 'chat.completion.chunk',
    model: responseModel,
    choices: [{ index: 0, delta: { role: 'assistant', content: '' }, finish_reason: null }],
  });
  await sleep(240);

  for (let index = 0; index < CHUNKS.length; index += 1) {
    if (isInterrupt && index === 5) {
      res.destroy();
      return;
    }
    send({
      id,
      object: 'chat.completion.chunk',
      model: responseModel,
      choices: [{ index: 0, delta: { content: CHUNKS[index] }, finish_reason: null }],
    });
    await sleep(62 + (index % 3) * 12);
  }

  send({
    id,
    object: 'chat.completion.chunk',
    model: responseModel,
    choices: [{ index: 0, delta: {}, finish_reason: 'stop' }],
  });
  send({
    id,
    object: 'chat.completion.chunk',
    model: responseModel,
    choices: [],
    usage: {
      prompt_tokens: promptTokens,
      completion_tokens: COMPLETION_TOKENS,
      total_tokens: totalTokens,
      prompt_tokens_details: { cached_tokens: cachedTokens },
    },
  });
  res.write('data: [DONE]\n\n');
  res.end();
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`mock endpoint ready: http://127.0.0.1:${PORT}/v1 (POST /chat/completions)`);
});
