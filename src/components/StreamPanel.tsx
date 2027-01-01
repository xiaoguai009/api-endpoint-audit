import { Activity, AlertTriangle, Minus } from 'lucide-react';
import { useId } from 'react';
import type { Translation } from '../i18n/translations';
import { fmtMs } from '../lib/scoring';
import type { AuditReport, Locale, TimelinePoint } from '../lib/types';

function buildChart(points: TimelinePoint[], totalMs: number, width: number, height: number) {
  const padLeft = 10;
  const padRight = 10;
  const padTop = 16;
  const padBottom = 24;
  const innerW = width - padLeft - padRight;
  const innerH = height - padTop - padBottom;
  const bottom = padTop + innerH;
  const maxChars = Math.max(1, ...points.map((point) => point.chars));
  const maxT = Math.max(1, totalMs, ...points.map((point) => point.t));
  const x = (t: number) => padLeft + (Math.max(0, Math.min(maxT, t)) / maxT) * innerW;
  const y = (chars: number) => padTop + innerH - (chars / maxChars) * innerH;

  let line = `M ${padLeft} ${bottom}`;
  for (const point of points) {
    line += ` H ${x(point.t).toFixed(2)} V ${y(point.chars).toFixed(2)}`;
  }
  const endX = x(maxT);
  const lastChars = points[points.length - 1]?.chars ?? 0;
  line += ` H ${endX.toFixed(2)} V ${y(lastChars).toFixed(2)}`;
  const area = `${line} V ${bottom} H ${padLeft} Z`;
  return { line, area, x, y, bottom, padLeft, padRight, innerH, maxChars, maxT };
}

export function StreamPanel({
  report,
  t,
  locale,
}: {
  report: AuditReport;
  t: Translation;
  locale: Locale;
}) {
  const gradientId = useId().replace(/:/g, '');
  const main = report.main;
  const canPlot = main.ok && main.streamDetected && main.timeline.length > 0;
  const width = 560;
  const height = 168;
  const chart = canPlot ? buildChart(main.timeline, main.totalMs, width, height) : null;
  const badge = canPlot
    ? { label: t.report.stream.sse, cls: 'border-ok/25 bg-ok-soft text-ok', dot: 'bg-ok' }
    : main.ok
      ? { label: t.report.stream.json, cls: 'border-warn/25 bg-warn-soft text-warn', dot: 'bg-warn' }
      : { label: t.report.stream.none, cls: 'border-line bg-raised text-muted', dot: 'bg-faint' };

  const num = (value: number) => new Intl.NumberFormat('en-US').format(value);

  return (
    <section className="min-w-0 rounded-[26px] border border-line bg-surface p-5 shadow-card sm:p-6">
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-2xl border border-line bg-raised text-accent">
            <Activity size={18} strokeWidth={1.9} />
          </span>
          <div>
            <h2 className="font-display text-[18px] font-semibold tracking-tight text-ink">
              {t.report.stream.title}
            </h2>
            <p className="mt-0.5 text-[11.5px] text-muted">{t.report.stream.subtitle}</p>
          </div>
        </div>
        <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[10px] font-semibold ${badge.cls}`}>
          <span className={`h-1.5 w-1.5 rounded-full ${badge.dot}`} />
          {badge.label}
        </span>
      </div>

      {canPlot && chart ? (
        <>
          <div className="mt-4 rounded-2xl border border-line/70 bg-raised/45 px-2 pb-1 pt-2">
            <svg
              viewBox={`0 0 ${width} ${height}`}
              className="h-auto w-full"
              role="img"
              aria-label={t.report.stream.chartAria}
            >
              <defs>
                <linearGradient id={gradientId} x1="0" x2="0" y1="0" y2="1">
                  <stop offset="0%" stopColor="rgb(var(--c-accent))" stopOpacity="0.28" />
                  <stop offset="100%" stopColor="rgb(var(--c-accent))" stopOpacity="0.01" />
                </linearGradient>
              </defs>
              {[0.25, 0.5, 0.75].map((ratio) => {
                const gy = 16 + (height - 40) * ratio;
                return (
                  <line
                    key={ratio}
                    x1="10"
                    x2={width - 10}
                    y1={gy}
                    y2={gy}
                    stroke="rgb(var(--c-line))"
                    strokeDasharray="2 5"
                    strokeOpacity="0.8"
                  />
                );
              })}
              <path d={chart.area} fill={`url(#${gradientId})`} />
              <path
                d={chart.line}
                fill="none"
                stroke="rgb(var(--c-accent))"
                strokeWidth="2.2"
                strokeLinejoin="round"
                strokeLinecap="round"
              />
              {main.ttftMs !== null ? (
                <>
                  <line
                    x1={chart.x(main.ttftMs)}
                    x2={chart.x(main.ttftMs)}
                    y1="10"
                    y2={chart.bottom}
                    stroke="rgb(var(--c-warn))"
                    strokeOpacity="0.55"
                    strokeDasharray="3 4"
                  />
                  <circle cx={chart.x(main.ttftMs)} cy={chart.y(main.timeline[0]?.chars ?? 0)} r="3.2" fill="rgb(var(--c-warn))" stroke="rgb(var(--c-surface))" strokeWidth="1.5" />
                </>
              ) : null}
              <text x="10" y={height - 7} fontFamily="var(--font-mono, monospace)" fontSize="9" fill="rgb(var(--c-faint))">
                0 ms
              </text>
              {main.ttftMs !== null ? (
                <text
                  x={Math.min(width - 90, Math.max(48, chart.x(main.ttftMs)))}
                  y={height - 7}
                  textAnchor="middle"
                  fontFamily="var(--font-mono, monospace)"
                  fontSize="9"
                  fill="rgb(var(--c-warn))"
                >
                  {t.report.stream.ttft} {fmtMs(main.ttftMs)}
                </text>
              ) : null}
              <text x={width - 10} y={height - 7} textAnchor="end" fontFamily="var(--font-mono, monospace)" fontSize="9" fill="rgb(var(--c-faint))">
                {fmtMs(main.totalMs)}
              </text>
            </svg>
          </div>
          {main.bufferingSuspected ? (
            <div className="mt-3 flex items-start gap-2 rounded-xl border border-warn/20 bg-warn-soft/60 px-3 py-2.5 text-[12px] leading-relaxed text-warn">
              <AlertTriangle size={14} className="mt-0.5 shrink-0" />
              <span>{t.report.stream.bufferedNote}</span>
            </div>
          ) : null}
          <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-4 sm:grid-cols-4">
            <Stat label={t.report.stream.ttft} value={main.ttftMs !== null ? fmtMs(main.ttftMs) : '—'} />
            <Stat label={t.report.stream.chunks} value={num(main.chunkCount)} />
            <Stat label={t.report.stream.maxGap} value={main.maxGapMs !== null ? fmtMs(main.maxGapMs) : '—'} />
            <Stat label={t.report.stream.finish} value={main.finishReason ?? '—'} mono />
          </div>
          <p className="mt-3 text-[10.5px] text-faint">{t.report.stream.axisNote}</p>
        </>
      ) : (
        <div className="mt-4 flex min-h-[168px] flex-col items-center justify-center rounded-2xl border border-dashed border-line bg-raised/40 px-5 py-8 text-center">
          <span className="flex h-10 w-10 items-center justify-center rounded-2xl border border-line bg-surface text-faint">
            <Minus size={18} />
          </span>
          <p className="mt-3 max-w-xs text-[12.5px] leading-relaxed text-muted">{t.report.stream.empty}</p>
        </div>
      )}
    </section>
  );
}

function Stat({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="min-w-0">
      <div className="text-[10.5px] font-medium uppercase tracking-[0.08em] text-faint">{label}</div>
      <div className={`tabular mt-1 truncate text-[15px] font-semibold text-ink ${mono ? 'font-mono text-[13px]' : 'font-display'}`} title={value}>
        {value}
      </div>
    </div>
  );
}
