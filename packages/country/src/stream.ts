/**
 * The stamp's stream carried on. On the guild land the stream runs off
 * the map's edge; on a site, where it leaves the stamp onto the site's own ground it runs on, as wide
 * as it was (two tiles), wandering a tile aside now and then, with a ford every `FORD_EVERY` tiles,
 * and ends in a pool `RUN` tiles or so out: sooner where the outline's edge or the stamp comes within
 * `MARGIN` tiles. So it rises and ends inside the site instead of stopping at the stamp's edge, and
 * the natural plots by it have a bank for waterwheels. What it lays is the stream for every rule.
 */
import { hash } from "@sequoia-leaf/core/plane.ts";
import { NONE } from "@sequoia-leaf/factory";

import type { SiteGround } from "./ground.ts";
import { besideOf } from "./grow.ts";
import type { Laying } from "./stamp.ts";

/** The fewest tiles the stream runs on, and how many more it may. */
const RUN = [10, 16] as const;
/** Tiles kept between the stream and the outline's edge or another plot of the stamp. */
const MARGIN = 3;
/** Tiles between fords. */
const FORD_EVERY = 12;
/** How far across a pool is, from its middle: a little over two tiles. */
const POOL = 2.6;

/** East, south, west, north. */
const WAYS = [
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1],
] as const;

/** Where the stream leaves the stamp: its first tile past the stamp (the one furthest west or north of its width), the way it runs, and how wide it is. */
interface Mouth {
  readonly x: number;
  readonly y: number;
  readonly way: number;
  readonly wide: number;
}

/** The places the stamp's stream leaves it: a tile of stream at the stamp's edge whose tile behind is stream too and whose tile ahead is no plot's. */
function mouthsOf(on: Laying, h: number): Mouth[] {
  const mouths: Mouth[] = [];
  const w = on.w;
  const stream = (x: number, y: number): boolean =>
    x >= 0 && y >= 0 && x < w && y < h && on.water[y * w + x] === 1 && on.plot[y * w + x] !== NONE;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      WAYS.forEach(([dx, dy], way) => {
        const [ax, ay] = [x + dx, y + dy];
        if (!stream(x, y) || !stream(x - dx, y - dy) || ax < 0 || ay < 0 || ax >= w || ay >= h) return;
        if (on.plot[ay * w + ax] !== NONE) return;
        // The first tile of its width: the one with no such tile before it across the way it runs.
        const [bx, by] = [x - Math.abs(dy), y - Math.abs(dx)];
        if (stream(bx, by) && on.plot[(by + dy) * w + bx + dx] === NONE) return;
        let wide = 1;
        while (wide < 2 && stream(x + Math.abs(dy) * wide, y + Math.abs(dx) * wide)) wide++;
        mouths.push({ x: ax, y: ay, way, wide });
      });
  return mouths;
}

/** Carries the stamp's stream on from each place it leaves the stamp, into the land's arrays. */
export function streamOn(on: Laying, g: SiteGround, salt: number): void {
  const may = mayOf(on, g);
  for (const [k, mouth] of mouthsOf(on, g.h).entries()) {
    const run = RUN[0] + Math.floor(hash(k, mouth.x * 4096 + mouth.y, salt) * RUN[1]);
    runOn(on, g, mouth, { k, run, may }, salt);
  }
}

/** The fewest tiles a new yard's stream runs each way from where it is laid, and how many more it may. */
const THROUGH = [16, 12] as const;

/**
 * A new yard's stream (`first.ts`), through one of `tiles` (a plot's): the tile clear enough of the outline's edge and
 * the yard plot (`MARGIN`) for the stream's width, as near the depot as `near` (squared) and no nearer where one is,
 * else the furthest; the `pick`th of them in that order. Two tiles wide, it runs both ways from there across the line to the depot (south where the tile
 * lies east or west of it, else east), wandering as a carried-on stream does, a pool at each end. Gives the tiles laid.
 */
export function streamThrough(
  on: Laying,
  g: SiteGround,
  tiles: readonly number[],
  depot: readonly [number, number],
  near: number,
  salt: number,
  pick = 0,
): number {
  const may = mayOf(on, g);
  const far = (i: number): number => ((i % g.w) - depot[0]) ** 2 + (Math.floor(i / g.w) - depot[1]) ** 2;
  const across = (i: number): 0 | 1 => {
    const [dx, dy] = [(i % g.w) - depot[0], Math.floor(i / g.w) - depot[1]];
    return Math.abs(dx) >= Math.abs(dy) ? 1 : 0;
  };
  const room = tiles.filter((i) => may(i, MARGIN) && may(i + (across(i) === 1 ? 1 : g.w), MARGIN));
  const at = room.toSorted((a, b) => {
    const [fa, fb] = [far(a) >= near, far(b) >= near];
    return fa !== fb ? (fa ? -1 : 1) : fa ? far(a) - far(b) || a - b : far(b) - far(a) || a - b;
  })[pick];
  if (at === undefined) return 0;
  // Of the two ways across, the one with the more room both ways, straight: across the line to the depot where alike.
  const [x0, y0] = [at % g.w, Math.floor(at / g.w)];
  const room1 = (way: number): number => {
    const [dx, dy] = WAYS[way] ?? [0, 1];
    let n = 0;
    while (n < THROUGH[0] + THROUGH[1] && may((y0 + dy * n) * g.w + x0 + dx * n, MARGIN)) n++;
    return n;
  };
  const roomOf = (way: 0 | 1): number => Math.min(room1(way), room1(way + 2));
  const way = roomOf(across(at)) >= roomOf(across(at) === 1 ? 0 : 1) ? across(at) : across(at) === 1 ? 0 : 1;
  const before = on.water.reduce((n, v) => n + v, 0);
  const [dx, dy] = WAYS[way];
  const [x, y] = [at % g.w, Math.floor(at / g.w)];
  [
    { x, y, way, wide: 2 },
    { x: x - dx, y: y - dy, way: way + 2, wide: 2 },
  ].forEach((mouth, k) => {
    const run = THROUGH[0] + Math.floor(hash(k, way, salt) * THROUGH[1]);
    runOn(on, g, mouth, { k, run, may }, salt);
  });
  return on.water.reduce((n, v) => n + v, 0) - before;
}

/** The most pools laid beside a new yard's stream for banks. */
const POOLS_MOST = 10;
/** Tiles between the middles of two pools beside the stream. */
const POOLS_APART = 5;

/**
 * Pools beside a new yard's stream on one of `tiles` (its plot's), each joining it, till those tiles have `banks`
 * banks on the yard's side (`side`: dry tiles beside the stream a belt reaches from the yard plot, where a waterwheel
 * stands), as the guild's Millpond widens its stream. Gives how many banks they have.
 */
export function poolsFor(
  on: Laying,
  g: SiteGround,
  tiles: readonly number[],
  banks: number,
  salt: number,
  side: () => Uint8Array,
): number {
  const may = mayOf(on, g);
  const near = new Int32Array(4);
  const bank = (i: number): boolean =>
    on.water[i] === 0 && besideOf(i, g.w, g.h, near).some((j) => j >= 0 && on.water[j] === 1);
  // Banks on the yard's side, reached without crossing the stream, as a waterwheel there is built.
  const count = (): number => {
    const by = side();
    return tiles.filter((i) => by[i] === 1 && bank(i)).length;
  };
  const laid: number[] = [];
  const mine = new Set(tiles);
  for (let k = 0; k < POOLS_MOST && count() < banks; k++) {
    // A dry tile two from the stream, clear of the edge and the yard, apart from the pools laid; the first by the site's chance.
    const steps = clearOf(on, g, (i) => on.water[i] === 1);
    const at = tiles
      .filter((i) => steps[i] === 2 && may(i, MARGIN))
      .filter((i) =>
        laid.every(
          (j) => ((i % g.w) - (j % g.w)) ** 2 + (Math.floor(i / g.w) - Math.floor(j / g.w)) ** 2 >= POOLS_APART ** 2,
        ),
      )
      .toSorted((a, b) => hash(a, k, salt) - hash(b, k, salt))[0];
    if (at === undefined) break;
    laid.push(at);
    // On the stream's plot alone: a pool on another plot takes that plot's room.
    pool(on, g, (i) => may(i, MARGIN) && mine.has(i), at % g.w, Math.floor(at / g.w));
  }
  return count();
}

/** Whether the `s`th tile of a run may be stream: clear of the outline's edge, and of the plots laid already but where it leaves them. */
function mayOf(on: Laying, g: SiteGround): (i: number, s: number) => boolean {
  const edge = clearOf(on, g, (i) => g.inside[i] !== 1);
  const stamp = clearOf(on, g, (i) => on.plot[i] !== NONE);
  return (i, s) => (edge[i] ?? 0) >= MARGIN && (stamp[i] ?? 0) >= Math.min(s + 1, MARGIN);
}

/** Runs a stream on from a mouth `run` tiles, or until `may` stops it, with a pool where it ends. */
function runOn(
  on: Laying,
  g: SiteGround,
  mouth: Mouth,
  { k, run, may }: { k: number; run: number; may: (i: number, s: number) => boolean },
  salt: number,
): void {
  const [dx, dy] = WAYS[mouth.way] ?? [0, 1];
  const [ax, ay] = [Math.abs(dy), Math.abs(dx)];
  let [x, y, aside, lean] = [mouth.x, mouth.y, 0, hash(k, 1, salt) < 0.5 ? -1 : 1];
  let last: [number, number] | null = null;
  for (let s = 0; s < run; s++) {
    const tiles = Array.from({ length: mouth.wide }, (_, t) => (y + ay * (aside + t)) * on.w + x + ax * (aside + t));
    if (!tiles.every((i) => may(i, s))) break;
    for (const i of tiles) {
      on.water[i] = 1;
      on.ford[i] = s % FORD_EVERY === FORD_EVERY >> 1 ? 1 : 0;
    }
    last = [x + ax * (aside + (mouth.wide - 1) / 2), y + ay * (aside + (mouth.wide - 1) / 2)];
    [x, y] = [x + dx, y + dy];
    if (s % 3 === 2 && hash(s, k, salt + 7) < 0.45) {
      if (hash(s, k, salt + 11) < 0.25) lean = -lean;
      aside += lean;
    }
  }
  if (last !== null) pool(on, g, (i) => may(i, MARGIN), last[0] + dx * POOL, last[1] + dy * POOL);
}

/** A round pool of stream round a point, on the tiles `may` says are clear enough for it. */
function pool(on: Laying, g: SiteGround, may: (i: number) => boolean, cx: number, cy: number): void {
  for (let y = Math.floor(cy - POOL); y <= Math.ceil(cy + POOL); y++)
    for (let x = Math.floor(cx - POOL); x <= Math.ceil(cx + POOL); x++) {
      const i = y * on.w + x;
      if (x < 0 || y < 0 || x >= on.w || y >= g.h || (x - cx) ** 2 + (y - cy) ** 2 > POOL * POOL) continue;
      if (may(i)) on.water[i] = 1;
    }
}

/** Steps from each tile to the nearest tile `from` says, at most 255: how clear of them it is. */
function clearOf(on: Laying, g: SiteGround, from: (i: number) => boolean): Uint8Array {
  const n = on.w * g.h;
  const far = new Uint8Array(n).fill(255);
  const todo: number[] = [];
  for (let i = 0; i < n; i++)
    if (from(i)) {
      far[i] = 0;
      todo.push(i);
    }
  for (let k = 0; k < todo.length; k++) {
    const t = todo[k] ?? 0;
    const [x, y] = [t % on.w, Math.floor(t / on.w)];
    for (const [dx, dy] of WAYS) {
      const [nx, ny] = [x + dx, y + dy];
      const j = ny * on.w + nx;
      if (nx < 0 || ny < 0 || nx >= on.w || ny >= g.h || (far[j] ?? 0) <= (far[t] ?? 0) + 1) continue;
      far[j] = (far[t] ?? 0) + 1;
      todo.push(j);
    }
  }
  return far;
}
