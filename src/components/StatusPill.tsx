import type { Locale } from '../lib/types';
import { STATUS_META, statusText, type UiStatus } from './status';

export function StatusPill({
  status,
  locale,
  size = 'md',
}: {
  status: UiStatus;
  locale: Locale;
  size?: 'sm' | 'md';
}) {
  const meta = STATUS_META[status];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border font-semibold ${meta.bg} ${meta.border} ${meta.text} ${
        size === 'sm' ? 'px-2 py-0.5 text-[10.5px]' : 'px-2.5 py-1 text-[11.5px]'
      }`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${meta.dot}`} />
      {statusText(status, locale)}
    </span>
  );
}
