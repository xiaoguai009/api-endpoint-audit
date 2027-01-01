import type { LucideIcon } from 'lucide-react';

type Tone = 'neutral' | 'ok' | 'warn' | 'danger';

const ICON_TONE: Record<Tone, string> = {
  neutral: 'border-line bg-raised text-muted',
  ok: 'border-ok/20 bg-ok-soft text-ok',
  warn: 'border-warn/25 bg-warn-soft text-warn',
  danger: 'border-danger/25 bg-danger-soft text-danger',
};

const BADGE_TONE: Record<Tone, string> = {
  neutral: 'bg-raised text-muted border-line',
  ok: 'bg-ok-soft text-ok border-ok/20',
  warn: 'bg-warn-soft text-warn border-warn/25',
  danger: 'bg-danger-soft text-danger border-danger/25',
};

export interface MetricCardProps {
  label: string;
  value: string;
  unit?: string;
  hint: string;
  icon: LucideIcon;
  tone?: Tone;
  badge?: { label: string; tone: Tone };
  sub?: string;
}

export function MetricCard({
  label,
  value,
  unit,
  hint,
  icon: Icon,
  tone = 'neutral',
  badge,
  sub,
}: MetricCardProps) {
  return (
    <div className="rounded-[22px] border border-line bg-surface p-5 shadow-card transition-transform duration-300 hover:-translate-y-0.5">
      <div className="flex items-center justify-between gap-3">
        <span className="text-[12px] font-medium tracking-wide text-muted">{label}</span>
        <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border ${ICON_TONE[tone]}`}>
          <Icon size={15} strokeWidth={1.9} />
        </span>
      </div>
      <div className="mt-4 flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
        <span className="tabular font-display text-[34px] font-semibold leading-none tracking-[-0.045em] text-ink">
          {value}
        </span>
        {unit ? <span className="font-mono text-[12px] font-medium text-muted">{unit}</span> : null}
        {badge ? (
          <span className={`ml-auto rounded-full border px-2 py-0.5 text-[10px] font-semibold ${BADGE_TONE[badge.tone]}`}>
            {badge.label}
          </span>
        ) : null}
      </div>
      <p className="mt-2.5 text-[11.5px] leading-relaxed text-muted">{sub ?? hint}</p>
    </div>
  );
}
