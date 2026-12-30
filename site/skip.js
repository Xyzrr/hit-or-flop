// Pictures and clips that give the answer away, such as review scores or a banner about a big following.
// Each is the long code in its file's address, so this list doesn't say which game it's about.
export const Skip = (() => {
  const FILES = new Set([
    'dfdfde3cd9b3d9fa4f169817503477e3', // review scores
    '3a78cfb457a085643bbbb407c807454c', // contest banner
  ]);
  // Takes an address, or a whole description.
  return { has: url => (url?.match(/[0-9a-f]{32,}/g) ?? []).some(code => FILES.has(code)) };
})();
