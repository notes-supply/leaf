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
import { at, COVER, coverOf, M, P, wetOf, WOOD, woodOf } from "./looks.ts";

/** A small step of noise for a pixel, so that a shade's edge is ragged by the pixel. */
export const dither = (x: number, y: number): number => (hash(x, y, 90) - 0.5) * 0.36;

/** Open ground: meadow in drifts, heath with its heather, high ground with stone showing, the pale tops; wetter is greener. */
export function grass(x: number, y: number, kind: number, shade: number): number {
  const wet = wetOf(kind);
  const n = vnoise(x / 34, y / 13, 3);
  const idx = (n > 0.7 ? 3 : n < 0.27 ? 1 : 2) + (wet >= 2 ? -0.4 : wet === 0 ? 0.35 : 0);
  const cover = coverOf(kind);
  const own = cover === COVER.meadow ? null : covered(x, y, cover, shade);
  if (own !== null) return own;
  const darker = cover === COVER.high ? 1 : cover === COVER.heath ? 0.8 : 0;
  return at(P.green, idx - darker + shade + tuft(x, y) + dither(x, y) * 0.6);
}

/** What the open country's higher covers show at a pixel in place of grass: the pale tops, stone on high ground, heather and earth on heath; null where grass shows. */
function covered(x: number, y: number, cover: number, shade: number): number | null {
  if (cover === COVER.tops) return at(P.high, 1.6 + vnoise(x / 9, y / 7, 5) * 1.6 + shade + dither(x, y));
  if (cover === COVER.high)
    return vnoise(x / 11, y / 8, 6) > 0.6 || hash(x >> 1, y >> 1, 7) > 0.97
      ? at(P.stone, 1.25 + shade + dither(x, y))
      : null;
  // Heath: darker, browner grass; heather in drifts, its flowers a dusky purple.
  if (vnoise(x / 23, y / 11, 8) > 0.66 && hash(x >> 1, y, 9) > 0.8) return at(P.sky, hash(x, y, 10) > 0.6 ? 3 : 2);
  return hash(x, y >> 1, 11) > 0.94 ? at(P.earth, 1) : null;
}

/**
 * The floor of a wood: the forest's floor as the yard has it where it is not cleared (`floorOf` in
 * `art/ground.ts`), dark with a little green coming through; needles in drifts under pine, moss in
 * the wet woods, leaf litter and a darker floor in the old woods; lit and shaded with the ground.
 */
export function woods(x: number, y: number, kind: number, shade: number): number {
  const wood = woodOf(kind);
  const n = vnoise(x / 22, y / 16, 7);
  if ((wood === WOOD.pine || wood === WOOD.old) && littered(x, y, wood)) return at(P.earth, 0);
  let idx = hash(x, y, 8) > 0.975 ? 4 : n > 0.62 ? 3 : n < 0.3 ? 1 : 2;
  if (wood === WOOD.wet && n > 0.52) idx = Math.max(idx, 3);
  if (wood === WOOD.old && idx === 3 && n < 0.7) idx = 2;
  // The fringe of a wood is lighter than its depths, which are the forest's own floor.
  if ((kind & M.deep) === 0 && idx < 4) idx += 1;
  return at(P.woods, shade === 0 ? idx : idx + shade + dither(x, y));
}

/** Whether a pixel of a pine wood is under its needles, or of an old wood under its leaf litter: in drifts, not sprinkled. */
function littered(x: number, y: number, wood: number): boolean {
  const litter = vnoise(x / 9, y / 6, 28);
  const g2 = hash(x >> 1, y >> 1, 41);
  return wood === WOOD.pine ? litter > 0.7 && g2 > 0.8 : litter < 0.25 && g2 > 0.7;
}

/** Marsh: dark wet grass in tussocks, with a pool of open water here and there. */
export function marsh(x: number, y: number, shade: number): number {
  const pool = vnoise(x / 11, y / 7, 11) * 0.85 + vnoise(x / 3, y / 3, 12) * 0.15;
  if (pool > 0.8) return at(P.water, pool > 0.84 ? 1 : 2);
  if (pool > 0.77) return at(P.earth, 0);
  if (hash(x, y >> 1, 13) > 0.9) return at(P.green, 2);
  return at(P.green, 0.6 + vnoise(x / 7, y / 5, 14) * 1.2 + shade + dither(x, y));
}

/** Bare rock: slabs of stone in broad lit and shaded sheets, each slab's lower edge dark, scree in drifts; pale on the tops; tufts of grass in its hollows. */
export function bare(x: number, y: number, kind: number, shade: number): number {
  const sheet = vnoise(x / 26, y / 15, 15);
  let base = 1.3 + (sheet > 0.64 ? 0.8 : sheet < 0.32 ? -0.6 : 0) + shade * 1.2;
  if (coverOf(kind) === COVER.tops) return at(P.high, base + 1 + dither(x, y));
  const slab = vnoise(x / 11, y / 7, 16);
  if (slab <= 0.58 && vnoise(x / 11, (y - 2) / 7, 16) > 0.58) return at(P.stone, 0);
  if (slab > 0.58) base += 0.6;
  const drift = vnoise(x / 18, y / 12, 19);
  if (drift > 0.72 && hash(x >> 1, y >> 1, 17) > 0.86) return at(P.stone, 3);
  if (drift < 0.2 && hash(x, y >> 1, 18) > 0.8) return at(P.green, 1);
  return at(P.stone, base + dither(x, y));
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

/** A road's or a lane's trodden earth, a stone in it here and there. */
export function road(x: number, y: number, rim: boolean, shade: number): number {
  if (rim) return at(P.earth, 0);
  if (hash(x, y, 36) > 0.995) return at(P.stone, 2);
  if (hash(x >> 1, y >> 1, 46) > 0.988) return at(P.earth, 0);
  return at(P.earth, (vnoise(x / 19, y / 11, 61) > 0.64 ? 2 : 1) + shade * 0.5);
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
