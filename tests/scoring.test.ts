import { describe, expect, it } from 'vitest';
import {
  buildReport,
  buildShareText,
  compareModels,
  describeFailure,
} from '../src/lib/index';
import type {
  AuditObservation,
  AuditStatus,
  NormalizedUsage,
  ProbeResult,
} from '../src/lib/types';

function usage(overrides: Partial<NormalizedUsage> = {}): NormalizedUsage {
  return {
    promptTokens: 6120,
    completionTokens: 60,
    totalTokens: 6180,
    cachedTokens: 0,
    cacheCreationTokens: null,
    reasoningTokens: null,
    hasCacheField: true,
    rawKeys: ['prompt_tokens', 'completion_tokens', 'prompt_tokens_details'],
    ...overrides,
  };
}

function mainProbe(overrides: Partial<ProbeResult> = {}): ProbeResult {
  return {
    ok: true,
    streamRequested: true,
    streamDetected: true,
    protocol: 'openai-chat',
    endpoint: 'https://relay.example.com/v1/chat/completions',
    httpStatus: 200,
    contentType: 'text/event-stream',
    headersMs: 240,
    ttftMs: 620,
    totalMs: 2140,
    firstTokenDelayMs: 1520,
    streamSupported: true,
    streamInterrupted: false,
    bufferingSuspected: false,
    finishReason: 'stop',
    responseModel: 'gpt-4o-mini',
    requestId: 'req-123',
    usage: usage(),
    usageFrom: 'stream',
    outputPreview: 'OK 1 2 3 4 5 6 7 8',
    outputChars: 148,
    outputEstimateTokens: 44,
    chunkCount: 18,
    eventCount: 20,
    maxGapMs: 180,
    timeline: [
      { t: 620, chars: 4 },
      { t: 760, chars: 30 },
      { t: 1100, chars: 82 },
      { t: 1660, chars: 122 },
      { t: 2020, chars: 148 },
    ],
    tps: 39.47,
    tpsBasis: 'generation',
    tpsEstimated: false,
    htmlError: false,
    failure: null,
    ...overrides,
  };
}

function cacheProbe(overrides: Partial<ProbeResult> = {}): ProbeResult {
  return {
    ...mainProbe(),
    streamRequested: false,
    streamDetected: false,
    streamSupported: false,
    headersMs: 180,
    ttftMs: null,
    totalMs: 1400,
    firstTokenDelayMs: null,
    timeline: [],
    maxGapMs: null,
    tps: 42.8,
    tpsBasis: 'total',
    usageFrom: 'non-stream',
    usage: usage({ cachedTokens: 5600 }),
    ...overrides,
  };
}

function observation(overrides: Partial<AuditObservation> = {}): AuditObservation {
  const main = overrides.main ?? mainProbe();
  return {
    schemaVersion: 1,
    startedAt: '2027-01-01T12:00:00.000Z',
    finishedAt: '2027-01-01T12:00:04.000Z',
    durationMs: 4000,
    target: {
      baseUrl: 'https://relay.example.com/v1',
      host: 'relay.example.com',
      path: '/v1',
      endpoint: main.endpoint,
      protocol: main.protocol,
      requestedProtocol: 'auto',
      requestedModel: 'gpt-4o-mini',
      v1Added: true,
      endpointHint: undefined,
    },
    main,
    cache: { attempted: true, result: cacheProbe() },
    cacheProbeEnabled: true,
    attempts: [
      {
        protocol: main.protocol,
        endpoint: main.endpoint,
        httpStatus: main.httpStatus,
        ok: main.ok,
        errorCode: main.failure?.code ?? null,
      },
    ],
    estimate: {
      promptTokens: 6100,
      completionTokens: 90,
      promptChars: 24600,
      cachePrefixChars: 24312,
      cachePrefixTokens: 6079,
    },
    timeoutMs: 45000,
    ...overrides,
  };
}

function statusOf(obs: AuditObservation, locale: 'zh' | 'en' = 'zh'): AuditStatus {
  return buildReport(obs, locale).status;
}

describe('compatible healthy endpoint', () => {
  it('scores 100 and passes all seven checks when stream, usage, model and cache are all good', () => {
    const report = buildReport(observation(), 'zh');
    expect(report.status).toBe('pass');
    expect(report.score).toBe(100);
    expect(report.checks).toHaveLength(7);
    expect(report.checks.every((check) => check.status === 'pass')).toBe(true);
    expect(report.metrics.ttftMs).toBe(620);
    expect(report.metrics.tps).toBe(39.47);
    expect(report.metrics.cachedTokens).toBe(5600);
    expect(report.metrics.cacheHitRate).toBe(91.5);
    expect(report.verdict).toContain('全部通过');
    expect(report.diagnostic).toBeNull();
  });

  it('reports the same verdict in English', () => {
    const report = buildReport(observation(), 'en');
    expect(report.status).toBe('pass');
    expect(report.checks[0].label).toBe('Connectivity & HTTP');
    expect(report.verdict).toContain('healthy');
    expect(report.checks.every((check) => !/[\u4e00-\u9fff]/.test(check.label + check.detail))).toBe(true);
  });

  it('builds a safe share text and never leaks the API key', () => {
    const report = buildReport(observation(), 'zh');
    const text = buildShareText(report, 'zh');
    expect(text).toContain('api-endpoint-audit');
    expect(text).toContain('relay.example.com/v1/chat/completions');
    expect(text).toContain('100/100');
    expect(text).toContain('t.me/XGYYDS789');
    expect(text).not.toContain('sk-');
  });
});

describe('model consistency', () => {
  it('classifies exact, dated snapshot, vendor prefix and mismatch', () => {
    expect(compareModels('gpt-4o-mini', 'gpt-4o-mini')).toBe('exact');
    expect(compareModels('gpt-4o-mini', 'gpt-4o-mini-2024-07-18')).toBe('alias');
    expect(compareModels('openai/gpt-4o', 'gpt-4o')).toBe('alias');
    expect(compareModels('claude-3-5-sonnet-latest', 'claude-3-5-sonnet-20241022')).toBe('alias');
    expect(compareModels('gpt-4o', 'gpt-4o-mini')).toBe('mismatch');
    expect(compareModels('gpt-4o', 'claude-3-5-sonnet-20241022')).toBe('mismatch');
    expect(compareModels('gpt-4o', null)).toBe('missing');
  });

  it('flags a different model family as a risk even when the score stays high', () => {
    const obs = observation({ main: mainProbe({ responseModel: 'claude-3-5-sonnet-20241022' }) });
    const report = buildReport(obs, 'zh');
    const model = report.checks.find((check) => check.id === 'model')!;
    expect(model.status).toBe('risk');
    expect(model.earned).toBe(0);
    expect(model.detail).toContain('模型不一致');
    expect(report.score).toBe(85);
    expect(report.status).toBe('risk');
  });

  it('treats a dated snapshot as a warning, not a hard mismatch', () => {
    const obs = observation({ main: mainProbe({ responseModel: 'gpt-4o-mini-2024-07-18' }) });
    const report = buildReport(obs, 'zh');
    const model = report.checks.find((check) => check.id === 'model')!;
    expect(model.status).toBe('warn');
    expect(model.earned).toBe(10);
    expect(model.detail).toContain('版本快照');
    expect(report.status).toBe('warn');
  });
});

describe('token anomalies and usage', () => {
  it('flags inflated prompt_tokens as a token-integrity risk', () => {
    const obs = observation({
      main: mainProbe({
        usage: usage({ promptTokens: 20000, completionTokens: 60, totalTokens: 20060 }),
      }),
      cache: { attempted: true, result: cacheProbe({ usage: null }) },
    });
    const report = buildReport(obs, 'zh');
    const tokens = report.checks.find((check) => check.id === 'tokens')!;
    expect(tokens.status).toBe('risk');
    expect(tokens.earned).toBe(0);
    expect(tokens.detail).toContain('注水');
    expect(report.status).toBe('risk');
  });

  it('warns when usage is missing entirely', () => {
    const obs = observation({
      main: mainProbe({ usage: null }),
      cache: { attempted: true, result: cacheProbe({ usage: null }) },
    });
    const report = buildReport(obs, 'zh');
    const usageCheck = report.checks.find((check) => check.id === 'usage')!;
    const tokens = report.checks.find((check) => check.id === 'tokens')!;
    const cache = report.checks.find((check) => check.id === 'cache')!;
    expect(usageCheck.status).toBe('warn');
    expect(tokens.status).toBe('skip');
    expect(tokens.counted).toBe(false);
    expect(cache.status).toBe('warn');
    expect(report.status).toBe('warn');
  });

  it('falls back to cache-probe usage when the stream omits usage', () => {
    const obs = observation({ main: mainProbe({ usage: null }) });
    const report = buildReport(obs, 'zh');
    const usageCheck = report.checks.find((check) => check.id === 'usage')!;
    expect(usageCheck.status).toBe('pass');
    expect(usageCheck.detail).toContain('流式响应未携带 usage');
    expect(report.status).toBe('pass');
  });

  it('warns when total_tokens does not equal prompt + completion', () => {
    const obs = observation({
      main: mainProbe({
        usage: usage({ promptTokens: 6120, completionTokens: 60, totalTokens: 5000 }),
      }),
    });
    const report = buildReport(obs, 'zh');
    const tokens = report.checks.find((check) => check.id === 'tokens')!;
    expect(tokens.status).toBe('warn');
    expect(tokens.detail).toContain('合计不自洽');
  });
});

describe('stream integrity and HTTP failures', () => {
  it('flags a mid-stream interruption with zero score', () => {
    const main = mainProbe({
      ok: false,
      streamInterrupted: true,
      streamSupported: false,
      ttftMs: 500,
      totalMs: 1100,
      chunkCount: 3,
      finishReason: null,
      usage: null,
      failure: {
        kind: 'stream',
        code: 'stream_interrupted',
        httpStatus: 200,
        message: null,
        rawExcerpt: null,
        htmlTitle: null,
      },
    });
    const obs = observation({
      main,
      cache: { attempted: false, result: null },
      target: { ...observation().target, protocol: main.protocol, endpoint: main.endpoint },
    });
    const report = buildReport(obs, 'zh');
    expect(report.status).toBe('risk');
    expect(report.score).toBe(0);
    expect(report.diagnostic?.title).toContain('流式输出中途中断');
    expect(report.checks.find((check) => check.id === 'stream')?.status).toBe('risk');
    expect(report.metrics.ttftMs).toBe(500);
  });

  it('turns the endpoint ignoring stream=true into a warning', () => {
    const main = mainProbe({
      streamDetected: false,
      streamRequested: true,
      streamSupported: false,
      ttftMs: null,
      firstTokenDelayMs: null,
      timeline: [],
      maxGapMs: null,
      chunkCount: 0,
      tps: 42.86,
      tpsBasis: 'total',
    });
    const obs = observation({ main });
    const report = buildReport(obs, 'zh');
    const stream = report.checks.find((check) => check.id === 'stream')!;
    expect(stream.status).toBe('warn');
    expect(stream.earned).toBe(6);
    expect(report.status).toBe('warn');
  });

  it('diagnoses HTTP 401 and 404 with protocol/path context', () => {
    const failure = {
      kind: 'http' as const,
      code: 'http_401',
      httpStatus: 401,
      message: 'invalid key',
      rawExcerpt: '{"error":{"message":"invalid key"}}',
      htmlTitle: null,
    };
    const diag = describeFailure(failure, 'zh', {
      endpoint: 'https://relay.example.com/v1/chat/completions',
      timeoutMs: 45000,
      protocol: 'openai-chat',
    });
    expect(diag.title).toContain('401');
    expect(diag.hint).toContain('Authorization: Bearer');
    const notFound = describeFailure({ ...failure, code: 'http_404', httpStatus: 404 }, 'en', {
      endpoint: 'https://relay.example.com/v1/responses',
      timeoutMs: 45000,
      protocol: 'openai-responses',
    });
    expect(notFound.title).toContain('404');
    expect(notFound.explanation).toContain('/v1/responses');
  });

  it('returns a failed report for an HTML error page', () => {
    const main = mainProbe({
      ok: false,
      httpStatus: 522,
      streamDetected: false,
      streamSupported: false,
      ttftMs: null,
      htmlError: true,
      finishReason: null,
      responseModel: null,
      usage: null,
      chunkCount: 0,
      timeline: [],
      tps: null,
      failure: {
        kind: 'http',
        code: 'http_522',
        httpStatus: 522,
        message: null,
        rawExcerpt: 'Connection timed out',
        htmlTitle: 'example.com | 522: Connection timed out',
      },
    });
    const obs = observation({ main, cache: { attempted: false, result: null } });
    const report = buildReport(obs, 'zh');
    expect(report.status).toBe('risk');
    expect(report.score).toBe(0);
    expect(report.diagnostic?.title).toContain('522');
    expect(report.diagnostic?.htmlTitle).toContain('522');
    expect(report.checks.find((check) => check.id === 'connectivity')?.detail).toContain('HTML');
  });
});

describe('cache verdicts', () => {
  it('warns when both requests expose cache counters but reads are zero', () => {
    const obs = observation({ cache: { attempted: true, result: cacheProbe({ usage: usage({ cachedTokens: 0 }) }) } });
    const report = buildReport(obs, 'zh');
    const cache = report.checks.find((check) => check.id === 'cache')!;
    expect(cache.status).toBe('warn');
    expect(cache.earned).toBe(3);
    expect(cache.detail).toContain('读取命中为 0');
    expect(report.status).toBe('warn');
  });

  it('warns but does not accuse when no cache counter exists', () => {
    const noField = usage({ cachedTokens: null, hasCacheField: false });
    const obs = observation({
      main: mainProbe({ usage: noField }),
      cache: { attempted: true, result: cacheProbe({ usage: noField }) },
    });
    const report = buildReport(obs, 'zh');
    const cache = report.checks.find((check) => check.id === 'cache')!;
    expect(cache.status).toBe('warn');
    expect(cache.earned).toBe(4);
    expect(cache.detail).toContain('未返回缓存计数字段');
    expect(report.metrics.cachedTokens).toBeNull();
  });

  it('does not penalise an explicitly disabled cache probe', () => {
    const obs = observation({
      cacheProbeEnabled: false,
      cache: { attempted: false, result: null },
      main: mainProbe({ usage: usage({ hasCacheField: false, cachedTokens: null }) }),
    });
    const report = buildReport(obs, 'zh');
    const cache = report.checks.find((check) => check.id === 'cache')!;
    expect(cache.status).toBe('skip');
    expect(cache.counted).toBe(false);
    expect(report.score).toBe(100);
    expect(report.status).toBe('pass');
  });

  it('warns when the cache re-probe itself fails', () => {
    const obs = observation({
      cache: {
        attempted: true,
        result: cacheProbe({
          ok: false,
          usage: null,
          httpStatus: 503,
          failure: {
            kind: 'http',
            code: 'http_503',
            httpStatus: 503,
            message: 'overloaded',
            rawExcerpt: 'overloaded',
            htmlTitle: null,
          },
        }),
      },
    });
    const report = buildReport(obs, 'zh');
    const cache = report.checks.find((check) => check.id === 'cache')!;
    expect(cache.status).toBe('warn');
    expect(cache.earned).toBe(0);
    expect(cache.detail).toContain('503');
    expect(report.cacheDiagnostic?.title).toContain('503');
    expect(report.status).toBe('warn');
  });
});
