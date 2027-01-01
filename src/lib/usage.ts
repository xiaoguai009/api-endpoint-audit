import type { NormalizedUsage } from './types';

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function finiteNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value) && value >= 0) return value;
  if (typeof value === 'string' && /^\d+(?:\.\d+)?$/.test(value.trim())) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function firstNumber(...values: unknown[]): number | null {
  for (const value of values) {
    const parsed = finiteNumber(value);
    if (parsed !== null) return parsed;
  }
  return null;
}

/**
 * Normalize usage objects from OpenAI Chat Completions, OpenAI Responses and
 * Anthropic Messages into one shape. Returns null when no usable numbers exist.
 */
export function normalizeUsage(raw: unknown, protocolHint?: string): NormalizedUsage | null {
  if (!isRecord(raw)) return null;
  const rawKeys = Object.keys(raw);
  const promptDetails = isRecord(raw.prompt_tokens_details) ? raw.prompt_tokens_details : {};
  const inputDetails = isRecord(raw.input_tokens_details) ? raw.input_tokens_details : {};
  const outputDetails = isRecord(raw.output_tokens_details) ? raw.output_tokens_details : {};
  const completionDetails = isRecord(raw.completion_tokens_details)
    ? raw.completion_tokens_details
    : {};

  let promptTokens = firstNumber(raw.prompt_tokens, raw.input_tokens);
  const completionTokens = firstNumber(raw.completion_tokens, raw.output_tokens);
  const totalRaw = firstNumber(raw.total_tokens);

  const cachedCandidates: unknown[] = [
    promptDetails.cached_tokens,
    inputDetails.cached_tokens,
    raw.cached_tokens,
    raw.prompt_cache_hit_tokens,
    raw.cache_hit_tokens,
    raw.cache_read_input_tokens,
    raw.cached_input_tokens,
  ];
  let hasCacheField = false;
  let cachedTokens: number | null = null;
  for (const candidate of cachedCandidates) {
    if (candidate === undefined || candidate === null) continue;
    const value = finiteNumber(candidate);
    if (value === null) continue;
    hasCacheField = true;
    cachedTokens = Math.max(cachedTokens ?? 0, value);
  }
  // Anthropic 显式缓存字段：即使为 0 也代表该协议支持缓存计数。
  if (
    'cache_read_input_tokens' in raw ||
    'cache_creation_input_tokens' in raw ||
    'prompt_cache_hit_tokens' in raw ||
    'prompt_cache_miss_tokens' in raw
  ) {
    hasCacheField = true;
  }

  const cacheCreationTokens = firstNumber(raw.cache_creation_input_tokens);
  // Anthropic 的 input_tokens 不包含缓存读写；统一折算为“总输入 tokens”，
  // 这样缓存命中率与 Token 注入判断在三种协议下口径一致。
  const anthropicStyle =
    raw.prompt_tokens === undefined &&
    raw.input_tokens !== undefined &&
    (protocolHint === 'anthropic' ||
      'cache_read_input_tokens' in raw ||
      'cache_creation_input_tokens' in raw);
  if (anthropicStyle) {
    promptTokens = (promptTokens ?? 0) + (cachedTokens ?? 0) + (cacheCreationTokens ?? 0);
  }
  const totalTokens =
    totalRaw ??
    (promptTokens !== null && completionTokens !== null ? promptTokens + completionTokens : null);
  const reasoningTokens = firstNumber(
    outputDetails.reasoning_tokens,
    completionDetails.reasoning_tokens,
    raw.reasoning_tokens,
    raw.thinking_tokens,
  );

  const hasAny =
    promptTokens !== null ||
    completionTokens !== null ||
    totalRaw !== null ||
    cachedTokens !== null;
  if (!hasAny) return null;

  return {
    promptTokens,
    completionTokens,
    totalTokens,
    cachedTokens,
    cacheCreationTokens,
    reasoningTokens,
    hasCacheField,
    rawKeys,
  };
}

/** Merge Anthropic message_start and message_delta usage fragments. */
export function mergeUsage(
  previous: NormalizedUsage | null,
  fragment: unknown,
  protocolHint: string,
): NormalizedUsage | null {
  const next = normalizeUsage(fragment, protocolHint);
  if (!next) return previous;
  if (!previous) return next;
  const promptTokens = next.promptTokens ?? previous.promptTokens;
  const completionTokens = next.completionTokens ?? previous.completionTokens;
  let totalTokens: number | null;
  if (next.promptTokens !== null) {
    totalTokens = next.totalTokens;
  } else if (promptTokens !== null && completionTokens !== null) {
    totalTokens = promptTokens + completionTokens;
  } else {
    totalTokens = next.totalTokens ?? previous.totalTokens;
  }
  return {
    promptTokens,
    completionTokens,
    totalTokens,
    cachedTokens: Math.max(previous.cachedTokens ?? 0, next.cachedTokens ?? 0),
    cacheCreationTokens: next.cacheCreationTokens ?? previous.cacheCreationTokens,
    reasoningTokens: next.reasoningTokens ?? previous.reasoningTokens,
    hasCacheField: previous.hasCacheField || next.hasCacheField,
    rawKeys: Array.from(new Set([...previous.rawKeys, ...next.rawKeys])),
  };
}

export function estimateTokensFromText(text: string): number {
  let ascii = 0;
  let nonAscii = 0;
  for (const char of text) {
    if (char.codePointAt(0)! <= 0x7f) ascii += 1;
    else nonAscii += 1;
  }
  return Math.max(1, Math.round(ascii / 4 + nonAscii * 1.1));
}

export function estimateTokensFromCounts(ascii: number, nonAscii: number): number {
  return Math.max(1, Math.round(ascii / 4 + nonAscii * 1.1));
}
