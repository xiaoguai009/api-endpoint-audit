import { Database, Info, Minus } from 'lucide-react';
import type { Translation } from '../i18n/translations';
import type { AuditReport, Locale, NormalizedUsage } from '../lib/types';

function pickUsage(report: AuditReport): {
  usage: NormalizedUsage | null;
  source: 'stream' | 'cache' | 'both' | 'none';
} {
  const streamUsage = report.main.usage;
  const cacheUsage = report.cache.result?.ok ? report.cache.result.usage : null;
  if (streamUsage && cacheUsage) {
    return {
      usage: {
        ...streamUsage,
        promptTokens: streamUsage.promptTokens ?? cacheUsage.promptTokens,
        completionTokens: streamUsage.completionTokens ?? cacheUsage.completionTokens,
        totalTokens: streamUsage.totalTokens ?? cacheUsage.totalTokens,
        cachedTokens: Math.max(streamUsage.cachedTokens ?? 0, cacheUsage.cachedTokens ?? 0),
        cacheCreationTokens: streamUsage.cacheCreationTokens ?? cacheUsage.cacheCreationTokens,
        hasCacheField: streamUsage.hasCacheField || cacheUsage.hasCacheField,
      },
      source: 'both',
    };
  }
  if (streamUsage) return { usage: streamUsage, source: 'stream' };
  if (cacheUsage) return { usage: cacheUsage, source: 'cache' };
  return { usage: null, source: 'none' };
}

export function UsagePanel({
  report,
  t,
  locale,
}: {
  report: AuditReport;
  t: Translation;
  locale: Locale;
}) {
  const { usage, source } = pickUsage(report);
  const num = (value: number) => new Intl.NumberFormat('en-US').format(Math.round(value));
  const sourceLabel =
    source === 'both'
      ? t.report.usage.sourceBoth
      : source === 'stream'
        ? t.report.usage.sourceStream
        : source === 'cache'
          ? t.report.usage.sourceCache
          : t.report.usage.sourceNone;

  const prompt = usage?.promptTokens ?? 0;
  const completion = usage?.completionTokens ?? 0;
  const total = usage?.totalTokens ?? prompt + completion;
  const cached = usage?.cachedTokens ?? 0;
  const uncached = Math.max(0, prompt - cached);
  const denominator = Math.max(1, uncached + cached + completion);
  const cachedPct = (cached / denominator) * 100;
  const uncachedPct = (uncached / denominator) * 100;
  const outputPct = (completion / denominator) * 100;

  const rawFields = usage?.rawKeys?.slice(0, 8).join(', ') ?? '';

  return (
    <section className="min-w-0 rounded-[26px] border border-line bg-surface p-5 shadow-card sm:p-6">
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-2xl border border-line bg-raised text-accent">
            <Database size={18} strokeWidth={1.9} />
          </span>
          <div>
            <h2 className="font-display text-[18px] font-semibold tracking-tight text-ink">
              {t.report.usage.title}
            </h2>
            <p className="mt-0.5 text-[11.5px] text-muted">
              {t.report.usage.source}: {sourceLabel}
            </p>
          </div>
        </div>
        <span className="rounded-full border border-line bg-raised px-2.5 py-1 font-mono text-[10px] font-medium text-muted">
          usage
        </span>
      </div>

      {usage ? (
        <>
          <div className="mt-5 flex h-3.5 w-full overflow-hidden rounded-full border border-line/60 bg-raised" role="img" aria-label={t.report.usage.barAria}>
            {cachedPct > 0 ? (
              <div className="h-full bg-accent transition-[width] duration-700" style={{ width: `${cachedPct}%` }} title={`${t.report.usage.cached}: ${num(cached)}`} />
            ) : null}
            {uncachedPct > 0 ? (
              <div className="h-full bg-info transition-[width] duration-700" style={{ width: `${uncachedPct}%` }} title={`${t.report.usage.uncached}: ${num(uncached)}`} />
            ) : null}
            {outputPct > 0 ? (
              <div className="h-full bg-warn transition-[width] duration-700" style={{ width: `${outputPct}%` }} title={`${t.report.usage.output}: ${num(completion)}`} />
            ) : null}
          </div>

          <dl className="mt-4 space-y-2.5">
            {cached > 0 ? (
              <div className="flex items-center justify-between gap-3 text-[12.5px]">
                <dt className="flex items-center gap-2 text-muted">
                  <span className="h-2 w-2 rounded-full bg-accent" />
                  {t.report.usage.cached}
                </dt>
                <dd className="tabular font-mono text-[12px] font-medium text-ink">
                  {num(cached)} <span className="text-faint">{t.report.metrics.tokensUnit}</span>
                  <span className="ml-2 text-faint">{cachedPct.toFixed(1)}%</span>
                </dd>
              </div>
            ) : null}
            <div className="flex items-center justify-between gap-3 text-[12.5px]">
              <dt className="flex items-center gap-2 text-muted">
                <span className="h-2 w-2 rounded-full bg-info" />
                {t.report.usage.uncached}
              </dt>
              <dd className="tabular font-mono text-[12px] font-medium text-ink">
                {usage.promptTokens !== null ? num(uncached) : '—'}{' '}
                <span className="text-faint">{t.report.metrics.tokensUnit}</span>
                <span className="ml-2 text-faint">{uncachedPct.toFixed(1)}%</span>
              </dd>
            </div>
            <div className="flex items-center justify-between gap-3 text-[12.5px]">
              <dt className="flex items-center gap-2 text-muted">
                <span className="h-2 w-2 rounded-full bg-warn" />
                {t.report.usage.output}
              </dt>
              <dd className="tabular font-mono text-[12px] font-medium text-ink">
                {usage.completionTokens !== null ? num(completion) : '—'}{' '}
                <span className="text-faint">{t.report.metrics.tokensUnit}</span>
                <span className="ml-2 text-faint">{outputPct.toFixed(1)}%</span>
              </dd>
            </div>
          </dl>

          <div className="mt-4 flex items-center justify-between gap-3 border-t border-line/70 pt-3.5">
            <span className="text-[12px] text-muted">{t.report.usage.total}</span>
            <span className="tabular font-mono text-[13px] font-semibold text-ink">
              {usage.totalTokens !== null ? num(total) : '—'}{' '}
              <span className="font-normal text-faint">{t.report.metrics.tokensUnit}</span>
            </span>
          </div>

          <div className="mt-4 space-y-2 rounded-2xl border border-line/70 bg-raised/45 px-3.5 py-3 text-[11px] leading-relaxed text-muted">
            <div className="flex items-start gap-2">
              <Info size={13} className="mt-0.5 shrink-0 text-faint" />
              <span>
                {locale === 'zh' ? '请求文本估算输入约 ' : 'Request text estimates at about '}
                <span className="font-mono font-medium text-ink/85">{num(report.estimate.promptTokens)} tokens</span>
                {locale === 'zh'
                  ? `（${num(report.estimate.promptChars)} 字符，含 ${num(report.estimate.cachePrefixTokens)} tokens 缓存前缀估算）。`
                  : ` (${num(report.estimate.promptChars)} chars, including an estimated ${num(report.estimate.cachePrefixTokens)}-token cache prefix).`}
              </span>
            </div>
            {rawFields ? (
              <div className="truncate font-mono text-[10px] text-faint" title={rawFields}>
                {t.report.usage.fields}: {rawFields}
              </div>
            ) : null}
          </div>
        </>
      ) : (
        <div className="mt-4 flex min-h-[188px] flex-col items-center justify-center rounded-2xl border border-dashed border-line bg-raised/40 px-5 py-8 text-center">
          <span className="flex h-10 w-10 items-center justify-center rounded-2xl border border-line bg-surface text-faint">
            <Minus size={18} />
          </span>
          <p className="mt-3 max-w-xs text-[12.5px] leading-relaxed text-muted">
            {report.main.ok ? t.report.usage.noUsage : t.report.metrics.noData}
          </p>
        </div>
      )}
    </section>
  );
}
