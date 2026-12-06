/**
 * The air works' picture (tier 9): a squat fan house over two tiles by two, seen from above and a
 * little in front as the cracker is: a roof of steel plate with a big round fan in it behind an iron
 * ring, louvres along its front wall, on a dark plinth. Its one way out, the left tile of its front, is
 * a short pale pipe with a valve. While it works its fan turns; with no power, or stopped, it stands
 * still; stopped because its oxygen cannot leave, its pipe wears a dark cap. Grade II wears a brass
 * band along its plinth; grade III a copper rim round its fan as well.
 */
import { kind, outsAs } from "@sequoia-leaf/factory";
import { GOLD, INK, WATER } from "@sequoia-leaf/kit/palette.ts";
import { ell, R } from "@sequoia-leaf/kit/pix.ts";
import { type Ctx, makeCanvas } from "@sequoia-leaf/kit/util.ts";

import { TILE } from "./belts.ts";
import { fitted } from "./machines.ts";
import { CLAY, DARK, IRON, STEEL } from "./pal.ts";

const AIRWORKS = kind("airworks");
/** How far the picture reaches past its box on each side, for its pipe, and above it. */
export const PAD = 6;
export const TALL = 4;
const BOX = TILE * 2;
/** The fan's middle in its box and its radius. */
const FAN = { cx: 16, cy: 12, r: 8 } as const;
/** How many pictures its fan turns through: its three blades, a third of a turn apart, a ninth of a turn each. */
export const SPINS = 3;

/** Its way out facing `d`: the tile of its box it leaves from, and the way. */
function outOf(d: number): readonly [number, number, number] {
  const o = outsAs(AIRWORKS, d)[0];
  return o ? [o.dx, o.dy, o.way] : [1, 0, d];
}

/** The house: its plinth, its front wall with louvres, its roof of plate with seams. */
function house(g: Ctx, x: number, y: number): void {
  R(g, x + 1, y + 27, BOX - 2, 4, IRON[1]);
  R(g, x + 1, y + 27, BOX - 2, 1, IRON[3]);
  // The front wall, under the roof's edge: louvres, dark between them.
  R(g, x + 2, y + 20, BOX - 4, 8, STEEL[0]);
  for (let ly = y + 21; ly < y + 27; ly += 2) {
    R(g, x + 4, ly, BOX - 8, 1, STEEL[2]);
    R(g, x + 4, ly + 1, BOX - 8, 1, IRON[1]);
  }
  // The roof: steel plate seen from above, lit along its far edge, a seam each side of the fan.
  R(g, x + 2, y + 2, BOX - 4, 19, STEEL[1]);
  R(g, x + 2, y + 2, BOX - 4, 1, STEEL[3]);
  R(g, x + 2, y + 19, BOX - 4, 2, STEEL[0]);
  for (const sx of [4, BOX - 5]) {
    R(g, x + sx, y + 3, 1, 16, STEEL[0]);
    for (let ry = 5; ry < 18; ry += 4) R(g, x + sx + 1, y + ry, 1, 1, STEEL[2]);
  }
}

/** The fan: an iron ring round a dark well, three steel blades turned `spin` ninths of a turn, a brass hub. */
function fan(g: Ctx, x: number, y: number, spin: number, grade: number): void {
  const [cx, cy, r] = [x + FAN.cx, y + FAN.cy, FAN.r];
  if (grade >= 3) ell(g, cx, cy, r + 1.5, r + 1.5, CLAY[0]);
  ell(g, cx, cy, r + 0.5, r + 0.5, IRON[3]);
  ell(g, cx, cy, r - 1, r - 1, DARK);
  for (let b = 0; b < 3; b++) {
    const a = ((b * 3 + spin) / 9) * Math.PI * 2;
    for (let k = 2; k < r - 1; k++) {
      const px = Math.round(cx + Math.cos(a) * k - 0.5);
      const py = Math.round(cy + Math.sin(a) * k - 0.5);
      R(g, px, py, 2, 2, k < r - 3 ? STEEL[2] : STEEL[1]);
    }
  }
  ell(g, cx, cy, 2, 2, GOLD[0]);
  R(g, cx - 1, cy - 1, 1, 1, GOLD[1]);
}

/** A box from a tile's corner: across, down, wide, high. */
type Box = readonly [number, number, number, number];
/**
 * Its pipe by the way it leaves, from the corner of the tile it leaves from: the pipe, its shaded edge,
 * the valve on it, its mouth, and the cap over its mouth.
 */
const PIPES: readonly { pipe: Box; shade: Box; valve: Box; mouth: Box; cap: Box }[] = [
  { pipe: [12, 9, 8, 4], shade: [12, 12, 8, 1], valve: [13, 7, 2, 2], mouth: [18, 10, 2, 2], cap: [18, 9, 2, 4] },
  { pipe: [9, 12, 4, 8], shade: [9, 12, 1, 8], valve: [7, 13, 2, 2], mouth: [10, 18, 2, 2], cap: [9, 18, 4, 2] },
  { pipe: [-4, 9, 8, 4], shade: [-4, 12, 8, 1], valve: [1, 7, 2, 2], mouth: [-4, 10, 2, 2], cap: [-4, 9, 2, 4] },
  { pipe: [9, -4, 4, 8], shade: [9, -4, 1, 8], valve: [7, 1, 2, 2], mouth: [10, -4, 2, 2], cap: [9, -4, 4, 2] },
];

/** Its pipe on the box's tile (`tx`, `ty`) toward `way`: pale, out past its edge, a valve on it; capped dark while stopped. */
function pipe(g: Ctx, x: number, y: number, at: readonly [number, number, number], capped: boolean): void {
  const [tx, ty, way] = at;
  const p = PIPES[way & 3] ?? PIPES[0];
  if (!p) return;
  const [ox, oy] = [x + tx * TILE, y + ty * TILE];
  const put = (b: Box, col: string, grow = 0): void =>
    R(g, ox + b[0] - grow, oy + b[1] - grow, b[2] + grow * 2, b[3] + grow * 2, col);
  put(p.pipe, INK, 1);
  put(p.pipe, STEEL[3]);
  put(p.shade, STEEL[1]);
  put(p.valve, IRON[4]);
  if (capped) {
    put(p.cap, IRON[3]);
    put(p.mouth, INK);
  } else put(p.mouth, WATER[3]);
}

/** The air works facing `d` at a grade, its box at (PAD, PAD + TALL): its fan turned `spin` ninths, its pipe capped or not. */
function picture(grade: number, d: number, spin: number, capped: boolean): HTMLCanvasElement {
  const { c, g } = makeCanvas(BOX + PAD * 2, BOX + PAD * 2 + TALL);
  const x = PAD;
  const y = PAD + TALL;
  house(g, x, y);
  fitted(g, grade, x + 2, y + 26, BOX - 4, x + 4, y + 28);
  fan(g, x, y, spin, grade);
  pipe(g, x, y, outOf(d), capped);
  return c;
}

/** The air works for a button or a card, small: the house, its fan, its louvres and a pale pipe. */
export function airworksIcon(grade: number): HTMLCanvasElement {
  const { c, g } = makeCanvas(22, 22);
  R(g, 1, 18, 20, 3, IRON[1]);
  R(g, 2, 14, 18, 5, STEEL[0]);
  for (const ly of [15, 17]) R(g, 3, ly, 16, 1, STEEL[2]);
  R(g, 2, 2, 18, 13, STEEL[1]);
  R(g, 2, 2, 18, 1, STEEL[3]);
  ell(g, 11, 8, 5.5, 5.5, IRON[3]);
  ell(g, 11, 8, 4.5, 4.5, DARK);
  for (const [px, py] of [
    [11, 4],
    [8, 9],
    [13, 10],
  ] as const)
    R(g, px - 1, py - 1, 2, 2, STEEL[2]);
  R(g, 10, 7, 2, 2, GOLD[0]);
  R(g, 19, 10, 3, 3, STEEL[3]);
  R(g, 21, 11, 1, 1, WATER[3]);
  if (grade >= 2) R(g, 1, 18, 20, 1, GOLD[0]);
  return c;
}

/** Each picture, made once: by grade, way, the fan's turn and its pipe capped. */
const pictures = new Map<string, HTMLCanvasElement>();
export function airworksOf(grade: number, d: number, spin: number, capped: boolean): HTMLCanvasElement {
  const key = `${grade}:${d & 3}:${spin}:${capped ? 1 : 0}`;
  const had = pictures.get(key);
  if (had) return had;
  const made = picture(grade, d & 3, spin, capped);
  pictures.set(key, made);
  return made;
}
