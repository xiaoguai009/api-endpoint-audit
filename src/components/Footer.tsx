import { Github, Send } from 'lucide-react';
import { SITE } from '../config/site';
import type { Translation } from '../i18n/translations';
import { BrandMark } from './Brand';

export function Footer({ t }: { t: Translation }) {
  return (
    <footer className="mt-16 border-t border-line/70">
      <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-8 sm:px-6 lg:flex-row lg:items-center lg:justify-between lg:px-8">
        <div className="flex items-center gap-2.5 text-[12px] text-muted">
          <BrandMark className="h-5 w-5" />
          <span>
            api-endpoint-audit v{SITE.version} · {t.footer.license} · {t.footer.tagline}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-[12px] text-muted">
          <a
            href={SITE.telegramUrl}
            target="_blank"
            rel="noreferrer noopener"
            className="focus-ring inline-flex items-center gap-1.5 rounded-md transition-colors hover:text-accent"
          >
            <Send size={13} strokeWidth={1.8} />
            {t.footer.channel} {SITE.telegramHandle}
          </a>
          {SITE.repoUrl ? (
            <a
              href={SITE.repoUrl}
              target="_blank"
              rel="noreferrer noopener"
              className="focus-ring inline-flex items-center gap-1.5 rounded-md transition-colors hover:text-accent"
            >
              <Github size={13} strokeWidth={1.8} />
              {t.footer.source}
            </a>
          ) : null}
        </div>
      </div>
    </footer>
  );
}
