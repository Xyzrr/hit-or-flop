// Turns Steam's description HTML into what we store: simple tags, images and looping clips, with success claims removed.
// Success claims in a description would give the answer away. Same test as the extension's hide.js.
const CLAIM = new RegExp([
  String.raw`\baward(?:s|ed)?\b`, String.raw`\bnomin(?:ee|ated|ation)`, 'game of the year', String.raw`\bgoty\b`,
  'best[- ]?sell', 'critically[- ]acclaimed', String.raw`\bacclaimed\b`, 'overwhelmingly positive', 'very positive',
  String.raw`\b(?:millions?|thousands?|\d+[,.]\d{3}[\d,.]*\+?|\d{4,}\+?|\d[\d.]*\s*[km]\+?)\s+(?:of )?(?:copies|players|downloads|wishlists|units|sales|fans|reviews)\b`,
  String.raw`\b(?:copies|units) sold\b`, String.raw`\b(?:\d(?:\.\d)?\/10|\d{2,3}\/100|[45](?:\.\d)?\/5)\b`, 'metacritic', 'opencritic'
].join('|'), 'i');
const decode = s => s.replace(/&nbsp;/g, ' ').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

export const text = html => decode((html ?? '').replace(/<br\s*\/?>|<\/(?:p|li|h\d|div)>/gi, '\n').replace(/<[^>]+>/g, ''))
  .split('\n').map(s => s.trim()).filter(s => s && !CLAIM.test(s)).join('\n');

const BLOCK = /^(?:p|div|h[1-6]|ul|ol|li|blockquote|hr|table|tbody|thead|tr|td|th)$/;
const KEEP = /^(?:p|h[1-6]|ul|ol|li|blockquote|hr|table|tbody|thead|tr|td|th|strong|b|em|i|u|s|strike)$/;
const TOKEN = /<!--[\s\S]*?-->|<(script|style|iframe|object|noscript|template|svg)\b[\s\S]*?<\/\1\s*>|<video\b[\s\S]*?<\/video\s*>|<picture\b[\s\S]*?<\/picture\s*>|<(\/?)([a-z][a-z0-9]*)((?:"[^"]*"|'[^']*'|[^>"'])*)>|[^<]+|</gi;
const attr = (tag, name) => decode(tag.match(new RegExp(String.raw`\s${name}\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))`, 'i'))?.slice(1).find(x => x != null) ?? '');
const quote = s => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
// Only Steam's own picture servers.
const url = s => { try { const u = new URL(s); return u.protocol === 'https:' && /(?:^|\.)steamstatic\.com$/.test(u.hostname) ? u.href : ''; } catch { return ''; } };
const size = tag => ['width', 'height'].map(k => /^\d+$/.test(attr(tag, k)) ? ` ${k}="${attr(tag, k)}"` : '').join('');
// A file called "awards_banner.png" says as much as the words would.
const tells = src => CLAIM.test(decodeURIComponent(new URL(src).pathname.split('/').pop().replace(/%(?![0-9a-f]{2})/gi, '')).replace(/[_\-.]+/g, ' '));

// Steam sends a moving picture as <picture>, with the animation in <source> and a still in <img>.
function media(tag) {
  const video = /^<video/i.test(tag), inner = tag.match(/<img\b[^>]*>/i)?.[0] ?? tag;
  const files = (tag.match(/<(?:video|source|img)\b[^>]*>/gi) ?? []).map(t => url(attr(t, 'src') || attr(t, 'srcset').trim().split(/\s/)[0])).filter(Boolean);
  if (!files.length || files.some(tells) || CLAIM.test(attr(inner, 'alt'))) return '';
  const still = video ? url(attr(tag, 'poster')) : files.length > 1 ? files.at(-1) : '';
  const rest = (still ? ` poster="${quote(still)}"` : '') + size(inner);
  return video ? `<video${rest}>${files.map(f => `<source src="${quote(f)}">`).join('')}</video>` : `<img src="${quote(files[0])}"${rest}>`;
}

export function html(source) {
  // A line is what sits between two breaks. If it makes a claim, its words and pictures go; the tags around it stay.
  const out = [], lines = [];
  let line;
  const next = heading => lines.push(line = { words: '', heading });
  next(false);
  for (const [token, , close, name] of (source ?? '').matchAll(TOKEN)) {
    const tag = name?.toLowerCase();
    if (/^<(?:video|picture)\b/i.test(token) || (tag === 'img' && !close)) out.push([media(token), line, 'media']);
    else if (tag === 'br') { out.push(['<br>', line, 'words']); next(line.heading); }
    else if (tag) {
      const block = BLOCK.test(tag);
      if (block && close) next(false);
      const middle = !close && /text-align:\s*center/i.test(attr(token, 'style')) ? ' align="center"' : '';
      if (KEEP.test(tag)) out.push([`<${close}${tag}${middle}>`]);
      else if (block) out.push(['<br>', line, 'words']);
      if (block && !close) next(/^h/.test(tag) && tag !== 'hr');
    } else if (!/^<(?:!--|[a-z])/i.test(token)) {
      const words = token.replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\s+/g, ' ');
      line.words += decode(words);
      out.push([words, line, 'words']);
    }
  }
  // Pictures right under a removed heading, such as "Awards", go with it.
  let under = false;
  for (const l of lines) {
    l.gone = CLAIM.test(l.words);
    if (l.words.trim()) under = l.gone && l.heading;
    l.bare = l.gone || under;
  }
  let result = out.filter(([, l, kind]) => !l || !(kind === 'media' ? l.bare : l.gone)).map(x => x[0]).join('');
  for (let before; before !== result;) {
    before = result;
    result = result.replace(/<(p|h[1-6]|ul|ol|li|blockquote|table|tbody|thead|tr|strong|b|em|i|u|s|strike)(?: align="center")?>(?:\s|&nbsp;|<br>)*<\/\1>/g, '')
      .replace(/(?:<br>\s*){3,}/g, '<br><br>').replace(/^(?:\s|<br>)+|(?:\s|<br>)+$/g, '');
  }
  return result;
}
