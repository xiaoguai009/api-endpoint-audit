import { describe, expect, it } from 'vitest';
import {
  buildEndpoint,
  normalizeBaseUrl,
  preferredProtocolFor,
  protocolCandidates,
} from '../src/lib/url';

describe('normalizeBaseUrl', () => {
  it('rejects empty input', () => {
    const result = normalizeBaseUrl('   ');
    expect(result.ok).toBe(false);
    expect(result.errorCode).toBe('empty');
  });

  it('appends /v1 to a bare host and defaults to https', () => {
    const result = normalizeBaseUrl('api.example.com');
    expect(result.ok).toBe(true);
    expect(result.baseUrl).toBe('https://api.example.com/v1');
    expect(result.path).toBe('/v1');
    expect(result.v1Added).toBe(true);
  });

  it('keeps an existing /v1 and removes trailing slashes', () => {
    const result = normalizeBaseUrl('https://relay.example.com/v1/');
    expect(result.ok).toBe(true);
    expect(result.baseUrl).toBe('https://relay.example.com/v1');
    expect(result.v1Added).toBe(false);
  });

  it('keeps a custom prefix and appends /v1 before the protocol route', () => {
    const result = normalizeBaseUrl('https://relay.example.com/openai/chat/completions');
    expect(result.ok).toBe(true);
    expect(result.baseUrl).toBe('https://relay.example.com/openai/v1');
    expect(result.endpointHint).toBe('openai-chat');
    expect(result.v1Added).toBe(true);
  });

  it('does not duplicate /v1 when a full custom-prefix endpoint is pasted', () => {
    const result = normalizeBaseUrl('https://relay.example.com/openai/v1/chat/completions');
    expect(result.ok).toBe(true);
    expect(result.baseUrl).toBe('https://relay.example.com/openai/v1');
    expect(result.endpointHint).toBe('openai-chat');
    expect(result.v1Added).toBe(false);
  });

  it.each([
    ['https://api.example.com/v1/responses', 'openai-responses', 'https://api.example.com/v1'],
    ['https://api.anthropic.com/v1/messages', 'anthropic', 'https://api.anthropic.com/v1'],
    ['https://relay.example.com/responses', 'openai-responses', 'https://relay.example.com/v1'],
  ] as const)('detects protocol from %s', (input, hint, expectedBase) => {
    const result = normalizeBaseUrl(input);
    expect(result.ok).toBe(true);
    expect(result.endpointHint).toBe(hint);
    expect(result.baseUrl).toBe(expectedBase);
  });

  it('uses http for localhost without a scheme', () => {
    const result = normalizeBaseUrl('localhost:8787');
    expect(result.ok).toBe(true);
    expect(result.baseUrl).toBe('http://localhost:8787/v1');
  });

  it('rejects credentials, query strings and non-http schemes', () => {
    expect(normalizeBaseUrl('https://user:pass@api.example.com/v1').errorCode).toBe('credentials');
    expect(normalizeBaseUrl('https://api.example.com/v1?key=secret').errorCode).toBe('query');
    expect(normalizeBaseUrl('ftp://api.example.com/v1').errorCode).toBe('scheme');
    expect(normalizeBaseUrl('https://').ok).toBe(false);
  });
});

describe('protocol helpers', () => {
  it('builds protocol endpoints', () => {
    expect(buildEndpoint('https://relay.example.com/v1', 'openai-chat')).toBe(
      'https://relay.example.com/v1/chat/completions',
    );
    expect(buildEndpoint('https://relay.example.com/v1/', 'anthropic')).toBe(
      'https://relay.example.com/v1/messages',
    );
  });

  it('prefers an explicit endpoint hint, then Claude for Anthropic hosts/models', () => {
    const responses = normalizeBaseUrl('https://relay.example.com/v1/responses');
    expect(preferredProtocolFor(responses, 'claude-sonnet-4-5')).toBe('openai-responses');
    const bare = normalizeBaseUrl('https://api.anthropic.com');
    expect(preferredProtocolFor(bare, 'claude-sonnet-4-5')).toBe('anthropic');
    const relay = normalizeBaseUrl('https://relay.example.com');
    expect(preferredProtocolFor(relay, 'claude-sonnet-4-5')).toBe('anthropic');
    expect(preferredProtocolFor(relay, 'gpt-4o-mini')).toBe('openai-chat');
  });

  it('puts the preferred protocol first without duplicates', () => {
    const bare = normalizeBaseUrl('https://relay.example.com');
    const list = protocolCandidates('openai-chat', bare);
    expect(list[0]).toBe('openai-chat');
    expect(new Set(list).size).toBe(3);
  });
});
