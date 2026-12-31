import { afterEach, expect, test, vi } from 'vitest';
import { arrival, safeNetwork, trimUrls } from '../site/attribution.js';

afterEach(() => vi.unstubAllGlobals());

test('distinguishes campaigns and invitation types without storing codes', () => {
  const source = (query: string, ref = '') => arrival(query, ref, 'www.flopcast.io');
  expect(source('', 'https://flopcast.io/privacy').entry_source).toBe('direct');
  expect(source('', 'https://reddit.com/r/example').entry_source).toBe('reddit.com');
  for (const type of ['friend', 'group']) {
    const entry = source('?invite=' + type + '-private');
    expect(entry.entry_source).toBe(type + '_invite');
    expect(JSON.stringify(entry)).not.toContain('private');
  }
  expect(source('?challenge=private&utm_source=creator')).toMatchObject({ entry_source:'creator', entry_link:'challenge' });
});

test('trims referring and landing links without stripping separate campaign properties', () => {
  const props = { $referrer:'https://example.org/private?token=secret', $initial_current_url:'https://www.flopcast.io/?challenge=secret', utm_source:'creator' };
  trimUrls(props);
  expect(props).toEqual({ $referrer:'https://example.org', $initial_current_url:'https://www.flopcast.io/', utm_source:'creator' });
});

test('network replay keeps only public game requests and safe diagnostic headers', () => {
  vi.stubGlobal('location', { origin:'https://www.flopcast.io' });
  vi.stubGlobal('CONVEX_URL', 'https://example.convex.cloud');
  const req = {
    name: 'https://example.convex.cloud/api/query?token=secret',
    requestHeaders: { Authorization:'secret', 'Content-Type':'application/json' },
    responseHeaders: { 'set-cookie':'secret' },
    requestBody: JSON.stringify({ path:'games:page', args:[{app:'123', session:'secret'}] }),
    responseBody:'secret',
  };
  const clean = safeNetwork(req);
  expect(JSON.stringify(clean)).not.toContain('secret');
  expect(JSON.parse(clean.requestBody)).toEqual({ path:'games:page', app:'123' });
  expect(clean.requestHeaders).toEqual({ 'Content-Type':'application/json' });
  for (const path of ['social:connect','suggestions:suggest','social:board']) {
    expect(safeNetwork({ ...req, requestBody: JSON.stringify({ path, args:[{app:'123'}] }) }).requestBody).toBeUndefined();
  }
});
