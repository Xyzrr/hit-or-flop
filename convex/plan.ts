import { internalMutation, type MutationCtx } from "./_generated/server";
import { v } from "convex/values";
import type { Doc } from "./_generated/dataModel";
import { band, MIXES } from "../site/mix.js";
import { clean, hints, latin, realGame } from "../suits.mjs";
import { text } from "../clean.mjs";

// Plans the daily when nobody else has. It only adds days after the last planned one, when that's under AHEAD days off,
// so days planned by hand with daily.mjs and load.mjs always come first.
const AHEAD = 21, AT_ONCE = 2; // it runs hourly, so two at a time soon catches up
const TOP = 100000, BIG = 10000;
const REST = 180; // days before a game may come back, if everything else has run out

// Whether games need a demo. Switch it with: npx convex env set DAILY_DEMOS small
//   every   all six have one (what daily.mjs does)      small   only the ones under 1,000 reviews      any   none has to
// Even then, a day with a game short of the rule beats a day with no games, so running out loosens it.
declare const process: { env: Record<string, string | undefined> };
type Rule = "every" | "small" | "any";
const ruleNow = (): Rule => { const x = process.env.DAILY_DEMOS; return x === "small" || x === "any" ? x : "every"; };

type Game = Doc<"games"> & { n: number };
type Slot = { fits: (g: Game) => boolean; loose: boolean };
const hasDemo = (g: Game) => g.demo !== null;
// What to look for in one of the day's six places, best first.
function slots(kind: string, big: boolean, rule: Rule): Slot[] {
  const demo = rule === "every" || (rule === "small" && kind !== "hit"), right = (g: Game) => band(g.n) === kind;
  return [
    ...big ? [{ fits: (g: Game) => g.n >= BIG && (!demo || hasDemo(g)), loose: false }] : [],
    { fits: g => right(g) && (!demo || hasDemo(g)), loose: false },
    ...demo && kind === "hit" ? [{ fits: (g: Game) => g.n >= 500 && hasDemo(g), loose: true }] : [],
    { fits: right, loose: true },
    { fits: () => true, loose: true },
  ];
}
const main = (genres: string[] = []) => genres.find(x => x !== "Indie");

// The page has to be worth guessing from, and give nothing away.
async function playable(ctx: MutationCtx, g: Game) {
  const p = await ctx.db.query("pages").withIndex("by_app", q => q.eq("app", g.app)).unique();
  const a = await ctx.db.query("answers").withIndex("by_app", q => q.eq("app", g.app)).unique();
  if (!p || !a) return null;
  const about = p.about || text(p.html ?? "");
  return p.video && p.poster && p.shots.length >= 5 && about.length >= 300 && g.art && (g.price > 0 || p.genres.includes("Free To Play"))
    && latin(about) && clean(`${g.name}\n${p.pitch}\n${about}`) && !hints(`${p.pitch}\n${about}`) ? p : null;
}

const shuffle = <T>(a: T[]) => { for (let i = a.length; i-- > 1;) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const plus = (day: string, n: number) => new Date(Date.parse(day) + n * 864e5).toISOString().slice(0, 10);

export const extend = internalMutation({
  args: { ahead: v.optional(v.number()), dry: v.optional(v.boolean()) },
  handler: async (ctx, { ahead = AHEAD, dry }) => {
    // Most hours there's nothing to do, so look at only the last day first.
    const rule = ruleNow(), last = await ctx.db.query("days").withIndex("by_day").order("desc").first();
    // Today where it's latest: if the plan ever ran out, this fills in from the day that's still going.
    const today = new Date(Date.now() - 12 * 36e5).toISOString().slice(0, 10), until = plus(new Date().toISOString().slice(0, 10), ahead);
    const result = { added: [] as string[], loosened: [] as string[], plannedThrough: last?.day ?? null };
    if (last && last.day >= until) return result;

    const days = await ctx.db.query("days").withIndex("by_day").take(5000), used = new Set(days.flatMap(x => x.apps)), unsafe = new Set((await ctx.db.query("unsafe").take(2000)).map(x => x.app));
    // The newest 10,000 games. New ones come in faster than the daily uses them, so there's always enough among them.
    const all = (await ctx.db.query("games").withIndex("by_order").order("desc").take(10000)).filter((g): g is Game => g.n !== undefined && g.n <= TOP);
    const allowed = async (app: string) => !unsafe.has(app) && !await ctx.db.query("skipped").withIndex("by_app", q => q.eq("app", app)).first();
    const pool = shuffle(all.filter(g => !used.has(g.app) && realGame(g.name) && latin(g.name)));
    const resting = new Set(days.filter(x => x.day > plus(until, -REST)).flatMap(x => x.apps));
    const again = shuffle(all.filter(g => used.has(g.app) && !resting.has(g.app)));
    const bad = new Set<string>();
    let looks = 0; // a mutation can only read so many pages

    for (let i = 0; i < AT_ONCE; i++) {
      const before = result.added.at(-1) ?? last?.day, day = before && before >= today ? plus(before, 1) : today;
      if (day > until) break;
      const picks: { g: Game; dev: string }[] = [], loosened = new Set<string>();
      const mix = MIXES[Math.floor(Math.random() * MIXES.length)];
      // About two days in three have a really big game, so the top of the scale stays possible.
      let big = Math.random() < 2 / 3;
      for (const kind of mix) {
        const find = async (from: Game[], slot: Slot) => {
          let spare: { g: Game; dev: string } | null = null, tried = 0;
          for (const g of from) {
            if (bad.has(g.app) || picks.some(x => x.g.app === g.app) || !slot.fits(g)) continue;
            // Under 10 reviews all score alike, so one a day is plenty.
            if (picks.filter(x => main(x.g.genres) === main(g.genres)).length >= 2 || (g.n < 10 && picks.some(x => x.g.n < 10))) continue;
            if (looks >= 200 || tried >= 40) break;
            looks++; tried++;
            const page = await allowed(g.app) ? await playable(ctx, g) : null;
            if (!page) { bad.add(g.app); continue; }
            if (picks.some(x => x.dev === page.dev)) continue;
            // A game with a marketing note is nicer to guess, so look a little further for one.
            if (page.marketing || page.earlier) return { g, dev: page.dev };
            spare ??= { g, dev: page.dev };
            if (tried >= 8) break;
          }
          return spare;
        };
        let found = null;
        for (const from of [pool, again]) {
          for (const slot of slots(kind, big && kind === "hit", rule)) {
            found = await find(from, slot);
            if (found) { if (slot.loose || from === again) loosened.add(`${day} ${kind}`); break; }
          }
          if (found) break;
        }
        if (!found) break;
        if (kind === "hit") big = false;
        picks.push(found);
      }
      if (picks.length < 6) { console.error(`Couldn't fill ${day}: only ${picks.length} games fit.`); break; }
      const apps = shuffle(picks.map(x => x.g.app));
      for (const app of apps) bad.add(app);
      if (!dry) await ctx.db.insert("days", { day, number: (last?.number ?? 0) + i + 1, apps });
      result.added.push(day);
      result.loosened.push(...loosened);
      result.plannedThrough = day;
    }
    if (result.loosened.length) console.warn("Short of games that fit the rules:", result.loosened.join(", "));
    return result;
  },
});
