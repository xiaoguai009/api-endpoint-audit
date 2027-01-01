import { forwardRef, type ReactNode } from 'react';
import { formatDateTime } from '../lib/share';
import { protocolLabel } from '../lib/scoring';
import type { AuditReport, AuditStatus, Locale, TimelinePoint } from '../lib/types';

const PALETTE: Record<
  AuditStatus,
  { color: string; soft: string; border: string; label: string; zh: string; en: string }
> = {
  pass: {
    color: '#65E0AC',
    soft: 'rgba(101,224,172,0.11)',
    border: 'rgba(101,224,172,0.32)',
    label: 'PASS',
    zh: '通过',
    en: 'PASS',
  },
  warn: {
    color: '#F2B85C',
    soft: 'rgba(242,184,92,0.11)',
    border: 'rgba(242,184,92,0.32)',
    label: 'WARNING',
    zh: '警告',
    en: 'WARNING',
  },
  risk: {
    color: '#FF796C',
    soft: 'rgba(255,121,108,0.11)',
    border: 'rgba(255,121,108,0.32)',
    label: 'RISK',
    zh: '风险',
    en: 'RISK',
  },
};

const CHECK_COLOR: Record<string, string> = {
  pass: '#65E0AC',
  warn: '#F2B85C',
  risk: '#FF796C',
  skip: '#6F8B7E',
};

const FONT_SANS =
  '"Space Grotesk Variable", "Noto Sans SC", "PingFang SC", "Microsoft YaHei", sans-serif';
const FONT_MONO = '"JetBrains Mono Variable", "Cascadia Code", Consolas, monospace';

function fmtInt(value: number): string {
  return new Intl.NumberFormat('en-US').format(Math.round(value));
}

function splitMs(ms: number): { value: string; unit: string } {
  if (ms >= 1000) return { value: (ms / 1000).toFixed(2), unit: 's' };
  return { value: String(Math.round(ms)), unit: 'ms' };
}

function truncate(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

function buildSpark(points: TimelinePoint[], totalMs: number, width: number, height: number) {
  const left = 4;
  const right = 4;
  const top = 12;
  const bottomMargin = 6;
  const innerW = width - left - right;
  const innerH = height - top - bottomMargin;
  const bottomY = top + innerH;
  const maxChars = Math.max(1, ...points.map((point) => point.chars));
  const maxT = Math.max(1, totalMs, ...points.map((point) => point.t));
  const x = (t: number) => left + (Math.max(0, Math.min(maxT, t)) / maxT) * innerW;
  const y = (chars: number) => top + innerH - (chars / maxChars) * innerH;
  let line = `M ${left} ${bottomY}`;
  for (const point of points) {
    line += ` H ${x(point.t).toFixed(2)} V ${y(point.chars).toFixed(2)}`;
  }
  const lastChars = points[points.length - 1]?.chars ?? 0;
  line += ` H ${x(maxT).toFixed(2)} V ${y(lastChars).toFixed(2)}`;
  const area = `${line} V ${bottomY} H ${left} Z`;
  return { line, area, x, y, bottomY, width, height, top };
}

export const ReportPoster = forwardRef<
  HTMLDivElement,
  { report: AuditReport; locale: Locale }
>(function ReportPoster({ report, locale }, ref) {
  const zh = locale === 'zh';
  const palette = PALETTE[report.status];
  const num = fmtInt;
  const main = report.main;
  const metrics = report.metrics;
  const dateText = formatDateTime(report.generatedAt, locale);
  const statusText = zh ? palette.zh : palette.en;
  const counts = {
    pass: report.checks.filter((check) => check.status === 'pass').length,
    warn: report.checks.filter((check) => check.status === 'warn').length,
    risk: report.checks.filter((check) => check.status === 'risk').length,
  };

  const L = zh
    ? {
        reportTitle: '端点体检报告',
        target: '目标端点',
        protocol: '协议',
        http: 'HTTP',
        model: '模型',
        scoreSuffix: '分',
        checks: '体检项目',
        ttft: '首字延迟 TTFT',
        total: '总耗时',
        tps: '生成速度',
        cache: '缓存命中率',
        cacheMiss: '未命中',
        cacheUnknown: '无缓存计数',
        cacheDisabled: '未启用复测',
        estimated: '估算',
        streamTrace: '流式时序 · 累计可见字符',
        firstToken: '首字',
        attention: '需要关注',
        footerLeft: 'Key 不进入报告 · 本地运行 · 无遥测',
        generated: '生成于',
      }
    : {
        reportTitle: 'ENDPOINT HEALTH REPORT',
        target: 'TARGET ENDPOINT',
        protocol: 'Protocol',
        http: 'HTTP',
        model: 'Model',
        scoreSuffix: 'pts',
        checks: 'CHECKS',
        ttft: 'TIME TO FIRST TOKEN',
        total: 'TOTAL TIME',
        tps: 'GENERATION SPEED',
        cache: 'CACHE HIT RATE',
        cacheMiss: 'No hit',
        cacheUnknown: 'No cache counter',
        cacheDisabled: 'Re-probe disabled',
        estimated: 'estimated',
        streamTrace: 'STREAM TRACE · CUMULATIVE VISIBLE CHARACTERS',
        firstToken: 'TTFT',
        attention: 'ATTENTION',
        footerLeft: 'No API key in report · local-first · no telemetry',
        generated: 'Generated',
      };

  // metrics
  const ttft =
    main.ok && metrics.ttftMs !== null && main.streamDetected
      ? splitMs(metrics.ttftMs)
      : { value: '—', unit: '' };
  const total = main.ok ? splitMs(metrics.totalMs) : { value: '—', unit: '' };
  const tps = main.ok && metrics.tps !== null
    ? {
        value: `${metrics.tpsEstimated ? '≈' : ''}${metrics.tps >= 100 ? metrics.tps.toFixed(0) : metrics.tps.toFixed(1)}`,
        unit: 'tok/s',
      }
    : { value: '—', unit: '' };
  let cache: { value: string; unit: string; note: string };
  if (!main.ok) {
    cache = { value: '—', unit: '', note: '' };
  } else if (!report.cacheProbeEnabled) {
    cache = { value: '—', unit: '', note: L.cacheDisabled };
  } else if (metrics.cachedTokens !== null && metrics.cachedTokens > 0) {
    cache = {
      value: metrics.cacheHitRate !== null ? metrics.cacheHitRate.toFixed(1) : '—',
      unit: metrics.cacheHitRate !== null ? '%' : '',
      note: `${num(metrics.cachedTokens)} cached`,
    };
  } else if (metrics.cachedTokens !== null) {
    cache = { value: '0', unit: '%', note: L.cacheMiss };
  } else {
    cache = { value: '—', unit: '', note: L.cacheUnknown };
  }

  const metricItems = [
    { label: L.ttft, value: ttft.value, unit: ttft.unit, note: '' },
    { label: L.total, value: total.value, unit: total.unit, note: '' },
    { label: L.tps, value: tps.value, unit: tps.unit, note: metrics.tpsEstimated && main.ok ? L.estimated : '' },
    { label: L.cache, value: cache.value, unit: cache.unit, note: cache.note },
  ];

  const hasSpark =
    main.ok && main.streamDetected && main.timeline.length > 0;
  const spark = hasSpark ? buildSpark(main.timeline, main.totalMs, 920, 92) : null;

  const findings: Array<{ tone: 'warn' | 'risk'; text: string }> = [];
  if (report.diagnostic) {
    findings.push({
      tone: 'risk',
      text: `${report.diagnostic.title} — ${report.diagnostic.explanation}`,
    });
  }
  for (const check of report.checks) {
    if (findings.length >= 2) break;
    if (check.status !== 'warn' && check.status !== 'risk') continue;
    if (report.diagnostic && check.id === 'connectivity') continue;
    findings.push({ tone: check.status, text: `${check.label}: ${check.detail}` });
  }

  return (
    <div
      ref={ref}
      data-testid="report-poster"
      style={{
        width: 1080,
        boxSizing: 'border-box',
        position: 'relative',
        overflow: 'hidden',
        background:
          'radial-gradient(900px 520px at 100% 0%, rgba(101,224,172,0.16), transparent 65%), radial-gradient(760px 520px at 0% 100%, rgba(242,184,92,0.075), transparent 72%), #07130F',
        color: '#ECF5EF',
        fontFamily: FONT_SANS,
        padding: '58px 64px 50px',
      }}
    >
      {/* texture */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          backgroundImage:
            'linear-gradient(rgba(101,224,172,0.035) 1px, transparent 1px), linear-gradient(90deg, rgba(101,224,172,0.035) 1px, transparent 1px)',
          backgroundSize: '48px 48px',
          pointerEvents: 'none',
        }}
      />
      <div
        style={{
          position: 'absolute',
          right: -120,
          top: 180,
          width: 420,
          height: 420,
          borderRadius: '50%',
          background: palette.color,
          opacity: 0.06,
          filter: 'blur(80px)',
        }}
      />

      <div style={{ position: 'relative' }}>
        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 24 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
            <svg width="56" height="56" viewBox="0 0 64 64" aria-hidden="true">
              <rect width="64" height="64" rx="17" fill="#0E211A" stroke="rgba(101,224,172,0.28)" strokeWidth="1.5" />
              <path
                d="M9 34h11l5-13 8 25 6-17 4 5h12"
                fill="none"
                stroke="#65E0AC"
                strokeWidth="4.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <circle cx="52" cy="34" r="3.5" fill="#F2B85C" />
            </svg>
            <div>
              <div style={{ fontSize: 26, fontWeight: 650, letterSpacing: '-0.03em', lineHeight: 1.1 }}>
                api-endpoint-audit
              </div>
              <div style={{ marginTop: 7, fontFamily: FONT_MONO, fontSize: 11.5, letterSpacing: '0.12em', color: '#8EAD9F' }}>
                {L.reportTitle} · v{report.tool.version}
              </div>
            </div>
          </div>
          <div style={{ textAlign: 'right' }}>
            <div style={{ fontFamily: FONT_MONO, fontSize: 10.5, letterSpacing: '0.16em', color: '#7F9D90' }}>
              ENDPOINT HEALTH REPORT
            </div>
            <div style={{ marginTop: 8, fontFamily: FONT_MONO, fontSize: 13, color: '#C6DDD2' }}>{dateText}</div>
          </div>
        </div>

        <div style={{ height: 1, marginTop: 28, background: 'linear-gradient(90deg, rgba(101,224,172,0.35), rgba(101,224,172,0.06))' }} />

        {/* Target */}
        <div style={{ marginTop: 34 }}>
          <div style={{ fontFamily: FONT_MONO, fontSize: 10.5, letterSpacing: '0.18em', color: '#7F9D90' }}>
            {L.target}
          </div>
          <div style={{ marginTop: 10, fontSize: 39, fontWeight: 600, letterSpacing: '-0.035em', lineHeight: 1.15, wordBreak: 'break-all' }}>
            {report.target.host}
            <span style={{ color: '#8EAD9F', fontWeight: 500 }}>{report.target.path}</span>
          </div>
          <div style={{ marginTop: 14, display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
            <Pill>{protocolLabel(report.target.protocol)}</Pill>
            <Pill>{L.http} {main.httpStatus ?? '—'}</Pill>
            <Pill>
              {L.model} · {report.target.requestedModel}
              {main.responseModel && main.responseModel !== report.target.requestedModel
                ? ` → ${main.responseModel}`
                : ''}
            </Pill>
          </div>
        </div>

        {/* Score */}
        <div style={{ marginTop: 40, display: 'flex', alignItems: 'flex-end', gap: 36 }}>
          <div style={{ display: 'flex', alignItems: 'flex-end', gap: 12, flexShrink: 0 }}>
            <div
              style={{
                fontSize: 164,
                fontWeight: 650,
                lineHeight: 0.8,
                letterSpacing: '-0.075em',
                color: palette.color,
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {report.score}
            </div>
            <div style={{ paddingBottom: 6 }}>
              <div style={{ fontFamily: FONT_MONO, fontSize: 17, color: '#8EAD9F', fontWeight: 500 }}>/100</div>
              <div
                style={{
                  marginTop: 14,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 8,
                  padding: '7px 13px',
                  borderRadius: 999,
                  border: `1px solid ${palette.border}`,
                  background: palette.soft,
                  color: palette.color,
                  fontSize: 14,
                  fontWeight: 650,
                  letterSpacing: '0.05em',
                }}
              >
                <span style={{ width: 7, height: 7, borderRadius: '50%', background: palette.color }} />
                {statusText}
              </div>
            </div>
          </div>
          <div style={{ minWidth: 0, flex: 1, paddingBottom: 4 }}>
            <div style={{ fontSize: 29, fontWeight: 600, lineHeight: 1.28, letterSpacing: '-0.025em', color: '#F2F8F4' }}>
              {report.verdict}
            </div>
            <div style={{ marginTop: 18, display: 'flex', flexWrap: 'wrap', gap: 20, fontSize: 14.5, color: '#9DB9AC' }}>
              <CountItem color="#65E0AC" count={counts.pass} label={zh ? '通过' : 'passed'} />
              <CountItem color="#F2B85C" count={counts.warn} label={zh ? '警告' : 'warnings'} />
              <CountItem color="#FF796C" count={counts.risk} label={zh ? '风险' : 'risks'} />
            </div>
          </div>
        </div>

        {/* Score bar */}
        <div style={{ marginTop: 28, height: 7, borderRadius: 99, background: '#142A21', overflow: 'hidden' }}>
          <div style={{ width: `${Math.max(2, Math.min(100, report.score))}%`, height: '100%', borderRadius: 99, background: palette.color }} />
        </div>

        {/* Metrics */}
        <div style={{ marginTop: 26, display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 14 }}>
          {metricItems.map((item) => (
            <div
              key={item.label}
              style={{
                borderRadius: 20,
                border: '1px solid rgba(101,224,172,0.14)',
                background: 'rgba(13,30,24,0.82)',
                padding: '19px 20px 18px',
                minWidth: 0,
              }}
            >
              <div style={{ fontFamily: FONT_MONO, fontSize: 10, letterSpacing: '0.11em', color: '#84A294', whiteSpace: 'nowrap' }}>
                {item.label}
              </div>
              <div style={{ marginTop: 13, display: 'flex', alignItems: 'baseline', gap: 6, flexWrap: 'wrap' }}>
                <span style={{ fontSize: 39, fontWeight: 650, lineHeight: 1, letterSpacing: '-0.045em', color: '#F2F8F4', fontVariantNumeric: 'tabular-nums' }}>
                  {item.value}
                </span>
                {item.unit ? <span style={{ fontFamily: FONT_MONO, fontSize: 13, color: '#9DB9AC' }}>{item.unit}</span> : null}
              </div>
              <div style={{ marginTop: 9, height: 17, fontSize: 11.5, color: '#84A294', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {item.note}
              </div>
            </div>
          ))}
        </div>

        {/* Stream sparkline */}
        {hasSpark && spark ? (
          <div style={{ marginTop: 18, borderRadius: 20, border: '1px solid rgba(101,224,172,0.14)', background: 'rgba(10,24,19,0.72)', padding: '16px 22px 18px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16 }}>
              <div style={{ fontFamily: FONT_MONO, fontSize: 10, letterSpacing: '0.12em', color: '#84A294' }}>
                {L.streamTrace}
              </div>
              <div style={{ display: 'flex', gap: 18, fontFamily: FONT_MONO, fontSize: 11, color: '#9DB9AC' }}>
                {main.ttftMs !== null ? <span>{L.firstToken} {splitMs(main.ttftMs).value}{splitMs(main.ttftMs).unit}</span> : null}
                <span>{main.chunkCount} chunks</span>
                <span>{splitMs(main.totalMs).value} {splitMs(main.totalMs).unit}</span>
              </div>
            </div>
            <svg viewBox="0 0 920 92" width="100%" height="92" style={{ display: 'block', marginTop: 8 }} aria-hidden="true">
              <defs>
                <linearGradient id="posterSparkFill" x1="0" x2="0" y1="0" y2="1">
                  <stop offset="0%" stopColor="#65E0AC" stopOpacity="0.28" />
                  <stop offset="100%" stopColor="#65E0AC" stopOpacity="0.01" />
                </linearGradient>
              </defs>
              {[0.25, 0.5, 0.75].map((ratio) => (
                <line
                  key={ratio}
                  x1="4"
                  x2="916"
                  y1={spark.top + (spark.bottomY - spark.top) * ratio}
                  y2={spark.top + (spark.bottomY - spark.top) * ratio}
                  stroke="#65E0AC"
                  strokeOpacity="0.09"
                  strokeDasharray="3 6"
                />
              ))}
              <path d={spark.area} fill="url(#posterSparkFill)" />
              <path d={spark.line} fill="none" stroke="#65E0AC" strokeWidth="2.4" strokeLinejoin="round" strokeLinecap="round" />
              {main.ttftMs !== null ? (
                <>
                  <line x1={spark.x(main.ttftMs)} x2={spark.x(main.ttftMs)} y1="6" y2={spark.bottomY} stroke="#F2B85C" strokeOpacity="0.55" strokeDasharray="4 5" />
                  <circle cx={spark.x(main.ttftMs)} cy={spark.y(main.timeline[0]?.chars ?? 0)} r="4" fill="#F2B85C" stroke="#07130F" strokeWidth="2" />
                </>
              ) : null}
            </svg>
          </div>
        ) : null}

        {/* Checks */}
        <div style={{ marginTop: 28 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16 }}>
            <div style={{ fontFamily: FONT_MONO, fontSize: 10.5, letterSpacing: '0.16em', color: '#84A294' }}>
              {L.checks}
            </div>
            <div style={{ fontFamily: FONT_MONO, fontSize: 11, color: '#6F8B7E' }}>
              {report.score} / 100 {L.scoreSuffix}
            </div>
          </div>
          <div style={{ marginTop: 12, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 9 }}>
            {report.checks.map((check) => {
              const color = CHECK_COLOR[check.status] ?? '#6F8B7E';
              return (
                <div
                  key={check.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 11,
                    padding: '13px 16px',
                    borderRadius: 14,
                    border: '1px solid rgba(101,224,172,0.11)',
                    background: 'rgba(12,28,22,0.68)',
                    minHeight: 46,
                    boxSizing: 'border-box',
                  }}
                >
                  <span style={{ width: 9, height: 9, borderRadius: '50%', background: color, flexShrink: 0, boxShadow: `0 0 12px ${color}55` }} />
                  <span style={{ flex: 1, minWidth: 0, fontSize: 15.5, fontWeight: 500, color: '#DDEBE3', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {check.label}
                  </span>
                  <span style={{ fontFamily: FONT_MONO, fontSize: 12, color: '#8EAD9F', flexShrink: 0 }}>
                    {check.counted ? `${check.earned}/${check.weight}` : '—'}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Attention */}
        {findings.length > 0 ? (
          <div
            style={{
              marginTop: 16,
              borderRadius: 18,
              border: `1px solid ${findings.some((item) => item.tone === 'risk') ? 'rgba(255,121,108,0.24)' : 'rgba(242,184,92,0.24)'}`,
              background: findings.some((item) => item.tone === 'risk') ? 'rgba(255,121,108,0.065)' : 'rgba(242,184,92,0.065)',
              padding: '16px 20px',
            }}
          >
            <div style={{ fontFamily: FONT_MONO, fontSize: 10, letterSpacing: '0.14em', color: findings.some((item) => item.tone === 'risk') ? '#FF9B91' : '#F2B85C' }}>
              {L.attention}
            </div>
            <div style={{ marginTop: 9, display: 'flex', flexDirection: 'column', gap: 7 }}>
              {findings.map((item, index) => (
                <div key={index} style={{ display: 'flex', alignItems: 'flex-start', gap: 9, fontSize: 14.5, lineHeight: 1.55, color: '#DDEBE3' }}>
                  <span style={{ marginTop: 9, width: 6, height: 6, borderRadius: '50%', flexShrink: 0, background: item.tone === 'risk' ? '#FF796C' : '#F2B85C' }} />
                  <span>{truncate(item.text, 132)}</span>
                </div>
              ))}
            </div>
          </div>
        ) : null}

        {/* Footer */}
        <div style={{ marginTop: 34, paddingTop: 20, borderTop: '1px solid rgba(101,224,172,0.14)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 18 }}>
          <div style={{ fontFamily: FONT_MONO, fontSize: 11.5, color: '#7F9D90' }}>
            {L.generated} {dateText} · {L.footerLeft}
          </div>
          <div style={{ fontFamily: FONT_MONO, fontSize: 12.5, fontWeight: 600, color: '#8FF0C6', whiteSpace: 'nowrap' }}>
            t.me/XGYYDS789
          </div>
        </div>
      </div>
    </div>
  );
});

function Pill({ children }: { children: ReactNode }) {
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        padding: '6px 12px',
        borderRadius: 999,
        border: '1px solid rgba(101,224,172,0.16)',
        background: 'rgba(14,33,26,0.68)',
        fontFamily: FONT_MONO,
        fontSize: 11.5,
        color: '#B7D0C4',
      }}
    >
      {children}
    </span>
  );
}

function CountItem({ color, count, label }: { color: string; count: number; label: string }) {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
      <span style={{ width: 7, height: 7, borderRadius: '50%', background: color }} />
      <strong style={{ color, fontWeight: 650 }}>{count}</strong>
      {label}
    </span>
  );
}
