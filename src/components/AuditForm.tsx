import {
  AlertCircle,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  Cpu,
  Eye,
  EyeOff,
  HeartPulse,
  Info,
  Link2,
  LoaderCircle,
  Lock,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import type { Translation } from '../i18n/translations';
import { protocolLabel } from '../lib/scoring';
import type { Locale, NormalizedUrl, Protocol, ResolvedProtocol } from '../lib/types';
import { PROTOCOL_PATHS, preferredProtocolFor } from '../lib/url';

export type FormField = 'baseUrl' | 'apiKey' | 'model' | 'maxTokens' | 'timeout';
export type FormErrors = Partial<Record<FormField, string>>;

interface AuditFormProps {
  t: Translation;
  locale: Locale;
  baseUrl: string;
  apiKey: string;
  model: string;
  protocol: Protocol;
  cacheProbe: boolean;
  maxTokens: string;
  timeoutSec: string;
  rememberKey: boolean;
  normalized: NormalizedUrl;
  errors: FormErrors;
  submitError: string | null;
  running: boolean;
  onBaseUrlChange: (value: string) => void;
  onApiKeyChange: (value: string) => void;
  onModelChange: (value: string) => void;
  onProtocolChange: (value: Protocol) => void;
  onCacheProbeChange: (value: boolean) => void;
  onMaxTokensChange: (value: string) => void;
  onTimeoutChange: (value: string) => void;
  onRememberKeyChange: (value: boolean) => void;
  onClearKey: () => void;
  onClearError: (field: FormField) => void;
  onSubmit: () => void;
  onCancel: () => void;
}

function previewProtocol(
  protocol: Protocol,
  normalized: NormalizedUrl,
  model: string,
): ResolvedProtocol {
  if (protocol !== 'auto') return protocol;
  if (!normalized.ok) return 'openai-chat';
  return normalized.endpointHint ?? preferredProtocolFor(normalized, model.trim());
}

export function AuditForm({
  t,
  locale,
  baseUrl,
  apiKey,
  model,
  protocol,
  cacheProbe,
  maxTokens,
  timeoutSec,
  rememberKey,
  normalized,
  errors,
  submitError,
  running,
  onBaseUrlChange,
  onApiKeyChange,
  onModelChange,
  onProtocolChange,
  onCacheProbeChange,
  onMaxTokensChange,
  onTimeoutChange,
  onRememberKeyChange,
  onClearKey,
  onClearError,
  onSubmit,
  onCancel,
}: AuditFormProps) {
  const [showKey, setShowKey] = useState(false);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  useEffect(() => {
    if (errors.maxTokens || errors.timeout) setAdvancedOpen(true);
  }, [errors.maxTokens, errors.timeout]);
  const guessed = previewProtocol(protocol, normalized, model);
  const previewEndpoint = normalized.ok
    ? `${normalized.baseUrl}${PROTOCOL_PATHS[guessed]}`
    : '';

  const advancedSummary =
    locale === 'zh'
      ? `缓存复测${cacheProbe ? '开启' : '关闭'} · 输出上限 ${maxTokens || '—'} · 超时 ${timeoutSec || '—'} 秒`
      : `Cache re-probe ${cacheProbe ? 'on' : 'off'} · ${maxTokens || '—'} max output · ${timeoutSec || '—'}s timeout`;

  const urlErrorMessage = normalized.ok
    ? null
    : t.form.urlErrors[normalized.errorCode ?? 'invalid'];

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (!running) onSubmit();
      }}
      className="glass-card relative overflow-hidden rounded-[30px] border border-line p-5 shadow-card sm:p-7 lg:p-8"
      aria-busy={running}
    >
      <div className="pointer-events-none absolute -right-24 -top-24 h-64 w-64 rounded-full bg-accent/10 blur-3xl" />
      <div className="relative">
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="font-mono text-[10px] font-medium tracking-[0.2em] text-accent">STEP 01</span>
              <span className="h-px w-7 bg-accent/30" />
            </div>
            <h2 className="mt-2 font-display text-[24px] font-semibold tracking-[-0.03em] text-ink">
              {t.form.title}
            </h2>
            <p className="mt-1.5 text-[13px] leading-relaxed text-muted">{t.form.hint}</p>
          </div>
          <div className="hidden rounded-2xl border border-line bg-raised/70 px-3 py-2 text-right sm:block">
            <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-faint">TOTAL</div>
            <div className="font-display text-[18px] font-semibold leading-tight text-ink">100<span className="ml-1 text-[11px] font-medium text-muted">pts</span></div>
          </div>
        </div>

        {submitError ? (
          <div
            role="alert"
            className="mt-5 flex items-start gap-2.5 rounded-2xl border border-danger/25 bg-danger-soft px-4 py-3 text-[13px] leading-relaxed text-danger"
          >
            <AlertCircle size={16} className="mt-0.5 shrink-0" />
            <span>{submitError}</span>
          </div>
        ) : null}

        <fieldset disabled={running} className="mt-6 space-y-6 border-0 p-0">
          {/* Base URL */}
          <div>
            <div className="mb-2 flex items-center justify-between gap-3">
              <label htmlFor="base-url" className="text-[13px] font-medium text-ink">
                {t.form.baseUrlLabel}
              </label>
              <span className="hidden text-[11px] text-faint sm:block">
                {protocol === 'auto' && normalized.ok
                  ? `${t.form.protocolLabel}: ${protocolLabel(guessed)}`
                  : 'OpenAI / Anthropic compatible'}
              </span>
            </div>
            <div className="relative">
              <Link2
                size={17}
                strokeWidth={1.8}
                className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-faint"
              />
              <input
                id="base-url"
                name="base-url"
                type="url"
                inputMode="url"
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
                placeholder={t.form.baseUrlPlaceholder}
                aria-label={t.form.baseUrlAria}
                aria-invalid={Boolean(errors.baseUrl)}
                aria-describedby="base-url-feedback"
                value={baseUrl}
                onChange={(event) => {
                  onBaseUrlChange(event.target.value);
                  onClearError('baseUrl');
                }}
                className={`field-input pl-11 pr-4 font-mono text-[13.5px] ${
                  errors.baseUrl ? '!border-danger focus:!ring-danger/10' : ''
                }`}
              />
            </div>

            <div id="base-url-feedback" aria-live="polite" className="mt-2">
              {errors.baseUrl ? (
                <div className="flex items-start gap-2 rounded-2xl border border-danger/20 bg-danger-soft/70 px-3.5 py-3 text-[12px] leading-relaxed text-danger" role="alert">
                  <AlertCircle size={14} className="mt-0.5 shrink-0" />
                  <span>{errors.baseUrl}</span>
                </div>
              ) : !baseUrl.trim() ? (
                <div className="flex items-start gap-2 rounded-2xl border border-dashed border-line bg-raised/40 px-3.5 py-3 text-[12px] leading-relaxed text-muted">
                  <Info size={14} className="mt-0.5 shrink-0 text-faint" />
                  <span>{t.form.urlEmpty}</span>
                </div>
              ) : normalized.ok ? (
                <div className="rounded-2xl border border-accent/20 bg-accent-soft/70 px-3.5 py-3">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
                    <CheckCircle2 size={14} className="shrink-0 text-accent" />
                    <span className="text-[11px] font-medium uppercase tracking-wide text-muted">
                      {t.form.urlReady}
                    </span>
                    <code className="break-all font-mono text-[12px] font-medium text-ink">
                      {normalized.baseUrl}
                    </code>
                    {normalized.v1Added ? (
                      <span className="inline-flex items-center rounded-full bg-accent px-2 py-0.5 text-[10px] font-semibold text-accent-ink">
                        {t.form.urlAdded}
                      </span>
                    ) : (
                      <span className="inline-flex items-center rounded-full border border-line bg-surface px-2 py-0.5 text-[10px] font-medium text-muted">
                        {t.form.urlPresent}
                      </span>
                    )}
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-accent/10 pt-2 text-[11.5px] text-muted">
                    <span>{t.form.urlProbe}</span>
                    <code className="break-all font-mono text-[11.5px] text-ink/85">{previewEndpoint}</code>
                    {protocol === 'auto' && normalized.endpointHint ? (
                      <span className="rounded-full bg-surface/80 px-2 py-0.5 text-[10.5px] font-medium text-accent">
                        {t.form.urlHintProtocol}
                        {protocolLabel(normalized.endpointHint)}
                      </span>
                    ) : null}
                  </div>
                </div>
              ) : (
                <div className="flex items-start gap-2 rounded-2xl border border-danger/20 bg-danger-soft/70 px-3.5 py-3 text-[12px] leading-relaxed text-danger" role="alert">
                  <AlertCircle size={14} className="mt-0.5 shrink-0" />
                  <span>{urlErrorMessage ?? t.form.validation.baseUrlInvalid}</span>
                </div>
              )}
            </div>
            {normalized.ok ? (
              <p className="mt-1.5 text-[11.5px] leading-relaxed text-muted">{t.form.baseUrlHint}</p>
            ) : null}
          </div>

          {/* Protocol */}
          <div>
            <div className="mb-2 flex items-center justify-between gap-3">
              <span className="text-[13px] font-medium text-ink">{t.form.protocolLabel}</span>
              <span className="text-[11px] text-faint">{t.form.protocolHint}</span>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" role="group" aria-label={t.form.protocolLabel}>
              {t.form.protocols.map((option) => {
                const id = option.id as Protocol;
                const active = protocol === id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    aria-pressed={active}
                    title={option.note}
                    onClick={() => onProtocolChange(id)}
                    className={`focus-ring relative rounded-2xl border px-3 py-2.5 text-left transition-all duration-200 ${
                      active
                        ? 'border-accent bg-accent-soft shadow-[inset_0_0_0_1px_rgb(var(--c-accent))]'
                        : 'border-line bg-raised/50 hover:border-muted/50 hover:bg-raised'
                    }`}
                  >
                    <span className="flex items-center justify-between gap-1">
                      <span className={`text-[12.5px] font-semibold ${active ? 'text-ink' : 'text-ink/85'}`}>
                        {option.name}
                      </span>
                      <span
                        className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border transition-colors ${
                          active
                            ? 'border-accent bg-accent text-accent-ink'
                            : 'border-line text-transparent'
                        }`}
                      >
                        <Check size={10} strokeWidth={3} />
                      </span>
                    </span>
                    <span className={`mt-1 block truncate font-mono text-[10px] ${active ? 'text-accent' : 'text-muted'}`}>
                      {option.path}
                    </span>
                  </button>
                );
              })}
            </div>
            <p className="mt-2 text-[11.5px] leading-relaxed text-muted">{t.form.protocolNote}</p>
          </div>

          {/* Key + model */}
          <div className="grid gap-5 md:grid-cols-2 md:gap-4">
            <div>
              <label htmlFor="api-key" className="mb-2 block text-[13px] font-medium text-ink">
                {t.form.keyLabel}
              </label>
              <div className="relative">
                <Lock
                  size={16}
                  strokeWidth={1.8}
                  className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-faint"
                />
                <input
                  id="api-key"
                  name="api-key"
                  type={showKey ? 'text' : 'password'}
                  autoComplete="new-password"
                  autoCapitalize="off"
                  autoCorrect="off"
                  spellCheck={false}
                  placeholder={t.form.keyPlaceholder}
                  aria-label={t.form.keyAria}
                  aria-invalid={Boolean(errors.apiKey)}
                  value={apiKey}
                  onChange={(event) => {
                    onApiKeyChange(event.target.value);
                    onClearError('apiKey');
                  }}
                  className={`field-input pl-11 pr-12 font-mono text-[13px] ${
                    errors.apiKey ? '!border-danger focus:!ring-danger/10' : ''
                  }`}
                />
                <button
                  type="button"
                  onClick={() => setShowKey((value) => !value)}
                  disabled={running}
                  className="focus-ring absolute right-2 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-xl text-muted transition-colors hover:bg-surface hover:text-ink disabled:pointer-events-none"
                  aria-label={showKey ? t.form.hideKey : t.form.showKey}
                  title={showKey ? t.form.hideKey : t.form.showKey}
                >
                  {showKey ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
              {errors.apiKey ? (
                <p className="mt-1.5 flex items-center gap-1.5 text-[12px] text-danger" role="alert">
                  <AlertCircle size={13} />
                  {errors.apiKey}
                </p>
              ) : null}
              <div className="mt-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
                <label className="inline-flex cursor-pointer items-center gap-2 text-[12px] text-muted">
                  <input
                    type="checkbox"
                    checked={rememberKey}
                    onChange={(event) => onRememberKeyChange(event.target.checked)}
                    className="h-3.5 w-3.5 rounded border-line accent-accent focus:ring-accent/40"
                  />
                  <span>{t.form.rememberKey}</span>
                </label>
                <div className="flex items-center gap-2">
                  {rememberKey && apiKey ? (
                    <span className="hidden rounded-full bg-accent-soft px-2 py-0.5 text-[10px] font-medium text-accent sm:inline-flex">
                      {t.form.keySessionActive}
                    </span>
                  ) : null}
                  {apiKey ? (
                    <button
                      type="button"
                      onClick={onClearKey}
                      disabled={running}
                      className="focus-ring inline-flex items-center gap-1 rounded-md text-[11.5px] font-medium text-muted transition-colors hover:text-danger disabled:pointer-events-none"
                    >
                      <Trash2 size={12} />
                      {t.form.clearKey}
                    </button>
                  ) : null}
                </div>
              </div>
              <p className="mt-1.5 text-[11.5px] leading-relaxed text-muted">
                {rememberKey ? t.form.rememberHint : t.form.keyHint}
              </p>
            </div>

            <div>
              <label htmlFor="model-name" className="mb-2 block text-[13px] font-medium text-ink">
                {t.form.modelLabel}
              </label>
              <div className="relative">
                <Cpu
                  size={17}
                  strokeWidth={1.8}
                  className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-faint"
                />
                <input
                  id="model-name"
                  name="model-name"
                  type="text"
                  autoCapitalize="off"
                  autoCorrect="off"
                  spellCheck={false}
                  placeholder={t.form.modelPlaceholder}
                  aria-label={t.form.modelAria}
                  aria-invalid={Boolean(errors.model)}
                  value={model}
                  onChange={(event) => {
                    onModelChange(event.target.value);
                    onClearError('model');
                  }}
                  className={`field-input pl-11 pr-4 font-mono text-[13.5px] placeholder:text-[12px] ${
                    errors.model ? '!border-danger focus:!ring-danger/10' : ''
                  }`}
                />
              </div>
              {errors.model ? (
                <p className="mt-1.5 flex items-center gap-1.5 text-[12px] text-danger" role="alert">
                  <AlertCircle size={13} />
                  {errors.model}
                </p>
              ) : null}
              <p className="mt-2 text-[11.5px] leading-relaxed text-muted">{t.form.modelHint}</p>
            </div>
          </div>

          {/* Advanced */}
          <div className="rounded-2xl border border-line bg-raised/35">
            <button
              type="button"
              onClick={() => setAdvancedOpen((value) => !value)}
              aria-expanded={advancedOpen}
              aria-controls="advanced-panel"
              className="focus-ring flex w-full items-center justify-between gap-3 rounded-2xl px-4 py-3 text-left"
            >
              <span className="flex min-w-0 items-center gap-2.5">
                <SlidersHorizontal size={15} className="shrink-0 text-muted" />
                <span className="shrink-0 text-[13px] font-medium text-ink">{t.form.advanced}</span>
                <span className="truncate text-[11.5px] text-muted">{advancedSummary}</span>
              </span>
              <ChevronDown
                size={16}
                className={`shrink-0 text-muted transition-transform duration-200 ${advancedOpen ? 'rotate-180' : ''}`}
              />
            </button>
            {advancedOpen ? (
              <div id="advanced-panel" className="border-t border-line px-4 py-4">
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <div className="text-[13px] font-medium text-ink">{t.form.cacheProbe}</div>
                    <p className="mt-1 text-[12px] leading-relaxed text-muted">{t.form.cacheProbeDesc}</p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={cacheProbe}
                    aria-label={t.form.cacheProbe}
                    onClick={() => onCacheProbeChange(!cacheProbe)}
                    className={`focus-ring relative mt-0.5 h-6 w-11 shrink-0 rounded-full transition-colors duration-200 ${
                      cacheProbe ? 'bg-accent' : 'bg-line'
                    }`}
                  >
                    <span
                      className={`absolute top-0.5 h-5 w-5 rounded-full bg-surface shadow-sm transition-transform duration-200 ${
                        cacheProbe ? 'translate-x-[22px]' : 'translate-x-0.5'
                      }`}
                    />
                  </button>
                </div>
                <div className="mt-2.5 flex items-start gap-2 rounded-xl bg-surface/70 px-3 py-2 text-[11.5px] leading-relaxed text-muted">
                  <Info size={13} className="mt-0.5 shrink-0 text-faint" />
                  <span>{t.form.cacheProbeCost}</span>
                </div>
                <div className="mt-4 grid gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="max-tokens" className="mb-1.5 block text-[12.5px] font-medium text-ink">
                      {t.form.maxTokensLabel}
                    </label>
                    <input
                      id="max-tokens"
                      name="max-tokens"
                      type="number"
                      min={16}
                      max={4096}
                      step={1}
                      value={maxTokens}
                      onChange={(event) => {
                        onMaxTokensChange(event.target.value);
                        onClearError('maxTokens');
                      }}
                      aria-invalid={Boolean(errors.maxTokens)}
                      className={`field-input !h-11 px-3.5 font-mono text-[13px] ${
                        errors.maxTokens ? '!border-danger' : ''
                      }`}
                    />
                    <p className="mt-1.5 text-[11px] text-muted">{t.form.maxTokensHint}</p>
                    {errors.maxTokens ? <p className="mt-1 text-[11.5px] text-danger">{errors.maxTokens}</p> : null}
                  </div>
                  <div>
                    <label htmlFor="timeout-sec" className="mb-1.5 block text-[12.5px] font-medium text-ink">
                      {t.form.timeoutLabel}
                    </label>
                    <div className="relative">
                      <input
                        id="timeout-sec"
                        name="timeout-sec"
                        type="number"
                        min={3}
                        max={300}
                        step={1}
                        value={timeoutSec}
                        onChange={(event) => {
                          onTimeoutChange(event.target.value);
                          onClearError('timeout');
                        }}
                        aria-invalid={Boolean(errors.timeout)}
                        className={`field-input !h-11 px-3.5 pr-9 font-mono text-[13px] ${
                          errors.timeout ? '!border-danger' : ''
                        }`}
                      />
                      <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-[11px] text-faint">
                        {t.form.seconds}
                      </span>
                    </div>
                    <p className="mt-1.5 text-[11px] text-muted">{t.form.timeoutHint}</p>
                    {errors.timeout ? <p className="mt-1 text-[11.5px] text-danger">{errors.timeout}</p> : null}
                  </div>
                </div>
              </div>
            ) : null}
          </div>
        </fieldset>

        <div className="mt-6">
          <button
            type={running ? 'button' : 'submit'}
            onClick={running ? onCancel : undefined}
            className={`focus-ring group flex h-14 w-full items-center justify-center gap-2.5 rounded-2xl px-5 text-[15px] font-semibold shadow-accent-glow transition-all duration-200 ${
              running
                ? 'border border-line bg-raised text-ink hover:border-muted/50'
                : 'bg-accent text-accent-ink hover:-translate-y-0.5 hover:brightness-105 active:translate-y-0'
            }`}
          >
            {running ? (
              <>
                <LoaderCircle size={18} className="animate-spin" />
                {t.form.cancel}
              </>
            ) : (
              <>
                <HeartPulse size={19} strokeWidth={2} className="transition-transform duration-300 group-hover:scale-110" />
                {t.form.submit}
                <ArrowRight size={17} className="transition-transform duration-200 group-hover:translate-x-0.5" />
              </>
            )}
          </button>
          <p className="mt-3 flex items-center justify-center gap-1.5 text-center text-[11.5px] text-muted">
            <Lock size={12} strokeWidth={1.9} className="shrink-0" />
            {t.form.privacyLine}
          </p>
        </div>
      </div>
    </form>
  );
}
