import {
  REPORT_SCHEMA_VERSION,
  TOOL_NAME,
  TOOL_VERSION,
  type AuditCheck,
  type AuditObservation,
  type AuditReport,
  type AuditStatus,
  type CheckId,
  type CheckStatus,
  type Locale,
  type LocalizedDiagnostic,
  type NormalizedUsage,
  type ProbeFailure,
  type ResolvedProtocol,
} from './types';

const lk = (locale: Locale, zh: string, en: string): string => (locale === 'zh' ? zh : en);
const int = (value: number): string => new Intl.NumberFormat('en-US').format(Math.round(value));

export function fmtMs(ms: number): string {
  if (ms >= 1000) return `${(ms / 1000).toFixed(2)} s`;
  return `${Math.round(ms)} ms`;
}

export function protocolLabel(protocol: ResolvedProtocol): string {
  switch (protocol) {
    case 'openai-chat':
      return 'OpenAI Chat Completions';
    case 'openai-responses':
      return 'OpenAI Responses';
    case 'anthropic':
      return 'Anthropic Messages';
  }
}

const CHECK_LABELS: Record<CheckId, Record<Locale, string>> = {
  connectivity: { zh: '连通性与 HTTP', en: 'Connectivity & HTTP' },
  latency: { zh: '首字延迟', en: 'Time to first token' },
  stream: { zh: '流式完整性', en: 'Stream integrity' },
  model: { zh: '模型一致性', en: 'Model consistency' },
  usage: { zh: 'Usage 完整性', en: 'Usage coverage' },
  tokens: { zh: 'Token 可信度', en: 'Token integrity' },
  cache: { zh: '缓存命中', en: 'Prompt cache' },
};

const CHECK_WEIGHTS: Record<CheckId, number> = {
  connectivity: 25,
  latency: 15,
  stream: 15,
  model: 15,
  usage: 10,
  tokens: 10,
  cache: 10,
};

const CHECK_ORDER: CheckId[] = [
  'connectivity',
  'latency',
  'stream',
  'model',
  'usage',
  'tokens',
  'cache',
];

export interface DiagnosticContext {
  endpoint: string;
  timeoutMs: number;
  protocol: ResolvedProtocol;
}

/** Turn a machine failure into a localized, actionable diagnosis. */
export function describeFailure(
  failure: ProbeFailure,
  locale: Locale,
  ctx: DiagnosticContext,
): LocalizedDiagnostic {
  const status = failure.httpStatus;
  const code = failure.code;
  const base = { ...failure };
  const make = (title: string, explanation: string, hint: string): LocalizedDiagnostic => ({
    ...base,
    title,
    explanation,
    hint,
  });
  const zh = locale === 'zh';

  if (code === 'network') {
    return make(
      lk(locale, '无法连接到端点', 'Cannot reach the endpoint'),
      lk(
        locale,
        '浏览器没有收到任何 HTTP 响应。域名解析失败、TLS 证书错误、服务未启动，或端点未允许跨域（CORS）都会表现为这一错误。',
        'The browser received no HTTP response. DNS failures, TLS errors, an offline server, or missing CORS headers all surface this way.',
      ),
      lk(
        locale,
        '先确认地址可在本机访问。若浏览器控制台提示 CORS，请改用同仓库的本地 CLI 复测（不受浏览器跨域限制）。',
        'Verify the address from this machine first. If the browser console mentions CORS, retry with the bundled local CLI, which is not subject to browser CORS.',
      ),
    );
  }
  if (code === 'timeout') {
    const seconds = Math.max(1, Math.round(ctx.timeoutMs / 1000));
    return make(
      lk(locale, '请求超时', 'Request timed out'),
      lk(
        locale,
        `在 ${seconds} 秒内没有完成本次探测。可能是模型排队、推理耗时较长、流被网关挂起，或网络不可达。`,
        `The probe did not finish within ${seconds} seconds. The model may be queued, reasoning may take longer, a gateway may be holding the stream open, or the network is unreachable.`,
      ),
      lk(
        locale,
        '可在高级选项里提高超时时间（例如 90 秒），或换一个更轻量的模型复测，并检查中转站是否在首字前卡住。',
        'Increase the timeout under Advanced options (for example 90 s), retry with a lighter model, or inspect whether the relay stalls before the first token.',
      ),
    );
  }
  if (code === 'stream_interrupted') {
    return make(
      lk(locale, '流式输出中途中断', 'Stream ended before completion'),
      lk(
        locale,
        '连接已建立并返回了 SSE 响应，但在协议规定的结束事件（[DONE] / message_stop / response.completed）到达前，流被关闭或超时。',
        'The connection was established and SSE data arrived, but the stream closed or timed out before the protocol terminal event ([DONE] / message_stop / response.completed).',
      ),
      lk(
        locale,
        '排查中转站或反向代理的缓冲与超时设置、上游渠道切换和网络抖动；对比非流式请求，并用另一个协议交叉验证。',
        'Inspect relay or reverse-proxy buffering and timeouts, upstream channel switching, and network jitter; compare a non-streaming request and cross-check another protocol.',
      ),
    );
  }
  if (code === 'stream_error') {
    return make(
      lk(locale, '上游在响应过程中返回错误', 'Upstream returned an error'),
      failure.message
        ? lk(locale, `服务端返回错误：${failure.message}`, `The provider reported: ${failure.message}`)
        : lk(locale, '服务端在流式事件或 JSON 中返回了 error 对象。', 'The provider returned an error object in the stream or JSON body.'),
      lk(
        locale,
        '常见原因是上游额度耗尽、渠道不可用、模型过载或请求参数不被支持。查看下方响应片段，必要时切换协议或关闭缓存复测。',
        'Typical causes are exhausted upstream quota, an unavailable channel, an overloaded model, or unsupported parameters. Read the excerpt below and try another protocol or disable the cache probe.',
      ),
    );
  }
  if (code === 'parse') {
    return make(
      lk(locale, '响应无法解析', 'Response could not be parsed'),
      lk(
        locale,
        'HTTP 状态正常，但响应体不符合所选协议的 SSE 或 JSON 格式，可能返回了空流、纯文本或另一种协议的报文。',
        'The HTTP status was successful, but the body did not match the selected protocol\'s SSE or JSON schema. It may be an empty stream, plain text, or another protocol.',
      ),
      lk(
        locale,
        '尝试“自动识别”或切换协议；查看响应片段确认中转站实际返回的内容。',
        'Try Auto detect or switch protocols; inspect the response excerpt to see what the relay actually returned.',
      ),
    );
  }
  if (code === 'html_response') {
    return make(
      lk(locale, '返回 HTML 页面而不是 API 响应', 'HTML page returned instead of an API response'),
      lk(
        locale,
        `HTTP ${status ?? '—'} 的响应正文是 HTML 页面，通常是站点首页、登录页、人机校验页或网关错误页。${failure.htmlTitle ? `页面标题为“${failure.htmlTitle}”。` : ''}`,
        `The HTTP ${status ?? '—'} body is an HTML page, typically a site homepage, login page, bot challenge, or gateway error page.${failure.htmlTitle ? ` Page title: "${failure.htmlTitle}".` : ''}`,
      ),
      lk(
        locale,
        '确认 Base URL 指向 API 根路径而不是控制台页面，并检查协议路径与网关配置。',
        'Make sure the Base URL points at the API root rather than a dashboard, and verify the protocol path and gateway configuration.',
      ),
    );
  }

  if (status === 401) {
    return make(
      lk(locale, '鉴权失败（401）', 'Authentication failed (401)'),
      lk(
        locale,
        '端点拒绝了当前 API Key，或鉴权方式与所选协议不匹配。',
        'The endpoint rejected this API key, or the auth scheme does not match the selected protocol.',
      ),
      lk(
        locale,
        '核对 Key 是否完整、是否多了空格或前缀、是否与 Base URL 属于同一服务。OpenAI 协议使用 Authorization: Bearer，Anthropic 协议使用 x-api-key。',
        'Check that the key is complete, has no stray spaces or prefixes, and belongs to this Base URL. OpenAI protocols use Authorization: Bearer; Anthropic uses x-api-key.',
      ),
    );
  }
  if (status === 403) {
    return make(
      lk(locale, '访问被拒绝（403）', 'Access forbidden (403)'),
      lk(locale, '请求已通过身份识别，但当前 Key 或来源没有访问权限。', 'The request was authenticated, but this key or origin is not permitted.'),
      lk(
        locale,
        '检查该 Key 是否有此模型权限、IP/来源白名单限制、套餐或余额限制，或是否被风控网关拦截。',
        'Check model permissions for this key, IP/origin allowlists, plan or balance limits, and whether a risk-control gateway blocked the request.',
      ),
    );
  }
  if (status === 404) {
    return make(
      lk(locale, '端点或模型不存在（404）', 'Endpoint or model not found (404)'),
      lk(
        locale,
        `请求地址 ${ctx.endpoint} 返回 404。可能是路径缺少 /v1 或协议路径不正确，也可能是该 Key 看不到所请求的模型。`,
        `${ctx.endpoint} returned 404. The path may be missing /v1 or using the wrong protocol route, or this key may not see the requested model.`,
      ),
      lk(
        locale,
        '核对 Base URL、协议路径和模型名称；如果使用了自定义前缀，确认自动补全的 /v1 位置正确。',
        'Verify the Base URL, protocol path, and model name. With a custom prefix, confirm that the auto-appended /v1 sits in the right place.',
      ),
    );
  }
  if (status === 405) {
    return make(
      lk(locale, '请求方法不被允许（405）', 'Method not allowed (405)'),
      lk(locale, `POST ${ctx.endpoint} 被拒绝，通常是协议路径不匹配或网关只开放了其他接口。`, `POST ${ctx.endpoint} was rejected, usually because the protocol route is wrong or only other interfaces are exposed.`),
      lk(locale, '切换协议或使用“自动识别”重新探测，并核对网关路由规则。', 'Switch protocols or use Auto detect, and check the gateway routing rules.'),
    );
  }
  if (status === 429) {
    return make(
      lk(locale, '触发限流或额度不足（429）', 'Rate limited or out of quota (429)'),
      lk(locale, '请求过于频繁、并发超限、Token 速率超限，或账户余额/额度已经耗尽。', 'Too many requests, concurrency or token-rate limits exceeded, or the account balance/quota is exhausted.'),
      lk(
        locale,
        '检查余额与套餐、RPM/TPM/并发上限，等待限流窗口重置后再试；不要连续点击体检按钮。',
        'Check balance, plan, and RPM/TPM/concurrency limits, then wait for the limit window to reset. Avoid rapid repeated audits.',
      ),
    );
  }
  if (status === 502) {
    return make(
      lk(locale, '网关或上游异常（502）', 'Bad gateway or upstream error (502)'),
      lk(locale, '中转站无法从上游模型服务获得有效响应，常见于上游渠道故障、配置错误或中转节点异常。', 'The relay could not obtain a valid response from its upstream provider, often due to a failed channel, misconfiguration, or relay node error.'),
      lk(locale, '等待后重试并观察是否稳定复现；查看中转站渠道状态、上游地址与错误日志，必要时切换节点。', 'Retry after a short wait and check whether it reproduces. Inspect relay channel health, upstream URL, and error logs; switch nodes if needed.'),
    );
  }
  if (status === 503) {
    return make(
      lk(locale, '服务暂不可用（503）', 'Service unavailable (503)'),
      lk(locale, '上游过载、没有可用渠道、模型维护中，或网关主动拒绝了请求。', 'The upstream is overloaded, no channel is available, the model is under maintenance, or the gateway rejected the request.'),
      lk(locale, '稍后重试并查看中转站公告与渠道可用性；持续 503 通常不是本地配置问题。', 'Retry later and check relay status and channel availability. Persistent 503 responses are usually not a local configuration issue.'),
    );
  }
  if (status === 522) {
    return make(
      lk(locale, '源站连接超时（522）', 'Origin connection timed out (522)'),
      lk(locale, 'Cloudflare 边缘节点无法在超时时间内连接源站。常见原因是源站离线、防火墙丢包或中转节点故障。', 'The Cloudflare edge node could not reach the origin before its timeout. The origin may be offline, firewalled, or the relay node may be down.'),
      lk(locale, '这通常不是 API Key 的问题。检查域名解析、源站与中转节点状态，以及服务器防火墙/安全组。', 'This is usually not an API key issue. Check DNS, origin and relay status, and server firewall/security-group rules.'),
    );
  }
  if (status === 400) {
    return make(
      lk(locale, '请求被拒绝（400）', 'Bad request (400)'),
      lk(locale, '端点认为请求格式无效：可能是协议不匹配、模型名错误、参数不被支持，或缓存长度/上限限制。', 'The endpoint rejected the request as invalid: protocol mismatch, wrong model name, unsupported parameters, or cache/length limits.'),
      lk(locale, '查看下方响应片段中的具体字段；尝试切换协议或关闭缓存复测，并确认模型名可用。', 'Read the provider message below. Try another protocol or disable the cache probe, and confirm the model name is valid.'),
    );
  }
  if (status === 500 || status === 504) {
    return make(
      lk(locale, `网关/服务端错误（${status}）`, `Gateway or server error (${status})`),
      lk(locale, '请求已到达服务端，但内部处理失败或上游响应超时。', 'The request reached the server, but internal processing failed or the upstream timed out.'),
      lk(locale, '查看响应片段与中转站日志，稍后重试；5xx 多数与上游渠道或网关配置有关。', 'Inspect the excerpt and relay logs, then retry later. Most 5xx errors relate to upstream channels or gateway configuration.'),
    );
  }
  return make(
    lk(locale, `请求失败（HTTP ${status ?? '—'}）`, `Request failed (HTTP ${status ?? '—'})`),
    lk(locale, `端点返回了 HTTP ${status ?? '未知'} 状态码。`, `The endpoint returned HTTP ${status ?? 'unknown'}.`),
    lk(locale, '查看响应片段与端点日志；4xx 多为请求或鉴权问题，5xx 多为上游或网关问题。', 'Inspect the excerpt and endpoint logs. 4xx usually points to the request or auth; 5xx to the upstream or gateway.'),
  );
}

interface CombinedUsage {
  usage: NormalizedUsage | null;
  fromStream: boolean;
  fromCache: boolean;
}

function combineUsage(observation: AuditObservation): CombinedUsage {
  const main = observation.main;
  const cache = observation.cache.result?.ok ? observation.cache.result : null;
  const a = main.usage;
  const b = cache?.usage ?? null;
  if (!a && !b) return { usage: null, fromStream: false, fromCache: false };
  if (a && !b) return { usage: a, fromStream: true, fromCache: false };
  if (!a && b) return { usage: b, fromStream: false, fromCache: true };
  if (a && b) {
    const promptTokens = a.promptTokens ?? b.promptTokens;
    const completionTokens = a.completionTokens ?? b.completionTokens;
    const aComplete = a.promptTokens !== null && a.completionTokens !== null;
    const bComplete = b.promptTokens !== null && b.completionTokens !== null;
    const totalTokens = aComplete
      ? a.totalTokens
      : bComplete
        ? b.totalTokens
        : (promptTokens !== null && completionTokens !== null
            ? promptTokens + completionTokens
            : a.totalTokens ?? b.totalTokens);
    return {
      usage: {
        promptTokens,
        completionTokens,
        totalTokens,
        cachedTokens: Math.max(a.cachedTokens ?? 0, b.cachedTokens ?? 0),
        cacheCreationTokens: a.cacheCreationTokens ?? b.cacheCreationTokens,
        reasoningTokens: a.reasoningTokens ?? b.reasoningTokens,
        hasCacheField: a.hasCacheField || b.hasCacheField,
        rawKeys: Array.from(new Set([...a.rawKeys, ...b.rawKeys])),
      },
      fromStream: true,
      fromCache: true,
    };
  }
  return { usage: null, fromStream: false, fromCache: false };
}

type ModelComparison = 'exact' | 'alias' | 'mismatch' | 'missing';

export function compareModels(requested: string, actual: string | null): ModelComparison {
  if (!actual) return 'missing';
  const a = requested.trim().toLowerCase();
  const b = actual.trim().toLowerCase();
  if (a === b) return 'exact';
  const last = (value: string) => value.split('/').pop() || value;
  const base = (value: string) =>
    last(value)
      .replace(/[-@._]?20\d{2}-?\d{2}-?\d{2}(?:[-@._].*)?$/, '')
      .replace(/[-@._]?(?:latest|preview)$/, '');
  if (base(a) === base(b)) return 'alias';
  return 'mismatch';
}

interface CacheInfo {
  cachedTokens: number | null;
  hasField: boolean;
  hitRate: number | null;
  readFirst: number;
  readSecond: number;
  secondOk: boolean;
  secondFailureDiagnostic: LocalizedDiagnostic | null;
}

function inspectCache(observation: AuditObservation, locale: Locale, timeoutMs: number): CacheInfo {
  const mainUsage = observation.main.usage;
  const cacheResult = observation.cache.result;
  const cacheUsage = cacheResult?.usage ?? null;
  const hasField = Boolean(mainUsage?.hasCacheField || cacheUsage?.hasCacheField);
  const readFirst = mainUsage?.cachedTokens ?? 0;
  const readSecond = cacheUsage?.cachedTokens ?? 0;
  const cachedTokens = hasField ? Math.max(readFirst, readSecond) : null;
  const promptForRate =
    cacheUsage?.promptTokens ?? mainUsage?.promptTokens ?? null;
  let hitRate: number | null = null;
  if (cachedTokens !== null) {
    hitRate =
      promptForRate && promptForRate > 0
        ? Math.max(0, Math.min(100, Math.round((cachedTokens / promptForRate) * 1000) / 10))
        : cachedTokens > 0
          ? null
          : 0;
  }
  const secondOk = Boolean(cacheResult?.ok);
  const secondFailureDiagnostic =
    cacheResult && !cacheResult.ok && cacheResult.failure
      ? describeFailure(cacheResult.failure, locale, {
          endpoint: cacheResult.endpoint,
          timeoutMs,
          protocol: cacheResult.protocol,
        })
      : null;
  return {
    cachedTokens,
    hasField,
    hitRate,
    readFirst,
    readSecond,
    secondOk,
    secondFailureDiagnostic,
  };
}

interface CheckResult {
  status: CheckStatus;
  earned: number;
  counted: boolean;
  detail: string;
}

export function buildReport(observation: AuditObservation, locale: Locale): AuditReport {
  const main = observation.main;
  const est = observation.estimate;
  const combined = combineUsage(observation);
  const usage = combined.usage;
  const cacheInfo = inspectCache(observation, locale, observation.timeoutMs);
  const diagnostic = main.failure
    ? describeFailure(main.failure, locale, {
        endpoint: main.endpoint,
        timeoutMs: observation.timeoutMs,
        protocol: main.protocol,
      })
    : null;
  const cacheDiagnostic = cacheInfo.secondFailureDiagnostic;
  const results = new Map<CheckId, CheckResult>();
  const put = (id: CheckId, value: CheckResult) => results.set(id, value);

  // 1) 连通性与 HTTP — 25
  if (main.ok) {
    put('connectivity', {
      status: 'pass',
      earned: 25,
      counted: true,
      detail: lk(
        locale,
        `HTTP ${main.httpStatus} · ${protocolLabel(main.protocol)} · ${main.streamDetected ? 'SSE 流式响应' : '普通 JSON 响应'}`,
        `HTTP ${main.httpStatus} · ${protocolLabel(main.protocol)} · ${main.streamDetected ? 'SSE stream' : 'plain JSON response'}`,
      ),
    });
  } else {
    const title = diagnostic?.title ?? lk(locale, '请求失败', 'Request failed');
    put('connectivity', {
      status: 'risk',
      earned: 0,
      counted: true,
      detail: lk(
        locale,
        `${main.httpStatus ? `HTTP ${main.httpStatus} · ` : ''}${title}${main.htmlError ? ' · 返回了 HTML' : ''}`,
        `${main.httpStatus ? `HTTP ${main.httpStatus} · ` : ''}${title}${main.htmlError ? ' · HTML body' : ''}`,
      ),
    });
  }

  // 2) 首字延迟 — 15
  if (!main.ok) {
    put('latency', {
      status: 'skip',
      earned: 0,
      counted: false,
      detail: lk(locale, '请求未成功完成，未评估延迟。', 'The request did not complete; latency was not scored.'),
    });
  } else if (main.ttftMs === null || !main.streamDetected) {
    const total = main.totalMs;
    const earned = total <= 3000 ? 10 : total <= 8000 ? 6 : 2;
    put('latency', {
      status: total <= 8000 ? 'pass' : 'warn',
      earned,
      counted: true,
      detail: lk(
        locale,
        `未获得流式首字时序，按总耗时 ${fmtMs(total)} 评估。`,
        `No streaming first-token timing was available; scored on total time ${fmtMs(total)}.`,
      ),
    });
  } else if (main.bufferingSuspected) {
    const total = main.totalMs;
    const earned = total <= 3000 ? 10 : total <= 8000 ? 6 : 2;
    put('latency', {
      status: 'warn',
      earned,
      counted: true,
      detail: lk(
        locale,
        `测得首字 ${fmtMs(main.ttftMs)}，但内容分片在末段集中到达，疑似被整体缓冲，首字延迟参考价值有限。`,
        `Measured TTFT ${fmtMs(main.ttftMs)}, but content chunks arrived together at the end, suggesting whole-response buffering; TTFT is of limited value.`,
      ),
    });
  } else {
    const ttft = main.ttftMs;
    let status: CheckStatus = 'pass';
    let earned = 15;
    let gradeZh = '响应迅速';
    let gradeEn = 'fast';
    if (ttft > 3000 && ttft <= 6000) {
      status = 'warn';
      earned = 7;
      gradeZh = '偏慢';
      gradeEn = 'slow';
    } else if (ttft > 6000) {
      status = 'warn';
      earned = 3;
      gradeZh = '明显偏慢';
      gradeEn = 'very slow';
    } else if (ttft > 1500) {
      earned = 11;
      gradeZh = '良好';
      gradeEn = 'good';
    }
    put('latency', {
      status,
      earned,
      counted: true,
      detail: lk(locale, `首字延迟 ${fmtMs(ttft)}，${gradeZh}。`, `Time to first token ${fmtMs(ttft)} — ${gradeEn}.`),
    });
  }

  // 3) 流式完整性 — 15
  if (!main.ok) {
    if (main.streamDetected && main.streamInterrupted) {
      put('stream', {
        status: 'risk',
        earned: 0,
        counted: true,
        detail: lk(
          locale,
          `流式传输中断：已收到 ${main.chunkCount} 个内容分片，连接在协议结束事件前关闭或超时。`,
          `Stream interrupted after ${main.chunkCount} content chunk(s); the connection closed or timed out before the protocol terminal event.`,
        ),
      });
    } else {
      put('stream', {
        status: 'skip',
        earned: 0,
        counted: false,
        detail: lk(locale, '请求未成功完成，未评估流式完整性。', 'The request did not complete; stream integrity was not scored.'),
      });
    }
  } else if (main.streamDetected) {
    if (main.bufferingSuspected) {
      put('stream', {
        status: 'warn',
        earned: 10,
        counted: true,
        detail: lk(
          locale,
          `SSE 流完整结束（finish_reason=${main.finishReason ?? '—'}），但 ${main.chunkCount} 个分片几乎同时到达（首字后仅 ${fmtMs(main.firstTokenDelayMs ?? 0)}），疑似被整体缓冲。`,
          `The SSE stream completed (finish_reason=${main.finishReason ?? '—'}), but ${main.chunkCount} chunk(s) arrived almost together (${fmtMs(main.firstTokenDelayMs ?? 0)} after first token), suggesting whole-response buffering.`,
        ),
      });
    } else {
      put('stream', {
        status: 'pass',
        earned: 15,
        counted: true,
        detail: lk(
          locale,
          `SSE 流完整结束：finish_reason=${main.finishReason ?? '—'}，共 ${main.chunkCount} 个内容分片，最大分片间隔 ${main.maxGapMs !== null ? fmtMs(main.maxGapMs) : '—'}。`,
          `SSE stream completed: finish_reason=${main.finishReason ?? '—'}, ${main.chunkCount} content chunk(s), largest inter-chunk gap ${main.maxGapMs !== null ? fmtMs(main.maxGapMs) : '—'}.`,
        ),
      });
    }
  } else {
    put('stream', {
      status: 'warn',
      earned: 6,
      counted: true,
      detail: lk(
        locale,
        '端点忽略 stream=true 并返回普通 JSON，无法验证流式输出与断流。',
        'The endpoint ignored stream=true and returned plain JSON, so streaming delivery and truncation could not be verified.',
      ),
    });
  }

  // 4) 模型一致性 — 15
  if (!main.ok) {
    put('model', {
      status: 'skip',
      earned: 0,
      counted: false,
      detail: lk(locale, '请求未成功完成，无法核对模型。', 'The request did not complete; the model was not checked.'),
    });
  } else {
    const comparison = compareModels(observation.target.requestedModel, main.responseModel);
    if (comparison === 'exact') {
      put('model', {
        status: 'pass',
        earned: 15,
        counted: true,
        detail: lk(locale, `请求与响应模型一致：${main.responseModel}。`, `Requested and returned model match: ${main.responseModel}.`),
      });
    } else if (comparison === 'alias') {
      put('model', {
        status: 'warn',
        earned: 10,
        counted: true,
        detail: lk(
          locale,
          `模型名不完全一致：请求 ${observation.target.requestedModel}，响应 ${main.responseModel}；可能是版本快照、日期后缀或路由前缀。`,
          `Model names differ: requested ${observation.target.requestedModel}, received ${main.responseModel}. This may be a dated snapshot or routing prefix.`,
        ),
      });
    } else if (comparison === 'missing') {
      put('model', {
        status: 'warn',
        earned: 6,
        counted: true,
        detail: lk(locale, '响应未包含 model 字段，无法核对请求模型与响应模型。', 'The response has no model field, so requested and returned models cannot be compared.'),
      });
    } else {
      put('model', {
        status: 'risk',
        earned: 0,
        counted: true,
        detail: lk(
          locale,
          `模型不一致：请求 ${observation.target.requestedModel}，实际响应 ${main.responseModel}。可能发生模型替换或路由映射错误。`,
          `Model mismatch: requested ${observation.target.requestedModel}, received ${main.responseModel}. A model substitution or routing error may be present.`,
        ),
      });
    }
  }

  // 5) Usage 完整性 — 10
  if (!main.ok && !usage) {
    put('usage', {
      status: 'skip',
      earned: 0,
      counted: false,
      detail: lk(locale, '请求未成功完成，未评估 usage。', 'The request did not complete; usage was not scored.'),
    });
  } else if (!usage) {
    put('usage', {
      status: 'warn',
      earned: 4,
      counted: true,
      detail: lk(
        locale,
        '响应未返回 usage 字段，无法核验 Token 消耗与缓存命中。',
        'No usage object was returned, so token consumption and cache hits cannot be verified.',
      ),
    });
  } else {
    const missing: string[] = [];
    if (usage.promptTokens === null) missing.push('prompt_tokens');
    if (usage.completionTokens === null) missing.push('completion_tokens');
    if (missing.length > 0) {
      put('usage', {
        status: 'warn',
        earned: 4,
        counted: true,
        detail: lk(
          locale,
          `usage 字段不完整，缺少 ${missing.join('、')}。`,
          `usage is incomplete; missing ${missing.join(', ')}.`,
        ),
      });
    } else {
      const sourceZh = combined.fromStream && combined.fromCache
        ? '流式响应 + 缓存复测响应'
        : combined.fromStream
          ? '流式响应'
          : '缓存复测的非流式响应';
      const sourceEn = combined.fromStream && combined.fromCache
        ? 'stream and cache-probe responses'
        : combined.fromStream
          ? 'streaming response'
          : 'non-streaming cache-probe response';
      const mainHadUsage = Boolean(main.usage);
      const prefixZh = mainHadUsage ? '' : '流式响应未携带 usage；';
      const prefixEn = mainHadUsage ? '' : 'The streaming response carried no usage; ';
      put('usage', {
        status: 'pass',
        earned: 10,
        counted: true,
        detail: lk(
          locale,
          `${prefixZh}usage 可用（来源：${sourceZh}）：输入 ${int(usage.promptTokens ?? 0)} / 输出 ${int(usage.completionTokens ?? 0)} / 合计 ${int(usage.totalTokens ?? 0)} tokens。`,
          `${prefixEn}usage available (${sourceEn}): input ${int(usage.promptTokens ?? 0)} / output ${int(usage.completionTokens ?? 0)} / total ${int(usage.totalTokens ?? 0)} tokens.`,
        ),
      });
    }
  }

  // 6) Token 可信度 — 10
  if (!main.ok || !usage || usage.promptTokens === null) {
    put('tokens', {
      status: 'skip',
      earned: 0,
      counted: false,
      detail: lk(locale, '缺少可用的输入 Token 统计，无法判断是否异常。', 'No usable input-token count is available, so integrity was not scored.'),
    });
  } else {
    const anomalies: Array<{ level: 'risk' | 'warn'; zh: string; en: string }> = [];
    const prompt = usage.promptTokens;
    if (prompt === 0) {
      anomalies.push({
        level: 'risk',
        zh: '请求包含非空提示词，但报告 prompt_tokens=0，Token 统计不可信。',
        en: 'The request contains a non-empty prompt but reports prompt_tokens=0; token accounting is not trustworthy.',
      });
    } else if (prompt > est.promptTokens * 2 + 180) {
      const ratio = Math.round((prompt / est.promptTokens - 1) * 100);
      anomalies.push({
        level: 'risk',
        zh: `输入 Token 可能注水：报告 prompt_tokens=${int(prompt)}，按本次请求文本估算约 ${int(est.promptTokens)}，高出约 ${ratio}%。`,
        en: `Possible input-token inflation: reported prompt_tokens=${int(prompt)} versus an estimated ${int(est.promptTokens)} for the request text, about ${ratio}% higher.`,
      });
    }
    if (usage.completionTokens === 0 && main.outputChars > 0) {
      anomalies.push({
        level: 'risk',
        zh: `响应包含 ${int(main.outputChars)} 个可见字符，但 completion_tokens=0，输出统计异常。`,
        en: `The response contains ${int(main.outputChars)} visible characters but reports completion_tokens=0; output accounting is inconsistent.`,
      });
    }
    if (
      usage.promptTokens !== null &&
      usage.completionTokens !== null &&
      usage.totalTokens !== null
    ) {
      const sum = usage.promptTokens + usage.completionTokens;
      const diff = Math.abs(usage.totalTokens - sum);
      if (diff > Math.max(12, sum * 0.02)) {
        anomalies.push({
          level: 'warn',
          zh: `usage 合计不自洽：total_tokens=${int(usage.totalTokens)}，而输入+输出=${int(sum)}，相差 ${int(diff)}。`,
          en: `Inconsistent usage totals: total_tokens=${int(usage.totalTokens)} versus input+output=${int(sum)}, a difference of ${int(diff)}.`,
        });
      }
    }
    if (usage.completionTokens !== null && main.outputEstimateTokens > 0) {
      const visibleCompletion = usage.completionTokens - (usage.reasoningTokens ?? 0);
      if (visibleCompletion > main.outputEstimateTokens * 4 + 120) {
        anomalies.push({
          level: 'warn',
          zh: `输出 tokens（${int(usage.completionTokens)}）明显高于可见文本估算（约 ${int(main.outputEstimateTokens)}），可能包含未展示的推理内容或统计偏差。`,
          en: `Output tokens (${int(usage.completionTokens)}) are much higher than the visible-text estimate (~${int(main.outputEstimateTokens)}); this may include hidden reasoning or a reporting bias.`,
        });
      }
    }

    const hard = anomalies.filter((item) => item.level === 'risk');
    if (hard.length > 0) {
      put('tokens', {
        status: 'risk',
        earned: 0,
        counted: true,
        detail: hard.map((item) => lk(locale, item.zh, item.en)).join(' '),
      });
    } else if (anomalies.length > 0) {
      put('tokens', {
        status: 'warn',
        earned: 5,
        counted: true,
        detail: anomalies.map((item) => lk(locale, item.zh, item.en)).join(' '),
      });
    } else {
      put('tokens', {
        status: 'pass',
        earned: 10,
        counted: true,
        detail: lk(
          locale,
          `未发现明显异常：报告输入 ${int(prompt)} tokens，与请求文本估算约 ${int(est.promptTokens)} 同量级，usage 合计自洽。`,
          `No obvious anomaly: reported input ${int(prompt)} tokens is in the same range as the ~${int(est.promptTokens)} estimate for the request text, and usage totals are consistent.`,
        ),
      });
    }
  }

  // 7) 缓存命中 — 10
  if (!observation.cacheProbeEnabled) {
    put('cache', {
      status: 'skip',
      earned: 0,
      counted: false,
      detail: lk(locale, '未启用缓存复测；单次请求无法可靠判断缓存是否生效。', 'Cache re-probe was disabled; a single request cannot reliably confirm caching.'),
    });
  } else if (!main.ok) {
    put('cache', {
      status: 'skip',
      earned: 0,
      counted: false,
      detail: lk(locale, '主请求未成功，未执行缓存复测。', 'The main request failed, so no cache re-probe was run.'),
    });
  } else if (!observation.cache.attempted || !observation.cache.result) {
    put('cache', {
      status: 'warn',
      earned: 0,
      counted: true,
      detail: lk(locale, '缓存复测请求未执行，无法确认缓存是否生效。', 'The cache re-probe did not run, so caching could not be confirmed.'),
    });
  } else if (!cacheInfo.secondOk) {
    put('cache', {
      status: 'warn',
      earned: 0,
      counted: true,
      detail: lk(
        locale,
        `缓存复测请求失败（${cacheDiagnostic?.title ?? '未知错误'}），无法确认缓存是否生效。`,
        `The cache re-probe failed (${cacheDiagnostic?.title ?? 'unknown error'}), so caching could not be confirmed.`,
      ),
    });
  } else if ((cacheInfo.cachedTokens ?? 0) > 0) {
    const cached = cacheInfo.cachedTokens ?? 0;
    const rateText = cacheInfo.hitRate !== null ? `${cacheInfo.hitRate.toFixed(1)}%` : '—';
    put('cache', {
      status: 'pass',
      earned: 10,
      counted: true,
      detail: lk(
        locale,
        `已观察到缓存命中：复测请求读取缓存 ${int(cached)} tokens，占输入 ${rateText}（首次 ${int(cacheInfo.readFirst)}，复测 ${int(cacheInfo.readSecond)}）。`,
        `Cache hit observed: the re-probe read ${int(cached)} cached tokens, ${rateText} of input (first ${int(cacheInfo.readFirst)}, re-probe ${int(cacheInfo.readSecond)}).`,
      ),
    });
  } else if (cacheInfo.hasField) {
    put('cache', {
      status: 'warn',
      earned: 3,
      counted: true,
      detail: lk(
        locale,
        '两次请求均返回了缓存计数，但读取命中为 0；可能是模型/网关不支持该长前缀缓存，或缓存未生效。',
        'Both requests returned a cache counter, but cache reads were 0. The model/gateway may not cache this prefix, or caching is not taking effect.',
      ),
    });
  } else {
    put('cache', {
      status: 'warn',
      earned: 4,
      counted: true,
      detail: lk(
        locale,
        '两次响应均未返回缓存计数字段（cached_tokens / cache_read_input_tokens），无法确认缓存是否生效。',
        'Neither response returned a cache counter (cached_tokens / cache_read_input_tokens), so caching could not be confirmed.',
      ),
    });
  }

  const checks: AuditCheck[] = CHECK_ORDER.map((id) => {
    const result = results.get(id) ?? {
      status: 'skip' as CheckStatus,
      earned: 0,
      counted: false,
      detail: '',
    };
    return {
      id,
      label: CHECK_LABELS[id][locale],
      status: result.status,
      weight: CHECK_WEIGHTS[id],
      earned: result.earned,
      counted: result.counted,
      detail: result.detail,
    };
  });

  const counted = checks.filter((check) => check.counted);
  const totalWeight = counted.reduce((sum, check) => sum + check.weight, 0);
  const totalEarned = counted.reduce((sum, check) => sum + check.earned, 0);
  const score = totalWeight > 0 ? Math.round((totalEarned / totalWeight) * 100) : 0;
  const hasRisk = checks.some((check) => check.status === 'risk');
  const warnings = checks.filter((check) => check.status === 'warn');
  const risks = checks.filter((check) => check.status === 'risk');
  let status: AuditStatus;
  if (!main.ok || hasRisk || score < 60) status = 'risk';
  else if (warnings.length > 0 || score < 85) status = 'warn';
  else status = 'pass';

  let verdict: string;
  if (!main.ok) {
    verdict = lk(
      locale,
      `体检未通过：${diagnostic?.title ?? '请求失败'}。`,
      `Check failed: ${diagnostic?.title ?? 'request failed'}.`,
    );
  } else if (status === 'risk') {
    verdict = lk(
      locale,
      `发现 ${risks.length} 项风险，建议先排查再使用此端点。`,
      `${risks.length} risk${risks.length === 1 ? '' : 's'} found. Resolve ${risks.length === 1 ? 'it' : 'them'} before relying on this endpoint.`,
    );
  } else if (status === 'warn') {
    verdict = lk(
      locale,
      `端点可用，但有 ${warnings.length} 项需要留意。`,
      `The endpoint works, but ${warnings.length} item${warnings.length === 1 ? '' : 's'} need${warnings.length === 1 ? 's' : ''} attention.`,
    );
  } else {
    verdict = lk(
      locale,
      '端点可用，本次探测的核心指标全部通过。',
      'The endpoint is healthy: every scored check passed in this probe.',
    );
  }

  return {
    ...observation,
    schemaVersion: REPORT_SCHEMA_VERSION,
    tool: { name: TOOL_NAME, version: TOOL_VERSION },
    generatedAt: observation.finishedAt,
    status,
    score,
    verdict,
    checks,
    metrics: {
      ttftMs: main.ttftMs,
      totalMs: main.totalMs,
      tps: main.tps,
      tpsBasis: main.tpsBasis,
      tpsEstimated: main.tpsEstimated,
      cacheHitRate: cacheInfo.hitRate,
      cachedTokens: cacheInfo.cachedTokens,
    },
    diagnostic,
    cacheDiagnostic,
  };
}
