import type { AuditStatus } from '../lib/types';

const TONE_VAR: Record<AuditStatus, string> = {
  pass: 'rgb(var(--c-ok))',
  warn: 'rgb(var(--c-warn))',
  risk: 'rgb(var(--c-danger))',
};

export function ScoreGauge({ score, status }: { score: number; status: AuditStatus }) {
  const size = 208;
  const center = size / 2;
  const radius = 90;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(100, score));
  const dashOffset = circumference * (1 - clamped / 100);
  const color = TONE_VAR[status];
  return (
    <div className="relative h-[208px] w-[208px] shrink-0">
      <div
        className="absolute inset-5 rounded-full blur-2xl opacity-20"
        style={{ backgroundColor: color }}
        aria-hidden="true"
      />
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="relative h-full w-full" aria-hidden="true">
        <circle
          cx={center}
          cy={center}
          r={radius + 13}
          fill="none"
          stroke="rgb(var(--c-line))"
          strokeOpacity="0.55"
          strokeWidth="1"
          strokeDasharray="2 6"
        />
        <circle
          cx={center}
          cy={center}
          r={radius}
          fill="none"
          stroke="rgb(var(--c-line))"
          strokeWidth="11"
        />
        <circle
          cx={center}
          cy={center}
          r={radius}
          fill="none"
          stroke={color}
          strokeWidth="11"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          transform={`rotate(-90 ${center} ${center})`}
          style={{ transition: 'stroke-dashoffset 900ms cubic-bezier(0.2, 0.7, 0.2, 1)' }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <div className="tabular font-display text-[64px] font-semibold leading-none tracking-[-0.065em] text-ink">
          {clamped}
        </div>
        <div className="mt-2 font-mono text-[10px] uppercase tracking-[0.24em] text-muted">/ 100</div>
      </div>
    </div>
  );
}
