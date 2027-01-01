import { Check, ShieldCheck } from 'lucide-react';
import { toPng } from 'html-to-image';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AuditForm, type FormErrors, type FormField } from './components/AuditForm';
import { ChecklistPanel } from './components/ChecklistPanel';
import { Footer } from './components/Footer';
import { Header } from './components/Header';
import { ReportPoster } from './components/ReportPoster';
import { ReportView } from './components/ReportView';
import { RunningPanel } from './components/RunningPanel';
import { SponsorStrip } from './components/SponsorStrip';
import { Toast, type ToastState } from './components/Toast';
import { STORAGE_KEYS } from './config/site';
import { translations } from './i18n/translations';
import {
  AuditCancelledError,
  AuditInputError,
  runAudit,
} from './lib/audit';
import { buildReport } from './lib/scoring';
import { buildShareText, reportFilename } from './lib/share';
import type {
  AuditInput,
  AuditObservation,
  AuditProgress,
  Locale,
  NormalizedUrl,
  Protocol,
  Sponsor,
} from './lib/types';
import {
  buildEndpoint,
  normalizeBaseUrl,
  preferredProtocolFor,
} from './lib/url';

type Theme = 'light' | 'dark';
type View = 'form' | 'report';

function readStorage(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Storage may be unavailable in strict private contexts; the app still works in memory.
  }
}

function readSessionKey(): string {
  try {
    return window.sessionStorage.getItem(STORAGE_KEYS.sessionKey) ?? '';
  } catch {
    return '';
  }
}

function writeSessionKey(value: string): void {
  try {
    if (value) window.sessionStorage.setItem(STORAGE_KEYS.sessionKey, value);
    else window.sessionStorage.removeItem(STORAGE_KEYS.sessionKey);
  } catch {
    // Ignore storage quota/privacy errors; the in-memory key remains usable.
  }
}

function clearSessionKey(): void {
  try {
    window.sessionStorage.removeItem(STORAGE_KEYS.sessionKey);
  } catch {
    // Ignore.
  }
}

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function parseSponsors(value: unknown): Sponsor[] {
  if (!Array.isArray(value)) return [];
  const result: Sponsor[] = [];
  for (const entry of value) {
    if (!entry || typeof entry !== 'object') continue;
    const record = entry as Record<string, unknown>;
    const name = typeof record.name === 'string' ? record.name.trim() : '';
    const url = typeof record.url === 'string' ? record.url.trim() : '';
    const note = typeof record.note === 'string' ? record.note.trim() : '';
    const freeTrial =
      typeof record.freeTrial === 'string'
        ? record.freeTrial.trim()
        : typeof record.freeTrial === 'boolean'
          ? record.freeTrial
            ? 'yes'
            : 'no'
          : '';
    if (!name || !url || !note || !freeTrial) continue;
    try {
      const parsed = new URL(url);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') continue;
    } catch {
      continue;
    }
    result.push({ name, url, note, freeTrial });
  }
  return result.slice(0, 6);
}

export default function App() {
  const [theme, setTheme] = useState<Theme>(() => {
    const stored = readStorage(STORAGE_KEYS.theme);
    if (stored === 'light' || stored === 'dark') return stored;
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  });
  const [locale, setLocale] = useState<Locale>(() => {
    const stored = readStorage(STORAGE_KEYS.locale);
    if (stored === 'zh' || stored === 'en') return stored;
    return navigator.language?.toLowerCase().startsWith('zh') ? 'zh' : 'en';
  });
  const t = translations[locale];

  const [view, setView] = useState<View>('form');
  const [baseUrl, setBaseUrl] = useState('');
  const [apiKey, setApiKey] = useState<string>(() => readSessionKey());
  const [rememberKey, setRememberKey] = useState<boolean>(() => readSessionKey().length > 0);
  const [model, setModel] = useState('');
  const [protocol, setProtocol] = useState<Protocol>('auto');
  const [cacheProbe, setCacheProbe] = useState(true);
  const [maxTokens, setMaxTokens] = useState('192');
  const [timeoutSec, setTimeoutSec] = useState('45');
  const [errors, setErrors] = useState<FormErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<AuditProgress | null>(null);
  const [observation, setObservation] = useState<AuditObservation | null>(null);
  const [sponsors, setSponsors] = useState<Sponsor[]>([]);
  const [toast, setToast] = useState<ToastState | null>(null);
  const [copied, setCopied] = useState(false);
  const [exportingPng, setExportingPng] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const posterRef = useRef<HTMLDivElement | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const copiedTimerRef = useRef<number | null>(null);
  const runningRef = useRef(false);
  runningRef.current = running;

  const normalized: NormalizedUrl = useMemo(() => normalizeBaseUrl(baseUrl), [baseUrl]);
  const report = useMemo(
    () => (observation ? buildReport(observation, locale) : null),
    [observation, locale],
  );

  const showToast = useCallback((message: string, tone: ToastState['tone'] = 'success') => {
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    setToast({ id: Date.now(), message, tone });
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3000);
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.colorScheme = theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute(
      'content',
      theme === 'dark' ? '#070e0c' : '#f4f2eb',
    );
    writeStorage(STORAGE_KEYS.theme, theme);
  }, [theme]);

  useEffect(() => {
    document.documentElement.lang = locale === 'zh' ? 'zh-CN' : 'en';
    writeStorage(STORAGE_KEYS.locale, locale);
  }, [locale]);

  useEffect(() => {
    let cancelled = false;
    fetch(`${import.meta.env.BASE_URL}sponsors.json`, { cache: 'no-store' })
      .then((response) => (response.ok ? response.json() : null))
      .then((value) => {
        if (!cancelled) setSponsors(parseSponsors(value));
      })
      .catch(() => {
        // Sponsors are optional; silence is intentional (404 in dev when config is absent).
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(
    () => () => {
      abortRef.current?.abort();
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
      if (copiedTimerRef.current !== null) window.clearTimeout(copiedTimerRef.current);
    },
    [],
  );

  const clearError = useCallback((field: FormField) => {
    setErrors((previous) => {
      if (!(field in previous)) return previous;
      const next = { ...previous };
      delete next[field];
      return next;
    });
  }, []);

  const handleKeyChange = (value: string) => {
    setApiKey(value);
    if (rememberKey) writeSessionKey(value.trim() ? value : '');
  };

  const handleRememberKeyChange = (checked: boolean) => {
    setRememberKey(checked);
    if (checked) writeSessionKey(apiKey);
    else clearSessionKey();
  };

  const handleClearKey = () => {
    setApiKey('');
    setRememberKey(false);
    clearSessionKey();
    clearError('apiKey');
    showToast(t.toast.keyCleared, 'info');
  };

  const validate = (): AuditInput | null => {
    const next: FormErrors = {};
    if (!baseUrl.trim()) next.baseUrl = t.form.validation.baseUrlRequired;
    else if (!normalized.ok) {
      next.baseUrl = t.form.urlErrors[normalized.errorCode ?? 'invalid'] ?? t.form.validation.baseUrlInvalid;
    }
    if (!apiKey.trim()) next.apiKey = t.form.validation.keyRequired;
    if (!model.trim()) next.model = t.form.validation.modelRequired;
    const maxTokensNumber = Number(maxTokens);
    if (!Number.isInteger(maxTokensNumber) || maxTokensNumber < 16 || maxTokensNumber > 4096) {
      next.maxTokens = t.form.validation.maxTokens;
    }
    const timeoutNumber = Number(timeoutSec);
    if (!Number.isFinite(timeoutNumber) || timeoutNumber < 3 || timeoutNumber > 300) {
      next.timeout = t.form.validation.timeout;
    }
    setErrors(next);
    const first = (['baseUrl', 'apiKey', 'model', 'maxTokens', 'timeout'] as FormField[]).find(
      (field) => next[field],
    );
    if (first) {
      const domId = first === 'baseUrl' ? 'base-url' : first === 'apiKey' ? 'api-key' : first === 'model' ? 'model-name' : first === 'maxTokens' ? 'max-tokens' : 'timeout-sec';
      window.requestAnimationFrame(() => document.getElementById(domId)?.focus());
    }
    if (Object.keys(next).length > 0) return null;
    return {
      baseUrl: baseUrl.trim(),
      apiKey: apiKey.trim(),
      model: model.trim(),
      protocol,
      cacheProbe,
      maxTokens: maxTokensNumber,
      timeoutMs: Math.round(timeoutNumber * 1000),
    };
  };

  const handleSubmit = async () => {
    if (runningRef.current) return;
    const input = validate();
    if (!input) return;
    setSubmitError(null);
    setRunning(true);
    runningRef.current = true;
    setProgress({ stage: 'prepare' });
    setView('form');
    const controller = new AbortController();
    abortRef.current = controller;
    window.scrollTo(0, 0);
    try {
      const result = await runAudit(input, {
        signal: controller.signal,
        onProgress: (next) => {
          if (!controller.signal.aborted) setProgress(next);
        },
      });
      if (controller.signal.aborted) return;
      setObservation(result);
      setCopied(false);
      setView('report');
      setProgress(null);
      window.scrollTo(0, 0);
    } catch (error) {
      if (error instanceof AuditCancelledError || (error instanceof DOMException && error.name === 'AbortError')) {
        showToast(t.toast.cancelled, 'info');
      } else if (error instanceof AuditInputError) {
        const field: FormField =
          error.field === 'timeoutMs' ? 'timeout' : error.field === 'maxTokens' ? 'maxTokens' : error.field;
        if (field === 'baseUrl' || field === 'apiKey' || field === 'model' || field === 'maxTokens' || field === 'timeout') {
          setErrors({ [field]: t.form.validation[field === 'timeout' ? 'timeout' : field === 'baseUrl' ? 'baseUrlInvalid' : field === 'apiKey' ? 'keyRequired' : field === 'model' ? 'modelRequired' : 'maxTokens'] });
        } else {
          setSubmitError(t.form.unexpectedError);
        }
      } else {
        setSubmitError(t.form.unexpectedError);
        showToast(t.toast.unexpectedError, 'error');
      }
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
      runningRef.current = false;
      setRunning(false);
      setProgress(null);
    }
  };

  const handleCancel = () => {
    abortRef.current?.abort();
  };

  const handleEdit = () => {
    if (runningRef.current) return;
    setView('form');
    setSubmitError(null);
    window.scrollTo(0, 0);
  };

  const handleHome = () => {
    if (runningRef.current) return;
    setView('form');
    window.scrollTo(0, 0);
  };

  const handleNavigate = (next: View) => {
    if (runningRef.current) return;
    if (next === 'report' && !report) return;
    setView(next);
    window.scrollTo(0, 0);
  };

  const handleToggleLocale = () => {
    setLocale((current) => (current === 'zh' ? 'en' : 'zh'));
    setErrors({});
    setSubmitError(null);
  };

  const handleUseSponsor = (url: string) => {
    if (runningRef.current) return;
    setBaseUrl(url);
    clearError('baseUrl');
    setView('form');
    showToast(t.sponsors.configured, 'info');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const fallbackCopy = (text: string): boolean => {
    try {
      const area = document.createElement('textarea');
      area.value = text;
      area.setAttribute('readonly', '');
      area.style.position = 'fixed';
      area.style.left = '-9999px';
      area.style.top = '0';
      document.body.appendChild(area);
      area.select();
      const ok = document.execCommand('copy');
      area.remove();
      return ok;
    } catch {
      return false;
    }
  };

  const handleCopy = async () => {
    if (!report) return;
    const text = buildShareText(report, locale);
    let ok = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        ok = true;
      }
    } catch {
      ok = false;
    }
    if (!ok) ok = fallbackCopy(text);
    if (ok) {
      setCopied(true);
      showToast(t.toast.copied, 'success');
      if (copiedTimerRef.current !== null) window.clearTimeout(copiedTimerRef.current);
      copiedTimerRef.current = window.setTimeout(() => setCopied(false), 2000);
    } else {
      showToast(t.toast.copyFailed, 'error');
    }
  };

  const handleExportJson = () => {
    if (!report) return;
    try {
      const blob = new Blob([JSON.stringify(report, null, 2)], {
        type: 'application/json;charset=utf-8',
      });
      downloadBlob(blob, reportFilename(report, 'json'));
      showToast(t.toast.jsonExported, 'success');
    } catch {
      showToast(t.toast.jsonFailed, 'error');
    }
  };

  const handleExportPng = async () => {
    if (!report || exportingPng) return;
    setExportingPng(true);
    try {
      await document.fonts?.ready;
      await new Promise<void>((resolve) => window.requestAnimationFrame(() => window.requestAnimationFrame(() => resolve())));
      const node = posterRef.current;
      if (!node) throw new Error('Poster not mounted');
      const dataUrl = await toPng(node, {
        cacheBust: true,
        pixelRatio: 1,
        width: 1080,
        backgroundColor: '#07130F',
        style: { margin: '0' },
      });
      const anchor = document.createElement('a');
      anchor.href = dataUrl;
      anchor.download = reportFilename(report, 'png');
      anchor.style.display = 'none';
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      showToast(t.toast.pngExported, 'success');
    } catch {
      showToast(t.toast.pngFailed, 'error');
    } finally {
      setExportingPng(false);
    }
  };

  const previewProtocol =
    protocol !== 'auto'
      ? protocol
      : normalized.ok
        ? normalized.endpointHint ?? preferredProtocolFor(normalized, model.trim())
        : 'openai-chat';
  const runningEndpoint = normalized.ok
    ? buildEndpoint(normalized.baseUrl, progress?.protocol ?? previewProtocol)
    : baseUrl.trim() || 'https://…';
  const showReport = view === 'report' && report !== null;

  return (
    <div className="relative isolate min-h-screen overflow-x-clip">
      <div className="pointer-events-none absolute inset-0 -z-10 bg-grid opacity-70 dark:opacity-45" />
      <div className="pointer-events-none absolute -right-48 top-10 -z-10 h-[560px] w-[560px] rounded-full bg-accent/10 blur-[120px]" />
      <div className="pointer-events-none absolute -left-48 top-[560px] -z-10 h-[460px] w-[460px] rounded-full bg-warn/[0.06] blur-[120px]" />

      <Header
        locale={locale}
        theme={theme}
        view={view}
        hasReport={Boolean(report) && !running}
        t={t}
        onHome={handleHome}
        onNavigate={handleNavigate}
        onToggleTheme={() => setTheme((current) => (current === 'dark' ? 'light' : 'dark'))}
        onToggleLocale={handleToggleLocale}
      />

      {showReport && report ? (
        <ReportView
          report={report}
          locale={locale}
          t={t}
          exportingPng={exportingPng}
          copied={copied}
          onEdit={handleEdit}
          onExportJson={handleExportJson}
          onExportPng={handleExportPng}
          onCopy={handleCopy}
        />
      ) : (
        <main className="mx-auto w-full max-w-6xl px-4 pb-6 pt-9 sm:px-6 sm:pt-12 lg:px-8">
          {/* Compact, form-first hero */}
          <section className="max-w-4xl">
            <div className="flex items-center gap-2.5">
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-pulse-ring rounded-full bg-accent" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-accent" />
              </span>
              <span className="font-mono text-[10px] font-semibold tracking-[0.19em] text-accent sm:text-[10.5px]">
                {t.hero.eyebrow}
              </span>
            </div>
            <h1 className="text-balance mt-4 font-display text-[36px] font-semibold leading-[1.05] tracking-[-0.045em] text-ink sm:text-[50px] lg:text-[54px]">
              {t.hero.title}
            </h1>
            <p className="mt-4 max-w-3xl text-[14px] leading-relaxed text-muted sm:text-[15.5px]">
              {t.hero.subtitle}
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              {t.hero.pills.map((pill, index) => (
                <span
                  key={pill}
                  className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface/70 px-3 py-1.5 text-[11.5px] font-medium text-muted backdrop-blur-sm"
                >
                  {index === t.hero.pills.length - 1 ? (
                    <ShieldCheck size={13} className="text-accent" />
                  ) : (
                    <Check size={13} className="text-accent" strokeWidth={2.4} />
                  )}
                  {pill}
                </span>
              ))}
            </div>
          </section>

          <div className="mt-7 grid grid-cols-[minmax(0,1fr)] items-start gap-5 lg:mt-8 lg:grid-cols-[minmax(0,1fr)_360px] lg:gap-6 xl:grid-cols-[minmax(0,1fr)_384px]">
            <div className={`min-w-0 ${running ? 'order-2 lg:order-1' : ''}`}>
              <AuditForm
                t={t}
                locale={locale}
                baseUrl={baseUrl}
                apiKey={apiKey}
                model={model}
                protocol={protocol}
                cacheProbe={cacheProbe}
                maxTokens={maxTokens}
                timeoutSec={timeoutSec}
                rememberKey={rememberKey}
                normalized={normalized}
                errors={errors}
                submitError={submitError}
                running={running}
                onBaseUrlChange={(value) => {
                  setBaseUrl(value);
                  clearError('baseUrl');
                }}
                onApiKeyChange={handleKeyChange}
                onModelChange={setModel}
                onProtocolChange={setProtocol}
                onCacheProbeChange={setCacheProbe}
                onMaxTokensChange={setMaxTokens}
                onTimeoutChange={setTimeoutSec}
                onRememberKeyChange={handleRememberKeyChange}
                onClearKey={handleClearKey}
                onClearError={clearError}
                onSubmit={handleSubmit}
                onCancel={handleCancel}
              />
            </div>
            <div className={`min-w-0 ${running ? 'order-1 lg:order-2' : 'order-2'}`}>
              {running ? (
                <RunningPanel
                  t={t}
                  locale={locale}
                  progress={progress}
                  cacheEnabled={cacheProbe}
                  endpointLabel={runningEndpoint}
                  onCancel={handleCancel}
                />
              ) : (
                <ChecklistPanel t={t} />
              )}
            </div>
          </div>

          <SponsorStrip sponsors={sponsors} t={t} onUse={handleUseSponsor} />
        </main>
      )}

      {report ? (
        <div className="poster-stage" aria-hidden="true">
          <ReportPoster ref={posterRef} report={report} locale={locale} />
        </div>
      ) : null}

      <Footer t={t} />
      <Toast toast={toast} />
    </div>
  );
}
