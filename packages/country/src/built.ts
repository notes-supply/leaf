/**
 * What a yard has built, as its land is laid round it (`site.ts`, `relaidParts`): every tile it keeps something on, the
 * ground under them, and what it held of the land it stands on. A yard that has built nothing but its depot and owns no
 * plot but its yard plot is a new yard, which takes a new yard's first land (`first.ts`) instead.
 */
import {
  cellsOf,
  DX,
  DY,
  isBare,
  isItem,
  itemName,
  locked,
  NONE,
  piecesOf,
  plotState,
  reachedPlots,
  SPANS,
  TUNNEL,
  tunnelOf,
  type Wants,
  type Yard,
  YARD_PLOT,
} from "@sequoia-leaf/factory";

import { CLEAR } from "./room.ts";

/** Tiles of the land a yard stands on kept round each tile it built on, with the ground as it was there. */
export const MARGIN = 3;
/** Tiles round what it built within which the land it owned is kept as it was: its room to grow next to what it built. */
export const ROOM = 6;

/** What a yard's owned land holds, as the re-laid land must hold at least as much of (12-10: owned resources are progress). */
export interface Holding {
  readonly deposit: ReadonlyMap<number, number>;
  readonly water: number;
  readonly ford: number;
  readonly trees: number;
}

export interface Built {
  /** The land it stands on: its size, where its tiles are measured from, and its depot's middle. */
  readonly w: number;
  readonly h: number;
  readonly origin: readonly [number, number];
  readonly depot: readonly [number, number];
  /**
   * The tiles laid as they lie: each it keeps something on (a piece, a tunnel's way under, a piece of a plan of the whole
   * yard, a redwood it felled), `MARGIN` round them, and the land it owned within `ROOM` of them.
   */
  readonly kept: Uint8Array;
  /** 1 on each tile something stands on, or will by its plan of the whole yard: water there or beside it is drawn from. */
  readonly stand: Uint8Array;
  /** 1 on each tile of a redwood it felled. */
  readonly felled: Uint8Array;
  /** The ground there, tile by tile, as the land has it. */
  readonly deposit: Uint8Array;
  readonly water: Uint8Array;
  readonly ford: Uint8Array;
  readonly trunk: Uint8Array;
  /**
   * Each tile's plot, by its number, and every plot: its id, name and why, ring, step, price and clearing, its size, what
   * lies on it (`holds`), whether the yard owns it, and whether it is next to what it owns (an `offer`: what it may buy
   * next, or is clearing).
   */
  readonly plot: Uint8Array;
  readonly plots: readonly {
    readonly id: string;
    readonly name: string;
    readonly why: string;
    readonly ring: number;
    readonly step: number;
    readonly price: number;
    readonly clearing: Wants | null;
    readonly tiles: number;
    /** What it was worth (`PlotParts.worth`), where its land keeps it. */
    readonly worth: number | undefined;
    /** Whether it counts as bare land (`isBare`): carried with it when its land is laid again. */
    readonly bare: boolean;
    readonly holds: Holding;
    readonly owned: boolean;
    readonly offer: boolean;
    /** Whether the yard holds anything of it but owns it not: has cleared it or is clearing it. */
    readonly held: boolean;
  }[];
  /** How many tiles it owns. */
  readonly owned: number;
  /** How many pieces its owned land is in, joined across and down: a laying makes no more. */
  readonly pieces: number;
  /** The ring of the plots it could buy next: the least of the plots it does not own that touch its land. */
  readonly next: number;
  /** The lowest step of the plots it could buy now, Infinity where none is for sale: no plot round its land laid again
   * is put up for sale at a lower step (12-12, the lead: a laying never lets a yard buy land at a lower step). */
  readonly lowest: number;
  /** Whether it has built nothing but its depot and owns no plot but its yard plot. */
  readonly fresh: boolean;
  /** Whether it has run at all: a yard made a moment ago, at its first take, has not. */
  readonly ran: boolean;
  /** How far its tunnels run under, where it may build them (0 where not): the ground they reach across. */
  readonly span: number;
}

/** What a yard has built (see the head of this file). */
export function builtOf(y: Yard): Built {
  const { land } = y;
  const { w, h } = land;
  const on = new Uint8Array(w * h);
  const mark = (x: number, z: number): void => {
    if (x >= 0 && z >= 0 && x < w && z < h) on[z * w + x] = 1;
  };
  for (let i = 0; i < w * h; i++) {
    if ((y.kind[i] ?? NONE) === NONE) continue;
    on[i] = 1;
    if (tunnelOf(y, i) < 0) continue;
    const step = land.step[(y.dir[i] ?? 0) & 3] ?? 0;
    for (let n = 1, j = i + step; n <= (y.span[i] ?? 0) && j >= 0 && j < w * h; n++, j += step) on[j] = 1;
  }
  // A saved plan of the whole yard, every tile it would stand on: each piece's tiles, a tunnel's way under too.
  for (const b of y.blueprints)
    if (b?.whole === true && b.site === undefined)
      for (const p of piecesOf(b.pieces)) {
        for (const [x, z] of cellsOf(p)) mark(x, z);
        if (SPANS[p.kind] === 1)
          for (let n = 1; n <= p.span; n++) mark(p.x + (DX[p.dir & 3] ?? 0) * n, p.y + (DY[p.dir & 3] ?? 0) * n);
      }
  const stand = on.slice();
  land.trees.forEach((tiles, t) => {
    if (y.felled[t] === 1) for (const i of tiles) on[i] = 1;
  });
  const felled = new Uint8Array(w * h);
  land.trees.forEach((tiles, t) => {
    if (y.felled[t] === 1) for (const i of tiles) felled[i] = 1;
  });
  const near = grownBy(on, w, h, ROOM);
  const kept = grownBy(on, w, h, MARGIN);
  for (let i = 0; i < w * h; i++) {
    const p = land.plots[land.plot[i] ?? NONE];
    if (near[i] === 1 && p !== undefined && y.plots.includes(p.plot)) kept[i] = 1;
  }
  const held = new Set(reachedPlots(y));
  // The tiles it owns as they lie (12-12, the lead), not the size the rules count them: a laying owns no fewer.
  const owned = land.plot.reduce((n, p) => n + (y.plots.some((q) => q === p) ? 1 : 0), 0);
  // What lies on each plot: each thing in the ground, stream, ford, and its standing redwoods.
  const holds = land.plots.map(() => ({ deposit: new Map<number, number>(), water: 0, ford: 0, trees: 0 }));
  for (let i = 0; i < w * h; i++) {
    const at = holds[land.plot[i] ?? NONE];
    if (at === undefined) continue;
    const d = land.deposit[i] ?? NONE;
    if (d !== NONE) at.deposit.set(d, (at.deposit.get(d) ?? 0) + 1);
    at.water += land.water[i] === 1 ? 1 : 0;
    at.ford += land.water[i] === 1 && land.ford[i] === 1 ? 1 : 0;
  }
  land.trees.forEach((tiles, t) => {
    const at = holds[land.plot[tiles[0] ?? -1] ?? NONE];
    if (at !== undefined && y.felled[t] !== 1) at.trees++;
  });
  const touching = land.plots.filter(
    (p) => !y.plots.includes(p.plot) && land.touch[p.plot]?.some((q) => y.plots.includes(q)) === true,
  );
  const next =
    touching.length > 0
      ? Math.min(...touching.map((p) => p.ring))
      : Math.max(0, ...y.plots.map((p) => land.plots[p]?.ring ?? 0)) + 1;
  const steps = land.plots.flatMap((p) => (plotState(y, p.plot).state === "for sale" ? [p.step] : []));
  const lowest = steps.length > 0 ? Math.min(...steps) : Infinity;
  const fresh =
    y.plots.every((p) => land.plots[p]?.id === YARD_PLOT) &&
    [...held].every((id) => id === YARD_PLOT) &&
    on.every(
      (v, i) => v === 0 || (Math.abs((i % w) - land.depot[0]) <= 1 && Math.abs(Math.floor(i / w) - land.depot[1]) <= 1),
    );
  return {
    w,
    h,
    origin: land.origin,
    depot: land.depot,
    kept,
    stand,
    felled,
    deposit: land.deposit,
    water: land.water,
    ford: land.ford,
    trunk: Uint8Array.from(land.tree, (t) => (t >= 0 ? 1 : 0)),
    plot: land.plot,
    plots: land.plots.map((p) => ({
      id: p.id,
      name: p.name,
      why: p.why,
      ring: p.ring,
      step: p.step,
      price: p.price,
      clearing: p.clearing === null ? null : wantsOf(p.clearing),
      tiles: p.tiles,
      worth: p.worth,
      bare: isBare(land, p.plot),
      holds: holds[p.plot] ?? { deposit: new Map(), water: 0, ford: 0, trees: 0 },
      owned: y.plots.includes(p.plot),
      // Next to what it owns, or held besides: cleared or being cleared.
      offer:
        !y.plots.includes(p.plot) && (land.touch[p.plot]?.some((q) => y.plots.includes(q)) === true || held.has(p.id)),
      held: !y.plots.includes(p.plot) && held.has(p.id),
    })),
    owned,
    pieces: landPieces((i) => y.plots.some((q) => q === land.plot[i]), w, h),
    next,
    lowest,
    fresh,
    ran: y.tick > 0,
    span: locked(y.open, { build: TUNNEL }) === null ? y.open.span : 0,
  };
}

/** A clearing as a land's parts give it, by things' names, from its counts. */
function wantsOf(counts: ArrayLike<number>): Wants {
  const out: Record<string, number> = {};
  for (let k = 0; k < counts.length; k++) if ((counts[k] ?? 0) > 0 && isItem(k)) out[itemName(k)] = counts[k] ?? 0;
  return out;
}

/** The pieces the tiles `mask` says are in, joined across and down. */
export function landPieces(mask: (i: number) => boolean, w: number, h: number): number {
  const seen = new Uint8Array(w * h);
  let n = 0;
  for (let i = 0; i < w * h; i++) {
    if (seen[i] === 1 || !mask(i)) continue;
    n++;
    seen[i] = 1;
    const todo = [i];
    for (let k = 0; k < todo.length; k++) {
      const t = todo[k] ?? 0;
      const [x, z] = [t % w, Math.floor(t / w)];
      for (const j of [x > 0 ? t - 1 : -1, x < w - 1 ? t + 1 : -1, z > 0 ? t - w : -1, z < h - 1 ? t + w : -1])
        if (j >= 0 && seen[j] === 0 && mask(j)) {
          seen[j] = 1;
          todo.push(j);
        }
    }
  }
  return n;
}

/** A mask grown by `k` tiles every way, corners and all. */
export function grownBy(mask: Uint8Array, w: number, h: number, k: number): Uint8Array {
  const across = new Uint8Array(w * h);
  for (let z = 0; z < h; z++)
    for (let x = 0; x < w; x++)
      for (let d = -k; d <= k; d++)
        if (x + d >= 0 && x + d < w && mask[z * w + x + d] === 1) {
          across[z * w + x] = 1;
          break;
        }
  const out = new Uint8Array(w * h);
  for (let z = 0; z < h; z++)
    for (let x = 0; x < w; x++)
      for (let d = -k; d <= k; d++)
        if (z + d >= 0 && z + d < h && across[(z + d) * w + x] === 1) {
          out[z * w + x] = 1;
          break;
        }
  return out;
}

/** The box round a mask's tiles, or null for none. */
export function boxOf(mask: Uint8Array, w: number): { x: number; y: number; w: number; h: number } | null {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -1, -1];
  for (let i = 0; i < mask.length; i++) {
    if (mask[i] !== 1) continue;
    const [x, z] = [i % w, Math.floor(i / w)];
    [x0, y0, x1, y1] = [Math.min(x0, x), Math.min(y0, z), Math.max(x1, x), Math.max(y1, z)];
  }
  return x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

/** How much wider than deep the box a yard's land needs is laid out, as the world's yard boxes are. */
const ASPECT = 4 / 3;

/**
 * The box a built yard needs on a site: round what it built and the ground kept round it, with `CLEAR` tiles all round;
 * and room for all the land it owns, laid out `ASPECT` wide (its land grows from what it built into that room). A site's
 * yard box lies wholly on its own land, so one that holds this holds the yard.
 */
export function builtNeeds(b: Built): { readonly w: number; readonly h: number } {
  const box = boxOf(b.kept, b.w) ?? { w: 3, h: 3 };
  // Room for all the land it owns and the plots it could buy, each carried whole (12-11, the lead).
  const land = b.owned + b.plots.reduce((n, p) => n + (p.offer ? p.tiles : 0), 0);
  const deep = Math.ceil(Math.sqrt(land / ASPECT));
  const wide = Math.ceil(land / Math.max(1, deep));
  return { w: Math.max(box.w + 2 * CLEAR, wide), h: Math.max(box.h + 2 * CLEAR, deep) };
}
