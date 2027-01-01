import { AlertTriangle, ChevronDown, FileSearch } from 'lucide-react';
import type { ReactNode } from 'react';
import type { Translation } from '../i18n/translations';
import { fmtMs, protocolLabel } from '../lib/scoring';
import type { AuditReport, Locale } from '../lib/types';

function fill(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (_, key: string) => String(values[key] ?? ''));
}

export function ReportDetails({
  report,
  t,
  locale,
}: {
  report: AuditReport;
  t: Translation;
  locale: Locale;
}) {
  const num = (value: number) => new Intl.NumberFormat('en-US').format(Math.round(value));
  const cacheState = !report.cacheProbeEnabled
    ? t.report.details.cacheDisabled
    : report.cache.result?.ok
      ? t.report.details.cacheOk
      : report.cache.attempted
        ? t.report.details.cacheFailed
        : t.report.details.cacheDisabled;

  const cacheErrorMessage = report.cacheDiagnostic
    ? [report.cacheDiagnostic.title, report.cacheDiagnostic.message, report.cacheDiagnostic.rawExcerpt]
        .filter(Boolean)
        .join(' · ')
    : null;

  return (
    <details className="group rounded-[26px] border border-line bg-surface shadow-card">
      <summary className="focus-ring flex cursor-pointer items-center justify-between gap-4 rounded-[26px] p-5 sm:p-6">
        <span className="flex min-w-0 items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-line bg-raised text-muted">
            <FileSearch size={18} strokeWidth={1.9} />
          </span>
          <span className="min-w-0">
            <span className="block font-display text-[17px] font-semibold tracking-tight text-ink">
              {t.report.details.title}
            </span>
            <span className="mt-0.5 block text-[11.5px] text-muted">{t.report.details.subtitle}</span>
          </span>
        </span>
        <ChevronDown size={17} className="shrink-0 text-muted transition-transform duration-200 group-open:rotate-180" />
      </summary>

      <div className="border-t border-line px-5 pb-6 pt-5 sm:px-6">
        <div className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
          <Field
            label={t.report.details.endpoint}
            value={<code className="break-all font-mono text-[12px] text-ink">{report.target.endpoint}</code>}
            className="sm:col-span-2"
          />
          <Field label={t.report.details.protocol} value={protocolLabel(report.target.protocol)} />
          <Field
            label={t.report.details.requestedProtocol}
            value={
              report.target.requestedProtocol === 'auto'
                ? 'auto'
                : protocolLabel(report.target.requestedProtocol)
            }
          />
          <Field label={t.report.details.model} value={report.target.requestedModel} mono />
          <Field label={t.report.details.responseModel} value={report.main.responseModel ?? '—'} mono />
          <Field label={t.report.details.finishReason} value={report.main.finishReason ?? '—'} mono />
          <Field label={t.report.details.requestId} value={report.main.requestId ?? '—'} mono />
          <Field label={t.report.details.contentType} value={report.main.contentType ?? '—'} mono />
          <Field label={t.report.details.v1Added} value={report.target.v1Added ? t.report.details.yes : t.report.details.no} />
          <Field label={t.report.details.cacheProbe} value={cacheState} />
          <Field label={t.report.details.mainDuration} value={fmtMs(report.main.totalMs)} />
          <Field label={t.report.details.duration} value={fmtMs(report.durationMs)} />
          <Field
            label={t.report.details.estimate}
            value={fill(t.report.details.estimateValue, {
              tokens: num(report.estimate.promptTokens),
              chars: num(report.estimate.promptChars),
            })}
          />
          <Field label={t.report.details.tool} value={`${report.tool.name} v${report.tool.version}`} mono />
        </div>

        {report.attempts.length > 1 ? (
          <div className="mt-5 rounded-2xl border border-line/80 bg-raised/45 p-4">
            <div className="text-[11px] font-semibold uppercase tracking-[0.1em] text-muted">
              {t.report.details.attempts}
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              {report.attempts.map((attempt, index) => (
                <span key={`${attempt.protocol}-${index}`} className="contents">
                  {index > 0 ? <span className="text-faint">→</span> : null}
                  <span
                    className={`inline-flex items-center gap-2 rounded-full border px-2.5 py-1 font-mono text-[10.5px] ${
                      attempt.ok
                        ? 'border-ok/25 bg-ok-soft text-ok'
                        : 'border-line bg-surface text-muted'
                    }`}
                  >
                    {protocolLabel(attempt.protocol)}
                    <span className="text-faint">{attempt.httpStatus ?? attempt.errorCode ?? 'ERR'}</span>
                  </span>
                </span>
              ))}
            </div>
          </div>
        ) : null}

        {cacheErrorMessage ? (
          <div className="mt-4 flex items-start gap-2.5 rounded-2xl border border-warn/25 bg-warn-soft/60 p-4 text-[12px] leading-relaxed text-warn">
            <AlertTriangle size={15} className="mt-0.5 shrink-0" />
            <span>
              <strong className="font-semibold">{t.report.diagnostic.cacheProbeFailed}：</strong>
              {cacheErrorMessage}
            </span>
          </div>
        ) : null}

        <div className="mt-5">
          <div className="text-[11px] font-semibold uppercase tracking-[0.1em] text-muted">
            {t.report.details.preview}
          </div>
          <pre className="mt-2 max-h-44 overflow-auto whitespace-pre-wrap break-words rounded-2xl border border-line/80 bg-raised/55 p-4 font-mono text-[11.5px] leading-relaxed text-ink/85">
            {report.main.outputPreview || t.report.details.noPreview}
          </pre>
        </div>
      </div>
    </details>
  );
}

function Field({
  label,
  value,
  mono = false,
  className = '',
}: {
  label: string;
  value: ReactNode;
  mono?: boolean;
  className?: string;
}) {
  return (
    <div className={`min-w-0 ${className}`}>
      <div className="text-[10.5px] font-medium uppercase tracking-[0.08em] text-faint">{label}</div>
      <div className={`mt-1 break-words text-[12.5px] text-ink/90 ${mono ? 'font-mono text-[11.5px]' : ''}`}>
        {value}
      </div>
    </div>
  );
}
