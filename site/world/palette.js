// Art direction for fictional crowds. Steam supplies the group sizes only.
// Relative paint weights, in SKIN and HAIR order respectively.
function palette(skin, hair) {
  const ramp = weights => weights.flatMap((n, i) => Array(n).fill(i));
  return { skin: ramp(skin), hair: ramp(hair) };
}
const mixed = palette([6, 4, 3, 5], [7, 5, 3, 3]);
const palettes = new Map();
function assign(languages, skin, hair) {
  const colors = palette(skin, hair);
  for (const name of languages) palettes.set(name, colors);
}
assign(['Japanese'], [10, 2, 1, 7], [14, 3, 1, 2]);
assign(['Simplified Chinese', 'Traditional Chinese'], [8, 3, 1, 8], [15, 2, 1, 2]);
assign(['Korean'], [11, 2, 1, 6], [13, 4, 1, 2]);
assign(['Thai', 'Vietnamese', 'Indonesian'], [4, 6, 2, 8], [14, 3, 1, 2]);
assign(['German', 'Dutch', 'Swedish', 'Danish', 'Norwegian', 'Finnish'], [11, 2, 1, 4], [4, 6, 6, 2]);
assign(['Polish', 'Russian', 'Ukrainian', 'Czech', 'Hungarian', 'Romanian', 'Bulgarian'], [10, 2, 1, 5], [5, 7, 4, 2]);
assign(['French', 'Spanish', 'Italian', 'Portuguese', 'Greek'], [8, 3, 2, 6], [8, 6, 3, 2]);
assign(['Brazilian Portuguese', 'Latin American Spanish'], [5, 6, 3, 6], [10, 6, 2, 2]);
assign(['Arabic', 'Turkish'], [5, 5, 3, 7], [11, 5, 1, 3]);

// One stable seed per guest. Separate bits select skin, hair and hat.
// Both Canvas and WebGL decode the same five-bit sprite index.
export function guestLook(id, language) {
  const { skin, hair } = palettes.get(language) ?? mixed;
  let seed = Math.imul(id + 1, 0x9e3779b1);
  seed = Math.imul(seed ^ (seed >>> 16), 0x85ebca6b);
  seed ^= seed >>> 13;
  const tone = skin[(seed & 4095) % skin.length];
  const tint = hair[((seed >>> 12) & 4095) % hair.length];
  return tone | (tint << 2) | ((seed >>> 24) < 51 ? 16 : 0);
}
