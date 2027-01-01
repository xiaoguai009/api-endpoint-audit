import { extractErrorDetails, limitText, redactSecrets } from './redact';
import type {
  NormalizedUsage,
  ProbeFailure,
  ProbeResult,
  ResolvedProtocol,
  TpsBasis,
  TimelinePoint,
} from './types';
import { buildEndpoint } from './url';
import { estimateTokensFromCounts, mergeUsage, normalizeUsage } from './usage';

export class AuditCancelledError extends Error {
  constructor() {
    super('Audit cancelled');
    this.name = 'AuditCancelledError';
  }
}

export interface ProbePromptInput {
  system: string;
  user: string;
  longPrefix: boolean;
}

export interface RunProbeOptions {
  baseUrl: string;
  apiKey: string;
  model: string;
  protocol: ResolvedProtocol;
  prompt: ProbePromptInput;
  maxTokens: number;
  timeoutMs: number;
  stream: boolean;
  signal?: AbortSignal;
  onHeaders?: (info: { httpStatus: number; protocol: ResolvedProtocol }) => void;
}

interface SseEvent {
  event: string;
  data: string;
}

interface StreamState {
  output: string;
  outputAscii: number;
  outputNonAscii: number;
  responseModel: string | null;
  requestId: string | null;
  usage: NormalizedUsage | null;
  finishReason: string | null;
  terminal: boolean;
  validEvents: number;
  malformedEvents: number;
  contentChunks: number;
  firstTokenAt: number | null;
  timeline: TimelinePoint[];
  failure: ProbeFailure | null;
  interrupted: boolean;
  rawSample: string;
}

const now = (): number => performance.now();
const round1 = (value: number): number => Math.round(value * 10) / 10;
const round2 = (value: number): number => Math.round(value * 100) / 100;

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function asRecord(value: unknown): Record<string, unknown> {
  return isRecord(value) ? value : {};
}

function asString(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

function asNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/** GPT-5 / o-series 的 Chat Completions 请求使用 max_completion_tokens。 */
export function usesMaxCompletionTokens(model: string): boolean {
  return /^(?:o[1-4](?:[-.]|$)|gpt-5(?:[-.]|$))/i.test(model.trim());
}

export function buildProbeRequest(options: RunProbeOptions): { url: string; init: RequestInit } {
  const { protocol, model, prompt, maxTokens, stream, apiKey } = options;
  const url = buildEndpoint(options.baseUrl, protocol);
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: stream ? 'text/event-stream' : 'application/json',
  };
  let body: Record<string, unknown>;

  if (protocol === 'anthropic') {
    headers['x-api-key'] = apiKey;
    headers['anthropic-version'] = '2023-06-01';
    headers['anthropic-dangerous-direct-browser-access'] = 'true';
    body = {
      model,
      max_tokens: maxTokens,
      stream,
      messages: [{ role: 'user', content: prompt.user }],
      system: prompt.longPrefix
        ? [
            {
              type: 'text',
              text: prompt.system,
              cache_control: { type: 'ephemeral' },
            },
          ]
        : prompt.system,
    };
  } else if (protocol === 'openai-responses') {
    headers.Authorization = `Bearer ${apiKey}`;
    body = {
      model,
      instructions: prompt.system,
      input: prompt.user,
      max_output_tokens: maxTokens,
      stream,
    };
  } else {
    headers.Authorization = `Bearer ${apiKey}`;
    const tokenField = usesMaxCompletionTokens(model) ? 'max_completion_tokens' : 'max_tokens';
    body = {
      model,
      messages: [
        { role: 'system', content: prompt.system },
        { role: 'user', content: prompt.user },
      ],
      [tokenField]: maxTokens,
      stream,
    };
    if (stream) body.stream_options = { include_usage: true };
  }

  return { url, init: { method: 'POST', headers, body: JSON.stringify(body), signal: undefined } };
}

function createSseDecoder(onEvent: (event: SseEvent) => void) {
  let buffer = '';
  let eventName = '';
  let dataLines: string[] = [];

  const dispatch = () => {
    if (dataLines.length > 0) {
      const data = dataLines.join('\n');
      const name = eventName || 'message';
      onEvent({ event: name, data });
    }
    eventName = '';
    dataLines = [];
  };

  const handleLine = (line: string) => {
    if (line === '') {
      dispatch();
      return;
    }
    if (line.startsWith(':')) return;
    const colon = line.indexOf(':');
    const field = colon === -1 ? line : line.slice(0, colon);
    let value = colon === -1 ? '' : line.slice(colon + 1);
    if (value.startsWith(' ')) value = value.slice(1);
    if (field === 'event') eventName = value;
    else if (field === 'data') dataLines.push(value);
  };

  return {
    feed(chunk: string) {
      buffer += chunk;
      let newline = buffer.indexOf('\n');
      while (newline !== -1) {
        let line = buffer.slice(0, newline);
        buffer = buffer.slice(newline + 1);
        if (line.endsWith('\r')) line = line.slice(0, -1);
        handleLine(line);
        newline = buffer.indexOf('\n');
      }
    },
    flush() {
      if (buffer.length > 0) {
        let line = buffer;
        buffer = '';
        if (line.endsWith('\r')) line = line.slice(0, -1);
        handleLine(line);
      }
      dispatch();
    },
  };
}

function extractContentText(content: unknown): string {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  let text = '';
  for (const part of content) {
    if (typeof part === 'string') {
      text += part;
    } else if (isRecord(part)) {
      if (typeof part.text === 'string') text += part.text;
      else if (typeof part.content === 'string') text += part.content;
    }
  }
  return text;
}

function extractResponsesOutputText(response: Record<string, unknown>): string {
  const direct = asString(response.output_text);
  if (direct) return direct;
  let text = '';
  const output = Array.isArray(response.output) ? response.output : [];
  for (const item of output) {
    const record = asRecord(item);
    text += extractContentText(record.content);
  }
  return text;
}

function extractRequestId(headers: Headers, record?: Record<string, unknown>): string | null {
  const fromHeader =
    headers.get('x-request-id') ||
    headers.get('request-id') ||
    headers.get('anthropic-request-id') ||
    headers.get('openai-request-id') ||
    headers.get('x-amzn-requestid');
  const candidate = fromHeader || asString(record?.id) || null;
  return candidate ? limitText(candidate.replace(/[^\x20-\x7e]/g, ''), 120) : null;
}

function providerFailureFromPayload(
  payload: Record<string, unknown>,
  apiKey: string,
  httpStatus: number | null = 200,
): ProbeFailure | null {
  const error = payload.error;
  if (!error) return null;
  let message: string | null = null;
  if (typeof error === 'string') message = error;
  else if (isRecord(error)) {
    message =
      asString(error.message) ||
      asString(error.type) ||
      asString(error.code) ||
      null;
  }
  return {
    kind: 'stream',
    code: 'stream_error',
    httpStatus,
    message: message ? limitText(redactSecrets(message, apiKey), 240) : null,
    rawExcerpt: limitText(redactSecrets(JSON.stringify(payload), apiKey), 600),
    htmlTitle: null,
  };
}

function isHtmlBody(body: string, contentType: string | null): boolean {
  const mime = (contentType || '').toLowerCase();
  if (mime.includes('text/html') || mime.includes('application/xhtml')) return true;
  return /^\s*(?:<!doctype\s+html|<html[\s>])/i.test(body);
}

function createInitialResult(options: RunProbeOptions, endpoint: string): ProbeResult {
  return {
    ok: false,
    streamRequested: options.stream,
    streamDetected: false,
    protocol: options.protocol,
    endpoint,
    httpStatus: null,
    contentType: null,
    headersMs: null,
    ttftMs: null,
    totalMs: 0,
    firstTokenDelayMs: null,
    streamSupported: false,
    streamInterrupted: false,
    bufferingSuspected: false,
    finishReason: null,
    responseModel: null,
    requestId: null,
    usage: null,
    usageFrom: 'none',
    outputPreview: '',
    outputChars: 0,
    outputEstimateTokens: 0,
    chunkCount: 0,
    eventCount: 0,
    maxGapMs: null,
    timeline: [],
    tps: null,
    tpsBasis: 'none',
    tpsEstimated: false,
    htmlError: false,
    failure: null,
  };
}

function createStreamState(): StreamState {
  return {
    output: '',
    outputAscii: 0,
    outputNonAscii: 0,
    responseModel: null,
    requestId: null,
    usage: null,
    finishReason: null,
    terminal: false,
    validEvents: 0,
    malformedEvents: 0,
    contentChunks: 0,
    firstTokenAt: null,
    timeline: [],
    failure: null,
    interrupted: false,
    rawSample: '',
  };
}

function appendText(
  state: StreamState,
  text: string,
  timestamp: number,
  startAt: number,
  recordTiming: boolean,
): void {
  if (!text) return;
  state.output += text;
  for (const char of text) {
    if (char.codePointAt(0)! <= 0x7f) state.outputAscii += 1;
    else state.outputNonAscii += 1;
  }
  state.contentChunks += 1;
  if (!recordTiming) return;
  const visible = /\S/.test(text);
  if (state.firstTokenAt === null) {
    if (visible) {
      state.firstTokenAt = timestamp;
      state.timeline.push({ t: round1(timestamp - startAt), chars: state.output.length });
    }
  } else {
    state.timeline.push({ t: round1(timestamp - startAt), chars: state.output.length });
  }
}

function finalizeResult(
  base: ProbeResult,
  state: StreamState,
  options: RunProbeOptions,
  startAt: number,
  endAt: number,
): ProbeResult {
  const result: ProbeResult = { ...base };
  const totalMs = Math.max(0.1, round1(endAt - startAt));
  result.totalMs = totalMs;
  result.httpStatus = base.httpStatus;
  result.contentType = base.contentType;
  result.headersMs = base.headersMs;
  result.responseModel = state.responseModel ? limitText(state.responseModel, 160) : null;
  result.requestId = state.requestId ?? base.requestId;
  result.finishReason = state.finishReason;
  result.usage = state.usage;
  result.chunkCount = state.contentChunks;
  result.eventCount = state.validEvents;
  result.outputChars = state.output.length;
  result.outputEstimateTokens =
    state.output.length > 0 ? estimateTokensFromCounts(state.outputAscii, state.outputNonAscii) : 0;
  result.outputPreview = state.output
    ? limitText(redactSecrets(state.output.replace(/\s+/g, ' ').trim(), options.apiKey), 280)
    : '';
  result.timeline = state.timeline;

  let failure = state.failure;
  const sse = base.streamDetected;
  if (sse && !failure && !state.terminal) {
    if (state.validEvents === 0) {
      failure = {
        kind: 'parse',
        code: 'parse',
        httpStatus: base.httpStatus,
        message: null,
        rawExcerpt: state.rawSample
          ? limitText(redactSecrets(state.rawSample, options.apiKey), 600)
          : null,
        htmlTitle: null,
      };
    } else {
      failure = {
        kind: 'stream',
        code: 'stream_interrupted',
        httpStatus: base.httpStatus,
        message: null,
        rawExcerpt: null,
        htmlTitle: null,
      };
    }
  }

  if (state.firstTokenAt !== null) {
    result.ttftMs = round1(state.firstTokenAt - startAt);
    result.firstTokenDelayMs = round1(endAt - state.firstTokenAt);
  }

  if (state.timeline.length >= 2) {
    let maxGap = 0;
    for (let i = 1; i < state.timeline.length; i += 1) {
      maxGap = Math.max(maxGap, state.timeline[i].t - state.timeline[i - 1].t);
    }
    result.maxGapMs = round1(maxGap);
  }

  const reportedCompletion = state.usage?.completionTokens ?? null;
  if (
    sse &&
    state.firstTokenAt !== null &&
    state.firstTokenAt >= 0 &&
    result.firstTokenDelayMs !== null &&
    result.firstTokenDelayMs < 20 &&
    (state.contentChunks >= 2 || (reportedCompletion ?? result.outputEstimateTokens) >= 12)
  ) {
    result.bufferingSuspected = true;
  }

  result.failure = failure;
  result.ok = failure === null;
  result.streamDetected = sse;
  result.streamSupported = sse && result.ok;
  result.streamInterrupted =
    state.interrupted || (failure?.kind === 'stream' && failure.code === 'stream_interrupted');
  result.usageFrom = state.usage ? (options.stream && sse ? 'stream' : 'non-stream') : 'none';

  // TPS：优先使用服务端返回的 output tokens；缺失时明确标记为估算。
  let completionForTps = reportedCompletion;
  let estimated = false;
  if ((completionForTps === null || completionForTps === 0) && state.output.trim().length > 0) {
    completionForTps = result.outputEstimateTokens;
    estimated = true;
  }
  if (result.ok && completionForTps !== null && completionForTps > 0 && totalMs > 0) {
    const generationMs =
      state.firstTokenAt !== null ? Math.max(0, endAt - state.firstTokenAt) : 0;
    const canUseGeneration =
      state.firstTokenAt !== null &&
      generationMs >= 50 &&
      !result.bufferingSuspected &&
      options.stream;
    let basis: TpsBasis;
    if (canUseGeneration) {
      result.tps = round2(completionForTps / (generationMs / 1000));
      basis = estimated ? 'estimated-generation' : 'generation';
    } else {
      result.tps = round2(completionForTps / (totalMs / 1000));
      basis = estimated ? 'estimated-total' : 'total';
    }
    result.tpsBasis = basis;
    result.tpsEstimated = estimated;
  }

  return result;
}

/**
 * Send one probe request. Network/protocol failures are returned as a structured
 * ProbeResult; only an explicit user cancellation is thrown.
 */
export async function runProbe(options: RunProbeOptions): Promise<ProbeResult> {
  const { url, init } = buildProbeRequest(options);
  const startedAt = now();
  const base = createInitialResult(options, url);
  const controller = new AbortController();
  let timedOut = false;
  let externallyAborted = false;

  if (options.signal?.aborted) throw new AuditCancelledError();
  const timeoutId = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, Math.max(1000, options.timeoutMs));
  const onExternalAbort = () => {
    externallyAborted = true;
    controller.abort();
  };
  options.signal?.addEventListener('abort', onExternalAbort, { once: true });

  const finishTime = () => now();

  try {
    let response: Response;
    try {
      response = await fetch(url, { ...init, signal: controller.signal });
    } catch (error) {
      if (externallyAborted || options.signal?.aborted) throw new AuditCancelledError();
      const finished = finishTime();
      base.totalMs = round1(finished - startedAt);
      if (timedOut) {
        base.failure = {
          kind: 'timeout',
          code: 'timeout',
          httpStatus: null,
          message: null,
          rawExcerpt: null,
          htmlTitle: null,
        };
      } else {
        base.failure = {
          kind: 'network',
          code: 'network',
          httpStatus: null,
          message: error instanceof Error ? limitText(error.message, 200) : null,
          rawExcerpt: null,
          htmlTitle: null,
        };
      }
      return base;
    }

    const headersAt = now();
    const rawContentType = response.headers.get('content-type') || '';
    const mime = rawContentType.split(';')[0].trim().toLowerCase();
    base.httpStatus = response.status;
    base.contentType = mime || null;
    base.headersMs = round1(headersAt - startedAt);
    base.requestId = extractRequestId(response.headers);
    options.onHeaders?.({ httpStatus: response.status, protocol: options.protocol });

    if (!response.ok) {
      let body = '';
      try {
        body = await response.text();
      } catch {
        body = '';
      }
      if (externallyAborted || options.signal?.aborted) throw new AuditCancelledError();
      const finished = finishTime();
      base.totalMs = round1(finished - startedAt);
      const details = extractErrorDetails(body, options.apiKey, rawContentType);
      base.failure = {
        kind: 'http',
        code: `http_${response.status}`,
        httpStatus: response.status,
        ...details,
      };
      base.htmlError = isHtmlBody(body, rawContentType);
      return base;
    }

    const isSse = mime.includes('text/event-stream');
    if (!isSse) {
      let body = '';
      try {
        body = await response.text();
      } catch (error) {
        if (externallyAborted || options.signal?.aborted) throw new AuditCancelledError();
        const finished = finishTime();
        base.totalMs = round1(finished - startedAt);
        base.failure = {
          kind: timedOut ? 'timeout' : 'network',
          code: timedOut ? 'timeout' : 'network',
          httpStatus: response.status,
          message: error instanceof Error ? limitText(error.message, 200) : null,
          rawExcerpt: null,
          htmlTitle: null,
        };
        return base;
      }
      const endAt = finishTime();
      if (isHtmlBody(body, rawContentType)) {
        const details = extractErrorDetails(body, options.apiKey, rawContentType);
        base.htmlError = true;
        base.totalMs = round1(endAt - startedAt);
        base.failure = {
          kind: 'html',
          code: 'html_response',
          httpStatus: response.status,
          ...details,
        };
        return base;
      }

      const state = createStreamState();
      let payload: unknown;
      try {
        payload = JSON.parse(body);
      } catch {
        base.totalMs = round1(endAt - startedAt);
        base.failure = {
          kind: 'parse',
          code: 'parse',
          httpStatus: response.status,
          message: null,
          rawExcerpt: body ? limitText(redactSecrets(body, options.apiKey), 600) : null,
          htmlTitle: null,
        };
        return base;
      }
      if (!isRecord(payload)) {
        base.totalMs = round1(endAt - startedAt);
        base.failure = {
          kind: 'parse',
          code: 'parse',
          httpStatus: response.status,
          message: null,
          rawExcerpt: limitText(redactSecrets(body, options.apiKey), 600),
          htmlTitle: null,
        };
        return base;
      }

      state.validEvents = 1;
      state.requestId = base.requestId || extractRequestId(response.headers, payload);
      const errorFailure = providerFailureFromPayload(payload, options.apiKey, response.status);
      if (errorFailure) {
        state.failure = errorFailure;
        state.responseModel = asString(payload.model);
        return finalizeResult(base, state, options, startedAt, endAt);
      }

      if (options.protocol === 'openai-chat') {
        const choices = Array.isArray(payload.choices) ? payload.choices : [];
        if (choices.length === 0) {
          state.malformedEvents = 1;
        } else {
          const choice = asRecord(choices[0]);
          const message = asRecord(choice.message);
          const text = extractContentText(message.content);
          if (text) appendText(state, text, endAt, startedAt, false);
          state.finishReason = asString(choice.finish_reason);
        }
        state.responseModel = asString(payload.model);
        state.usage = normalizeUsage(payload.usage, 'openai-chat');
      } else if (options.protocol === 'openai-responses') {
        if (
          payload.model === undefined &&
          payload.output === undefined &&
          payload.output_text === undefined &&
          payload.status === undefined
        ) {
          state.malformedEvents = 1;
        }
        state.responseModel = asString(payload.model);
        const text = extractResponsesOutputText(payload);
        if (text) appendText(state, text, endAt, startedAt, false);
        state.finishReason = asString(payload.status);
        state.usage = normalizeUsage(payload.usage, 'openai-responses');
      } else {
        if (!Array.isArray(payload.content) && payload.stop_reason === undefined) {
          state.malformedEvents = 1;
        }
        state.responseModel = asString(payload.model);
        const content = Array.isArray(payload.content) ? payload.content : [];
        let text = '';
        for (const block of content) {
          const record = asRecord(block);
          if (record.type === 'text' && typeof record.text === 'string') text += record.text;
        }
        if (text) appendText(state, text, endAt, startedAt, false);
        state.finishReason = asString(payload.stop_reason);
        state.usage = normalizeUsage(payload.usage, 'anthropic');
      }

      if (state.malformedEvents > 0 || state.output.length === 0) {
        // A valid 200 JSON without a recognizable payload is treated as a protocol mismatch.
        if (state.malformedEvents > 0) {
          state.failure = {
            kind: 'parse',
            code: 'parse',
            httpStatus: response.status,
            message: null,
            rawExcerpt: limitText(redactSecrets(body, options.apiKey), 600),
            htmlTitle: null,
          };
        }
      }
      state.terminal = true;
      return finalizeResult(base, state, options, startedAt, endAt);
    }

    // ---- SSE 流式路径 ----
    base.streamDetected = true;
    const state = createStreamState();
    const decoder = new TextDecoder();
    const reader = response.body?.getReader();
    if (!reader) {
      base.totalMs = round1(finishTime() - startedAt);
      base.failure = {
        kind: 'parse',
        code: 'parse',
        httpStatus: response.status,
        message: 'Empty response body',
        rawExcerpt: null,
        htmlTitle: null,
      };
      return base;
    }

    let stopReading = false;
    const handleEvent = (sse: SseEvent, timestamp: number) => {
      const data = sse.data;
      if (!data) return;
      if (state.rawSample.length < 600) {
        state.rawSample = `${state.rawSample}${data}\n`.slice(0, 800);
      }

      if (options.protocol === 'openai-chat') {
        if (data.trim() === '[DONE]') {
          state.validEvents += 1;
          state.terminal = true;
          stopReading = true;
          return;
        }
        let payload: unknown;
        try {
          payload = JSON.parse(data);
        } catch {
          state.malformedEvents += 1;
          return;
        }
        if (!isRecord(payload)) {
          state.malformedEvents += 1;
          return;
        }
        state.validEvents += 1;
        if (!state.responseModel && typeof payload.model === 'string') {
          state.responseModel = payload.model;
        }
        if (isRecord(payload.usage)) {
          const normalized = normalizeUsage(payload.usage, 'openai-chat');
          if (normalized) state.usage = normalized;
        }
        if (payload.error) {
          state.failure = providerFailureFromPayload(payload, options.apiKey, base.httpStatus);
          return;
        }
        const choices = Array.isArray(payload.choices) ? payload.choices : [];
        if (choices.length > 0) {
          const choice = asRecord(choices[0]);
          if (typeof choice.finish_reason === 'string' && choice.finish_reason) {
            state.finishReason = choice.finish_reason;
            // 兼容只发 finish_reason、随后直接关闭连接而不发 [DONE] 的中转站。
            // 不立即停止读取，因为 usage 可能出现在 finish_reason 之后的独立分片中。
            state.terminal = true;
          }
          const delta = isRecord(choice.delta) ? choice.delta : asRecord(choice.message);
          const text = extractContentText(delta.content);
          if (text) appendText(state, text, timestamp, startedAt, true);
        }
        return;
      }

      let payload: unknown;
      try {
        payload = JSON.parse(data);
      } catch {
        state.malformedEvents += 1;
        return;
      }
      if (!isRecord(payload)) {
        state.malformedEvents += 1;
        return;
      }
      state.validEvents += 1;
      const type = asString(payload.type) || sse.event;

      if (options.protocol === 'openai-responses') {
        if (type === 'response.created' || type === 'response.in_progress') {
          const response = asRecord(payload.response);
          if (!state.responseModel && typeof response.model === 'string') {
            state.responseModel = response.model;
          }
          if (!state.requestId && typeof response.id === 'string') state.requestId = response.id;
        } else if (type === 'response.output_text.delta') {
          const delta = asString(payload.delta);
          if (delta) appendText(state, delta, timestamp, startedAt, true);
        } else if (type === 'response.output_text.done') {
          // 某些兼容网关不发 delta，只在 done 事件里给完整文本。
          const text = asString(payload.text);
          if (text && state.output.trim().length === 0) {
            appendText(state, text, timestamp, startedAt, true);
          }
        } else if (type === 'response.completed' || type === 'response.incomplete') {
          const response = asRecord(payload.response);
          if (!state.responseModel && typeof response.model === 'string') {
            state.responseModel = response.model;
          }
          const normalized = normalizeUsage(response.usage, 'openai-responses');
          if (normalized) state.usage = normalized;
          if (state.output.trim().length === 0) {
            const text = extractResponsesOutputText(response);
            if (text) appendText(state, text, timestamp, startedAt, true);
          }
          state.finishReason =
            asString(response.status) || (type === 'response.completed' ? 'completed' : 'incomplete');
          if (type === 'response.completed' || type === 'response.incomplete') {
            state.terminal = true;
            stopReading = true;
          }
        } else if (type === 'response.failed') {
          const response = asRecord(payload.response);
          const error = response.error ?? payload.error ?? { message: 'response.failed' };
          state.failure = providerFailureFromPayload({ error }, options.apiKey, base.httpStatus);
        } else if (type === 'error') {
          const error = payload.error ?? payload.message ?? payload;
          state.failure = providerFailureFromPayload({ error }, options.apiKey, base.httpStatus);
        }
        return;
      }

      // Anthropic Messages SSE
      if (type === 'message_start') {
        const message = asRecord(payload.message);
        if (!state.responseModel && typeof message.model === 'string') {
          state.responseModel = message.model;
        }
        if (!state.requestId && typeof message.id === 'string') state.requestId = message.id;
        state.usage = mergeUsage(state.usage, message.usage, 'anthropic');
      } else if (type === 'content_block_start') {
        const block = asRecord(payload.content_block);
        if (block.type === 'text' && typeof block.text === 'string' && block.text) {
          appendText(state, block.text, timestamp, startedAt, true);
        }
      } else if (type === 'content_block_delta') {
        const delta = asRecord(payload.delta);
        if (delta.type === 'text_delta' && typeof delta.text === 'string') {
          appendText(state, delta.text, timestamp, startedAt, true);
        }
      } else if (type === 'message_delta') {
        const delta = asRecord(payload.delta);
        if (typeof delta.stop_reason === 'string' && delta.stop_reason) {
          state.finishReason = delta.stop_reason;
        }
        state.usage = mergeUsage(state.usage, payload.usage, 'anthropic');
      } else if (type === 'message_stop') {
        state.terminal = true;
        if (!state.finishReason) state.finishReason = 'stop';
        stopReading = true;
      } else if (type === 'error') {
        const error = payload.error ?? payload;
        state.failure = providerFailureFromPayload({ error }, options.apiKey, base.httpStatus);
      }
    };

    const sseDecoder = createSseDecoder((event) => handleEvent(event, now()));
    try {
      while (!stopReading) {
        const { value, done } = await reader.read();
        if (done) {
          sseDecoder.feed(decoder.decode());
          sseDecoder.flush();
          break;
        }
        if (value) sseDecoder.feed(decoder.decode(value, { stream: true }));
        if (externallyAborted || options.signal?.aborted) throw new AuditCancelledError();
      }
      if (stopReading) {
        await reader.cancel().catch(() => undefined);
      }
    } catch (error) {
      if (externallyAborted || options.signal?.aborted) throw new AuditCancelledError();
      if (error instanceof AuditCancelledError) throw error;
      // HTTP 响应头已到达并进入了 SSE 读取阶段：此时连接中断应归类为
      // stream_interrupted（而不是“无法连接”），超时则单独归类。
      const failure: ProbeFailure = timedOut
        ? {
            kind: 'timeout',
            code: 'timeout',
            httpStatus: base.httpStatus,
            message: error instanceof Error ? limitText(error.message, 200) : null,
            rawExcerpt: null,
            htmlTitle: null,
          }
        : {
            kind: 'stream',
            code: 'stream_interrupted',
            httpStatus: base.httpStatus,
            message: error instanceof Error ? limitText(error.message, 200) : null,
            rawExcerpt: null,
            htmlTitle: null,
          };
      state.failure = failure;
      state.interrupted = state.firstTokenAt !== null || state.validEvents > 0;
    }

    if (state.requestId && !base.requestId) base.requestId = limitText(state.requestId, 120);
    const endAt = finishTime();
    return finalizeResult(base, state, options, startedAt, endAt);
  } catch (error) {
    if (error instanceof AuditCancelledError) throw error;
    if (externallyAborted || options.signal?.aborted) throw new AuditCancelledError();
    base.totalMs = round1(finishTime() - startedAt);
    base.failure = {
      kind: 'network',
      code: 'network',
      httpStatus: base.httpStatus,
      message: error instanceof Error ? limitText(error.message, 200) : null,
      rawExcerpt: null,
      htmlTitle: null,
    };
    return base;
  } finally {
    clearTimeout(timeoutId);
    options.signal?.removeEventListener('abort', onExternalAbort);
  }
}
