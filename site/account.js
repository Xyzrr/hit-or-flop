import { finished } from './save.js';

// Keep the original guest save separate, including on shared computers.
export function active() {
  try {
    const account = JSON.parse(localStorage.flopcastAccount || 'null');
    if (typeof account?.id === 'string' && account.id && typeof account.session === 'string' && account.session) return account;
  } catch {}
  return null;
}
export function saveKey() {
  const account = active();
  return account ? 'flopcast.' + account.id : 'flopcast';
}
export function completed(save) {
  const days = { ...save.history };
  if (save.day) days[save.day] = save.g;
  return Object.entries(days).filter(([day, g]) => finished(g) && save.lineups[day]?.length === 6)
    .map(([day, guesses]) => ({ day, guesses, apps: save.lineups[day], ...(save.archived?.[day] && { archived: true }) }));
}

export function restore(base, rows, today) {
  const out = structuredClone(base);
  out.history ??= {};
  out.archived ??= {};
  out.lineups ??= {};
  out.g ??= [];
  if (out.day && out.day !== today && out.g.length) out.history[out.day] = out.g;
  if (out.day !== today) out.g = out.history[today] ?? [];
  out.day = today;
  for (const { day, apps, guesses, archived } of rows) {
    if (archived) out.archived[day] = true;
    else delete out.archived[day];
    out.lineups[day] = apps;
    if (day === today) out.g = guesses;
    else out.history[day] = guesses;
  }
  const days = completed(out).filter(r => !r.archived).map(r => Date.parse(r.day) / 864e5).sort((a,b) => b-a);
  if (days.length) {
    out.last = days[0];
    out.streak = 1;
    while (days[out.streak] === out.last - out.streak) out.streak++;
  }
  return out;
}
