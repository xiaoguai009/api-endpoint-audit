import { BookOpen, ListChecks } from 'lucide-react';
import type { Translation } from '../i18n/translations';
import type { AuditReport, Locale } from '../lib/types';
import { STATUS_META } from './status';
import { StatusPill } from './StatusPill';

export function CheckList({
  report,
  locale,
  t,
}: {
  report: AuditReport;
  locale: Locale;
  t: Translation;
}) {
  return (
    <section className="min-w-0 rounded-[26px] border border-line bg-surface p-5 shadow-card sm:p-6">
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-2xl border border-line bg-raised text-accent">
            <ListChecks size={18} strokeWidth={1.9} />
          </span>
          <div>
            <h2 className="font-display text-[18px] font-semibold tracking-tight text-ink">
              {t.report.checks.title}
            </h2>
            <p className="mt-0.5 text-[11.5px] text-muted">{t.report.checks.subtitle}</p>
          </div>
        </div>
        <span className="font-mono text-[11px] text-faint">{report.checks.length} checks</span>
      </div>

      <ul className="mt-5 space-y-1.5">
        {report.checks.map((check) => {
          const meta = STATUS_META[check.status];
          const Icon = meta.Icon;
          const emphasized = check.status === 'warn' || check.status === 'risk';
          return (
            <li
              key={check.id}
              className={`flex items-start gap-3 rounded-2xl border px-3 py-3.5 transition-colors ${
                check.status === 'warn'
                  ? 'border-warn/15 bg-warn-soft/40'
                  : check.status === 'risk'
                    ? 'border-danger/15 bg-danger-soft/40'
                    : 'border-transparent hover:bg-raised/60'
              }`}
            >
              <span className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border ${meta.iconBox}`}>
                <Icon size={16} strokeWidth={1.9} />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <h3 className="text-[13.5px] font-semibold text-ink">{check.label}</h3>
                  <StatusPill status={check.status} locale={locale} size="sm" />
                </div>
                <p className={`mt-1.5 text-[12.5px] leading-relaxed ${emphasized ? 'text-ink/80' : 'text-muted'}`}>
                  {check.detail}
                </p>
              </div>
              <div className="shrink-0 pl-1 text-right">
                {check.counted ? (
                  <div className="whitespace-nowrap font-mono text-[11.5px] text-muted">
                    <span className={`font-semibold ${check.earned === check.weight ? 'text-ink' : meta.text}`}>
                      {check.earned}
                    </span>
                    <span className="text-faint"> / {check.weight}</span>
                  </div>
                ) : (
                  <div className="whitespace-nowrap font-mono text-[10.5px] text-faint">
                    {t.report.checks.skippedNote}
                  </div>
                )}
              </div>
            </li>
          );
        })}
      </ul>

      <div className="mt-5 rounded-2xl border border-line/80 bg-raised/55 p-4">
        <div className="flex items-center gap-2 text-[12px] font-semibold text-ink">
          <BookOpen size={14} className="text-accent" />
          {t.report.interpretation.title}
        </div>
        <p className="mt-1.5 text-[12px] leading-relaxed text-muted">{t.report.interpretation.note}</p>
      </div>
    </section>
  );
}
