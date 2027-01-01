import { AlertCircle, CheckCircle2, Info } from 'lucide-react';

export interface ToastState {
  id: number;
  message: string;
  tone: 'success' | 'error' | 'info';
}

export function Toast({ toast }: { toast: ToastState | null }) {
  if (!toast) return null;
  const Icon = toast.tone === 'success' ? CheckCircle2 : toast.tone === 'error' ? AlertCircle : Info;
  const toneClass =
    toast.tone === 'success'
      ? 'text-ok'
      : toast.tone === 'error'
        ? 'text-danger'
        : 'text-info';
  return (
    <div
      key={toast.id}
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed bottom-6 left-1/2 z-[80] w-max max-w-[calc(100vw-2rem)] -translate-x-1/2 animate-rise-in"
    >
      <div className="flex items-center gap-2.5 rounded-full border border-white/10 bg-ink px-4 py-2.5 text-[13px] font-medium text-canvas shadow-lift">
        <Icon size={16} strokeWidth={2} className={toneClass} />
        <span>{toast.message}</span>
      </div>
    </div>
  );
}
