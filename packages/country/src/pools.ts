/**
 * The look of a re-laid yard's land (12-11): water carried on by count laid as natural pools, and the land kept round
 * what it built given an uneven, rounded edge. Natural means measured: no straight side of water over `SIDE` tiles, no
 * water two tiles deep over `SIDE` tiles long (a canal, a comb's tooth, a box), and a pool fills under `FILL` of its box.
 */
import { hash, hashU } from "@sequoia-leaf/core/plane.ts";

import { blob } from "./deposits.ts";
import type { SiteGround } from "./ground.ts";
import { besideOf } from "./grow.ts";
import type { Laying } from "./room.ts";

/** The longest straight side, and the longest run two tiles deep, a pool may have. */
export const SIDE = 6;
/** The most of its box a pool may fill. */
const FILL = 0.8;
/** The most tiles one pool takes. */
const POOL_MOST = 28;
/** Seeds tried for a pool before it is laid smaller. */
const SEEDS_TRIED = 24;

/**
 * The longest straight side of a mask's tiles: a run along a row (or column) of tiles each with no tile of the mask on
 * the same side of it.
 */
export function straightSide(mask: Uint8Array, w: number, h: number): number {
  const at = (x: number, z: number): boolean => x >= 0 && z >= 0 && x < w && z < h && mask[z * w + x] === 1;
  let most = 0;
  for (const [ax, , sx, sz] of [
    [1, 0, 0, -1],
    [1, 0, 0, 1],
    [0, 1, -1, 0],
    [0, 1, 1, 0],
  ] as const) {
    const lines = ax === 1 ? h : w;
    const along = ax === 1 ? w : h;
    for (let l = 0; l < lines; l++) {
      let run = 0;
      for (let t = 0; t < along; t++) {
        const [x, z] = ax === 1 ? [t, l] : [l, t];
        run = at(x, z) && !at(x + sx, z + sz) ? run + 1 : 0;
        most = Math.max(most, run);
      }
    }
  }
  return most;
}

/** The longest run of a mask two tiles deep, across or down: the long side of the largest rectangle of it two tiles or more each way. */
export function deepRun(mask: Uint8Array, w: number, h: number): number {
  let most = 0;
  for (let z = 0; z + 1 < h; z++) {
    let run = 0;
    for (let x = 0; x < w; x++) {
      run = mask[z * w + x] === 1 && mask[(z + 1) * w + x] === 1 ? run + 1 : 0;
      most = Math.max(most, run);
    }
  }
  for (let x = 0; x + 1 < w; x++) {
    let run = 0;
    for (let z = 0; z < h; z++) {
      run = mask[z * w + x] === 1 && mask[z * w + x + 1] === 1 ? run + 1 : 0;
      most = Math.max(most, run);
    }
  }
  return most;
}

/** Whether a pool's tiles, laid with the water carried on so far (`carried`), keep the water natural round it. */
function natural(carried: Uint8Array, bed: readonly number[], w: number, h: number): boolean {
  const xs = bed.map((i) => i % w);
  const zs = bed.map((i) => Math.floor(i / w));
  const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
  if (bed.length >= 6 && bed.length / ((x1 - x0 + 1) * (z1 - z0 + 1)) >= FILL) return false;
  // The water round it, a window wide enough to hold any run it could join.
  const [ax, az] = [Math.max(0, x0 - SIDE - 2), Math.max(0, z0 - SIDE - 2)];
  const [bw, bh] = [Math.min(w, x1 + SIDE + 3) - ax, Math.min(h, z1 + SIDE + 3) - az];
  const window = new Uint8Array(bw * bh);
  for (let z = 0; z < bh; z++) for (let x = 0; x < bw; x++) window[z * bw + x] = carried[(z + az) * w + x + ax] ?? 0;
  for (const i of bed) window[(Math.floor(i / w) - az) * bw + (i % w) - ax] = 1;
  return straightSide(window, bw, bh) <= SIDE && deepRun(window, bw, bh) <= SIDE;
}

/**
 * Lays `n` tiles of water carried on as pools on the tiles `free` allows: each grown round a seed with a little noise
 * (`blob`), seeded first beside water already there (the site's own, or water kept where a piece draws from it), so it
 * widens that water's banks, else in the lowest ground; each pool natural (`natural`), else tried from another seed, and
 * laid smaller where none is. Marks each tile in `carried`. Gives how many it found no room for.
 */
export function poolsOn(
  g: SiteGround,
  on: Laying,
  carried: Uint8Array,
  free: (i: number) => boolean,
  n: number,
  salt: number,
): number {
  const near = new Int32Array(4);
  let left = n;
  let size = Math.min(left, POOL_MOST);
  for (let k = 0; left > 0 && size > 0; k++) {
    const spots = Array.from(on.plot.keys()).filter(free);
    if (spots.length === 0) break;
    const room = new Set(spots);
    // Beside water that is not carried water first, then the lowest ground; ties by the site's chance.
    const joins = (i: number): number =>
      besideOf(i, g.w, g.h, near).some((j) => j >= 0 && on.water[j] === 1 && carried[j] !== 1) ? 0 : 1;
    const seeds = spots
      .map((i) => ({ i, by: joins(i) * 1024 + (g.high[i] ?? 0) + hash(i, k, salt) * 24 }))
      .toSorted((a, b) => a.by - b.by)
      .slice(0, SEEDS_TRIED);
    const bed = seeds
      .map(({ i }, t) => blob(g.w, g.h, i, Math.min(size, left), room, hashU(salt, k, t)))
      .find((b) => natural(carried, b, g.w, g.h));
    if (bed === undefined) {
      size = Math.floor(size / 2);
      continue;
    }
    for (const j of bed) {
      on.water[j] = 1;
      carried[j] = 1;
    }
    left -= bed.length;
    size = Math.min(left, POOL_MOST);
  }
  return left;
}

/** A smooth number from 0 to 1 over the site, a lattice of hashes `every` tiles apart blended between. */
export function wave(x: number, y: number, salt: number, every: number): number {
  const [fx, fy] = [x / every, y / every];
  const [x0, y0] = [Math.floor(fx), Math.floor(fy)];
  const [tx, ty] = [fx - x0, fy - y0];
  const [sx, sy] = [tx * tx * (3 - 2 * tx), ty * ty * (3 - 2 * ty)];
  const at = (i: number, j: number): number => hashU(x0 + i, y0 + j, salt) / 2 ** 32;
  const top = at(0, 0) + (at(1, 0) - at(0, 0)) * sx;
  return top + (at(0, 1) + (at(1, 1) - at(0, 1)) * sx - top) * sy;
}

/** The fewest and most tiles the edge of the land kept round what a yard built is grown out by (a yard's room by its depot alone: `SLIGHT`), and how far apart its bulges are. */
const EDGE = [1.5, 5] as const;
export const SLIGHT = [0.5, 2.5] as const;
const EDGE_EVERY = 6;

/**
 * Grows the land kept round what a yard built (`own`) out by an uneven, rounded edge: each tile of the outline within a
 * distance of it that swells and shrinks along the edge (`EDGE`), so the edge has no straight side and no square
 * corner. Adds land and never takes any; no water.
 */
export function roundedOut(
  g: SiteGround,
  on: Laying,
  own: Uint8Array,
  salt: number,
  edge: readonly [number, number] = EDGE,
): void {
  const r = Math.ceil(edge[1]);
  let [x0, x1, z0, z1] = [g.w, -1, g.h, -1];
  for (let i = 0; i < own.length; i++)
    if (own[i] === 1) {
      const [x, z] = [i % g.w, Math.floor(i / g.w)];
      [x0, x1, z0, z1] = [Math.min(x0, x), Math.max(x1, x), Math.min(z0, z), Math.max(z1, z)];
    }
  const add: number[] = [];
  for (let z = Math.max(0, z0 - r); z <= Math.min(g.h - 1, z1 + r); z++)
    for (let x = Math.max(0, x0 - r); x <= Math.min(g.w - 1, x1 + r); x++) {
      const i = z * g.w + x;
      if (own[i] === 1 || g.inside[i] !== 1 || on.water[i] === 1) continue;
      const reach = edge[0] + (edge[1] - edge[0]) * wave(x, z, salt, EDGE_EVERY);
      const most = reach * reach;
      let found = false;
      for (let dz = -r; dz <= r && !found; dz++)
        for (let dx = -r; dx <= r; dx++) {
          const [a, b] = [x + dx, z + dz];
          if (dx * dx + dz * dz <= most && a >= 0 && b >= 0 && a < g.w && b < g.h && own[b * g.w + a] === 1) {
            found = true;
            break;
          }
        }
      if (found) add.push(i);
    }
  for (const i of add) own[i] = 1;
}

/** The longest straight side a re-laid yard's land keeps where it may grow, and the most bumps laid to keep it so. */
const OWN_SIDE = 8;
const BUMPS_MOST = 400;

/** Each straight side of a mask over `most` tiles: its middle tile, and the tile beside it outside the mask. */
function sidesOver(
  mask: Uint8Array,
  w: number,
  h: number,
  most: number,
): { readonly at: number; readonly out: number }[] {
  const at = (x: number, z: number): boolean => x >= 0 && z >= 0 && x < w && z < h && mask[z * w + x] === 1;
  const found: { at: number; out: number }[] = [];
  for (const [ax, sx, sz] of [
    [1, 0, -1],
    [1, 0, 1],
    [0, -1, 0],
    [0, 1, 0],
  ] as const) {
    const lines = ax === 1 ? h : w;
    const along = ax === 1 ? w : h;
    for (let l = 0; l < lines; l++) {
      let run = 0;
      for (let t = 0; t <= along; t++) {
        const [x, z] = ax === 1 ? [t, l] : [l, t];
        if (t < along && at(x, z) && !at(x + sx, z + sz)) {
          run++;
          continue;
        }
        if (run > most) {
          const m = t - 1 - (run >> 1);
          const [mx, mz] = ax === 1 ? [m, l] : [l, m];
          found.push({ at: mz * w + mx, out: (mz + sz) * w + mx + sx });
        }
        run = 0;
      }
    }
  }
  return found;
}

/**
 * Breaks each straight side of a re-laid yard's land over `OWN_SIDE` tiles with a bump of land at its middle, a few
 * tiles round with a little noise (`blob`), till none is left that it may grow over (the outline's edge, water). Adds
 * land and never takes any.
 */
export function bumped(g: SiteGround, on: Laying, own: Uint8Array, salt: number, size = 4): void {
  const tried = new Set<number>();
  for (let k = 0; k < BUMPS_MOST; k++) {
    const side = sidesOver(own, g.w, g.h, OWN_SIDE).find((s) => !tried.has(s.at));
    if (side === undefined) return;
    tried.add(side.at);
    const free = (i: number): boolean => i >= 0 && own[i] === 0 && g.inside[i] === 1 && on.water[i] === 0;
    if (!free(side.out)) continue;
    const [ox, oz] = [side.out % g.w, Math.floor(side.out / g.w)];
    const room = new Set<number>();
    for (let z = Math.max(0, oz - 3); z <= Math.min(g.h - 1, oz + 3); z++)
      for (let x = Math.max(0, ox - 3); x <= Math.min(g.w - 1, ox + 3); x++)
        if (free(z * g.w + x)) room.add(z * g.w + x);
    for (const i of blob(g.w, g.h, side.out, size + (hashU(salt, k, 0xb0b) % (size + 2)), room, hashU(salt, k, 0xb1b)))
      own[i] = 1;
  }
}
