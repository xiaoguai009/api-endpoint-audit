const SECRET_PATTERNS: RegExp[] = [
  /\bsk-(?:ant-)?[A-Za-z0-9_-]{6,}\b/g,
  /\bAIza[0-9A-Za-z_-]{12,}\b/g,
  /\bBearer\s+[A-Za-z0-9._~+/=-]{6,}/gi,
  /\b(x-api-key|api[_-]?key|authorization|access[_-]?token)\s*[:=]\s*["']?[^\s"',;}]+/gi,
];

/** Remove the active key and common credential shapes from any displayed text. */
export function redactSecrets(text: string, secret?: string): string {
  let output = text;
  const trimmed = secret?.trim();
  if (trimmed && trimmed.length >= 3) {
    output = output.split(trimmed).join('[REDACTED]');
  }
  for (const pattern of SECRET_PATTERNS) {
    output = output.replace(pattern, (match) => {
      if (/^Bearer\s+/i.test(match)) return 'Bearer [REDACTED]';
      if (/^(x-api-key|api[_-]?key|authorization|access[_-]?token)/i.test(match)) {
        const name = match.split(/[:=]/)[0];
        return `${name}=[REDACTED]`;
      }
      return '[REDACTED]';
    });
  }
  return output;
}

export function limitText(text: string, maxLength: number): string {
  if (text.length <= maxLength) return text;
  return `${text.slice(0, Math.max(0, maxLength - 1))}…`;
}

export function collapseWhitespace(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

export function extractHtmlTitle(html: string): string | null {
  const match = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  if (!match) return null;
  const title = collapseWhitespace(
    match[1]
      .replace(/<[^>]+>/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'"),
  );
  return title ? limitText(title, 120) : null;
}

export function htmlToText(html: string): string {
  return collapseWhitespace(
    html
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]+>/g, ' '),
  );
}

/**
 * Extract a short, redacted provider message and raw excerpt from an error body.
 */
export function extractErrorDetails(
  body: string,
  apiKey: string,
  contentType: string | null,
): { message: string | null; rawExcerpt: string | null; htmlTitle: string | null } {
  const safeBody = redactSecrets(body, apiKey);
  const isHtml =
    Boolean(contentType?.toLowerCase().includes('text/html')) ||
    /^\s*(<!doctype html|<html[\s>])/i.test(safeBody);
  const htmlTitle = isHtml ? extractHtmlTitle(safeBody) : null;

  let message: string | null = null;
  try {
    const parsed = JSON.parse(body) as unknown;
    if (parsed && typeof parsed === 'object') {
      const record = parsed as Record<string, unknown>;
      const error = record.error as unknown;
      if (typeof error === 'string') {
        message = error;
      } else if (error && typeof error === 'object') {
        const errorRecord = error as Record<string, unknown>;
        if (typeof errorRecord.message === 'string') message = errorRecord.message;
        else if (typeof errorRecord.type === 'string') message = errorRecord.type;
      }
      if (!message && typeof record.message === 'string') message = record.message;
      if (!message && typeof record.detail === 'string') message = record.detail;
    }
  } catch {
    if (!isHtml) message = collapseWhitespace(safeBody);
  }

  const normalizedExcerpt = isHtml ? htmlToText(safeBody) : collapseWhitespace(safeBody);
  return {
    message: message ? limitText(redactSecrets(collapseWhitespace(message), apiKey), 240) : null,
    rawExcerpt: normalizedExcerpt
      ? limitText(redactSecrets(normalizedExcerpt, apiKey), 600)
      : null,
    htmlTitle,
  };
}
