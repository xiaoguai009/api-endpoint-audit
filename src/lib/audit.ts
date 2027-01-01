import { AuditCancelledError, runProbe } from './probe';
import { buildProbePrompt, estimateProbe } from './prompt';
import {
  REPORT_SCHEMA_VERSION,
  type AttemptSummary,
  type AuditInput,
  type AuditObservation,
  type AuditProgress,
  type ProbeResult,
  type ResolvedProtocol,
} from './types';
import {
  normalizeBaseUrl,
  preferredProtocolFor,
  protocolCandidates,
} from './url';

export { AuditCancelledError };

export class AuditInputError extends Error {
  field: 'baseUrl' | 'apiKey' | 'model' | 'maxTokens' | 'timeoutMs';
  code: string;

  constructor(field: AuditInputError['field'], code: string) {
    super(`Invalid audit input: ${field} (${code})`);
    this.name = 'AuditInputError';
    this.field = field;
    this.code = code;
  }
}

export interface AuditCallbacks {
  signal?: AbortSignal;
  onProgress?: (progress: AuditProgress) => void;
}

const FALLBACK_CODES = new Set(['http_404', 'http_405', 'http_501', 'html_response']);

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

export function validateAuditInput(input: AuditInput): void {
  const normalized = normalizeBaseUrl(input.baseUrl);
  if (!normalized.ok) throw new AuditInputError('baseUrl', normalized.errorCode || 'invalid');
  if (!input.apiKey.trim()) throw new AuditInputError('apiKey', 'required');
  if (!input.model.trim()) throw new AuditInputError('model', 'required');
  if (!Number.isFinite(input.maxTokens) || input.maxTokens < 16 || input.maxTokens > 4096) {
    throw new AuditInputError('maxTokens', 'range');
  }
  if (!Number.isFinite(input.timeoutMs) || input.timeoutMs < 3000 || input.timeoutMs > 300000) {
    throw new AuditInputError('timeoutMs', 'range');
  }
}

/**
 * One-click audit orchestrator.
 * - 自动模式下依次探测协议候选；仅在 404/405/501 或 HTML 页面时回退。
 * - 主请求始终请求流式输出；缓存复测追加一次相同提示词的非流式请求。
 * - API Key 只在本次内存调用中使用，不进入返回的 observation。
 */
export async function runAudit(
  input: AuditInput,
  callbacks: AuditCallbacks = {},
): Promise<AuditObservation> {
  validateAuditInput(input);
  const { signal, onProgress } = callbacks;
  const apiKey = input.apiKey.trim();
  const model = input.model.trim();
  const normalized = normalizeBaseUrl(input.baseUrl);
  const prompt = buildProbePrompt(input.cacheProbe);
  const estimate = estimateProbe(prompt);
  const startedAtDate = new Date();
  const timeStart = performance.now();

  const preferred =
    input.protocol === 'auto'
      ? preferredProtocolFor(normalized, model)
      : input.protocol;
  const candidates: ResolvedProtocol[] =
    input.protocol === 'auto' ? protocolCandidates(preferred, normalized) : [preferred];

  onProgress?.({
    stage: 'prepare',
    totalAttempts: candidates.length,
  });

  const results: ProbeResult[] = [];
  const attempts: AttemptSummary[] = [];
  let chosen: ProbeResult | null = null;
  let firstResult: ProbeResult | null = null;

  for (let index = 0; index < candidates.length; index += 1) {
    if (signal?.aborted) throw new AuditCancelledError();
    const protocol = candidates[index];
    const attempt = index + 1;
    const totalAttempts = candidates.length;
    onProgress?.({ stage: 'connect', protocol, attempt, totalAttempts });

    const result = await runProbe({
      baseUrl: normalized.baseUrl,
      apiKey,
      model,
      protocol,
      prompt,
      maxTokens: Math.round(input.maxTokens),
      timeoutMs: input.timeoutMs,
      stream: true,
      signal,
      onHeaders: ({ httpStatus }) => {
        onProgress?.({
          stage: 'stream',
          protocol,
          attempt,
          totalAttempts,
          httpStatus,
        });
      },
    });

    results.push(result);
    if (!firstResult) firstResult = result;
    attempts.push({
      protocol,
      endpoint: result.endpoint,
      httpStatus: result.httpStatus,
      ok: result.ok,
      errorCode: result.failure?.code ?? null,
    });

    if (result.ok) {
      chosen = result;
      break;
    }

    const canFallback =
      input.protocol === 'auto' &&
      result.failure !== null &&
      FALLBACK_CODES.has(result.failure.code) &&
      index < candidates.length - 1;
    if (!canFallback) {
      chosen = result;
      break;
    }
  }

  if (!chosen) chosen = firstResult ?? results[0];
  if (!chosen) {
    // 理论上不可达：候选列表至少有一项。
    throw new Error('No protocol candidate was probed');
  }

  let cacheResult: ProbeResult | null = null;
  const shouldProbeCache = input.cacheProbe && chosen.ok;
  if (shouldProbeCache) {
    if (signal?.aborted) throw new AuditCancelledError();
    onProgress?.({ stage: 'cache', protocol: chosen.protocol });
    cacheResult = await runProbe({
      baseUrl: normalized.baseUrl,
      apiKey,
      model,
      protocol: chosen.protocol,
      prompt,
      maxTokens: Math.round(input.maxTokens),
      timeoutMs: input.timeoutMs,
      stream: false,
      signal,
    });
  }

  onProgress?.({ stage: 'score', protocol: chosen.protocol });

  const finishedAtDate = new Date();
  const observation: AuditObservation = {
    schemaVersion: REPORT_SCHEMA_VERSION,
    startedAt: startedAtDate.toISOString(),
    finishedAt: finishedAtDate.toISOString(),
    durationMs: round1(performance.now() - timeStart),
    target: {
      baseUrl: normalized.baseUrl,
      host: normalized.host,
      path: normalized.path,
      endpoint: chosen.endpoint,
      protocol: chosen.protocol,
      requestedProtocol: input.protocol,
      requestedModel: model,
      v1Added: normalized.v1Added,
      endpointHint: normalized.endpointHint,
    },
    main: chosen,
    cache: {
      attempted: shouldProbeCache,
      result: cacheResult,
    },
    cacheProbeEnabled: input.cacheProbe,
    attempts,
    estimate,
    timeoutMs: input.timeoutMs,
  };

  onProgress?.({ stage: 'done', protocol: chosen.protocol });
  return observation;
}
