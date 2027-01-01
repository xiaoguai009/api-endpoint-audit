import { Check, CircleSlash, LoaderCircle, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { Translation } from '../i18n/translations';
import { protocolLabel } from '../lib/scoring';
import type { AuditProgress, Locale } from '../lib/types';

interface RunningPanelProps {
  t: Translation;
  locale: Locale;
  progress: AuditProgress | null;
  cacheEnabled: boolean;
  endpointLabel: string;
  onCancel: () => void;
}

type StepState = 'pending' | 'active' | 'done' | 'skipped';

function fill(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (_, key: string) => String(values[key] ?? ''));
}

export function RunningPanel({
  t,
  locale,
  progress,
  cacheEnabled,
  endpointLabel,
  onCancel,
}: RunningPanelProps) {
  const [elapsedMs, setElapsedMs] = useState(0);
  useEffect(() => {
    const start = performance.now();
    const timer = window.setInterval(() => setElapsedMs(performance.now() - start), 50);
    return () => window.clearInterval(timer);
  }, []);

  const stage = progress?.stage ?? 'prepare';
  const stepState = (index: number): StepState => {
    // 0 prepare, 1 connect, 2 stream, 3 cache, 4 score
    const reached: Record<string, number> = {
      prepare: 0,
      connect: 1,
      stream: 2,
      cache: 3,
      score: 4,
      done: 5,
    };
    const current = reached[stage] ?? 0;
    if (index === 3 && !cacheEnabled) return 'skipped';
    if (current > index) return 'done';
    if (current === index) return 'active';
    return 'pending';
  };

  const protocol = progress?.protocol;
  const attemptText =
    progress?.attempt && progress?.totalAttempts
      ? fill(t.running.attempt, { current: progress.attempt, total: progress.totalAttempts })
      : null;

  return (
    <section
      className="relative overflow-hidden rounded-[28px] border border-[#1d382e] bg-[#07130f] p-5 text-[#EAF5EE] shadow-lift sm:p-6"
      aria-live="polite"
      aria-busy="true"
    >
      <div className="pointer-events-none absolute inset-0">
        <div className="absolute inset-0 bg-[linear-gradient(rgba(101,224,172,0.045)_1px,transparent_1px),linear-gradient(90deg,rgba(101,224,172,0.045)_1px,transparent_1px)] [background-size:32px_32px]" />
        <div className="absolute -right-24 -top-24 h-64 w-64 rounded-full bg-[#1f8f68]/25 blur-[70px]" />
        <div className="absolute -bottom-28 -left-20 h-56 w-56 rounded-full bg-[#65e0ac]/10 blur-[70px]" />
      </div>

      <div className="relative">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span className="relative flex h-2.5 w-2.5">
                <span className="absolute inline-flex h-full w-full animate-pulse-ring rounded-full bg-[#65e0ac]" />
                <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-[#65e0ac]" />
              </span>
              <h2 className="font-display text-[18px] font-semibold tracking-tight text-white">
                {t.running.title}
              </h2>
              <span className="rounded-full border border-[#65e0ac]/25 bg-[#65e0ac]/10 px-2 py-0.5 font-mono text-[9px] font-semibold tracking-[0.16em] text-[#8ff0c6]">
                {t.running.live}
              </span>
            </div>
            <p className="mt-2 truncate font-mono text-[11px] text-[#9eb9ad]" title={endpointLabel}>
              POST {endpointLabel}
            </p>
          </div>
          <div className="shrink-0 text-right">
            <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#7d9b8e]">
              {t.running.elapsed}
            </div>
            <div className="tabular mt-0.5 font-mono text-[20px] font-medium text-[#EAF5EE]">
              {(elapsedMs / 1000).toFixed(1)}s
            </div>
          </div>
        </div>

        <div className="mt-5 rounded-2xl border border-[#1d3c30] bg-[#091812]/80 p-3">
          <svg viewBox="0 0 360 72" className="h-[72px] w-full" aria-label={t.running.waveformAria} role="img">
            <defs>
              <linearGradient id="wave-fill" x1="0" x2="0" y1="0" y2="1">
                <stop offset="0%" stopColor="#65e0ac" stopOpacity="0.22" />
                <stop offset="100%" stopColor="#65e0ac" stopOpacity="0" />
              </linearGradient>
            </defs>
            {[16, 36, 56].map((y) => (
              <line key={y} x1="0" x2="360" y1={y} y2={y} stroke="#65e0ac" strokeOpacity="0.08" strokeDasharray="2 5" />
            ))}
            <path
              d="M0 38 H42 L50 38 L58 27 L66 50 L74 16 L84 58 L93 31 L101 38 H128 L136 38 L146 26 L154 48 L162 34 L170 38 H220 L228 38 L238 22 L246 55 L256 29 L266 38 H310 L318 38 L326 30 L334 44 L342 38 H360 V72 H0 Z"
              fill="url(#wave-fill)"
            />
            <path
              d="M0 38 H42 L50 38 L58 27 L66 50 L74 16 L84 58 L93 31 L101 38 H128 L136 38 L146 26 L154 48 L162 34 L170 38 H220 L228 38 L238 22 L246 55 L256 29 L266 38 H310 L318 38 L326 30 L334 44 L342 38 H360"
              fill="none"
              stroke="#65e0ac"
              strokeWidth="1.8"
              strokeLinejoin="round"
              strokeLinecap="round"
            />
            <path
              d="M0 38 H42 L50 38 L58 27 L66 50 L74 16 L84 58 L93 31 L101 38 H128 L136 38 L146 26 L154 48 L162 34 L170 38 H220 L228 38 L238 22 L246 55 L256 29 L266 38 H310 L318 38 L326 30 L334 44 L342 38 H360"
              fill="none"
              stroke="#F2B85C"
              strokeOpacity="0.8"
              strokeWidth="1.6"
              strokeDasharray="8 230"
              strokeLinecap="round"
              className="animate-wave-drift"
            />
          </svg>
          <div className="mt-1 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 font-mono text-[10px] text-[#7d9b8e]">
            <span className="min-w-0 truncate">{protocol ? `${t.running.protocol}: ${protocolLabel(protocol)}` : endpointLabel}</span>
            <span className="flex items-center gap-1.5">
              {attemptText}
              {progress?.httpStatus ? <span>· HTTP {progress.httpStatus}</span> : null}
            </span>
          </div>
        </div>

        <ol className="mt-5 space-y-1">
          {t.running.stages.map((item, index) => {
            const state = stepState(index);
            const isActive = state === 'active';
            const isDone = state === 'done';
            const isSkipped = state === 'skipped';
            return (
              <li
                key={item.title}
                className={`flex items-start gap-3 rounded-2xl px-2.5 py-2 transition-all ${
                  isActive
                    ? 'bg-[#65e0ac]/10'
                    : isDone
                      ? 'opacity-90'
                      : 'opacity-55'
                }`}
              >
                <span
                  className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border font-mono text-[10px] ${
                    isDone
                      ? 'border-[#65e0ac]/40 bg-[#65e0ac]/15 text-[#8ff0c6]'
                      : isActive
                        ? 'border-[#65e0ac] text-[#65e0ac]'
                        : isSkipped
                          ? 'border-white/15 text-white/40'
                          : 'border-white/15 text-white/50'
                  }`}
                >
                  {isDone ? (
                    <Check size={13} strokeWidth={2.4} />
                  ) : isActive ? (
                    <LoaderCircle size={13} className="animate-spin" />
                  ) : isSkipped ? (
                    <CircleSlash size={12} />
                  ) : (
                    index + 1
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center justify-between gap-2 text-[13px] font-medium text-[#EAF5EE]">
                    {item.title}
                    {isSkipped ? (
                      <span className="font-mono text-[10px] font-normal text-[#8aa699]">
                        {t.running.skipped}
                      </span>
                    ) : null}
                  </span>
                  <span className={`mt-0.5 block text-[11.5px] leading-relaxed ${isActive ? 'text-[#b7d0c4]' : 'text-[#86a295]'}`}>
                    {item.desc}
                  </span>
                </span>
              </li>
            );
          })}
        </ol>

        <div className="mt-5 flex items-center justify-between gap-3 border-t border-white/10 pt-4">
          <p className="text-[11px] leading-relaxed text-[#8aa699]">{t.running.waitingHint}</p>
          <button
            type="button"
            onClick={onCancel}
            className="focus-ring inline-flex shrink-0 items-center gap-1.5 rounded-full border border-white/15 px-3.5 py-2 text-[12px] font-medium text-[#d7e8df] transition-colors hover:border-white/30 hover:bg-white/5 hover:text-white focus-visible:ring-offset-[#07130f]"
          >
            <X size={13} />
            {t.running.cancel}
          </button>
        </div>
      </div>
    </section>
  );
}
