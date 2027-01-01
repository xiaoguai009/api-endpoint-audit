export const SITE = {
  name: 'api-endpoint-audit',
  version: '0.1.0',
  telegramUrl: 'https://t.me/XGYYDS789',
  telegramHandle: '@XGYYDS789',
  repoUrl: (import.meta.env.VITE_REPO_URL as string | undefined)?.trim() || '',
} as const;

export const STORAGE_KEYS = {
  theme: 'api-endpoint-audit:theme',
  locale: 'api-endpoint-audit:locale',
  sessionKey: 'api-endpoint-audit:session-key',
} as const;
