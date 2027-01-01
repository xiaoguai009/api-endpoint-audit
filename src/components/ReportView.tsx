import {
  AlertTriangle,
  ArrowLeft,
  Check,
  Clock3,
  Copy,
  Cpu,
  Database,
  Download,
  FileJson,
  Gauge,
  Layers,
  Server,
  Timer,
} from 'lucide-react';
import type { Translation } from '../i18n/translations';
import { protocolLabel } from '../lib/scoring';
import { formatDateTime } from '../lib/share';
import type { AuditReport, Locale } from '../lib/types';
import { CheckList } from './CheckList';
import { MetricCard, type MetricCardProps } from './MetricCard';
import { ReportDetails } from './ReportDetails';
import { ScoreGauge } from './ScoreGauge';
import { STATUS_META, statusText } from './status';
import { StreamPanel } from './StreamPanel';
import { UsagePanel } from './UsagePanel';

interface ReportViewProps {
  report: AuditReport;
  locale: Locale;
  t: Translation;
  exportingPng: boolean;
  copied: boolean;
  onEdit: () => void;
  onExportJson: () => void;
  onExportPng: () => void;
  onCopy: () => void;
}

function fill(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (_, key: string) => String(values[key] ?? ''));
}

export function ReportView({
  report,
  locale,
  t,
  exportingPng,
  copied,
  onEdit,
  onExportJson,
  onExportPng,
  onCopy,
}: ReportViewProps) {
  const main = report.main;
  const metrics = report.metrics;
  const num = (value: number) => new Intl.NumberFormat('en-US').format(Math.round(value));
  const statusMeta = STATUS_META[report.status];
  const StatusIcon = statusMeta.Icon;
  const tint =
    report.status === 'pass'
      ? 'bg-ok/15'
      : report.status === 'warn'
        ? 'bg-warn/15'
        : 'bg-danger/15';
  const counts = {
    pass: report.checks.filter((check) => check.status === 'pass').length,
    warn: report.checks.filter((check) => check.status === 'warn').length,
    risk: report.checks.filter((check) => check.status === 'risk').length,
    skip: report.checks.filter((check) => check.status === 'skip').length,
  };
  const responseModel = main.responseModel;

  // ---- 关键指标卡片 ----
  let ttftCard: MetricCardProps;
  if (!main.ok) {
    ttftCard = {
      label: t.report.metrics.ttft.label,
      value: '—',
      hint: t.report.metrics.ttft.hint,
      icon: Timer,
      tone: 'neutral',
      sub: t.report.metrics.noData,
    };
  } else if (metrics.ttftMs === null || !main.streamDetected) {
    ttftCard = {
      label: t.report.metrics.ttft.label,
      value: '—',
      hint: t.report.metrics.ttft.hint,
      icon: Timer,
      tone: 'warn',
      badge: { label: t.report.stream.json, tone: 'warn' },
      sub: t.report.metrics.ttftUnavailable,
    };
  } else {
    const ms = metrics.ttftMs;
    const quality = main.bufferingSuspected
      ? { label: t.report.quality.buffered, tone: 'warn' as const }
      : ms <= 1500
        ? { label: t.report.quality.fast, tone: 'ok' as const }
        : ms <= 3000
          ? { label: t.report.quality.good, tone: 'ok' as const }
          : ms <= 6000
            ? { label: t.report.quality.slow, tone: 'warn' as const }
            : { label: t.report.quality.verySlow, tone: 'warn' as const };
    ttftCard = {
      label: t.report.metrics.ttft.label,
      value: ms >= 1000 ? (ms / 1000).toFixed(2) : String(Math.round(ms)),
      unit: ms >= 1000 ? 's' : 'ms',
      hint: t.report.metrics.ttft.hint,
      icon: Timer,
      tone: quality.tone === 'warn' ? 'warn' : 'ok',
      badge: quality,
      sub: t.report.metrics.ttft.hint,
    };
  }

  const totalCard: MetricCardProps = main.ok
    ? {
        label: t.report.metrics.total.label,
        value: metrics.totalMs >= 1000 ? (metrics.totalMs / 1000).toFixed(2) : String(Math.round(metrics.totalMs)),
        unit: metrics.totalMs >= 1000 ? 's' : 'ms',
        hint: t.report.metrics.total.hint,
        icon: Clock3,
        tone: 'neutral',
        sub: t.report.metrics.total.hint,
      }
    : {
        label: t.report.metrics.total.label,
        value: '—',
        hint: t.report.metrics.total.hint,
        icon: Clock3,
        tone: 'neutral',
        sub: t.report.metrics.noData,
      };

  let tpsCard: MetricCardProps;
  if (main.ok && metrics.tps !== null) {
    const estimated = metrics.tpsEstimated;
    const basisText =
      metrics.tpsBasis === 'generation' || metrics.tpsBasis === 'estimated-generation'
        ? t.report.metrics.tpsGeneration
        : t.report.metrics.tpsTotal;
    tpsCard = {
      label: t.report.metrics.tps.label,
      value: `${estimated ? '≈' : ''}${metrics.tps >= 100 ? metrics.tps.toFixed(0) : metrics.tps.toFixed(1)}`,
      unit: t.report.metrics.tpsUnit,
      hint: t.report.metrics.tps.hint,
      icon: Gauge,
      tone: estimated ? 'warn' : 'ok',
      sub: estimated ? `${t.report.metrics.tpsEstimated} · ${basisText}` : basisText,
    };
  } else {
    tpsCard = {
      label: t.report.metrics.tps.label,
      value: '—',
      hint: t.report.metrics.tps.hint,
      icon: Gauge,
      tone: 'neutral',
      sub: t.report.metrics.noData,
    };
  }

  let cacheCard: MetricCardProps;
  if (!main.ok) {
    cacheCard = {
      label: t.report.metrics.cache.label,
      value: '—',
      hint: t.report.metrics.cache.hint,
      icon: Database,
      tone: 'neutral',
      sub: t.report.metrics.noData,
    };
  } else if (!report.cacheProbeEnabled) {
    cacheCard = {
      label: t.report.metrics.cache.label,
      value: '—',
      hint: t.report.metrics.cache.hint,
      icon: Database,
      tone: 'neutral',
      badge: { label: t.report.metrics.cacheDisabled, tone: 'neutral' },
      sub: t.report.metrics.cache.hint,
    };
  } else if (metrics.cachedTokens !== null && metrics.cachedTokens > 0) {
    const promptForSub = report.cache.result?.usage?.promptTokens ?? main.usage?.promptTokens ?? null;
    cacheCard = {
      label: t.report.metrics.cache.label,
      value: metrics.cacheHitRate !== null ? metrics.cacheHitRate.toFixed(1) : '—',
      unit: metrics.cacheHitRate !== null ? '%' : undefined,
      hint: t.report.metrics.cache.hint,
      icon: Database,
      tone: 'ok',
      badge: { label: 'HIT', tone: 'ok' },
      sub:
        promptForSub !== null
          ? fill(t.report.metrics.cacheTokens, {
              cached: num(metrics.cachedTokens),
              prompt: num(promptForSub),
            })
          : `${num(metrics.cachedTokens)} ${t.report.metrics.tokensUnit}`,
    };
  } else if (metrics.cachedTokens !== null) {
    cacheCard = {
      label: t.report.metrics.cache.label,
      value: '0',
      unit: '%',
      hint: t.report.metrics.cache.hint,
      icon: Database,
      tone: 'warn',
      badge: { label: t.report.metrics.cacheMiss, tone: 'warn' },
      sub: t.report.metrics.cacheMiss,
    };
  } else {
    cacheCard = {
      label: t.report.metrics.cache.label,
      value: '—',
      hint: t.report.metrics.cache.hint,
      icon: Database,
      tone: 'warn',
      badge: { label: t.report.metrics.cacheUnknown, tone: 'neutral' },
      sub: t.report.metrics.cacheUnknown,
    };
  }

  const metricCards = [ttftCard, totalCard, tpsCard, cacheCard];
  const diagnostic = report.diagnostic;

  return (
    <main className="mx-auto w-full max-w-6xl animate-rise-in px-4 pb-4 pt-6 sm:px-6 sm:pt-8 lg:px-8">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <button
            type="button"
            onClick={onEdit}
            className="focus-ring inline-flex h-10 shrink-0 items-center gap-2 rounded-full border border-line bg-surface px-4 text-[12.5px] font-medium text-muted shadow-sm transition-colors hover:border-muted/50 hover:text-ink"
          >
            <ArrowLeft size={14} />
            {t.report.edit}
          </button>
          <div className="hidden min-w-0 sm:block">
            <div className="font-display text-[16px] font-semibold tracking-tight text-ink">{t.report.toolbarTitle}</div>
            <div className="truncate font-mono text-[10.5px] text-faint">
              {report.target.host} · {formatDateTime(report.generatedAt, locale)}
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onExportJson}
            className="focus-ring inline-flex h-10 items-center gap-2 rounded-full border border-line bg-surface px-4 text-[12.5px] font-medium text-muted transition-colors hover:border-muted/50 hover:text-ink"
          >
            <FileJson size={14} />
            {t.report.exportJson}
          </button>
          <button
            type="button"
            onClick={onExportPng}
            disabled={exportingPng}
            className="focus-ring inline-flex h-10 items-center gap-2 rounded-full border border-line bg-surface px-4 text-[12.5px] font-medium text-muted transition-colors hover:border-muted/50 hover:text-ink disabled:cursor-wait disabled:opacity-60"
          >
            <Download size={14} />
            {exportingPng ? t.report.exportingPng : t.report.exportPng}
          </button>
          <button
            type="button"
            onClick={onCopy}
            className="focus-ring inline-flex h-10 items-center gap-2 rounded-full bg-ink px-4 text-[12.5px] font-semibold text-canvas transition-transform hover:-translate-y-0.5"
          >
            {copied ? <Check size={14} /> : <Copy size={14} />}
            {copied ? t.report.copied : t.report.copy}
          </button>
        </div>
      </div>

      {/* Hero */}
      <section className="glass-card relative mt-5 overflow-hidden rounded-[32px] border border-line p-6 shadow-card sm:p-8">
        <div className={`pointer-events-none absolute -right-20 -top-24 h-80 w-80 rounded-full blur-[90px] ${tint}`} />
        <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-ink/10 to-transparent" />
        <div className="relative flex flex-col items-center gap-6 md:flex-row md:items-center md:gap-8">
          <ScoreGauge score={report.score} status={report.status} />
          <div className="min-w-0 flex-1 text-center md:text-left">
            <div className="flex flex-wrap items-center justify-center gap-2 md:justify-start">
              <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11.5px] font-semibold ${statusMeta.bg} ${statusMeta.border} ${statusMeta.text}`}>
                <StatusIcon size={14} strokeWidth={2} />
                {statusText(report.status, locale)}
              </span>
              <span className="rounded-full border border-line bg-surface/70 px-2.5 py-1 font-mono text-[10.5px] text-muted">
                {t.report.scoreLabel} · {report.score}/100
              </span>
              {main.httpStatus ? (
                <span className="rounded-full border border-line bg-surface/70 px-2.5 py-1 font-mono text-[10.5px] text-muted">
                  HTTP {main.httpStatus}
                </span>
              ) : null}
            </div>
            <h1 className="text-balance mt-3.5 font-display text-[27px] font-semibold leading-[1.16] tracking-[-0.035em] text-ink sm:text-[34px]">
              {report.verdict}
            </h1>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-[12px] text-muted md:justify-start">
              {(['pass', 'warn', 'risk'] as const).map((key) => (
                <span key={key} className="inline-flex items-center gap-1.5">
                  <span className={`h-1.5 w-1.5 rounded-full ${STATUS_META[key].dot}`} />
                  <strong className={`font-semibold ${STATUS_META[key].text}`}>{counts[key]}</strong>
                  {statusText(key, locale)}
                </span>
              ))}
              {counts.skip > 0 ? (
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-1.5 w-1.5 rounded-full bg-faint" />
                  <strong className="font-semibold text-muted">{counts.skip}</strong>
                  {statusText('skip', locale)}
                </span>
              ) : null}
            </div>
            <div className="mt-5 flex flex-wrap justify-center gap-2 md:justify-start">
              <span className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-line bg-surface/75 px-3 py-1.5 text-[11.5px] text-muted">
                <Server size={12} className="shrink-0 text-faint" />
                <span className="truncate font-mono text-[11px] text-ink/85" title={main.endpoint}>
                  {report.target.host}{report.target.path}
                </span>
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface/75 px-3 py-1.5 text-[11.5px] text-muted">
                <Layers size={12} className="text-faint" />
                {protocolLabel(report.target.protocol)}
              </span>
              <span className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-line bg-surface/75 px-3 py-1.5 text-[11.5px] text-muted">
                <Cpu size={12} className="shrink-0 text-faint" />
                <span className="truncate font-mono text-[11px] text-ink/85">
                  {report.target.requestedModel}
                  {responseModel ? (
                    responseModel === report.target.requestedModel ? null : (
                      <>
                        <span className="mx-1.5 text-faint">→</span>
                        {responseModel}
                      </>
                    )
                  ) : null}
                </span>
              </span>
            </div>
            {report.attempts.length > 1 ? (
              <div className="mt-3 flex flex-wrap items-center justify-center gap-1.5 font-mono text-[10.5px] text-muted md:justify-start">
                <span className="font-sans text-[11px] text-faint">{t.report.autoFallback}:</span>
                {report.attempts.map((attempt, index) => (
                  <span key={`${attempt.protocol}-${index}`} className="inline-flex items-center gap-1.5">
                    {index > 0 ? <span className="text-faint">→</span> : null}
                    <span>{protocolLabel(attempt.protocol)}</span>
                    <span className={attempt.ok ? 'text-ok' : 'text-faint'}>
                      {attempt.httpStatus ?? attempt.errorCode ?? 'ERR'}
                    </span>
                  </span>
                ))}
              </div>
            ) : null}
          </div>
        </div>
      </section>

      {/* Failure diagnosis */}
      {diagnostic ? (
        <section className="mt-5 overflow-hidden rounded-[28px] border border-danger/25 bg-danger-soft/55">
          <div className="flex items-start gap-3.5 p-5 sm:p-6">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-danger/25 bg-surface/70 text-danger">
              <AlertTriangle size={19} strokeWidth={1.9} />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-danger">
                  {t.report.diagnostic.title}
                </span>
                {diagnostic.httpStatus ? (
                  <span className="rounded-full border border-danger/20 bg-surface/70 px-2 py-0.5 font-mono text-[10px] text-danger">
                    {t.report.diagnostic.httpStatus} {diagnostic.httpStatus}
                  </span>
                ) : null}
                {main.htmlError ? (
                  <span className="rounded-full border border-danger/20 bg-surface/70 px-2 py-0.5 text-[10px] font-medium text-danger">
                    HTML
                  </span>
                ) : null}
              </div>
              <h2 className="mt-1.5 font-display text-[22px] font-semibold tracking-[-0.025em] text-ink sm:text-[25px]">
                {diagnostic.title}
              </h2>
              <div className="mt-4 grid gap-3 md:grid-cols-2">
                <div className="rounded-2xl border border-danger/10 bg-surface/75 p-4">
                  <div className="text-[10.5px] font-semibold uppercase tracking-[0.1em] text-faint">{t.report.diagnostic.why}</div>
                  <p className="mt-1.5 text-[12.5px] leading-relaxed text-ink/85">{diagnostic.explanation}</p>
                </div>
                <div className="rounded-2xl border border-danger/10 bg-surface/75 p-4">
                  <div className="text-[10.5px] font-semibold uppercase tracking-[0.1em] text-faint">{t.report.diagnostic.hint}</div>
                  <p className="mt-1.5 text-[12.5px] leading-relaxed text-ink/85">{diagnostic.hint}</p>
                </div>
              </div>
              {diagnostic.htmlTitle ? (
                <div className="mt-3 text-[12px] text-muted">
                  <span className="font-medium text-ink/80">{t.report.diagnostic.htmlTitle}：</span>
                  <code className="break-all font-mono text-[11.5px]">{diagnostic.htmlTitle}</code>
                </div>
              ) : null}
              {diagnostic.message ? (
                <div className="mt-3 rounded-2xl border border-danger/15 bg-surface/70 p-3.5">
                  <div className="text-[10.5px] font-semibold uppercase tracking-[0.1em] text-faint">{t.report.diagnostic.providerMessage}</div>
                  <p className="mt-1 break-words text-[12.5px] leading-relaxed text-danger">{diagnostic.message}</p>
                </div>
              ) : null}
              {diagnostic.rawExcerpt && diagnostic.rawExcerpt !== diagnostic.message ? (
                <div className="mt-3 rounded-2xl border border-danger/10 bg-surface/70 p-3.5">
                  <div className="text-[10.5px] font-semibold uppercase tracking-[0.1em] text-faint">{t.report.diagnostic.excerpt}</div>
                  <pre className="mt-1.5 max-h-40 overflow-auto whitespace-pre-wrap break-words font-mono text-[11.5px] leading-relaxed text-ink/80">
                    {diagnostic.rawExcerpt}
                  </pre>
                </div>
              ) : null}
            </div>
          </div>
        </section>
      ) : null}

      {/* Metrics */}
      <section className="mt-5 grid gap-3.5 sm:grid-cols-2 xl:grid-cols-4" aria-label={locale === 'zh' ? '关键指标' : 'Key metrics'}>
        {metricCards.map((card) => (
          <MetricCard key={card.label} {...card} />
        ))}
      </section>

      {/* Main columns */}
      <div className="mt-5 grid grid-cols-[minmax(0,1fr)] items-start gap-5 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)]">
        <div className="min-w-0">
          <CheckList report={report} locale={locale} t={t} />
        </div>
        <div className="min-w-0 space-y-5">
          <StreamPanel report={report} t={t} locale={locale} />
          <UsagePanel report={report} t={t} locale={locale} />
        </div>
      </div>

      <div className="mt-5">
        <ReportDetails report={report} t={t} locale={locale} />
      </div>
    </main>
  );
}
