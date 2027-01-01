import type { NormalizedUrl, ResolvedProtocol } from './types';

export const PROTOCOL_PATHS: Record<ResolvedProtocol, string> = {
  'openai-chat': '/chat/completions',
  'openai-responses': '/responses',
  anthropic: '/messages',
};

const ENDPOINT_SUFFIXES: Array<[string, ResolvedProtocol]> = [
  ['/chat/completions', 'openai-chat'],
  ['/responses', 'openai-responses'],
  ['/messages', 'anthropic'],
];

function failed(errorCode: NonNullable<NormalizedUrl['errorCode']>): NormalizedUrl {
  return {
    ok: false,
    errorCode,
    baseUrl: '',
    origin: '',
    host: '',
    path: '',
    v1Added: false,
  };
}

/**
 * 把用户输入的 Base URL 规范成 `<origin><prefix>/v1`。
 * 支持直接粘贴完整的 /chat/completions、/responses 或 /messages 地址，
 * 并返回由此推断出的协议；查询参数与内嵌凭据一律拒绝，避免密钥进入报告。
 */
export function normalizeBaseUrl(input: string): NormalizedUrl {
  const raw = input.trim();
  if (!raw) return failed('empty');

  let candidate = raw;
  if (!/^[a-zA-Z][a-zA-Z\d+.-]*:\/\//.test(candidate)) {
    let local = false;
    try {
      local = /^(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?(?:\/|$)/i.test(candidate);
    } catch {
      local = false;
    }
    candidate = `${local ? 'http' : 'https'}://${candidate}`;
  }

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return failed('invalid');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return failed('scheme');
  if (!parsed.hostname) return failed('host');
  if (parsed.username || parsed.password) return failed('credentials');
  if (parsed.search || parsed.hash) return failed('query');

  let path = parsed.pathname.replace(/\/+/g, '/').replace(/\/+$/, '');
  if (!path) path = '/';

  let endpointHint: ResolvedProtocol | undefined;
  for (const [suffix, protocol] of ENDPOINT_SUFFIXES) {
    if (path === suffix || path.endsWith(suffix)) {
      endpointHint = protocol;
      path = path.slice(0, -suffix.length) || '/';
      break;
    }
  }

  let v1Added = false;
  if (!path.endsWith('/v1')) {
    path = `${path === '/' ? '' : path}/v1`;
    v1Added = true;
  }

  const baseUrl = `${parsed.origin}${path}`;
  return {
    ok: true,
    baseUrl,
    origin: parsed.origin,
    host: parsed.host,
    path,
    endpointHint,
    v1Added,
  };
}

export function buildEndpoint(baseUrl: string, protocol: ResolvedProtocol): string {
  return `${baseUrl.replace(/\/+$/, '')}${PROTOCOL_PATHS[protocol]}`;
}

export function preferredProtocolFor(
  url: NormalizedUrl,
  model: string,
): ResolvedProtocol {
  if (url.endpointHint) return url.endpointHint;
  if (/claude|anthropic/i.test(model) || /anthropic/i.test(url.host)) return 'anthropic';
  return 'openai-chat';
}

export function protocolCandidates(
  preferred: ResolvedProtocol,
  url: NormalizedUrl,
): ResolvedProtocol[] {
  const claudeHint = /claude|anthropic/i.test(url.host) || preferred === 'anthropic';
  const order: ResolvedProtocol[] = claudeHint
    ? ['anthropic', 'openai-chat', 'openai-responses']
    : ['openai-chat', 'openai-responses', 'anthropic'];
  return [preferred, ...order.filter((item) => item !== preferred)];
}

export function safeHostFromUrl(input: string): string | null {
  const normalized = normalizeBaseUrl(input);
  return normalized.ok ? normalized.host : null;
}
