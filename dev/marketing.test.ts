import { expect, test } from 'vitest';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { assess, dossier, steamIndex } from '../marketing/evidence.mjs';
import { MODEL, parseRun } from '../marketing/claude.mjs';

test('research sees only pre-release clues and never gets the answer or previous note', async () => {
  const raw = mkdtempSync(join(tmpdir(), 'marketing-test-'));
  try {
    mkdirSync(join(raw, 'news'));
    const t = Date.parse('2024-01-02') / 1000;
    const current = { app: '1', name: 'Game', first: t, dev: [['Dev', 2]], pub: [['Pub', 3]], n: 98765 };
    const prior = { ...current, app: '2', name: 'Earlier', pub: [], out: t - 86400, n: 17 };
    const other = { ...current, dev: [], app: '3', name: 'Other', out: t - 86400, n: 79 };
    writeFileSync(join(raw, 'index.jsonl'), [current, prior, other].map(r => JSON.stringify(r)).join('\n'));
    writeFileSync(join(raw, 'news/1.json'), JSON.stringify([
      { t: t - 1, title: 'Festival', text: 'Try the demo. We have 98765 wishlists.' },
      { t, title: 'Launch', text: 'Too late' },
    ]));
    const { input } = await dossier({ game: current, page: { out: 'May 1, 2024', marketing: 'private' } }, raw, steamIndex(raw));
    expect(input.cutoff).toBe('2024-01-02');
    expect(input.sources.map(s => s.text)).toEqual(['Festival. Try the demo.']);
    expect(JSON.stringify(input)).not.toMatch(/98765|private/);
    expect(input.baseline[0].text).toContain('17 reviews');
    expect(input.baseline[1].text).toContain('79 reviews');
    expect(input.recordedPosts).toBe(1);
    expect(input.leads).toContain('demo');
  } finally {
    rmSync(raw, { recursive: true, force: true });
  }
});

test('requires evidence, pre-launch dates, and spoiler-free text', () => {
  const claim = { kind: 'effort', text: 'The studio showed a demo.', source: 'post0', date: '2024-01-01', evidence: 'demo' };
  const data = { input: { cutoff: '2024-02-01', sources: [{ id: 'post0', date: claim.date, text: 'Try our demo', url: 'https://example.com/post' }] }, prior: null };
  const source = 'https://example.org/demo';
  const check = (patch: Partial<typeof claim>) => assess(data, { claims: [{ ...claim, ...patch }], urls: new Set([source]) });
  expect(check({}).marketing).toBe(claim.text);
  expect(check({ source }).accepted[0].external).toBe(true);
  for (const patch of [{ source: 'https://other.example' }, { evidence: 'fake' }, { source, date: '2024-02-01' },
    { source, date: '2023-02-29' }, { text: 'It won awards.' }, { text: '100 reviews' }]) expect(check(patch).marketing).toBe('');
});

test('only Sonnet search results count as URL evidence', () => {
  expect(MODEL).toBe('claude-sonnet-5-6');
  const log = (model: string) => [
    { type: 'assistant', message: { model, content: [{ type: 'tool_use', name: 'WebSearch', id: 'a' }] } },
    { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'a', content: 'https://example.org/' },
      { type: 'tool_result', tool_use_id: 'b', content: 'https://unrelated.example/' }] } },
    { type: 'result', structured_output: { claims: [] } },
  ].map(e => JSON.stringify(e)).join('\n');
  expect(parseRun(log(MODEL)).urls).toEqual(new Set(['https://example.org/']));
  expect(() => parseRun(log('other'))).toThrow(/Expected/);
});

test('only deliberate effort and known facts can appear in the note', () => {
  const source = 'https://example.org/campaign';
  const evidence = { date: '2024-02-01', evidence: 'game trailer', source };
  const claims = [
    { ...evidence, kind: 'reception', text: 'A magazine featured the trailer.' },
    { ...evidence, kind: 'effort', text: 'An outlet covered the trailer.' },
    { ...evidence, kind: 'effort', text: 'The publisher premiered a trailer during Nintendo Direct.' },
  ];
  const input = { cutoff: '2024-05-01', sources: [], baseline: [{ id: 'posts', text: 'The team posted 12 Steam announcements before launch.' }] };
  const result = assess({ input }, { claims, urls: new Set([source]), baselineIds: ['made-up', 'posts', 'posts'] });
  expect(result.reception).toHaveLength(2);
  expect(result.marketing).toBe(claims[2].text + ' ' + input.baseline[0].text);
  expect(result.marketing.length).toBeLessThanOrEqual(280);
});

test('prior coverage without new evidence remains private and unverified', () => {
  const earlierCoverage = [{ text: 'A news site mentioned the game.', source: 'https://example.org/news' }];
  const result = assess({ input: { sources: [] }, earlierCoverage }, { claims: [], urls: new Set() });
  expect(result.marketing).toBe('');
  expect(result.reception).toEqual([{ ...earlierCoverage[0], unverified: true }]);
});

test('production clues need direct evidence and preserve team versus studio scope', () => {
  const source = 'https://example.org/interview';
  const check = (kind: string, text: string, evidence = text) => assess(
    { input: { cutoff: '2024-05-01', sources: [] } },
    { claims: [{ kind, text, evidence, date: '2024-02-01', source }], urls: new Set([source]) },
  ).marketing;
  expect(check('team', 'A core team of 4 worked on the game.')).toContain('4');
  expect(check('team', 'A team of 8 made the game.', 'Our studio has 8 employees.')).toBe('');
  expect(check('team', 'A solo developer made it.', 'We are 2 solo devs.')).toBe('');
  expect(check('team', 'A solo developer made it.', 'The studio had a solo founder.')).toBe('');
  expect(check('studio', 'The studio had 12 employees in 2024.', 'We have 12 employees.')).toContain('studio');
  expect(check('duration', 'Development had taken 8 years.', 'We had spent 3 years in development.')).toBe('');
  expect(check('duration', 'By 2024 the game had been in development for 8 years.', 'After 8 years in development.')).toContain('8 years');
  expect(check('budget', 'The development budget was $250,000.')).toContain('$250,000');
  expect(check('budget', 'The development budget was $250,000.', 'Our Kickstarter raised $250,000 toward the development budget.')).toBe('');
  expect(check('budget', 'The development budget was $250,000.', 'The development budget was €250,000.')).toBe('');
  expect(check('budget', 'The development budget was $250,000 from sales.')).toBe('');
});

test('title list covers the whole pre-launch archive while excerpts remain bounded', async () => {
  const raw = mkdtempSync(join(tmpdir(), 'posts-'));
  try {
    mkdirSync(join(raw, 'news'));
    const t = Date.parse('2024-01-02') / 1000;
    const posts = Array.from({ length: 24 }, (_, i) => ({
      t: t - 24 + i, title: i === 1 ? '100 reviews!' : 'Post ' + i, text: 'News',
    }));
    posts.push({ t, title: 'Too late', text: 'Launch' });
    writeFileSync(join(raw, 'news/1.json'), JSON.stringify(posts));
    const { input } = await dossier({ game: { app: '1' }, page: { out: 'Jan 2, 2024' } }, raw, steamIndex(raw));
    expect(input.announcements).toHaveLength(24);
    expect(input.announcements[1].title).toBeNull();
    expect(input.announcements.at(-1).title).toBe('Post 23');
    expect(input.sources).toHaveLength(16);
    expect(input.sources[3].announcement).toBe(3);
    expect(JSON.stringify(input)).not.toMatch(/100 reviews|Too late/);
  } finally {
    rmSync(raw, { recursive: true, force: true });
  }
});

test('counts only valid primary topics and avoids extrapolating from partial archives', () => {
  const baseline = [{ id: 'posts', text: 'The team posted 6 Steam announcements before launch.' }];
  const announcements = Array.from({ length: 6 }, (_, id) => ({ id, title: id === 5 ? null : 'Patch' }));
  const input = { recordedPosts: 6, baseline, announcements };
  const postTopics = [0, 1, 2, 2, 4, 5, 12].map(id => ({ id, topic: 'patch' }));
  const output = { postTopics, claims: [], urls: new Set() };
  const result = assess({ input }, output);
  expect(result.marketing).toBe('Of 6 pre-launch Steam posts, 3 focused on game updates.');
  expect(result.announcements.map(a => a.topic)).toEqual(['patch','patch','unknown','unknown','patch','unknown']);
  expect(assess({ input: { ...input, possiblyTruncated: true } }, output).marketing).toContain('at least 6');
  expect(assess({ input }, { ...output, postTopics: [] }).marketing).toBe(baseline[0].text);
});

test('a pair of announcements can share a topic without implying a withheld post does', () => {
  const input = { recordedPosts: 2, baseline: [{ id: 'posts', text: '' }],
    announcements: [{ id: 0, title: 'Beta' }, { id: 1, title: 'Playtest' }] };
  const output = { claims: [], urls: new Set(), postTopics: [0, 1].map(id => ({ id, topic: 'playtest' })) };
  expect(assess({ input }, output).marketing).toBe('Both pre-launch Steam posts covered playtests.');
  input.announcements[0].title = '';
  expect(assess({ input }, output).marketing).not.toMatch(/Both/);
});
