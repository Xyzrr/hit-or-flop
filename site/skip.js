// What not to show from a game's page because it gives the answer away, such as review scores or a big following.
// Pictures and clips are listed by the long code in their file's address, and passages by a hash of their text,
// so this list doesn't say which game it's about.
export const Skip = (() => {
  const FILES = new Set([
    'dfdfde3cd9b3d9fa4f169817503477e3', // review scores
    '3a78cfb457a085643bbbb407c807454c', // contest banner
    '8b25e0185714c64cba0607714294d292', // sale banner
    '03389b2ee6e5003be44ea8edcf07e64b', // news of an update after launch
  ]);
  // One paragraph, heading or list each.
  const PASSAGES = new Set([
    '49f508151cfd7199', // a count of what players have made
    'e9620007ec829b27', // expansions released later: the heading
    '4f73fdb7c88941eb', // and the list under it
  ]);
  // Spaces and capitals don't count. A match needs the whole passage, so if a store page is reworded, list it again.
  const hash = text => {
    let a = 0xdeadbeef,
      b = 0x41c6ce57;
    for (const c of text.toLowerCase().replace(/\s+/g, '')) {
      a = Math.imul(a ^ c.codePointAt(0), 2654435761);
      b = Math.imul(b ^ c.codePointAt(0), 1597334677);
    }
    return [a, b].map(x => (x >>> 0).toString(16).padStart(8, '0')).join('');
  };
  return {
    // Takes an address, or a whole description.
    has: url => (url?.match(/[0-9a-f]{32,}/g) ?? []).some(code => FILES.has(code)),
    hash,
    passage: text => PASSAGES.has(hash(text)),
  };
})();
