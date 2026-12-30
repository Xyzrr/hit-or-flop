import { characterize } from './posts.mjs';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const iso = ms => new Date(ms).toISOString().slice(0, 10);
const load = file => JSON.parse(readFileSync(file, 'utf8'));
const clean = value => value.replace(/\s+/g, ' ').trim();
const store = app => 'https://store.steampowered.com/app/' + app + '/';
const coverage = /\b(?:covered by|coverage|praised|highlighted by|wrote about|news site|gaming site|outlet|picked up by|reviewers?|roundup|streamers? played)\b/i;
const spoilers = /\b(?:reviews?|ratings?|sales|sold|revenue|copies|wishlists?|backers?|funded|raised|awards?|won|nominated|viral|followers?|subscribers?|views?|downloads?|popular|success(?:ful)?|bestseller|concurrent|ranked|trending|million|thousand|percent)\b|[%$€£]/i;

export function steamIndex(raw) {
  const file = join(raw, 'index.jsonl');
  const entries = existsSync(file) ? readFileSync(file, 'utf8').split('\n').filter(Boolean).map(line => JSON.parse(line)) : [];
  const demos = join(raw, 'demos.json');
  return { entries, byId: new Map(entries.map(row => [row.app, row])), demos: existsSync(demos) ? load(demos) : {} };
}

// Only an earlier, separately identified game may contribute a review count.
// Require a matching studio ID, or an exact studio name when an ID is missing.
function trackRecord(index, current, cutoff, role, studios) {
  if (!studios?.length) return null;
  const prior = index.entries.filter(row => row.app !== current.app && row.name && row.name !== current.name &&
    row.out * 1000 < cutoff && row.out > 0 && Number.isSafeInteger(row.n) && row.n >= 0 &&
    !/\b(demo|prologue|playtest|beta|soundtrack|dedicated server)\b/i.test(row.name) &&
    row[role]?.some(([name, id]) => name && studios.some(([studio, studioId]) =>
      id && studioId ? id === studioId : name === studio)));
  const game = prior.sort((a, b) => b.n - a.n)[0];
  if (!game) return null;
  const n = game.n < 100 ? game.n : Number(game.n.toPrecision(2));
  const reviews = (n === game.n ? '' : 'about ') + n.toLocaleString('en-US') + (n === 1 ? ' review' : ' reviews');
  const who = role === 'dev' ? 'developer' : 'publisher';
  const text = prior.length > 1
    ? 'The ' + who + '’s ' + prior.length + ' earlier Steam games include ' + clean(game.name) + ' (' + reviews + ').'
    : 'The ' + who + '’s earlier game ' + clean(game.name) + ' has ' + reviews + ' on Steam.';
  return { id: role, text,
    source: store(game.app), evidence: 'Earlier title in the Steam index, ' + game.n + ' reviews at collection.' };
}

async function announcements(raw, app) {
  const file = join(raw, 'news', app + '.json');
  if (existsSync(file)) return load(file);
  const query = new URLSearchParams({ appid: app, count: '200', maxlength: '1500', feeds: 'steam_community_announcements' });
  const response = await fetch('https://api.steampowered.com/ISteamNews/GetNewsForApp/v2/?' + query, { signal: AbortSignal.timeout(20000) });
  if (!response.ok) throw Error('Steam news HTTP ' + response.status);
  return (await response.json()).appnews.newsitems.map(item =>
    ({ t: item.date, title: item.title, text: item.contents, gid: item.gid }));
}

export async function dossier({ game, page, previous }, raw, index) {
  const app = game.app;
  if (!/^[1-9]\d*$/.test(app) || (page.app && page.app !== app)) throw Error('Invalid Steam app ID');
  const current = index.byId.get(app);
  const release = Date.parse(page.out + ' UTC');
  if (!Number.isFinite(release)) throw Error('Unknown release date');
  const cutoff = iso(Math.min(release, current?.first ? current.first * 1000 : release));
  const sources = [];
  const demo = index.demos[page.demo];
  if (demo && iso(demo * 1000) < cutoff) sources.push({ id: 'demo', date: iso(demo * 1000),
    text: 'Steam demo released', url: store(page.demo) });
  const news = await announcements(raw, app);
  const pre = news.filter(p => p.t * 1000 < Date.parse(cutoff)).sort((a,b) => a.t - b.t);
  const titles = pre.map((post, id) => ({
    id, date: iso(post.t * 1000), title: spoilers.test(post.title) ? null : clean(post.title || ''),
  }));
  const leads = new Set();
  const signals = /\b(?:PAX|gamescom|GDC|Tokyo Game Show|Future Games Show|Day of the Devs|Nintendo Direct|Indie World|Next\s?Fest|showcase|festival|Kickstarter|Indiegogo|play[ -]?test|beta|demo|press release|trailer|booth)\b/gi;
  const ranked = pre.map(post => {
    const hits = (post.title + ' ' + post.text).match(signals) ?? [];
    for (const hit of hits) leads.add(hit.toLowerCase());
    return { post, score: new Set(hits).size };
  }).sort((a,b) => b.score - a.score);
  for (const { post } of ranked) {
    if (sources.length >= 16) break;
    const text = clean(post.title + '. ' + post.text).split(/(?<=[.!?]) /).filter(s => !spoilers.test(s)).join(' ').slice(0, 450);
    if (!text) continue;
    sources.push({ id: 'post' + sources.length, announcement: pre.indexOf(post), date: iso(post.t * 1000), text,
      url: 'https://store.steampowered.com/news/app/' + app + (post.gid ? '/view/' + post.gid : '') });
  }
  // A staffing disclosure may sit well past the first paragraph of a devlog.
  // Append focused excerpts without renumbering existing campaign sources.
  const production = /\b(?:solo dev\w*|one[- ](?:man|person) team|team of|person team|years? (?:of|in) development|development budget|studio of|core team|months? of work)\b/i;
  for (const post of pre) {
    if (sources.filter(s => s.id.startsWith('devlog')).length >= 6) break;
    const body = clean(post.title + '. ' + post.text);
    const at = body.search(production);
    if (at < 0) continue;
    const text = body.slice(Math.max(0, at - 140), at + 260).split(/(?<=[.!?]) /).filter(s => !spoilers.test(s.replace(amount, ''))).join(' ');
    if (!production.test(text) || sources.some(s => s.text.includes(text))) continue;
    sources.push({ id: 'devlog' + sources.length, announcement: pre.indexOf(post), date: iso(post.t * 1000), text,
      url: 'https://store.steampowered.com/news/app/' + app + (post.gid ? '/view/' + post.gid : '') });
  }
  const baseline = [];
  const studios = current?.dev ?? [];
  const outside = current?.pub?.filter(([name,id]) => !studios.some(([n,i]) => n === name || (id && i === id)));
  const dev = trackRecord(index, current, Date.parse(cutoff), 'dev', studios);
  const pub = trackRecord(index, current, Date.parse(cutoff), 'pub', outside);
  if (dev) baseline.push(dev);
  if (pub && pub.source !== dev?.source) baseline.push(pub);
  if (sources[0]?.id === 'demo') {
    const days = (Date.parse(cutoff) - Date.parse(sources[0].date)) / 86400000;
    baseline.push({ id: 'timing', text: 'A Steam demo came out ' + days + (days === 1 ? ' day' : ' days') + ' before launch.',
      source: sources[0].url, evidence: 'Demo release on ' + sources[0].date });
  }
  const firstPost = pre.length ? iso(pre[0].t * 1000) : null;
  if (pre.length) {
    const count = (news.length >= 200 ? 'at least ' : '') + pre.length;
    baseline.push({ id: 'posts', text: 'The team posted ' + count + ' Steam announcement' + (pre.length === 1 ? '' : 's') + ' before launch.',
      source: 'https://store.steampowered.com/news/app/' + app, evidence: 'Earliest recorded post on ' + firstPost });
  }
  const input = { app, name: game.name, developer: page.dev, publisher: page.pub, cutoff, sources, announcements: titles,
    baseline, leads: [...leads], firstPost, recordedPosts: pre.length, possiblyTruncated: news.length >= 200,
    earlyAccess: Boolean(current?.isEA || current?.ea || page.genres?.includes('Early Access')),
    listedRelease: iso(release), previous: previous?.accepted.filter(c => c.external).map(c => ({ text: c.text, url: c.source })) };
  const earlierCoverage = previous?.accepted.filter(c => c.external && coverage.test(c.text)) ?? [];
  return { input, earlierCoverage };
}

const kinds = ['team', 'studio', 'duration', 'budget'];
const amount = /(?:[$€£¥]|\b(?:USD|EUR|GBP|JPY|CAD|AUD)\s*)\s*\d[\d,.]*\s*(?:million|thousand|[km]\b)?|\d[\d,.]*\s*(?:million |thousand )?(?:dollars|euros|pounds|yen|USD|EUR|GBP|JPY|CAD|AUD)\b/i;
const budget = /\b(?:development|production) budget\b|\bbudget (?:for|to) (?:the )?(?:development|develop)\b/i;
const staff = /\b(?:solo|alone|one[- ](?:man|woman|person)|by (?:my|him|her|them)self|husband and wife|duo|team|people|developers|employees|staff|members|person)\b/i;
const duration = /\b(?:years?|months?|weeks?)\b/i;

function developmentError(kind, text, evidence, date) {
  // A dated quote can support a year even when the excerpt omits it.
  const numbers = s => s.match(/\d+(?:[.,]\d+)*|\b(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|dozen|hundred|million|thousand)\b/gi) ?? [];
  const quoted = numbers(evidence.toLowerCase() + ' ' + date.slice(0, 4));
  if (numbers(text.toLowerCase()).some(n => !quoted.includes(n))) return 'Unquoted figure';
  if (/\b(?:estimate[ds]?|reportedly|speculat\w*|likely|presumably|apparently)\b/i.test(text)) return 'Unconfirmed development detail';
  if (kind === 'budget') {
    const value = text.match(amount)?.[0].trim();
    if (!value || value !== evidence.match(amount)?.[0].trim() || !budget.test(text) || !budget.test(evidence) ||
        /crowdfund|raised|kickstarter|funding goal|grant|pledge|sales|revenue|estimat/i.test(evidence)) return 'Missing disclosed development budget';
  } else if (amount.test(text) || /\bbudget\b/i.test(text)) return 'Wrong development category';
  if (kind === 'duration' && (!duration.test(evidence) || !text.toLowerCase().includes(duration.exec(evidence)[0].toLowerCase()) ||
      !/develop|work(?:ing|ed) on|mak(?:ing|e)|building|hard effort|bringing .* to life/i.test(evidence))) return 'Unclear development time';
  if (kind === 'team' || kind === 'studio') {
    if (!staff.test(text) || !staff.test(evidence)) return 'Unclear staff size';
    if (kind === 'studio' && !/\bstudio\b/i.test(text)) return 'Unclear studio scope';
    if (kind === 'team' && /\b(?:employees|headcount|staff size)\b/i.test(evidence)) return 'Studio headcount is not project staffing';
    if (kind === 'team' && /\b(?:solo devs|solo developers)\b/i.test(evidence)) return 'Ambiguous solo credit';
    const solo = /\b(?:solo|alone|one[- ](?:man|woman|person)|by (?:my|him|her|them)self|single[- ]handedly)\b/i;
    if (solo.test(text) && (!solo.test(evidence) || /solo founder/i.test(evidence))) return 'Unconfirmed solo work';
  }
}

export function assess({ input, earlierCoverage = [] }, { claims, urls, baselineIds = [], postTopics }, previous) {
  const effort = [], development = [], reception = [], rejected = [];
  if (previous) {
    const prior = assess({ input }, { ...previous.research, urls: new Set(previous.research.urls) });
    effort.push(...prior.accepted.filter(c => !c.id));
    reception.push(...previous.reception);
    baselineIds = previous.research.baselineIds;
  }
  for (const claim of claims.slice(0, 8)) {
    const { source, date, evidence } = claim;
    const text = clean(claim.text);
    const post = input.sources.find(s => s.id === source || s.url === source && s.date === date);
    const dev = kinds.includes(claim.kind);
    const internal = (!dev && claim.kind !== 'effort') || coverage.test(text);
    const wording = claim.kind === 'budget' ? text.replace(amount, '') : text;
    let why;
    if (!text || text.length > 155 || (!internal && (spoilers.test(wording) || (!dev && /\d/.test(text)))) || /https?:|[<>]/i.test(text)) why = 'Outcome or unsuitable wording';
    else if (!/^\d{4}-\d\d-\d\d$/.test(date) || !Number.isFinite(Date.parse(date)) || iso(Date.parse(date)) !== date || date >= input.cutoff) why = 'Outside pre-launch window';
    else if (!clean(evidence)) why = 'Missing evidence';
    else if (post && (date !== post.date || !post.text.toLowerCase().includes(clean(evidence).toLowerCase()))) why = 'Steam evidence mismatch';
    else if (!post && (!urls.has(source) || !URL.canParse(source) || new URL(source).protocol !== 'https:')) why = 'Source absent from search';
    else if (dev && !internal) why = developmentError(claim.kind, text, evidence, date);
    if (why) rejected.push({ ...claim, why });
    else {
      const item = { text, date, evidence, source: post?.url ?? source, external: !post };
      if (internal) reception.push(item);
      else if (dev) development.push({ ...item, kind: claim.kind });
      else if (!previous) effort.push(item);
    }
  }
  for (const c of earlierCoverage) {
    if (!reception.some(item => item.source === c.source)) reception.push({ ...c, unverified: true });
  }
  const facts = new Map(input.baseline?.map(f => [f.id, f]));
  const summary = characterize(input, postTopics);
  if (summary?.text && facts.has('posts')) {
    facts.set('posts', { ...facts.get('posts'), text: summary.text });
  }
  const choices = [...new Set([...baselineIds, ...facts.keys()])].map(id => facts.get(id)).filter(Boolean);
  const accepted = [];
  // Prefer a game-specific action over a more general studio event.
  const title = input.name?.toLowerCase();
  if (title) effort.sort((a,b) => Number(b.text.toLowerCase().includes(title)) - Number(a.text.toLowerCase().includes(title)));
  const pick = kind => development.find(c => c.kind === kind);
  const staffing = pick('team') ?? pick('studio');
  const time = pick('duration');
  const shared = staffing?.kind === 'team' && time && staffing.source === time.source && staffing.evidence === time.evidence;
  const soloTime = shared && time.evidence.match(/\bsolo developed in (\d+ (?:months?|years?|weeks?))\b/i);
  const people = soloTime ? { ...staffing, text: 'The developer built the game solo in ' + soloTime[1] + '.' } : staffing;
  const details = [people, pick('budget'), !soloTime && time].filter(Boolean);
  for (let item of [details[0], effort[0], choices[0], ...details.slice(1), effort[1], ...choices.slice(1)]) {
    if (!item || accepted.length >= 3) continue;
    if (item.id === 'posts' && summary?.text && [...accepted, item].map(c => c.text).join(' ').length > 280) {
      item = input.baseline.find(c => c.id === 'posts');
    }
    if (item.id === 'posts' && staffing && /solo developer\b/i.test(staffing.text)) {
      item = { ...item, text: item.text.replace('The team posted', 'The developer posted') };
    }
    if (!item.kind && accepted.some(c => c.kind === 'duration') && /years? (?:of|in)|year hard effort/i.test(item.text)) continue;
    if (item.id === 'timing' && accepted.some(c => /demo/i.test(c.text))) continue;
    if (item.id === 'posts' && input.recordedPosts === 1 && accepted.some(c => /Steam|posted/i.test(c.text))) continue;
    if ([...accepted, item].map(c => c.text).join(' ').length <= 280) accepted.push(item);
  }
  accepted.sort((a,b) => Number(Boolean(a.id)) - Number(Boolean(b.id)));
  return { announcements: summary?.audit, marketing: accepted.map(c => c.text).join(' '), accepted, development, reception, rejected };
}
