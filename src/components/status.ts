import {
  AlertTriangle,
  CheckCircle2,
  MinusCircle,
  XCircle,
  type LucideIcon,
} from 'lucide-react';
import type { Locale } from '../lib/types';

export type UiStatus = 'pass' | 'warn' | 'risk' | 'skip';

export interface StatusMeta {
  text: string;
  bg: string;
  border: string;
  dot: string;
  iconBox: string;
  Icon: LucideIcon;
}

export const STATUS_META: Record<UiStatus, StatusMeta> = {
  pass: {
    text: 'text-ok',
    bg: 'bg-ok-soft',
    border: 'border-ok/25',
    dot: 'bg-ok',
    iconBox: 'border-ok/20 bg-ok-soft text-ok',
    Icon: CheckCircle2,
  },
  warn: {
    text: 'text-warn',
    bg: 'bg-warn-soft',
    border: 'border-warn/25',
    dot: 'bg-warn',
    iconBox: 'border-warn/25 bg-warn-soft text-warn',
    Icon: AlertTriangle,
  },
  risk: {
    text: 'text-danger',
    bg: 'bg-danger-soft',
    border: 'border-danger/25',
    dot: 'bg-danger',
    iconBox: 'border-danger/25 bg-danger-soft text-danger',
    Icon: XCircle,
  },
  skip: {
    text: 'text-muted',
    bg: 'bg-raised',
    border: 'border-line',
    dot: 'bg-faint',
    iconBox: 'border-line bg-raised text-muted',
    Icon: MinusCircle,
  },
};

export function statusText(status: UiStatus, locale: Locale): string {
  if (locale === 'zh') {
    return status === 'pass'
      ? '通过'
      : status === 'warn'
        ? '警告'
        : status === 'risk'
          ? '风险'
          : '未计分';
  }
  return status === 'pass'
    ? 'Passed'
    : status === 'warn'
      ? 'Warning'
      : status === 'risk'
        ? 'Risk'
        : 'Not scored';
}
