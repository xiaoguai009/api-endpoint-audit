import {
  Activity,
  Clock3,
  Database,
  FileJson,
  Info,
  Layers,
  ShieldCheck,
  Wifi,
} from 'lucide-react';
import type { Translation } from '../i18n/translations';

const ICONS = [Wifi, Clock3, Activity, Layers, FileJson, ShieldCheck, Database];

export function ChecklistPanel({ t }: { t: Translation }) {
  return (
    <aside className="rounded-[28px] border border-line bg-surface/75 p-5 shadow-card backdrop-blur-sm sm:p-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="font-display text-[17px] font-semibold tracking-tight text-ink">
            {t.checklist.title}
          </h2>
          <p className="mt-1 font-mono text-[11px] uppercase tracking-[0.14em] text-muted">
            {t.checklist.subtitle}
          </p>
        </div>
        <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-line bg-raised text-accent">
          <Activity size={20} strokeWidth={1.9} />
        </div>
      </div>

      <ol className="mt-5 space-y-0.5">
        {t.checklist.items.map((item, index) => {
          const Icon = ICONS[index] ?? Activity;
          return (
            <li
              key={item.title}
              className="group flex items-start gap-3 rounded-2xl px-2 py-2.5 transition-colors hover:bg-raised/80"
            >
              <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-line bg-surface text-muted transition-colors group-hover:border-accent/30 group-hover:text-accent">
                <Icon size={15} strokeWidth={1.9} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline justify-between gap-2">
                  <span className="text-[13.5px] font-medium text-ink">{item.title}</span>
                  <span className="shrink-0 font-mono text-[11px] text-faint">
                    {item.weight}
                    <span className="ml-0.5 text-[10px]">{t.checklist.weightSuffix}</span>
                  </span>
                </span>
                <span className="mt-0.5 block text-[12px] leading-relaxed text-muted">{item.desc}</span>
              </span>
            </li>
          );
        })}
      </ol>

      <div className="mt-4 flex items-start gap-2 rounded-2xl border border-line/80 bg-raised/60 px-3.5 py-3 text-[11.5px] leading-relaxed text-muted">
        <Info size={14} className="mt-0.5 shrink-0 text-faint" />
        <span>{t.checklist.footer}</span>
      </div>
    </aside>
  );
}
