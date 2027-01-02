import { internalAction } from "./_generated/server";
import { internal } from "./_generated/api";
import { v } from "convex/values";
import { html, text } from "../clean.mjs";
import { clean, cleanNotes, hintingTrailer, hints, latin, realGame } from "../suits.mjs";
import { band } from "../site/mix.js";

// Reads Steam, one short step at a time. upkeep.ts decides what to do next and saves what comes back.
// None of these addresses need a key. GetItems and Query aren't documented by Steam, so their answers are checked before use.
export class Busy extends Error { constructor(what: string, public wait: number | null) { super(what); } }
const pause = (ms: number) => new Promise(done => setTimeout(done, ms));
export async function read(url: string) {
  let r: Response;
  try { r = await fetch(url, { signal: AbortSignal.timeout(30000) }); } catch (e) { throw new Busy(`No answer from Steam: ${e}`, null); }
  if (!r.ok) {
    const wait = Number(r.headers.get("retry-after"));
    throw new Busy(`Steam answered ${r.status}`, wait > 0 ? wait * 1000 : null);
  }
  try { return await r.json(); } catch { throw new Busy("Steam sent something that isn't JSON", null); }
}
const api = async (path: string, input: object) =>
  (await read(`https://api.steampowered.com/${path}/v1/?input_json=${encodeURIComponent(JSON.stringify(input))}`)).response ?? {};
const context = { language: "english", country_code: "US" };

type Item = {
  id: number; success?: number; name?: string; visible?: boolean; type?: number; is_free?: boolean;
  reviews?: { summary_filtered?: { review_count?: number; percent_positive?: number } };
  release?: { steam_release_date?: number; is_coming_soon?: boolean };
  related_items?: { parent_appid?: number; demo_appid?: number[] }; content_descriptorids?: number[];
  basic_info?: { short_description?: string }; platforms?: { windows?: boolean; mac?: boolean; steamos_linux?: boolean };
};
// Reviews from people who bought the game on Steam, in every language: the number on the store page, and the one we score.
export function countOf(x: Item | undefined) {
  const got = x?.success === 1 ? x.reviews?.summary_filtered : undefined, n = got?.review_count, liked = got?.percent_positive;
  if (!Number.isInteger(n) || n! < 0) return null;
  // Steam gives no rating under 10 reviews.
  return { n: n!, pct: n! >= 10 && Number.isInteger(liked) ? liked! : null };
}
export async function items(apps: string[], checkDemo = false) {
  const got = await api("IStoreBrowseService/GetItems", {
    ids: apps.map(x => ({ appid: Number(x) })), context, data_request: { include_reviews: true, include_platforms: true, ...checkDemo && { include_release: true, include_related_items: true } },
  });
  if (!Array.isArray(got.store_items)) throw new Busy("GetItems came back without games", null);
  return new Map((got.store_items as Item[]).map(x => [String(x.id), x]));
}

// Steam leaves out quiet weeks. They're put back as zeros, up to today.
export const DAY = 864e5;
const WEEK = 7 * DAY, iso = (t: number) => new Date(t).toISOString().slice(0, 10);
export function historyFrom(got: any, now: number) {
  const rows: { date: number; recommendations_up: number; recommendations_down: number }[] = got?.results?.rollups ?? [];
  const by = got?.results?.rollup_type;
  if (!rows.length || (by !== "week" && by !== "month")) return null;
  const first = rows[0].date * 1000, month = (t: number) => new Date(t).getUTCFullYear() * 12 + new Date(t).getUTCMonth();
  const place = (t: number) => by === "month" ? month(t) - month(first) : (t - first) / WEEK;
  const up: number[] = [], down: number[] = [];
  const fill = (to: number) => { while (up.length < to) { up.push(0); down.push(0); } };
  for (const x of rows) {
    const at = place(x.date * 1000);
    if (!Number.isInteger(at) || at < up.length) return null;
    fill(at);
    up.push(x.recommendations_up); down.push(x.recommendations_down);
  }
  fill(Math.floor(place(now)) + 1);
  return { by: by as "week" | "month", from: by === "month" ? iso(first).slice(0, 8) + "01" : iso(first), end: iso(now), up, down };
}
const history = async (app: string) => historyFrom(await read(`https://store.steampowered.com/appreviewhistogram/${app}?l=english`), Date.now());

// A store page, turned into a row for load:games, or the reason it doesn't suit the site.
export function gameFrom(d: any, count: { n: number; pct: number | null }, past: ReturnType<typeof historyFrom>, demoRuns: string[] | null) {
  if (!d || d.type !== "game" || d.release_date?.coming_soon) return "not a released game";
  const movie = d.movies?.[0], shots = (d.screenshots ?? []).slice(0, 8).map((s: any) => [s.path_thumbnail, s.path_full]);
  const systems = (p: any) => ["windows", "mac", "linux"].filter(k => p?.[k]);
  const pitch = text(d.short_description).replace(/\n/g, " "), about = text(d.about_the_game), full = html(d.about_the_game);
  const words = `${d.name}\n${pitch}\n${about}`;
  if ((d.content_descriptors?.ids ?? []).some((x: number) => [1, 3, 4].includes(x)) || !clean(words)
    || !cleanNotes(d.content_descriptors?.notes) || d.ratings?.esrb?.rating === "ao") return "not safe to stream"; // ao: adults only
  if (!realGame(d.name) || !latin(d.name) || !latin(about)) return "not a full game in English";
  if (!movie?.hls_h264 || !movie.thumbnail || shots.length < 5 || !d.header_image) return "no trailer or too few pictures";
  if (pitch.length < 40 || about.length < 300) return "too little text";
  // Steam names a header made for an update or a sale this way.
  if (hintingTrailer(movie.name ?? "") || /alt_assets/.test(d.header_image)) return "a trailer or header from after launch";
  const hint = hints(`${pitch}\n${about}`);
  if (hint) return `a hint: ${hint}`;
  const price = d.is_free ? 0 : d.price_overview?.initial / 100;
  if (!(price >= 0)) return "no price";
  const kinds = (d.categories ?? []).map((x: any) => x.id), demo = demoRuns?.length && d.demos?.[0] ? String(d.demos[0].appid) : null;
  const genres: string[] = (d.genres ?? []).map((x: any) => x.description);
  // The site shows a price of 0 as free only when Steam's genres say so too, and Steam sometimes forgets.
  if (price === 0 && !genres.includes("Free To Play")) genres.push("Free To Play");
  return {
    app: String(d.steam_appid), name: d.name as string, art: d.header_image as string, price,
    solo: kinds.includes(2), coop: kinds.some((x: number) => [9, 38, 39, 48].includes(x)), mac: !!d.platforms?.mac,
    demo: demo ? demoRuns : null,
    page: {
      pitch, about: about.slice(0, 2500), html: full, dev: (d.developers ?? []).join(", "), pub: (d.publishers ?? []).join(", "), out: d.release_date.date as string,
      genres, features: (d.categories ?? []).map((x: any) => x.description) as string[], os: systems(d.platforms), demo, shots,
      video: movie.hls_h264 as string, poster: movie.thumbnail as string, bg: (d.background_raw || null) as string | null, marketing: "", earlier: "",
    },
    answer: { ...count, after: "", langs: [], play: null, week: null, now: null },
    history: past, guesses: [],
  };
}

// Games released between two moments, most played first, without the ones Steam marks as sexual.
const PAGE = 500, PAGES = 6;
async function released(from: number, to: number) {
  const found = new Map<string, Item>();
  for (let i = 0; i < PAGES; i++) {
    const got = await api("IStoreQueryService/Query", {
      query: { start: i * PAGE, count: PAGE, sort: 11, filters: {
        released_only: true, type_filters: { include_games: true }, content_descriptors_excluded: [1, 3, 4],
        release_date_filter: { release_date_type: 1, start_date: Math.floor(from / 1000), end_date: Math.floor(to / 1000) },
      } },
      context, data_request: { include_reviews: true, include_release: true },
    });
    if (!Array.isArray(got.ids)) throw new Busy("Query came back without games", null);
    for (const x of (got.store_items ?? []) as Item[]) found.set(String(x.id), x);
    if (got.ids.length < PAGE) break;
    await pause(1500);
  }
  return [...found.values()].flatMap(x => {
    const at = (x.release?.steam_release_date ?? 0) * 1000, count = countOf(x);
    // The dates are checked again here, in case Steam ever stops honoring the filter.
    return count && x.name && at >= from && at <= to && latin(x.name) && realGame(x.name) && clean(x.name)
      ? [{ app: String(x.id), n: count.n, demo: !!x.related_items?.demo_appid?.length }] : [];
  });
}
const shuffle = <T>(a: T[]) => { for (let i = a.length; i-- > 1;) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

// How many games of each size to look at each day. About a third are passed over for their pages. The daily uses six a day.
// The first week is left out, so launch night has a full first week to show.
export const YOUNGEST = 7;
const RECENT = 90;
const WANT = { recent: { hit: 9, middling: 8, flop: 5 }, older: { hit: 8, middling: 3, flop: 0 } };
export const TOP = 100000; // the most the site's scale can show

export const step = internalAction({
  args: { run: v.number() },
  handler: async (ctx, { run }): Promise<null> => {
    const job = await ctx.runQuery(internal.upkeep.current, { run });
    if (!job) return null; // a newer run took over
    try {
      if (job.phase === "counts") {
        const { rows, next } = await ctx.runQuery(internal.upkeep.batch, { cursor: job.cursor });
        const got = new Map<string, Item>();
        for (let i = 0; i < rows.length; i += 50) {
          if (i) await pause(1500);
          for (const [app, x] of await items(rows.slice(i, i + 50).map(x => x.app))) got.set(app, x);
        }
        const known = rows.flatMap(x => { const c = countOf(got.get(x.app)); return c ? [{ app: x.app, ...c, old: x.n }] : []; });
        const fresh = known.filter(x => x.n !== x.old).map(({ old, ...x }) => x);
        const histories = [];
        for (const app of fresh.length ? await ctx.runQuery(internal.upkeep.outgrown, { rows: fresh }) : []) {
          const past = await history(app);
          if (past) histories.push({ app, ...past });
          await pause(1500);
        }
        await ctx.runMutation(internal.upkeep.saveCounts, { run, next, asked: rows.length, answered: known.length, fresh, histories });
      } else if (job.phase === "pick") {
        const now = Date.now(), queue: string[] = await ctx.runQuery(internal.suggestions.next, {});
        // Older games come from three months at a time, somewhere in the last twelve years.
        const back = now - RECENT * DAY - Math.random() * 12 * 365 * DAY;
        for (const [want, from, to] of [[WANT.recent, now - RECENT * DAY, now - YOUNGEST * DAY], [WANT.older, back - RECENT * DAY, back]] as const) {
          const found = shuffle((await released(from, to)).filter(x => x.n <= TOP));
          const fresh = new Set(await ctx.runQuery(internal.upkeep.unknown, { apps: found.map(x => x.app) }));
          for (const kind of ["hit", "middling", "flop"] as const) {
            const all = found.filter(x => fresh.has(x.app) && band(x.n) === kind), demos = all.filter(x => x.demo);
            // At least half have a demo, when there are enough.
            const first = demos.slice(0, Math.ceil(want[kind] / 2)).map(x => x.app);
            queue.push(...first, ...all.map(x => x.app).filter(x => !first.includes(x)).slice(0, want[kind] - first.length));
          }
          await pause(1500);
        }
        await ctx.runMutation(internal.upkeep.savePicks, { run, queue: [...new Set(queue)] });
      } else {
        // A dozen at a time: each save rewrites Free play's catalog, and that clears the copy Convex keeps for visitors.
        const apps = job.queue.slice(0, 12), got = await items(apps), rows = [], skipped = [];
        for (const app of apps) {
          const count = countOf(got.get(app));
          const d = (await read(`https://store.steampowered.com/api/appdetails?appids=${app}&cc=us&l=english`))?.[app]?.data;
          await pause(1500);
          const past = await history(app);
          await pause(1500);
          const demo = d?.demos?.[0] ? String(d.demos[0].appid) : null, item = demo ? (await items([demo], true)).get(demo) : undefined;
          const runs = item?.success === 1 && item.visible && item.is_free && item.type === 1 &&
            !item.release?.is_coming_soon && item.related_items?.parent_appid === Number(app) ? item.platforms : undefined;
          const systems = runs ? [runs.windows && "windows", runs.mac && "mac", runs.steamos_linux && "linux"].filter(x => typeof x === "string") : null;
          const game = !count ? "no review count" : count.n > 0 && !past ? "no review history" : gameFrom(d, count, past, systems);
          if (typeof game === "string") skipped.push({ app, why: game });
          else if (game.app !== app) skipped.push({ app, why: "the page is for another game" });
          else rows.push(game);
        }
        // If this stops between the two, the games are already here next time and nothing is added twice.
        if (rows.length) await ctx.runMutation(internal.load.games, { rows });
        await ctx.runMutation(internal.upkeep.saveAdded, { run, apps, added: rows.length, skipped });
      }
    } catch (e) {
      await ctx.runMutation(internal.upkeep.failed, { run, why: String(e instanceof Error ? e.message : e).slice(0, 300), steam: e instanceof Busy, wait: e instanceof Busy ? e.wait : null });
    }
    return null;
  },
});
