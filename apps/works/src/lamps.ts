/**
 * The yard's lamps and fires, as plain values: the depot's lamps, the gate's lantern, and each piece's
 * own where power reaches it, as its kind says (`kinds/`): power's reach round each joined pylon and
 * its own small lamp, the pool of a kiln or a workshop at work, a boiler burning and a Study. The lamplight is power's reach, so it is listed by
 * how far each light reaches into a rectangle of the yard, never by which pieces are drawn there: a
 * lamp does not come and go as the view moves (`scene.ts` cuts them out of its dusk).
 */

import { deckAt, litAt, litOf, NONE, REACH, type Yard } from "@sequoia-leaf/factory";
import type { Pt } from "@sequoia-leaf/kit/util.ts";

import { TILE } from "./art/belts.ts";
import { drawnFrom, pieceBox } from "./big.ts";
import { gateDrawn } from "./country-behind.ts";
import { lightsRound } from "./countryside.ts";
import { outLights } from "./figure/out-draw.ts";
import type { GroundSource } from "./ground-source.ts";
import { pageOf } from "./kinds/index.ts";
import type { LampsAt } from "./kinds/kind.ts";
import type { Layout } from "./layout.ts";

/** A pool of light: its middle and radius in the yard's pixels, how strong, and whether it marks power's reach. */
export interface Lamp {
  readonly x: number;
  readonly y: number;
  readonly r: number;
  readonly power: number;
  readonly reach: boolean;
}

/** The most any lamp or fire but power's own reaches, in the yard's pixels: the depot's doorway lamp. */
const LAMP_MOST = 34;

/** How bright the lamps burn: full while there is power for everything, and visibly lower when there is not. */
export const lamp = (pace: number): number => 0.3 + 0.7 * pace * pace;

/** The same feeds the rules and power lines use. An unpowered shell has
 * daylight through the windows but no electric light on the floor. */
function feedLights(w: Yard, bright: number, emit: (l: Lamp) => void): void {
  if (w.inside && !litAt(w.inside.yard, w.inside.tile)) return;
  if (w.inside?.walls) {
    const right = (w.land.w - 1) * TILE + 8,
      bottom = (w.land.h - 1) * TILE + 8;
    const r = (REACH.wall / 100) * TILE * 1.2;
    const pool = (x: number, y: number) => emit({ x, y, r, power: bright * 0.64, reach: true });
    const across = Math.ceil((w.land.w - 1) / 6),
      down = Math.ceil((w.land.h - 1) / 6);
    for (let i = 0; i <= across; i++) {
      const x = Math.round(8 + ((right - 8) * i) / across);
      pool(x, 8);
      pool(x, bottom);
    }
    for (let i = 1; i < down; i++) {
      const y = Math.round(8 + ((bottom - 8) * i) / down);
      pool(8, y);
      pool(right, y);
    }
    return;
  }
  const [dx, dy] = w.land.depot;
  const x = dx * TILE + 8,
    y = dy * TILE + 8;
  emit({ x, y, r: (REACH.depot / 100) * TILE * 1.2, power: bright, reach: true });
  if (!w.inside) emit({ x, y: y + 18, r: 34, power: 0.9, reach: false });
}

/**
 * Every lamp and fire whose light reaches `view` (in the yard's pixels): looked for over each tile its
 * light could reach the view from. `pace` is the share of its pace everything works at; `working`
 * says whether the piece on a tile is at work, and `kiln` whether a mill there is firing.
 */
export function lampsIn(
  w: Yard,
  gate: Pt,
  view: { readonly x: number; readonly y: number; readonly w: number; readonly h: number },
  pace: number,
  working: (i: number) => boolean,
  kiln: (i: number) => boolean,
): Lamp[] {
  const { land } = w;
  const out: Lamp[] = [];
  feedLights(w, lamp(pace), (l) => out.push(l));
  if (!w.inside) out.push({ x: gate.x - 6, y: gate.y - 14, r: 26, power: 0.75, reach: false });
  const reach = ((REACH.pylon * w.open.reach) / 10_000) * TILE * 1.2;
  const m = Math.ceil(Math.max(reach, LAMP_MOST) / TILE) + 1;
  const powered = litOf(w);
  const at: LampsAt = { pace, bright: lamp(pace), reach, tall: w.open.reach > 100, working, kiln };
  const ty0 = Math.max(0, Math.floor(view.y / TILE) - m);
  const ty1 = Math.min(land.h - 1, Math.ceil((view.y + view.h) / TILE) + m);
  const tx0 = Math.max(0, Math.floor(view.x / TILE) - m);
  const tx1 = Math.min(land.w - 1, Math.ceil((view.x + view.w) / TILE) + m);
  for (let ty = ty0; ty <= ty1; ty++)
    for (let tx = tx0; tx <= tx1; tx++) {
      const i = ty * land.w + tx;
      // Each kind's own lamps and fires, where power reaches it (`KindPage.lamps`).
      if (w.part[i] !== 0) bigLamps(w, i, at, out);
      else if (powered[i] === 1) pageOf(w.kind[i] ?? NONE)?.lamps?.(w, i, tx * TILE + 8, (ty + 1) * TILE, at, out);
    }
  return out;
}

/** Scratch list reused across frames by `eachLamp`. */
const scratch: Lamp[] = [];

/** Whether lamp `l`'s light pool intersects `view`. */
const lampInView = (
  l: Lamp,
  view: { readonly x: number; readonly y: number; readonly w: number; readonly h: number },
): boolean =>
  l.x + l.r >= view.x && l.x - l.r <= view.x + view.w && l.y + l.r >= view.y && l.y - l.r <= view.y + view.h;

/** Emits lamps from one powered tile `i` into `out`. */
function tileLamps(w: Yard, i: number, tx: number, ty: number, at: LampsAt, out: Lamp[]): void {
  const fn = pageOf(w.kind[i] ?? NONE)?.lamps;
  if (!fn) return;
  if (w.part[i] !== 0) {
    const b = pieceBox(w, i);
    fn(w, i, b.x * TILE + (b.w * TILE) / 2, (b.y + b.h) * TILE, at, out);
  } else fn(w, i, tx * TILE + 8, (ty + 1) * TILE, at, out);
}

/**
 * Emits every lamp and fire whose light can reach `view` directly from `L.litTiles` (avoiding
 * full-grid scans every frame).
 */
/** How far the farthest lamp of a yard reaches, in art pixels: its depot's light, a pylon's, any piece's. */
export const lampReach = (w: Yard): number =>
  Math.max(
    ((w.inside?.walls ? REACH.wall : REACH.depot) / 100) * TILE * 1.2,
    ((REACH.pylon * w.open.reach) / 10_000) * TILE * 1.2,
    LAMP_MOST,
  );

export function eachLamp(
  w: Yard,
  L: Layout,
  view: { readonly x: number; readonly y: number; readonly w: number; readonly h: number },
  pace: number,
  working: (i: number) => boolean,
  kiln: (i: number) => boolean,
  emit: (l: Lamp) => void,
): void {
  const { land } = w;
  const bright = lamp(pace);
  const emitIn = (l: Lamp): void => {
    if (lampInView(l, view)) emit(l);
  };
  feedLights(w, bright, emitIn);
  const deck = deckAt(w.site);
  if (w.inside) {
    if (!litAt(w.inside.yard, w.inside.tile)) return;
    const width = land.w * TILE;
    emitIn({ x: width / 2, y: -51, r: 110, power: 0.88, reach: false });
    for (const offset of [-256, -128, 128, 256]) {
      const x = width / 2 + offset;
      if (x > 0 && x < width) emitIn({ x, y: -26, r: 58, power: 0.93, reach: false });
    }
    for (const x of [-7, width + 7])
      for (let y = -56; y < land.h * TILE; y += 80) emitIn({ x, y, r: 30, power: 0.72, reach: false });
  } else if (deck) {
    // The lamps hanging off the girders cast light without extending power.
    const W = deck.width * TILE;
    const H = deck.height * TILE;
    for (const x of [44, W - 44]) {
      emitIn({ x, y: -15, r: 46, power: 0.89, reach: false });
      emitIn({ x, y: H + 13, r: 43, power: 0.61, reach: false });
    }
    for (const x of [-32, W + 32]) for (const y of [58, H - 58]) emitIn({ x, y, r: 49, power: 0.7, reach: false });
  } else if (gateDrawn(L)) emitIn({ x: L.gate.x - 6, y: L.gate.y - 14, r: 26, power: 0.75, reach: false });
  const reach = ((REACH.pylon * w.open.reach) / 10_000) * TILE * 1.2;
  const m = Math.ceil(Math.max(reach, LAMP_MOST) / TILE) + 1;
  const at: LampsAt = { pace, bright, reach, tall: w.open.reach > 100, working, kiln };
  const ty0 = Math.max(0, Math.floor(view.y / TILE) - m);
  const ty1 = Math.min(land.h - 1, Math.ceil((view.y + view.h) / TILE) + m);
  const tx0 = Math.max(0, Math.floor(view.x / TILE) - m);
  const tx1 = Math.min(land.w - 1, Math.ceil((view.x + view.w) / TILE) + m);
  const W = land.w;
  const lits = L.litTiles;
  scratch.length = 0;
  for (let n = 0; n < lits.length; n++) {
    const i = lits[n] ?? 0;
    const tx = i % W;
    const ty = (i - tx) / W;
    if (ty >= ty0 && ty <= ty1 && tx >= tx0 && tx <= tx1) tileLamps(w, i, tx, ty, at, scratch);
  }
  for (let k = 0; k < scratch.length; k++) {
    const l = scratch[k];
    if (l) emitIn(l);
  }
  scratch.length = 0;
}

/** The page's own lights, given out once a frame beside the running yard's lamps: round a yard on its site, a town's lamps and windows; the trap's lantern, and those of the people driving. */
export function pageLights(
  view: { readonly x: number; readonly y: number; readonly w: number; readonly h: number },
  ground: GroundSource,
  emit: (l: Lamp) => void,
): void {
  lightsRound(view, ground, emit);
  outLights(view, emit);
}

/** A piece of more than one tile's lamps, once, from its own tile: from the middle of the foot of its box, where power reaches any of its tiles. */
function bigLamps(w: Yard, i: number, at: LampsAt, out: Lamp[]): void {
  const lamps = drawnFrom(w, i) && litAt(w, i) ? pageOf(w.kind[i] ?? NONE)?.lamps : undefined;
  if (!lamps) return;
  const b = pieceBox(w, i);
  lamps(w, i, b.x * TILE + (b.w * TILE) / 2, (b.y + b.h) * TILE, at, out);
}
