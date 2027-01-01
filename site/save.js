// A null in an indexed round is a game the player hasn't answered yet.
export const answered = g => g.filter(Number.isInteger).length;
export const finished = g => answered(g) === 6;
export function nextGame(g, after = -1) {
  for (let step = 1; step <= 6; step++) {
    const i = (after + step) % 6;
    if (g[i] == null) return i;
  }
  return 6;
}

// Keep the valid prefix. Skipping over a bad entry would score every later
// guess against the wrong game. Older versions allowed guesses up to 250,000.
const validGuess = value => Number.isInteger(value) && value >= 0 && value <= 250000;
function guesses(values, indexed) {
  const round = [];
  if (Array.isArray(values)) {
    for (const value of values.slice(0, 6)) {
      if (!validGuess(value) && !(indexed && value === null)) break;
      round.push(value);
    }
  }
  while (round.length && round.at(-1) === null) round.pop();
  return round;
}

const record = value => value && typeof value === 'object' && !Array.isArray(value);
const appId = value => typeof value === 'string' && /^[1-9]\d*$/.test(value);
const lineup = apps => Array.isArray(apps) && apps.length === 6 && apps.every(appId) && new Set(apps).size === 6;
const day = value => typeof value === 'string' && /^\d{4}-\d\d-\d\d$/.test(value);
const entries = value => record(value) ? Object.entries(value) : [];

function freeRound(free, indexed) {
  if (!lineup(free?.apps)) return null;
  const filters = record(free.filters) ? free.filters : {};
  const string = value => typeof value === 'string' ? value : '';
  return {
    apps: free.apps,
    g: guesses(free.g, indexed),
    seen: Array.isArray(free.seen) ? free.seen.filter(appId) : free.apps,
    filters: {
      demos: filters.demos !== false,
      platform: filters.mac ? 'mac' : string(filters.platform),
      genre: string(filters.genre),
      players: string(filters.players),
      released: string(filters.released) || '0',
    },
  };
}

// Recover each slot independently so one interrupted save cannot prevent boot.
export function readSave(raw) {
  let data;
  try { data = JSON.parse(raw); } catch {}
  data ??= {};
  const indexed = data.indexed === true;
  const history = {}, challenges = {};
  for (const [date, values] of entries(data.history)) if (day(date)) history[date] = guesses(values, indexed);
  for (const [key, values] of entries(data.challenges)) if (lineup(key.split('.'))) challenges[key] = guesses(values, indexed);
  return {
    lineups: Object.fromEntries(entries(data.lineups).filter(([date, apps]) => day(date) && lineup(apps))),
    archived: Object.fromEntries(entries(data.archived).filter(([date, value]) => day(date) && value === true)),
    indexed: true, history, challenges, free: freeRound(data.free, indexed),
    player: typeof data.player === 'string' ? data.player : '',
    day: day(data.day) ? data.day : '',
    g: guesses(data.g, indexed),
    streak: Number.isSafeInteger(data.streak) && data.streak > 0 ? data.streak : 0,
    last: Number.isSafeInteger(data.last) ? data.last : 0,
    exact: Array.isArray(data.exact) ? data.exact : [],
    unsent: Array.isArray(data.unsent) ? data.unsent.filter(item => appId(item?.app) && validGuess(item.reviews)) : [],
  };
}
