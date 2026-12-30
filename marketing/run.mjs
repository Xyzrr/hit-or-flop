import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { dossier, assess, steamIndex } from './evidence.mjs';
import { MODEL, research } from './claude.mjs';

const { values, positionals: [db] } = parseArgs({ allowPositionals: true, options: {
  raw: { type: 'string', default: '../hit-or-flop-fill/raw' },
  out: { type: 'string', default: 'added/marketing' },
  limit: { type: 'string', default: '1' }, run: { type: 'boolean' },
  previous: { type: 'string' }, sample: { type: 'string' }, approve: { type: 'string' },
} });
const limit = Number(values.limit);
if (!db || !Number.isSafeInteger(limit) || limit < 1) throw Error('Usage: node marketing/run.mjs <Convex export directory> [--limit N] [--run]');
const table = name => readFileSync(join(db, name, 'documents.jsonl'), 'utf8').split('\n').filter(Boolean).map(line => JSON.parse(line));
const games = new Map(table('games').map(g => [g.app, g]));
const days = table('days').sort((a,b) => a.day.localeCompare(b.day));
const scheduled = days.flatMap(day => day.apps);
const blocked = new Set([...table('unsafe'), ...table('skipped')].map(g => g.app));
for (const day of days) if (day.state || values.sample) for (const id of day.apps) blocked.add(id);
const pages = new Map(table('pages').map(p => [p.app, p]));
const dir = values.out;
const file = app => join(dir, app + '.json');
const eligible = app => games.has(app) && pages.has(app) && !blocked.has(app);
const empty = app => !pages.get(app).marketing && !pages.get(app).earlier;
if (values.approve) {
  if (values.run || values.sample) throw Error('Approve in a separate invocation against a fresh export');
  const rows = [...new Set(values.approve.split(','))].map(app => {
    if (!eligible(app) || !empty(app)) throw Error('Existing note, unavailable game or started round: ' + app);
    const row = JSON.parse(readFileSync(file(app), 'utf8'));
    if (row.version !== 3 || row.app !== app || row.sample || !row.marketing || row.model !== MODEL) throw Error('Not a publishable draft: ' + app);
    return { app, marketing: row.marketing };
  });
  writeFileSync(join(dir, 'approved.jsonl'), rows.map(row => JSON.stringify(row)).join('\n') + '\n');
  console.log(rows.length, 'approved notes. No database writes.');
  process.exit();
}
const candidates = values.sample ? values.sample.split(',') : [...scheduled, ...games.keys()];
const queue = [...new Set(candidates)].filter(app => eligible(app) && (values.sample ? !empty(app) : empty(app)) && !existsSync(file(app)));
const jobs = queue.slice(0, limit);
console.log(queue.length, 'eligible,', jobs.length, 'selected for', MODEL);
if (!values.run || !jobs.length) process.exit();
mkdirSync(dir, { recursive: true });
const index = steamIndex(values.raw);
async function worker() {
  while (jobs.length) {
    const app = jobs.shift(), game = games.get(app), page = pages.get(app);
    try {
      const previous = values.previous ? JSON.parse(readFileSync(join(values.previous, app + '.json'), 'utf8')) : undefined;
      if (previous && previous.app !== app) throw Error('Mismatched prior draft');
      const data = await dossier({ game, page, previous }, values.raw, index);
      const developmentOnly = Boolean(values.sample && previous?.version === 2 && previous.research && previous.cutoff === data.input.cutoff);
      const output = await research({ ...data.input, developmentOnly });
      const result = assess(data, output, developmentOnly ? previous : undefined);
      const draft = { app, version: 3, developmentOnly, previous: previous?.marketing, research: { ...output, urls: [...output.urls] }, name: game.name, before: page.marketing || page.earlier || '', sample: Boolean(values.sample),
        model: MODEL, cutoff: data.input.cutoff, searches: output.searches, costUSD: output.costUSD, ...result };
      writeFileSync(file(app), JSON.stringify(draft, null, 2) + '\n', { flag: 'wx' });
      console.log(app, draft.accepted.length, 'clues,', draft.rejected.length, 'flagged,', draft.searches, 'searches');
    } catch (error) {
      console.error(app, error.message);
      process.exitCode = 1;
      jobs.length = 0;
    }
  }
}
await Promise.all(Array.from({ length: Math.min(3, jobs.length) }, worker));
