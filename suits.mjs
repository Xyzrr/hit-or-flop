// Whether a game suits the site. daily.mjs, the scheduled intake and the scheduled planner all use these.
const ADULT = /hentai|nsfw|erotic|\bsex(?:y|ual|ually)?\b|nudity|\bnude\b|\blewd|uncensored|adults? only|\b18\+|porn|waifu/i;
const NOT_A_GAME = /prologue|playtest|\bVR\b/i;
// Mostly Latin letters, so the page reads as English.
export const latin = s => s.replace(/[^\p{L}]/gu, '').replace(/\p{Script=Latin}/gu, '').length <= s.length * .05;
export const clean = words => !ADULT.test(words);
export const realGame = name => !NOT_A_GAME.test(name);

// Words that hint at how a game did after it came out. clean.mjs cuts the plain claims. Nobody reads the pages of games
// that come in on their own, so those with any of these are passed over. There are plenty of others.
const HINT = new RegExp([
  String.raw`smash[- ]hit`, 'hit game', 'best game', 'masterpiece', 'beloved', 'phenomen', 'accolade', 'critically', 'anniversary', 'fan[- ]favou?rite',
  String.raw`thank(?:s| you)[^.!\n]{0,40}(?:support|players|playing|community)`, String.raw`\bdlcs?\b`, 'downloadable content', String.raw`\bexpansions?\s+(?:pack|out|available|now)`,
  String.raw`(?:major|free|big|latest|new|content)\s+(?:content\s+)?updates?\b`, String.raw`\bupdate\s+\d`, String.raw`\bpatch\s+\d`, 'patch notes', 'roadmap',
  String.raw`now (?:featuring|available on)`, String.raw`(?:community[- ]made|player[- ]made|user[- ]made)`, String.raw`\d[\d,.]*\s*(?:million|m\+|k\+)`,
].join('|'), 'i');
export const hints = words => words.match(HINT)?.[0] ?? null;
const TRAILER = /accolade|award|review|critic|anniversar|\bsale\b|million|update|\bdlc\b|season|expansion/i;
export const hintingTrailer = name => TRAILER.test(name);

// A Daily needs both an install target and at least one supported platform.
export const hasDailyDemo = (game, page) =>
  !!game.demo?.some(os => ['windows', 'mac', 'linux'].includes(os)) &&
  typeof page.demo === 'string' && /^[1-9]\d*$/.test(page.demo) && page.demo !== (game.app ?? game.id);
