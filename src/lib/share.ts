import { fmtMs, protocolLabel } from './scoring';
import type { AuditReport, Locale } from './types';

export const TELEGRAM_URL = 'https://t.me/XGYYDS789';

export function statusLabel(status: AuditReport['status'], locale: Locale): string {
  if (locale === 'zh') {
    return status === 'pass' ? '通过' : status === 'warn' ? '警告' : '风险';
  }
  return status === 'pass' ? 'PASS' : status === 'warn' ? 'WARNING' : 'RISK';
}

export function formatDateTime(iso: string, locale: Locale): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat(locale === 'zh' ? 'zh-CN' : 'en-US', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(date);
}

function cacheSummary(report: AuditReport, locale: Locale): string {
  const { cachedTokens, cacheHitRate } = report.metrics;
  if (!report.cacheProbeEnabled) return locale === 'zh' ? '未启用复测' : 're-probe disabled';
  if (cachedTokens === null) return locale === 'zh' ? '未确认（无缓存计数）' : 'unconfirmed (no cache counter)';
  if (cachedTokens > 0) {
    const rate = cacheHitRate !== null ? `${cacheHitRate.toFixed(1)}%` : '—';
    return locale === 'zh'
      ? `命中 ${new Intl.NumberFormat('en-US').format(cachedTokens)} tokens（${rate}）`
      : `${new Intl.NumberFormat('en-US').format(cachedTokens)} tokens cached (${rate})`;
  }
  return locale === 'zh' ? '未观察到命中（0 tokens）' : 'no hit observed (0 tokens)';
}

/** Copy-friendly plain-text summary. It never contains the API key or request bodies. */
export function buildShareText(report: AuditReport, locale: Locale): string {
  const zh = locale === 'zh';
  const badge = report.status === 'pass' ? '✅' : report.status === 'warn' ? '⚠️' : '⛔';
  const tps =
    report.metrics.tps !== null
      ? `${report.metrics.tpsEstimated ? '≈' : ''}${report.metrics.tps.toFixed(1)} tok/s`
      : '—';
  const ttft =
    report.metrics.ttftMs !== null ? fmtMs(report.metrics.ttftMs) : '—';
  const lines: string[] = [];

  lines.push(zh ? '【api-endpoint-audit 体检报告】' : '[api-endpoint-audit health report]');
  lines.push(`${badge} ${statusLabel(report.status, locale)} · ${report.score}/100`);
  lines.push(report.verdict);
  lines.push('');
  lines.push(
    `${zh ? '端点' : 'Endpoint'}：${report.target.host}${report.target.path}${report.target.endpoint
      .slice(report.target.baseUrl.length)}`,
  );
  lines.push(`${zh ? '协议' : 'Protocol'}：${protocolLabel(report.target.protocol)}`);
  lines.push(
    `${zh ? '模型' : 'Model'}：${report.target.requestedModel}${
      report.main.responseModel ? ` → ${report.main.responseModel}` : ''
    }`,
  );
  lines.push(`HTTP：${report.main.httpStatus ?? '—'}`);
  lines.push(`${zh ? 'TTFT' : 'TTFT'} ${ttft} · TPS ${tps} · ${zh ? '总耗时' : 'total'} ${fmtMs(report.metrics.totalMs)}`);
  lines.push(`${zh ? '缓存' : 'Cache'}：${cacheSummary(report, locale)}`);
  lines.push('');

  const findings = report.checks.filter(
    (check) => check.status === 'warn' || check.status === 'risk',
  );
  if (report.diagnostic) {
    lines.push(
      `${zh ? '错误诊断' : 'Diagnosis'}：${report.diagnostic.title}${
        report.diagnostic.message ? ` — ${report.diagnostic.message}` : ''
      }`,
    );
  }
  if (findings.length > 0) {
    lines.push(zh ? '需要关注：' : 'Attention:');
    for (const check of findings) {
      const level = zh ? (check.status === 'warn' ? '警告' : '风险') : check.status === 'warn' ? 'WARN' : 'RISK';
      lines.push(`• [${level}] ${check.label}：${check.detail}`);
    }
  } else if (!report.diagnostic) {
    lines.push(zh ? '需要关注：无，所有计分检查通过。' : 'Attention: none — every scored check passed.');
  }
  lines.push('');
  lines.push(
    `${zh ? '生成时间' : 'Generated'}：${formatDateTime(report.generatedAt, locale)} · api-endpoint-audit v${report.tool.version}`,
  );
  lines.push(zh ? '项目频道：https://t.me/XGYYDS789' : 'Project channel: https://t.me/XGYYDS789');
  return lines.join('\n');
}

export function reportFilename(report: AuditReport, extension: string): string {
  const stamp = report.generatedAt.replace(/[:.]/g, '-').replace('T', '_').slice(0, 19);
  const host = report.target.host.replace(/[^a-zA-Z0-9.-]+/g, '-');
  return `api-endpoint-audit_${host}_${stamp}.${extension}`;
}
