/**
 * The Factory's picture (the rules' box: a design done in one piece of 3 by 3 tiles): a whole line
 * under one roof. A mill of brown brick on a stone foot, three bays wide, one to a tile, under a
 * saw-tooth roof of the town's slate, each tooth with its north light, and a brick stack behind the
 * third. What it makes hangs on its front, each thing's own picture on a slate board as a sorter's
 * is, over the door that thing leaves by: one thing in the middle bay, two in the end bays, three in
 * all three, as its ways out are; a bay that gives nothing has a tall window.
 *
 * It is told apart at work, waiting and without power by more than colour. At work its doors stand
 * open on the light inside, the thing each gives rides out over its sill, its north lights burn and
 * its stack smokes. Waiting (powered, with nothing to do or nowhere to send) its doors are shut and
 * its stack is clear, but its north lights and the lamps over its doors still burn. Without power the
 * doors are shut and every light is out (and the yard puts its bolt over it, as over any machine).
 *
 * At half size (8 pixels a tile) what is left is what was drawn large: the saw teeth against the sky,
 * three bays between stone piers, and the boards as pale squares; in a row the teeth run on from one
 * Factory to the next.
 */
import type { Item } from "@sequoia-leaf/factory";
import { BARK, CREAM, GOLD, INK, PAPER, SKY, STONE } from "@sequoia-leaf/kit/palette.ts";
import { R } from "@sequoia-leaf/kit/pix.ts";
import { type Ctx, hash, makeCanvas } from "@sequoia-leaf/kit/util.ts";

import { LIGHT, UNLIT } from "./assembler.ts";
import { arch, PURPLE } from "./machines.ts";
import { CLAY, DARK, spr, type Sprite } from "./pal.ts";

/** How a Factory stands: at work, waiting with power, or without power. */
export type FactoryState = "work" | "wait" | "off";

/** The picture's size: three tiles across, a little under a tile of roof and smoke over its box. */
const W = 48;
const H = 62;
/** The teeth's peaks, the eaves, and the top of the stone foot. */
const PEAK = 12;
const EAVES = 26;
const FOOT = 56;
/** The middle of each bay, a tile each. */
const BAYS = [8, 24, 40] as const;
/** The bays that give a thing, by how many things it gives: the middle, the ends, or all three (the rules' ways out). */
const GIVES: readonly (readonly number[])[] = [[], [1], [0, 2], [0, 1, 2]];

/** A thing's picture, as the yard's art gives it. */
type Pictured = (item: Item) => HTMLCanvasElement;

/** Courses of brown brick, three pixels a course, offset every other: the town's wood browns, so a row of Factories is dusk, not red. */
function brick(g: Ctx, x: number, y: number, w: number, h: number, seed: number): void {
  // The mortar is one step under the brick, no more: at half size the wall is one brown, not a hatch.
  R(g, x, y, w, h, BARK[1]);
  for (let r = 0; r * 3 < h; r++) {
    const by = y + r * 3;
    const bh = Math.min(2, y + h - by);
    for (let bx = x - (r % 2 ? 3 : 0); bx < x + w; bx += 6) {
      const x0 = Math.max(x, bx);
      const x1 = Math.min(x + w, bx + 5);
      if (x1 > x0) R(g, x0, by, x1 - x0, bh, hash(bx, r, seed) > 0.8 ? BARK[3] : BARK[2]);
    }
  }
}

/** A stone pier from the eaves to the foot: what parts one bay from the next. */
function pier(g: Ctx, x: number): void {
  R(g, x, EAVES + 1, 2, FOOT - EAVES - 1, STONE[0]);
  R(g, x, EAVES + 1, 1, FOOT - EAVES - 1, STONE[1]);
}

/** One tooth of the roof from `x0`: its upright north light on the left, lit or dark, and slate falling away to the right. */
function tooth(g: Ctx, x0: number, glass: readonly [string, string]): void {
  for (let x = 0; x < 16; x++) {
    const top = PEAK + Math.round((x * (EAVES - 2 - PEAK)) / 15);
    for (let y = top; y < EAVES; y++) {
      const row = y - top;
      // Slate in courses that follow the fall of the roof, a dark line under each and a lit edge on top.
      const col =
        row === 0 ? INK : row === 1 ? PURPLE[3] : (y + x) % 4 === 0 ? PURPLE[0] : row % 2 ? PURPLE[2] : PURPLE[1];
      R(g, x0 + x, y, 1, 1, col);
    }
  }
  // The north light: a tall pane in an ink frame, a glazing bar across it.
  R(g, x0, PEAK, 1, EAVES - PEAK, INK);
  R(g, x0 + 1, PEAK + 3, 5, EAVES - PEAK - 4, INK);
  R(g, x0 + 1, PEAK + 4, 4, EAVES - PEAK - 6, glass[0]);
  R(g, x0 + 1, PEAK + 4, 4, 1, glass[1]);
  R(g, x0 + 1, PEAK + 8, 4, 1, INK);
}

/** The stack behind the third tooth, brick with a copper cowl; smoking at work, a puff rising with each step. */
function stack(g: Ctx, state: FactoryState, step: number): void {
  brick(g, 38, 6, 5, EAVES - 6, 71);
  R(g, 37, 5, 7, 2, CLAY[0]);
  R(g, 37, 5, 7, 1, CLAY[1]);
  R(g, 38, 6, 1, EAVES - 6, BARK[1]);
  if (state !== "work") return;
  const puffs = [
    [[40, 3, 2]],
    [
      [41, 2, 3],
      [40, 4, 1],
    ],
    [
      [42, 0, 3],
      [40, 3, 2],
    ],
    [
      [43, 0, 2],
      [41, 2, 2],
    ],
  ] as const;
  for (const [x, y, s] of puffs[step & 3] ?? []) {
    R(g, x, y, s, s, STONE[3]);
    R(g, x, y, s, 1, PAPER[2]);
  }
}

/** A tall window in a bay that gives nothing: two panes, dark without power and a low amber with it, never as bright as a door. */
function tallWindow(g: Ctx, c: number, state: FactoryState): void {
  const glass = state === "off" ? UNLIT : ([GOLD[0], PAPER[0]] as const);
  R(g, c - 3, EAVES + 5, 6, 18, INK);
  R(g, c - 2, EAVES + 6, 4, 16, glass[0]);
  R(g, c - 2, EAVES + 6, 4, 1, glass[1]);
  R(g, c - 2, EAVES + 13, 4, 1, INK);
  R(g, c - 3, EAVES + 23, 6, 1, STONE[1]);
}

/** A board over a door: a slate in a wooden frame, as a sorter's, with the thing the door gives. */
function board(g: Ctx, c: number, pic: HTMLCanvasElement | null): void {
  const [x, y] = [c - 5, EAVES + 3];
  R(g, x, y, 10, 10, BARK[4]);
  R(g, x, y, 10, 1, PAPER[0]);
  R(g, x, y + 9, 10, 1, BARK[2]);
  R(g, x + 1, y + 1, 8, 8, SKY[0]);
  if (!pic) return;
  const w = Math.min(8, pic.width);
  const h = Math.min(8, pic.height);
  g.drawImage(
    pic,
    (pic.width - w) >> 1,
    (pic.height - h) >> 1,
    w,
    h,
    x + 1 + ((8 - w) >> 1),
    y + 1 + ((8 - h) >> 1),
    w,
    h,
  );
}

/** A bay's door and the lamp over it: open on the light at work, its thing riding out over the sill a little further each step; shut else. */
function door(g: Ctx, c: number, state: FactoryState, step: number, pic: HTMLCanvasElement | null): void {
  const [x, y, w, h] = [c - 5, FOOT - 15, 10, 15];
  arch(g, x - 1, y - 1, w + 2, h + 1, STONE[1]);
  // The lamp over the door burns while there is power.
  R(g, c - 1, y - 3, 2, 2, state === "off" ? UNLIT[1] : CREAM);
  R(g, c - 1, y - 4, 2, 1, INK);
  if (state !== "work") {
    arch(g, x, y, w, h, BARK[1]);
    for (let bx = x + 2; bx < x + w; bx += 3) R(g, bx, y + 2, 1, h - 2, BARK[0]);
    R(g, x, y + 6, w, 1, CLAY[0]);
    R(g, c - 1, y + 5, 2, 3, CLAY[1]);
    return;
  }
  arch(g, x, y, w, h, PAPER[1]);
  R(g, x + 1, y + 3, w - 2, 2, LIGHT[1]);
  // The line inside, end on: a dark belt running out to the sill, its thing on it.
  R(g, x + 1, FOOT - 5, w - 2, 5, DARK);
  R(g, x + 1, FOOT - 5, 1, 5, BARK[3]);
  R(g, x + w - 2, FOOT - 5, 1, 5, BARK[3]);
  if (pic) {
    const pw = Math.min(6, pic.width);
    const ph = Math.min(6, pic.height);
    g.drawImage(
      pic,
      (pic.width - pw) >> 1,
      (pic.height - ph) >> 1,
      pw,
      ph,
      c - (pw >> 1),
      FOOT - 9 + (step & 3),
      pw,
      ph,
    );
  }
}

/**
 * The Factory giving `outs` (up to three things, in the order of its ways out), as it stands (`state`),
 * in a step of four while it works: its foot on the foot of its box, its middle on the box's middle.
 */
export function factory(item: Pictured, outs: readonly Item[], state: FactoryState, step: number): Sprite {
  const { c, g } = makeCanvas(W, H);
  const glass: readonly [string, string] = state === "off" ? UNLIT : state === "wait" ? [PAPER[0], PAPER[1]] : LIGHT;
  stack(g, state, step);
  for (const x0 of [0, 16, 32]) tooth(g, x0, glass);
  // The walls, and a copper gutter under a line of ink where the roof meets them.
  brick(g, 0, EAVES + 1, W, FOOT - EAVES - 1, 73);
  R(g, 0, EAVES, W, 1, CLAY[1]);
  R(g, 0, EAVES - 1, W, 1, INK);
  for (const x of [0, 15, 31, W - 2]) pier(g, x);
  // The stone foot, its top course lit, with a sill of brass before each door.
  R(g, 0, FOOT, W, H - FOOT, STONE[0]);
  R(g, 0, FOOT, W, 1, STONE[2]);
  for (let x = 5; x < W; x += 8) R(g, x, FOOT + 2, 1, H - FOOT - 2, INK);
  // With no design yet (its kind's own picture) it has the one door, and a bare board over it.
  const gives = GIVES[Math.max(1, Math.min(3, outs.length))] ?? [];
  for (const [bay, mid] of BAYS.entries()) {
    const n = gives.indexOf(bay);
    if (n < 0) {
      tallWindow(g, mid, state);
      continue;
    }
    const thing = outs[n];
    const pic = thing === undefined ? null : item(thing);
    board(g, mid, pic);
    door(g, mid, state, step, pic);
    R(g, mid - 4, FOOT, 8, 2, GOLD[0]);
    R(g, mid - 4, FOOT, 8, 1, GOLD[2]);
  }
  return spr(c, W / 2, H);
}

/** Every picture of the Factory made so far, by what it gives, how it stands and its step. */
const MADE = new Map<string, Sprite>();

/** The Factory's picture, made once for each look of it. */
export function factoryOf(item: Pictured, outs: readonly Item[], state: FactoryState, step: number): Sprite {
  const at = state === "work" ? step & 3 : 0;
  const key = `${outs.slice(0, 3).join(",")}:${state}:${at}`;
  const had = MADE.get(key);
  if (had) return had;
  const made = factory(item, outs.slice(0, 3), state, at);
  MADE.set(key, made);
  return made;
}

/** The Factory whole at half size, at work with a bare board: its picture in a dock slot, where the top of the full one is roof alone. */
export function factorySmall(): HTMLCanvasElement {
  const full = factory(() => makeCanvas(1, 1).c, [], "work", 1).c;
  const { c, g } = makeCanvas(W / 2, H / 2);
  g.imageSmoothingEnabled = false;
  g.drawImage(full, 0, 0, W / 2, H / 2);
  return c;
}

/** A working mill uses the same brick, north lights and chimney as an old measured Factory.
 * One sawtooth and one loading door per tile. The outside stays small enough to see the lane behind. */
const mills = new Map<string, Sprite>();
export function mill(side: number, state: FactoryState, step: number): Sprite {
  const frame = state === "work" ? step & 3 : 0;
  const key = side + state + frame;
  const prior = mills.get(key);
  if (prior) return prior;
  const w = side * 16;
  const h = w + 14;
  const { c, g } = makeCanvas(w, h);
  const lit = state !== "off";
  const glass = lit ? LIGHT : UNLIT;
  g.save();
  g.translate(w - W, 0);
  stack(g, state, frame);
  g.restore();
  const eaves = side === 1 ? 18 : side === 2 ? 23 : EAVES;
  const band = side === 1 ? CLAY : PURPLE;
  brick(g, 0, eaves, w, h - eaves, 65);
  for (let i = 0; i < side; i++) {
    const x = i * 16;
    g.save();
    g.translate(x, 0);
    g.scale(1, eaves / EAVES);
    tooth(g, 0, glass);
    g.restore();
    R(g, x, eaves, 16, 1, INK);
    R(g, x, eaves + 1, 16, 1, band[2]);
    R(g, x, eaves + 2, 1, h - eaves - 2, STONE[1]);
    R(g, x + 15, eaves + 2, 1, h - eaves - 2, STONE[0]);
    const sill = h - 2;
    const lintel = side === 1 ? sill - 7 : sill - 11;
    if (side > 1) {
      R(g, x + 3, eaves + 4, 10, lintel - eaves - 6, INK);
      for (const a of [4, 7, 10]) {
        R(g, x + a, eaves + 5, 2, lintel - eaves - 8, glass[0]);
        R(g, x + a, eaves + 5, 2, 1, glass[1]);
      }
      if (side === 3) for (const d of [5, 10]) R(g, x + 3, eaves + 5 + d, 10, 1, INK);
    }
    arch(g, x + 2, lintel, 12, sill - lintel, INK);
    arch(g, x + 3, lintel + 1, 10, sill - lintel - 1, lit ? BARK[3] : BARK[1]);
    R(g, x + 4, lintel + 2, 8, sill - lintel - 2, DARK);
    if (state === "work") {
      R(g, x + 4, lintel + 2, 8, 2, GOLD[1]);
      R(g, x + 5, lintel + 2, 6, 1, CREAM);
      R(g, x + 4, sill - 1, 8, 1, BARK[2]);
      R(g, x + 4 + frame * 2, sill - 2, 2, 2, STONE[2]);
    } else {
      for (let y = lintel + 2; y < sill - 1; y += 2) R(g, x + 4, y, 8, 1, BARK[2]);
      R(g, x + 7, sill - 3, 2, 1, lit ? GOLD[1] : STONE[1]);
    }
    R(g, x, sill, 16, 2, STONE[0]);
    R(g, x, sill, 16, 1, STONE[2]);
    R(g, x + 5, sill, 6, 1, lit ? GOLD[1] : STONE[1]);
  }
  const made = spr(c, w >> 1, h);
  mills.set(key, made);
  return made;
}

const mouths = new Map<number, HTMLCanvasElement>();
/** The recessed rollers at the other end of a lane, with one, two or three brass studs.
 * The studs are in outside order, even after turning the mill. */
export function mouth(d: number, n: number, blocked: boolean, large: boolean): HTMLCanvasElement {
  const key = d + 4 * n + (blocked ? 16 : 0) + (large ? 32 : 0);
  const kept = mouths.get(key);
  if (kept) return kept;
  const { c, g } = makeCanvas(16, 16);
  g.translate(8, 8);
  g.rotate((d * Math.PI) / 2);
  if (large) {
    R(g, -8, -8, 16, 16, INK);
    R(g, -7, -7, 15, 14, STONE[0]);
    R(g, -6, -5, 14, 10, DARK);
    for (let i = -5; i < 8; i += 3) {
      R(g, i, -4, 2, 8, STONE[0]);
      R(g, i, -4, 1, 8, STONE[1]);
    }
    for (const y of [-7, 5]) {
      R(g, -7, y, 15, 2, BARK[2]);
      R(g, -6, y, 14, 1, GOLD[0]);
      for (let j = -5; j < 8; j += 4) R(g, j, y, 2, 2, INK);
    }
  }
  R(g, -(large ? 8 : 2), -5, large ? 4 : 4, 10, INK);
  const x = large ? -7 : -1;
  for (let j = 0; j <= n; j++) R(g, x, 3 * j - 1 - Math.floor(n * 1.5), 2, 2, blocked ? CLAY[2] : GOLD[2]);
  mouths.set(key, c);
  return c;
}
