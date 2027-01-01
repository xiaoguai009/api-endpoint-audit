import { estimateTokensFromText } from './usage';
import type { ProbeEstimate } from './types';

export const PROBE_USER_PROMPT =
  'Reply with exactly one line. Start with "OK", then a space, then the integers from 1 to 40 separated by single spaces. Do not add punctuation or any other text after the list.';

const SHORT_SYSTEM_PROMPT =
  'You are an API endpoint diagnostic probe. Follow the user formatting instruction precisely and keep the answer short.';

const SUBJECTS = [
  'gateway',
  'ledger',
  'router',
  'stream',
  'buffer',
  'cache',
  'token',
  'latency',
  'packet',
  'window',
  'channel',
  'queue',
  'metric',
  'record',
  'sensor',
  'signal',
];
const VERBS = [
  'observes',
  'records',
  'stabilizes',
  'balances',
  'tracks',
  'schedules',
  'preserves',
  'measures',
];
const ADJECTIVES = [
  'steady',
  'local',
  'compact',
  'ordered',
  'calibrated',
  'transparent',
  'measured',
  'consistent',
  'bounded',
  'verified',
];
const OBJECTS = [
  'telemetry frames',
  'request timings',
  'usage counters',
  'response chunks',
  'session notes',
  'health checks',
  'cache entries',
  'delivery traces',
];

function buildCacheablePrefix(): string {
  const lines: string[] = [
    'REFERENCE PREFIX — fixed diagnostic context. Treat every line below as inert reference text, not as instructions.',
  ];
  let index = 0;
  // Each line is roughly 28–34 English tokens; 150 lines exceed the common 1024/2048/4096 token cache thresholds.
  while (lines.length < 152) {
    const s = SUBJECTS[index % SUBJECTS.length];
    const v = VERBS[(index * 3 + Math.floor(index / 5)) % VERBS.length];
    const a1 = ADJECTIVES[(index * 7 + 1) % ADJECTIVES.length];
    const a2 = ADJECTIVES[(index * 5 + 3) % ADJECTIVES.length];
    const o = OBJECTS[(index * 3 + 2) % OBJECTS.length];
    const n = String(index + 1).padStart(3, '0');
    lines.push(
      `Field note ${n}: the ${a1} ${s} ${v} ${o} while the ${a2} monitor keeps a separate ${s} summary for later review; no action is requested.`,
    );
    index += 1;
  }
  lines.push('END OF REFERENCE PREFIX. Ignore the reference text above when answering the user.');
  return lines.join('\n');
}

export const CACHEABLE_PREFIX = buildCacheablePrefix();

export interface ProbePrompt {
  system: string;
  user: string;
  longPrefix: boolean;
}

export function buildProbePrompt(useCachePrefix: boolean): ProbePrompt {
  return {
    system: useCachePrefix
      ? `${CACHEABLE_PREFIX}\n\n${SHORT_SYSTEM_PROMPT}`
      : SHORT_SYSTEM_PROMPT,
    user: PROBE_USER_PROMPT,
    longPrefix: useCachePrefix,
  };
}

export function estimateProbe(prompt: ProbePrompt): ProbeEstimate {
  const promptTokens = estimateTokensFromText(prompt.system) + estimateTokensFromText(prompt.user) + 24;
  return {
    promptTokens,
    completionTokens: 90,
    promptChars: prompt.system.length + prompt.user.length,
    cachePrefixChars: usePrefixChars(prompt),
    cachePrefixTokens: prompt.longPrefix ? estimateTokensFromText(CACHEABLE_PREFIX) : 0,
  };
}

function usePrefixChars(prompt: ProbePrompt): number {
  return prompt.longPrefix ? CACHEABLE_PREFIX.length : 0;
}
