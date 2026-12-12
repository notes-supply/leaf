/**
 * Each held home's colour on the map (`wired.ts`): one of twelve, picked from its holder's id, so every member sees
 * the same and it never changes. Nothing is stored or chosen. Muted dusk tones, clear of the land's greens, fields,
 * clay, roads and water, and of the marks for your home (gold), a free site (leaf green), a small one (grey) and the
 * picked one (cream). They differ in lightness as well as hue, so no two are alike to a colour-blind eye either: each
 * pair is at least 0.08 apart in OKLab, as seen with full sight and with protanopia, deuteranopia and tritanopia. None
 * is darker than the woods, and each is drawn with a dark shadow (`marks.ts`), so it stands off any land to any eye.
 */
export const HOME_COLOURS = [
  "#8b3c31", // brick
  "#a75f34", // rust
  "#b77f39", // amber
  "#d79e59", // apricot
  "#81b9a5", // sea glass
  "#589ac7", // cornflower
  "#597bb3", // slate
  "#52559a", // indigo
  "#bface4", // lavender
  "#e0c7e6", // lilac
  "#6b4167", // plum
  "#836d7b", // heather
] as const;

/**
 * Which of `HOME_COLOURS` a holder's home is drawn in: their id hashed (FNV-1a, then mixed as MurmurHash3 finishes),
 * so ids that differ in one digit land apart.
 */
export function homeColourOf(player: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < player.length; i++) h = Math.imul(h ^ player.charCodeAt(i), 0x01000193);
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) % HOME_COLOURS.length;
}
