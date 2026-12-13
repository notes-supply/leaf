/**
 * The reactor's picture and its generator's (tier 9), built as the era's furnace is: firebrick banded with iron, on
 * stone, with steel for what holds pressure.
 *
 * **The reactor** (3 by 3 tiles) is a square hearth of dark firebrick, strapped with iron at its corners, under a
 * stone coping, with the steel head of its vessel rising from it: a ribbed dome, a relief valve on each shoulder. In
 * the hearth's front is a round iron face with the core's eye in the middle and a dial of ten ports round it. It
 * looks the same whichever way it faces: its spent rods leave by the brass pointer the yard lays on its way out.
 *
 * Its glow is its heat. The eye is the rod: star crystal's lilac while one burns, dark glass when none does. The dial
 * is the heat it holds: a port lights for each tenth, in gold from the lower left round over the top, the last two in
 * the clay red of a kiln. So the four ways it stands are told by shape as well as by light:
 * - **cold**: the eye is dark glass and the valves are shut; the dial shows what heat is left, if any;
 * - **burning**: a rod stands bright in the eye, which beats slowly, and the dial fills;
 * - **running hot** (no generator takes its heat): the whole dial is lit, the eye is white and throws rays over its
 *   face, and both relief valves stand open on their stems, blowing steam (the frame adds the plumes);
 * - **blocked** (spent rods it cannot put out): the eye is shuttered, three iron slats across it.
 *
 * **The generator** (3 by 2 tiles) is a turbine set in the open on a pad of stone flags: a steel barrel on brick
 * piers, a brass flywheel on one end of its shaft and a copper dynamo on the other, and three lamps in a row on the
 * barrel. The wheel turns while it takes heat, and a lamp lights for each third of what it can take. It is drawn
 * lying across (seen from its side) and lying away (seen from its wheel's end), for the two ways its six tiles fall.
 * Its pad meets a reactor's foot, so a block of reactors and its ring of generators stand on one floor.
 *
 * At half size (8 pixels a tile) a reactor is a pale dome on a dark red block, a dark disc in it with a lit or dark
 * middle and a ring of gold that is longer the hotter it is; a generator is a gold wheel, a grey barrel and a red end.
 */
import { GOLD, INK, STONE } from "@sequoia-leaf/kit/palette.ts";
import { ell, R } from "@sequoia-leaf/kit/pix.ts";
import { type Ctx, hash, makeCanvas } from "@sequoia-leaf/kit/util.ts";

import { UNLIT } from "./assembler.ts";
import { CELL, CLAY, IRON, LILAC, spr, type Sprite, STEEL } from "./pal.ts";

/** How a reactor stands: with no rod burning, burning one, running hot with nothing taking its heat, or stopped by its spent rods. */
export type ReactorState = "cold" | "burning" | "hot" | "blocked";

/** The ports of the dial: how many steps the heat it holds is shown in. */
export const DIAL = 10;
/** The reactor's picture: three tiles across, and a little under a tile of dome over its box. */
const W = 48;
const H = 62;
/** Where its valves' caps are in its picture, from its left and its top, for their steam. */
export const VALVES: readonly (readonly [number, number])[] = [
  [11, 5],
  [35, 5],
];
/** The middle of its face, and the top of its plinth. */
const EYE_X = 24;
const EYE_Y = 41;
/** The hearth's top under its coping, and the top of its stone foot. */
const HEARTH = 26;
const PLINTH = 56;
/** The brightest of the core: star crystal's pale lilac gone nearly white. */
const WHITE = "#f3ecff";

/** Steel round a cylinder, by how far across it (0 to 1): lit from the upper left, dark at both edges. */
const steel = (t: number): string =>
  t < 0.07
    ? STEEL[0]
    : t < 0.2
      ? STEEL[1]
      : t < 0.4
        ? STEEL[2]
        : t < 0.55
          ? STEEL[3]
          : t < 0.8
            ? STEEL[2]
            : t < 0.93
              ? STEEL[1]
              : STEEL[0];

/** A slab of stone under a machine: its top course lit, joints down it, a dark foot. */
function plinth(g: Ctx, y: number, w: number, h: number): void {
  R(g, 0, y, w, h, STONE[1]);
  R(g, 0, y, w, 1, STONE[3]);
  R(g, 0, y + 1, w, 1, STONE[2]);
  for (let x = 11; x < w - 4; x += 12) R(g, x, y + 2, 1, h - 3, STONE[0]);
  R(g, 0, y + h - 2, w, 2, STONE[0]);
}

/** Dark firebrick, darkest first, as the blast furnace's stack is (`furnace.ts`): for the heat it holds. */
const FIREBRICK = ["#3d1d1a", "#5c2a24", "#7a3a2e"] as const;

/** Courses of firebrick, three pixels a course, offset every other, the mortar one step under the brick. */
function firebrick(g: Ctx, x: number, y: number, w: number, h: number, seed: number): void {
  R(g, x, y, w, h, FIREBRICK[0]);
  for (let r = 0; r * 3 < h; r++) {
    const by = y + r * 3;
    const bh = Math.min(2, y + h - by);
    for (let bx = x - (r % 2 ? 3 : 0); bx < x + w; bx += 6) {
      const x0 = Math.max(x, bx);
      const x1 = Math.min(x + w, bx + 5);
      if (x1 > x0) R(g, x0, by, x1 - x0, bh, hash(bx, r, seed) > 0.78 ? FIREBRICK[2] : FIREBRICK[1]);
    }
  }
}

/** A pad of stone flags seen from above and a little in front, over a whole box: its top, jointed, and its lit front edge. */
function pad(g: Ctx, y: number, w: number, h: number): void {
  R(g, 0, y, w, h - 5, STONE[2]);
  for (let v = y + 7; v < y + h - 6; v += 8) R(g, 0, v, w, 1, STONE[1]);
  for (let v = y, n = 0; v < y + h - 6; v += 8, n++)
    for (let x = n % 2 ? 5 : 11; x < w; x += 12) R(g, x, v, 1, Math.min(7, y + h - 6 - v), STONE[1]);
  R(g, 0, y, w, 1, STONE[3]);
  plinth(g, y + h - 5, w, 5);
}

/** A relief valve on the dome's shoulder at `x`: a stem and a brass cap, shut on its seat or lifted clear of it with steam under it. */
function valve(g: Ctx, x: number, open: boolean, step: number): void {
  R(g, x, 9, 2, 6, IRON[3]);
  R(g, x, 9, 1, 6, IRON[4]);
  const cap = open ? 5 : 7;
  R(g, x - 1, cap, 4, 2, GOLD[0]);
  R(g, x - 1, cap, 4, 1, GOLD[2]);
  if (!open) return;
  // Steam blowing out of the gap between seat and cap, to one side and then the other.
  R(g, x - 3 + (step % 2) * 6, 7, 2, 1, "#ffffff");
  R(g, x - 4 + (step % 2) * 8, 8, 2, 1, STONE[3]);
}

/** How hot a burning reactor burns, in the steps its eye shows: alone, with a burning reactor or two beside it, with more. */
export const GLOWS = 3;

/** The core's eye in the middle of the face: what burns in it, by how the reactor stands and how hot it burns (`glow`, 0 to 2). */
function eye(g: Ctx, state: ReactorState, step: number, glow: number): void {
  const lit = state === "burning" || state === "hot";
  const hot = state === "hot";
  // Its light on the face round its frame, where it has any: stronger the hotter it burns.
  if (lit) ell(g, EYE_X, EYE_Y, 8, 8, hot || glow >= 2 ? LILAC[3] : glow === 1 ? LILAC[2] : LILAC[1]);
  ell(g, EYE_X, EYE_Y, 7, 7, IRON[3]);
  ell(g, EYE_X, EYE_Y, 5.8, 5.8, INK);
  // Four bolts on its frame.
  for (const [u, v] of [
    [0, -7],
    [6, 0],
    [0, 6],
    [-7, 0],
  ] as const)
    R(g, EYE_X + u, EYE_Y + v, 1, 1, STEEL[3]);
  if (!lit) {
    ell(g, EYE_X, EYE_Y, 5.2, 5.2, UNLIT[0]);
    R(g, EYE_X - 3, EYE_Y - 4, 2, 1, UNLIT[1]);
    R(g, EYE_X - 4, EYE_Y - 3, 1, 2, UNLIT[1]);
    if (state === "cold") return;
    // Shuttered: iron slats across the glass, and a bar dropped right across the face over them, bolted at both ends.
    for (const [v, half] of [
      [-4, 3],
      [3, 3],
    ] as const) {
      R(g, EYE_X - half, EYE_Y + v, half * 2, 2, IRON[4]);
      R(g, EYE_X - half, EYE_Y + v + 1, half * 2, 1, IRON[2]);
    }
    R(g, EYE_X - 12, EYE_Y - 2, 24, 4, STEEL[1]);
    R(g, EYE_X - 12, EYE_Y - 2, 24, 1, STEEL[3]);
    R(g, EYE_X - 12, EYE_Y + 1, 24, 1, STEEL[0]);
    for (const u of [-11, 9]) R(g, EYE_X + u, EYE_Y - 1, 2, 2, GOLD[1]);
    return;
  }
  // The glass, the light in it and its core: each a step paler and wider the hotter it burns, beating slowly.
  const beat = (step % 2) * 0.7;
  const heat = hot ? 2 : glow;
  ell(g, EYE_X, EYE_Y, 5.2, 5.2, heat >= 2 ? LILAC[4] : heat === 1 ? LILAC[3] : LILAC[2]);
  ell(g, EYE_X, EYE_Y, 3.4 + heat * 0.5 + beat, 3.4 + heat * 0.5 + beat, heat >= 1 ? LILAC[4] : LILAC[3]);
  // White only at its hottest: a step below, the core is the glass's own pale lilac round the rod.
  if (heat >= 2) ell(g, EYE_X, EYE_Y, 3 + beat, 3.2 + beat, WHITE);
  else if (heat === 0) ell(g, EYE_X, EYE_Y, 1.8 + beat, 2.4 + beat, LILAC[4]);
  // The rod itself, upright in the middle of the glass, in its steel ends.
  R(g, EYE_X - 1, EYE_Y - 4, 2, 8, WHITE);
  R(g, EYE_X - 2, EYE_Y - 5, 4, 1, STEEL[2]);
  R(g, EYE_X - 2, EYE_Y + 4, 4, 1, STEEL[2]);
  if (!hot) return;
  // Running hot: rays over the face, turning from the cross to the saltire with each step.
  const rays =
    step % 2 === 0
      ? ([
          [0, -9],
          [9, 0],
          [0, 9],
          [-9, 0],
        ] as const)
      : ([
          [6, -6],
          [6, 6],
          [-6, 6],
          [-6, -6],
        ] as const);
  for (const [u, v] of rays) R(g, EYE_X + u - 1, EYE_Y + v - 1, 2, 2, WHITE);
}

/** The dial round the eye: ten ports from the lower left over the top to the lower right, `heat` of them lit. */
function dial(g: Ctx, heat: number): void {
  for (let n = 0; n < DIAL; n++) {
    const a = ((222 - (n * 264) / (DIAL - 1)) * Math.PI) / 180;
    const x = Math.round(EYE_X + Math.cos(a) * 10.4 - 1.5);
    const y = Math.round(EYE_Y - Math.sin(a) * 10.4 - 1.5);
    if (n >= heat) {
      R(g, x, y, 3, 3, INK);
      R(g, x + 1, y + 1, 1, 1, IRON[2]);
      continue;
    }
    // The last two are the kiln's red: the heat it cannot hold much more of.
    const last = n >= DIAL - 2;
    R(g, x, y, 3, 3, last ? CLAY[2] : GOLD[1]);
    R(g, x, y, 2, 1, last ? CLAY[3] : GOLD[3]);
    R(g, x, y + 2, 3, 1, last ? CLAY[1] : GOLD[0]);
  }
}

/** The reactor: `heat` of the dial's ports lit, at a `step` of its beat, burning as hot as `glow` says (0 to 2). */
function reactor(state: ReactorState, heat: number, step: number, glow: number): Sprite {
  const { c, g } = makeCanvas(W, H);
  const open = state === "hot";
  // The vessel's head: a dome of steel plate rising from the hearth, ribbed, its crown ring for the crane.
  const [half, tall] = [20, 17];
  for (let y = HEARTH - tall; y < HEARTH; y++) {
    const k = (HEARTH - y) / tall;
    const wide = Math.round(half * Math.sqrt(1 - k * k));
    for (let x = EYE_X - wide; x < EYE_X + wide; x++) R(g, x, y, 1, 1, steel((x - (EYE_X - half)) / (half * 2 - 1)));
    // Ribs down it, each a share of the way out from its middle, and its lit upper edge.
    for (const share of [-0.62, -0.22, 0.3, 0.68]) R(g, Math.round(EYE_X + wide * share), y, 1, 1, STEEL[1]);
    if (y < HEARTH - tall + 3) R(g, EYE_X - wide, y, Math.max(1, wide), 1, STEEL[3]);
  }
  R(g, 21, HEARTH - tall - 3, 6, 3, IRON[2]);
  R(g, 21, HEARTH - tall - 3, 6, 1, IRON[4]);
  R(g, 23, HEARTH - tall - 5, 2, 2, IRON[3]);
  for (const [x] of VALVES) valve(g, x, open, step);
  // The flange the head is bolted down by: brass, a bolt every few pixels.
  R(g, EYE_X - half - 1, HEARTH - 2, half * 2 + 2, 2, GOLD[0]);
  R(g, EYE_X - half - 1, HEARTH - 2, half * 2 + 2, 1, GOLD[2]);
  for (let x = EYE_X - half + 1; x < EYE_X + half; x += 4) R(g, x, HEARTH - 1, 1, 1, IRON[1]);
  // The hearth: firebrick under a stone coping, an iron strap up each corner, on its stone foot.
  firebrick(g, 0, HEARTH + 2, W, PLINTH - HEARTH - 2, 71);
  R(g, 0, HEARTH, W, 2, STONE[1]);
  R(g, 0, HEARTH, W, 1, STONE[3]);
  for (const x of [0, W - 3]) {
    R(g, x, HEARTH + 2, 3, PLINTH - HEARTH - 2, IRON[2]);
    R(g, x, HEARTH + 2, 1, PLINTH - HEARTH - 2, IRON[4]);
    for (let y = HEARTH + 5; y < PLINTH - 2; y += 6) R(g, x + 1, y, 1, 1, STEEL[3]);
  }
  plinth(g, PLINTH, W, H - PLINTH);
  // The face: a round iron plate bolted to the brick, the dial on it and the eye in its middle.
  ell(g, EYE_X, EYE_Y, 14, 14, IRON[3]);
  ell(g, EYE_X, EYE_Y, 13, 13, IRON[1]);
  dial(g, heat);
  eye(g, state, step, glow);
  // Its light on the stone before it.
  if (state === "burning") R(g, EYE_X - 6 - glow * 2, PLINTH, 12 + glow * 4, 1, glow >= 2 ? LILAC[4] : LILAC[3]);
  if (state === "hot") {
    R(g, EYE_X - 10, PLINTH, 20, 1, LILAC[4]);
    R(g, EYE_X - 7, PLINTH + 1, 14, 1, LILAC[3]);
  }
  return spr(c, W / 2, H);
}

/** Every picture of the reactor made so far. */
const REACTORS = new Map<number, Sprite>();
const STATES: readonly ReactorState[] = ["cold", "burning", "hot", "blocked"];

/**
 * The reactor's picture, made once for each look of it: how it stands, how many of the dial's ports are lit (0 to
 * `DIAL`), its beat, and for one burning how hot it burns (`glow`, 0 to `GLOWS` - 1).
 */
export function reactorOf(state: ReactorState, heat: number, step: number, glow = 0): Sprite {
  const lit = state === "hot" ? DIAL : Math.max(0, Math.min(DIAL, Math.round(heat)));
  const beat = state === "burning" || state === "hot" ? step & 1 : 0;
  const hot = state === "burning" ? Math.max(0, Math.min(GLOWS - 1, Math.round(glow))) : 0;
  const key = (((STATES.indexOf(state) * (DIAL + 1) + lit) * 2 + beat) * GLOWS + hot) | 0;
  const had = REACTORS.get(key);
  if (had) return had;
  const made = reactor(state, lit, beat, hot);
  REACTORS.set(key, made);
  return made;
}

/** A picture whole at half its size, for a dock slot and a card's head, where the top of the full one is dome or wheel alone. */
function halved(full: HTMLCanvasElement): HTMLCanvasElement {
  const { c, g } = makeCanvas(Math.ceil(full.width / 2), Math.ceil(full.height / 2));
  g.imageSmoothingEnabled = false;
  g.drawImage(full, 0, 0, c.width, c.height);
  return c;
}

/** The two small pictures, each made once. */
const SMALL: { reactor?: HTMLCanvasElement; generator?: HTMLCanvasElement } = {};

/** The reactor whole at half size, burning with most of its dial lit. */
export const reactorSmall = (): HTMLCanvasElement => (SMALL.reactor ??= halved(reactor("burning", 7, 0, 1).c));

// ---------- the generator ----------

/** The lamps of its board: how many steps what it takes is shown in. */
export const LAMPS = 3;
/** The steps of its wheel's turn: a quarter turn in three. */
export const TURN = 3;

/** A flywheel seen from its side: a brass rim, an iron hub and four spokes, at a `step` of its turn. */
function wheel(g: Ctx, cx: number, cy: number, r: number, step: number): void {
  ell(g, cx, cy, r, r, GOLD[0]);
  ell(g, cx, cy, r - 1, r - 1, GOLD[1]);
  ell(g, cx, cy, r - 2.4, r - 2.4, IRON[0]);
  // Four spokes a quarter turn apart, by thirds of a quarter turn.
  for (let k = 0; k < 4; k++) {
    const a = ((k * 90 + (step % TURN) * 30) * Math.PI) / 180;
    for (let d = 1; d < r - 1.6; d += 0.5)
      R(g, Math.round(cx + Math.cos(a) * d - 0.5), Math.round(cy + Math.sin(a) * d - 0.5), 1, 1, GOLD[2]);
  }
  ell(g, cx, cy, 1.8, 1.8, IRON[4]);
  // The rim's lit edge, above and to the left.
  R(g, cx - Math.round(r * 0.6), cy - r, Math.round(r * 0.9), 1, GOLD[3]);
}

/** Three lamps in a row on a dark strip, `lit` of them burning from the first: what the generator takes of what it can. */
function lamps(g: Ctx, x: number, y: number, lit: number): void {
  R(g, x - 1, y - 1, 11, 4, IRON[0]);
  for (let n = 0; n < LAMPS; n++) {
    const on = n < lit;
    R(g, x + n * 3 + (n > 0 ? 0 : 0), y, 2, 2, on ? CELL[2] : IRON[2]);
    if (on) R(g, x + n * 3, y, 1, 1, "#ffffff");
  }
}

/** The dynamo: a copper drum wound in bands, brass rings at its ends. */
function copper(g: Ctx, x: number, y: number, w: number, h: number, upright: boolean): void {
  R(g, x, y, w, h, CLAY[1]);
  if (upright) {
    for (let u = x + 1; u < x + w; u += 2) R(g, u, y, 1, h, CLAY[0]);
    R(g, x + Math.floor(w * 0.3), y, 2, h, CLAY[2]);
    R(g, x, y, w, 2, GOLD[0]);
    R(g, x, y, w, 1, GOLD[2]);
    R(g, x, y + h - 2, w, 2, GOLD[0]);
    return;
  }
  for (let v = y + 1; v < y + h; v += 2) R(g, x, v, w, 1, CLAY[0]);
  R(g, x, y + Math.floor(h * 0.25), w, 2, CLAY[2]);
  R(g, x, y, 2, h, GOLD[0]);
  R(g, x, y, 1, h, GOLD[2]);
  R(g, x + w - 2, y, 2, h, GOLD[0]);
}

/** How far the generator's picture rises over its box: its steam chest's valve. */
const OVER = 4;

/** The generator lying across, seen from its side: wheel, barrel, dynamo, on its pad. Its box is 48 by 32. */
function across(lit: number, step: number): Sprite {
  const [w, h, top] = [48, 32 + OVER, OVER];
  const { c, g } = makeCanvas(w, h);
  pad(g, top, w, 32);
  // Two brick piers the barrel lies on.
  for (const x of [18, 31]) firebrick(g, x, top + 22, 5, 5, 73 + x);
  // The barrel: steel, lit along its top, hooped at its ends and its middle, a steam chest on it with its valve.
  for (let v = 0; v < 20; v++) R(g, 15, top + 3 + v, 23, 1, steel(0.1 + (v / 19) * 0.88));
  for (const x of [15, 26, 37]) {
    R(g, x, top + 3, 1, 20, IRON[2]);
    R(g, x, top + 5, 1, 3, STEEL[3]);
  }
  // A low steam dome on its top, with its brass valve.
  ell(g, 26.5, top + 3, 6, 3, STEEL[2]);
  R(g, 22, top, 8, 1, STEEL[3]);
  R(g, 26, top - 3, 2, 3, GOLD[0]);
  R(g, 25, top - 4, 4, 1, GOLD[2]);
  lamps(g, 28, top + 11, lit);
  // The dynamo on the shaft's far end, on a pier of its own.
  firebrick(g, 39, top + 21, 8, 6, 77);
  copper(g, 38, top + 6, 10, 15, false);
  // The flywheel on the near end, before the barrel.
  R(g, 10, top + 12, 6, 2, IRON[3]);
  wheel(g, 10, top + 14, 10, step);
  return spr(c, w / 2, h);
}

/** The generator lying away, seen from its wheel's end: the wheel before the barrel, the dynamo at the far end, on its pad. Its box is 32 by 48. */
function away(lit: number, step: number): Sprite {
  const [w, h, top] = [32, 48 + OVER, OVER];
  const { c, g } = makeCanvas(w, h);
  pad(g, top, w, 48);
  // The dynamo at the far end, seen over the barrel.
  copper(g, 9, top + 1, 14, 7, true);
  // The barrel running away from the wheel: steel lit down its middle, hooped across.
  for (let u = 0; u < 20; u++) R(g, 6 + u, top + 8, 1, 22, steel(u / 19));
  for (const v of [top + 8, top + 17, top + 26]) {
    R(g, 6, v, 20, 2, IRON[2]);
    R(g, 6, v, 20, 1, IRON[3]);
    R(g, 14, v, 3, 1, STEEL[3]);
  }
  R(g, 12, top + 20, 8, 5, STEEL[2]);
  R(g, 13, top + 20, 6, 1, STEEL[3]);
  R(g, 15, top + 18, 2, 2, GOLD[0]);
  lamps(g, 12, top + 12, lit);
  // Its end plate on two brick piers, and the flywheel before it.
  for (const x of [3, 24]) firebrick(g, x, h - 13, 5, 8, 79 + x);
  ell(g, 16, h - 17, 11, 11, IRON[1]);
  ell(g, 16, h - 17, 10, 10, STEEL[1]);
  wheel(g, 16, h - 17, 10, step);
  return spr(c, w / 2, h);
}

/** Every picture of the generator made so far. */
const GENERATORS = new Map<number, Sprite>();

/** The generator's picture, made once for each look of it: lying across or away, how many lamps burn (0 to `LAMPS`), and its wheel's step. */
export function generatorOf(lying: "across" | "away", lit: number, step: number): Sprite {
  const lamps = Math.max(0, Math.min(LAMPS, Math.round(lit)));
  const turn = lamps === 0 ? 0 : ((step % TURN) + TURN) % TURN;
  const key = ((lying === "across" ? 0 : 1) * (LAMPS + 1) + lamps) * TURN + turn;
  const had = GENERATORS.get(key);
  if (had) return had;
  const made = lying === "across" ? across(lamps, turn) : away(lamps, turn);
  GENERATORS.set(key, made);
  return made;
}

/** The generator whole at half size, lying across with every lamp lit. */
export const generatorSmall = (): HTMLCanvasElement => (SMALL.generator ??= halved(across(LAMPS, 0).c));
