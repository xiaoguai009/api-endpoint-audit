export const TOOL_NAME = 'api-endpoint-audit';
export const TOOL_VERSION = '0.1.0';
export const REPORT_SCHEMA_VERSION = 1 as const;

export type Locale = 'zh' | 'en';
export type Protocol = 'auto' | 'openai-chat' | 'openai-responses' | 'anthropic';
export type ResolvedProtocol = Exclude<Protocol, 'auto'>;
export type AuditStatus = 'pass' | 'warn' | 'risk';
export type CheckStatus = 'pass' | 'warn' | 'risk' | 'skip';
export type CheckId =
  | 'connectivity'
  | 'latency'
  | 'stream'
  | 'model'
  | 'usage'
  | 'tokens'
  | 'cache';

export interface NormalizedUrl {
  ok: boolean;
  errorCode?: 'empty' | 'invalid' | 'scheme' | 'credentials' | 'query' | 'host';
  baseUrl: string;
  origin: string;
  host: string;
  path: string;
  endpointHint?: ResolvedProtocol;
  v1Added: boolean;
}

export interface NormalizedUsage {
  promptTokens: number | null;
  completionTokens: number | null;
  totalTokens: number | null;
  cachedTokens: number | null;
  cacheCreationTokens: number | null;
  reasoningTokens: number | null;
  /** True when the provider explicitly returned a cache counter, even if it is 0. */
  hasCacheField: boolean;
  rawKeys: string[];
}

export type FailureKind = 'http' | 'network' | 'timeout' | 'stream' | 'parse' | 'html';

export interface ProbeFailure {
  kind: FailureKind;
  code: string;
  httpStatus: number | null;
  /** Short provider-supplied message, already redacted and length-limited. */
  message: string | null;
  /** Redacted response excerpt (max 600 chars). */
  rawExcerpt: string | null;
  htmlTitle: string | null;
}

export interface LocalizedDiagnostic extends ProbeFailure {
  title: string;
  explanation: string;
  hint: string;
}

export interface TimelinePoint {
  /** Milliseconds since the request started. */
  t: number;
  /** Cumulative visible characters at this point. */
  chars: number;
}

export type TpsBasis =
  | 'generation'
  | 'total'
  | 'estimated-generation'
  | 'estimated-total'
  | 'none';

export interface ProbeResult {
  ok: boolean;
  streamRequested: boolean;
  streamDetected: boolean;
  protocol: ResolvedProtocol;
  endpoint: string;
  httpStatus: number | null;
  contentType: string | null;
  headersMs: number | null;
  ttftMs: number | null;
  totalMs: number;
  firstTokenDelayMs: number | null;
  streamSupported: boolean;
  streamInterrupted: boolean;
  bufferingSuspected: boolean;
  finishReason: string | null;
  responseModel: string | null;
  requestId: string | null;
  usage: NormalizedUsage | null;
  usageFrom: 'stream' | 'non-stream' | 'none';
  outputPreview: string;
  outputChars: number;
  outputEstimateTokens: number;
  chunkCount: number;
  eventCount: number;
  maxGapMs: number | null;
  timeline: TimelinePoint[];
  tps: number | null;
  tpsBasis: TpsBasis;
  tpsEstimated: boolean;
  htmlError: boolean;
  failure: ProbeFailure | null;
}

export interface ProbeEstimate {
  promptTokens: number;
  completionTokens: number;
  promptChars: number;
  cachePrefixChars: number;
  cachePrefixTokens: number;
}

export interface AttemptSummary {
  protocol: ResolvedProtocol;
  endpoint: string;
  httpStatus: number | null;
  ok: boolean;
  errorCode: string | null;
}

export interface AuditTarget {
  baseUrl: string;
  host: string;
  path: string;
  endpoint: string;
  protocol: ResolvedProtocol;
  requestedProtocol: Protocol;
  requestedModel: string;
  v1Added: boolean;
  endpointHint?: ResolvedProtocol;
}

export interface AuditObservation {
  schemaVersion: typeof REPORT_SCHEMA_VERSION;
  startedAt: string;
  finishedAt: string;
  durationMs: number;
  target: AuditTarget;
  main: ProbeResult;
  cache: {
    attempted: boolean;
    result: ProbeResult | null;
  };
  cacheProbeEnabled: boolean;
  attempts: AttemptSummary[];
  estimate: ProbeEstimate;
  timeoutMs: number;
}

export interface AuditCheck {
  id: CheckId;
  label: string;
  status: CheckStatus;
  /** Weight in points when this check applies. */
  weight: number;
  earned: number;
  /** False for checks that were intentionally skipped (not part of the denominator). */
  counted: boolean;
  detail: string;
}

export interface AuditReport extends AuditObservation {
  tool: {
    name: typeof TOOL_NAME;
    version: string;
  };
  generatedAt: string;
  status: AuditStatus;
  score: number;
  verdict: string;
  checks: AuditCheck[];
  metrics: {
    ttftMs: number | null;
    totalMs: number;
    tps: number | null;
    tpsBasis: TpsBasis;
    tpsEstimated: boolean;
    cacheHitRate: number | null;
    cachedTokens: number | null;
  };
  diagnostic: LocalizedDiagnostic | null;
  cacheDiagnostic: LocalizedDiagnostic | null;
}

export interface AuditInput {
  baseUrl: string;
  apiKey: string;
  model: string;
  protocol: Protocol;
  cacheProbe: boolean;
  maxTokens: number;
  timeoutMs: number;
}

export type AuditStage = 'prepare' | 'connect' | 'stream' | 'cache' | 'score' | 'done';

export interface AuditProgress {
  stage: AuditStage;
  protocol?: ResolvedProtocol;
  attempt?: number;
  totalAttempts?: number;
  httpStatus?: number | null;
  chunks?: number;
}

export interface Sponsor {
  name: string;
  url: string;
  note: string;
  freeTrial: string;
}
