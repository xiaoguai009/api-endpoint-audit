import { ArrowUpRight, ExternalLink, Sparkles } from 'lucide-react';
import type { Translation } from '../i18n/translations';
import type { Sponsor } from '../lib/types';

interface SponsorStripProps {
  sponsors: Sponsor[];
  t: Translation;
  onUse: (url: string) => void;
}

function safeHost(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

export function SponsorStrip({ sponsors, t, onUse }: SponsorStripProps) {
  if (sponsors.length === 0) return null;
  return (
    <section className="mt-6 animate-rise-in rounded-3xl border border-line bg-surface/70 p-5 sm:p-6">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <Sparkles size={15} className="text-accent" />
            <h2 className="font-display text-[15px] font-semibold text-ink">{t.sponsors.title}</h2>
          </div>
          <p className="mt-1 max-w-2xl text-xs leading-relaxed text-muted">{t.sponsors.subtitle}</p>
        </div>
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        {sponsors.map((sponsor, index) => (
          <article
            key={`${sponsor.name}-${index}`}
            className="flex flex-col rounded-2xl border border-line bg-raised/60 p-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h3 className="truncate text-sm font-semibold text-ink">{sponsor.name}</h3>
                <p className="mt-0.5 truncate font-mono text-[11px] text-faint">{safeHost(sponsor.url)}</p>
              </div>
              <span className="shrink-0 rounded-full bg-accent-soft px-2.5 py-1 text-[10px] font-semibold tracking-wide text-accent">
                {t.sponsors.freeTrial}: {sponsor.freeTrial}
              </span>
            </div>
            <p className="mt-3 flex-1 text-[13px] leading-relaxed text-muted">{sponsor.note}</p>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => onUse(sponsor.url)}
                className="focus-ring inline-flex items-center gap-1.5 rounded-full bg-ink px-3.5 py-1.5 text-[12px] font-medium text-canvas transition-transform hover:-translate-y-0.5"
              >
                {t.sponsors.use}
                <ArrowUpRight size={13} />
              </button>
              <a
                href={sponsor.url}
                target="_blank"
                rel="noreferrer noopener"
                className="focus-ring inline-flex items-center gap-1.5 rounded-full border border-line px-3.5 py-1.5 text-[12px] font-medium text-muted transition-colors hover:text-ink"
              >
                {t.sponsors.visit}
                <ExternalLink size={12} />
              </a>
            </div>
          </article>
        ))}
      </div>
      <p className="mt-4 text-[11px] leading-relaxed text-faint">{t.sponsors.disclaimer}</p>
    </section>
  );
}
