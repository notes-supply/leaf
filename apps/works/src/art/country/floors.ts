/**
 * Each ground's own floor at a pixel of the country, as a packed colour (`looks.ts`): grass and the
 * open country's covers, the floor of a wood, marsh, bare rock, shallows, stone, clay, sand, a road's
 * trodden earth and a town's square. Ported from Outworks' ground shader (`ground.glsl.ts` at
 * `eff89a0`), which took them from the Works: the yard's grass and tufts, and the forest's floor,
 * which a wood's floor is to the pixel where nothing lights or shades it (`country.test.ts`), so a yard's
 * wild ground and the country's woods are one ground. `shade` is how lit the ground is, in steps of
 * its ramp (`Pixels.light`, `Pixels.bank`); every edge has already wandered (`jy` is where the pixel's has).
 */

import { hash, vnoise } from "@sequoia-leaf/kit/util.ts";

import { tuft } from "../ground.ts";
import { at, P, WOOD, woodOf } from "./looks.ts";

/** A small step of noise for a pixel, so that a shade's edge is ragged by the pixel. */
export const dither = (x: number, y: number): number => (hash(x, y, 90) - 0.5) * 0.36;

/**
 * Where a ground drawn between tile middles changes (heath, high ground, the tops), what is added to
 * it before it is held to a half: a slow wander, so the change runs in curves, and a ragged pixel.
 */
export const edge = (x: number, y: number): number => (vnoise(x / 40, y / 40, 63) - 0.5) * 0.5 + dither(x, y);

/**
 * Open ground: meadow in drifts, with tufts; `tone` is how many steps lighter or darker it is for its
 * wetness and cover, and `heath` how far it is heath, where it is browner and heather flowers in drifts,
 * both drawn between tile middles (`Shapes`), so neither changes at a tile's edge.
 */
export function grass(x: number, y: number, tone: number, heath: number, shade: number): number {
  if (heath > 0.02 && heath + edge(x, y) > 0.5) {
    if (vnoise(x / 23, y / 11, 8) > 0.66 && hash(x >> 1, y, 9) > 0.8) return at(P.sky, hash(x, y, 10) > 0.6 ? 3 : 2);
    if (hash(x, y >> 1, 11) > 0.96) return at(P.earth, 1);
  }
  const n = vnoise(x / 34, y / 13, 3);
  const idx = (n > 0.7 ? 3 : n < 0.27 ? 1 : 2) + tone - heath * 0.8;
  return at(P.green, idx + shade + tuft(x, y) + dither(x, y) * 0.6);
}

/**
 * A hillside: turf where the ground is gentle, rock where it is steep or high (`rocky` above a half),
 * a narrow band of scree between, each in large calm areas of few tones. `tone` is the turf's, as
 * for grass.
 */
export function hill(x: number, y: number, rocky: number, tone: number, shade: number): number {
  if (rocky > 0.5) {
    if (hash(x >> 1, y >> 1, 17) > 0.988) return at(P.stone, 3);
    return at(P.stone, 1.3 + shade * 0.8 + edge(x, y));
  }
  if (rocky > 0.485) return hash(x, y, 18) > 0.5 ? at(P.stone, hash(x >> 1, y, 19) > 0.5 ? 2 : 1) : at(P.green, 1);
  const n = vnoise(x / 60, y / 36, 3);
  return at(P.green, 1.7 + (n - 0.5) * 0.9 + tone * 0.5 + shade + tuft(x, y) * 0.8 + dither(x, y) * 0.5);
}

/** The pale tops of the highest ground: stone into paper, in broad calm sheets. */
export function tops(x: number, y: number, shade: number): number {
  return at(P.high, 1.4 + vnoise(x / 34, y / 24, 5) * 1.1 + shade + dither(x, y) * 0.6);
}

/**
 * The floor of a wood: the forest's floor as the yard has it where it is not cleared (`floorOf` in
 * `art/ground.ts`), dark with a little green coming through; needles in drifts under pine, moss in
 * the wet woods, leaf litter and a darker floor in the old woods; lit and shaded with the ground. Its
 * fringe is a step lighter than its depths, which are the forest's own floor; `deep` is how deep in
 * the wood the pixel lies, drawn between tile middles, so the fringe has no edge of its own.
 */
export function woods(x: number, y: number, kind: number, deep: number, shade: number): number {
  const wood = woodOf(kind);
  const n = vnoise(x / 22, y / 16, 7);
  if ((wood === WOOD.pine || wood === WOOD.old) && littered(x, y, wood)) return at(P.earth, 0);
  let idx = hash(x, y, 8) > 0.975 ? 4 : n > 0.62 ? 3 : n < 0.3 ? 1 : 2;
  if (wood === WOOD.wet && n > 0.52) idx = Math.max(idx, 3);
  if (wood === WOOD.old && idx === 3 && n < 0.7) idx = 2;
  idx += fringe(x, y, idx, deep);
  return at(P.woods, shade === 0 ? idx : idx + shade + dither(x, y));
}

/** A step lighter at a wood's fringe, out from where it is deep (`deep` below a half, raggedly), but not a fleck already lightest. */
const fringe = (x: number, y: number, idx: number, deep: number): number =>
  deep < 1 && idx < 4 && deep + dither(x, y) * 1.4 < 0.5 ? 1 : 0;

/** Whether a pixel of a pine wood is under its needles, or of an old wood under its leaf litter: in drifts, not sprinkled. */
function littered(x: number, y: number, wood: number): boolean {
  const litter = vnoise(x / 9, y / 6, 28);
  const g2 = hash(x >> 1, y >> 1, 41);
  return wood === WOOD.pine ? litter > 0.7 && g2 > 0.8 : litter < 0.25 && g2 > 0.7;
}

/**
 * Marsh: dark wet grass in tussocks, with a few large pools of open water; none within about two
 * tiles of the river or lake beside it (`nearWater`, drawn between tile middles), so the bank's line
 * holds.
 */
export function marsh(x: number, y: number, nearWater: number, shade: number): number {
  const pool = vnoise(x / 30, y / 20, 11) * 0.8 + vnoise(x / 6, y / 6, 12) * 0.2 - nearWater * 0.5;
  if (pool > 0.72) return at(P.water, pool > 0.75 ? 1 : 2);
  if (pool > 0.7) return at(P.earth, 0);
  if (hash(x, y >> 1, 13) > 0.92) return at(P.green, 2);
  return at(P.green, 0.7 + vnoise(x / 9, y / 6, 14) * 1.0 + shade + dither(x, y));
}

/** Bare rock: one grey lit and shaded by its slope, a broad sheet a little lighter here and there, the odd pale stone and tuft of grass in a hollow. */
export function bare(x: number, y: number, shade: number): number {
  const sheet = vnoise(x / 70, y / 48, 15);
  if (hash(x >> 1, y >> 1, 17) > 0.99) return at(P.stone, 3);
  if (sheet < 0.25 && hash(x >> 1, y >> 1, 18) > 0.975) return at(P.green, 1);
  return at(P.stone, 1.25 + (sheet - 0.5) * 0.6 + shade + edge(x, y));
}

/** Shallows: pale water, a stone showing here and there, and ripples over it. */
export function shallows(x: number, y: number): number {
  const st = vnoise(x / 5, y / 4, 25);
  if (st > 0.88 && hash(x >> 1, y >> 1, 24) > 0.45) return at(P.stone, st > 0.9 ? 2 : 1);
  if (((y % 6) + 6) % 6 === 1 && hash(x >> 2, y, 26) > 0.85) return at(P.water, 3);
  return at(P.water, 2);
}

/** Stone ground: grey, flecked, its rim earth. */
export function stone(x: number, y: number, rim: boolean, shade: number): number {
  if (rim) return at(P.earth, 0);
  if (hash(x >> 1, y >> 1, 44) > 0.8) return at(P.stone, 1);
  return hash(x, y, 34) > 0.95 ? at(P.stone, 2) : at(P.stone, 0.3 + shade);
}

/** A clay bank: dark earth laid down in bands, wet and dull; the red of the clay shows in drifts, and brighter only in a seam now and then. */
export function clay(x: number, y: number, jy: number, rim: boolean): number {
  if (rim) return at(P.earth, 0);
  const drift = vnoise(x / 14, y / 9, 46);
  if (((Math.floor(jy + vnoise(x / 9, y / 30, 47) * 6) % 5) + 5) % 5 === 0)
    return drift > 0.7 && hash(x >> 1, y, 43) > 0.6 ? at(P.clay, 1) : at(P.earth, 0);
  return drift > 0.66 ? at(P.clay, 0) : drift > 0.45 ? at(P.bark, 2) : at(P.earth, 1);
}

/** Sand: pale, the sea's lines on it, and dune grass where the beach meets the land (`dune`). */
export function sand(x: number, y: number, rim: boolean, dune: boolean, shade: number): number {
  if (rim) return at(P.earth, 2);
  if (dune && hash(x >> 1, y, 49) > 0.86) return at(P.green, hash(x, y, 50) > 0.5 ? 2 : 1);
  // The sea's lines on it, where the beach lies wet; a pale fleck here and there.
  const line = (y + vnoise(x / 16, y / 6, 48) * 5) / 7;
  if (line - Math.floor(line) < 0.1 && vnoise(x / 40, y / 24, 45) > 0.45) return at(P.paper, 1);
  if (hash(x >> 1, y >> 1, 47) > 0.95) return at(P.paper, 1);
  return hash(x, y, 37) > 0.995 ? P.cream : at(P.paper, 0.4 + shade * 0.6);
}

/**
 * A road's or a lane's trodden earth: one calm colour, a slightly darker verge along its edge
 * (`verge`, within a few pixels of it, the very edge `rim`), and a stone in it here and there, so a
 * road reads as a line to follow from far out.
 */
export function road(x: number, y: number, rim: boolean, verge: boolean, shade: number): number {
  if (rim) return at(P.earth, 0);
  if (verge && hash(x, y, 46) > 0.6) return at(P.earth, 0);
  if (hash(x, y, 36) > 0.996) return at(P.stone, 2);
  return at(P.earth, 1 + shade * 0.4);
}

/** A town's square: grey setts in rows, each row set along by its own amount, a few lit along their tops or worn brown, with dark joints between. */
export function setts(x: number, y: number): number {
  const row = Math.floor(y / 5);
  const inRow = y - row * 5;
  if (inRow === 4) return at(P.stone, 0);
  const along = x + Math.floor(hash(row, 1, 91) * 7);
  const k = Math.floor(along / 7);
  if (along - k * 7 === 6) return at(P.stone, 0);
  const v = hash(k, row, 92);
  if (v > 0.93) return at(P.earth, 1);
  if (inRow === 0 && v > 0.55) return at(P.stone, 2);
  return at(P.stone, 1);
}
