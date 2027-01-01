import { Globe2, Moon, Sun } from 'lucide-react';
import type { Locale } from '../lib/types';
import type { Translation } from '../i18n/translations';
import { SITE } from '../config/site';
import { BrandMark } from './Brand';

interface HeaderProps {
  locale: Locale;
  theme: 'light' | 'dark';
  view: 'form' | 'report';
  hasReport: boolean;
  t: Translation;
  onHome: () => void;
  onNavigate: (view: 'form' | 'report') => void;
  onToggleTheme: () => void;
  onToggleLocale: () => void;
}

export function Header({
  locale,
  theme,
  view,
  hasReport,
  t,
  onHome,
  onNavigate,
  onToggleTheme,
  onToggleLocale,
}: HeaderProps) {
  return (
    <header className="sticky top-0 z-40 border-b border-line/70 bg-canvas/80 backdrop-blur-xl">
      <div className="mx-auto flex h-[72px] max-w-6xl items-center justify-between gap-2 px-4 sm:px-6 lg:px-8">
        <button
          type="button"
          onClick={onHome}
          className="focus-ring group flex min-w-0 items-center gap-2.5 rounded-xl text-left sm:gap-3"
          aria-label={t.common.homeAria}
        >
          <BrandMark className="h-9 w-9 shrink-0 transition-transform duration-300 group-hover:-rotate-3" />
          <span className="flex min-w-0 flex-col items-start leading-none">
            <span className="whitespace-nowrap font-display text-[15px] font-semibold tracking-[-0.025em] text-ink sm:text-[17px]">
              api-endpoint-audit
            </span>
            <span className="mt-1.5 hidden text-[11px] font-medium tracking-wide text-muted sm:block">
              {t.common.brandTagline}
            </span>
          </span>
          <span className="ml-1 hidden rounded-full border border-line px-2 py-0.5 font-mono text-[10px] text-muted lg:inline-flex">
            v{SITE.version}
          </span>
        </button>

        <nav
          className="hidden items-center gap-1 rounded-full border border-line bg-surface/80 p-1 shadow-[0_1px_0_rgb(255_255_255_/_0.04)] sm:flex"
          aria-label={locale === 'zh' ? '主导航' : 'Primary navigation'}
        >
          <button
            type="button"
            onClick={() => onNavigate('form')}
            aria-current={view === 'form' ? 'page' : undefined}
            className={`focus-ring rounded-full px-4 py-1.5 text-[13px] font-medium transition-colors ${
              view === 'form'
                ? 'bg-ink text-canvas'
                : 'text-muted hover:text-ink'
            }`}
          >
            {t.nav.form}
          </button>
          <button
            type="button"
            onClick={() => onNavigate('report')}
            disabled={!hasReport}
            aria-current={view === 'report' ? 'page' : undefined}
            className={`focus-ring rounded-full px-4 py-1.5 text-[13px] font-medium transition-colors ${
              view === 'report'
                ? 'bg-ink text-canvas'
                : hasReport
                  ? 'text-muted hover:text-ink'
                  : 'cursor-not-allowed text-faint/60'
            }`}
          >
            {t.nav.report}
          </button>
        </nav>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={onToggleLocale}
            className="focus-ring inline-flex h-9 items-center gap-1.5 rounded-full border border-line bg-surface/70 px-3 text-[12px] font-medium text-muted transition-colors hover:border-muted/50 hover:text-ink"
            aria-label={locale === 'zh' ? 'Switch to English' : '切换到中文'}
          >
            <Globe2 size={14} strokeWidth={1.8} />
            {t.common.langButton}
          </button>
          <button
            type="button"
            onClick={onToggleTheme}
            className="focus-ring inline-flex h-9 w-9 items-center justify-center rounded-full border border-line bg-surface/70 text-muted transition-colors hover:border-muted/50 hover:text-ink"
            aria-label={theme === 'dark' ? t.common.themeToLight : t.common.themeToDark}
          >
            {theme === 'dark' ? <Sun size={15} strokeWidth={1.8} /> : <Moon size={15} strokeWidth={1.8} />}
          </button>
        </div>
      </div>
    </header>
  );
}
