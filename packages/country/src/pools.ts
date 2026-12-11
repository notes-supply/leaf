/**
 * The look of a re-laid yard's land (12-11): water carried on by count laid as natural ponds, and the land kept round
 * what it built given an uneven, rounded edge. Natural means measured on the shore: no straight shore over `SIDE`
 * tiles, and a pool fills under `FILL` of its box. About half the water goes into one to three large ponds with bays
 * and spits, the rest into medium and small ones (`sizesFor`).
 */
import { hash, hashU } from "@sequoia-leaf/core/plane.ts";

import { blob } from "./deposits.ts";
import type { SiteGround } from "./ground.ts";
import { besideOf } from "./grow.ts";
import type { Laying } from "./room.ts";

/** The longest straight shore a pool may have. */
export const SIDE = 6;
/** The most of its box a pool may fill. */
const FILL = 0.8;
/** The fewest and most tiles of a large pond; carried water under `ONE_OR_TWO` tiles is one pool or two. */
const LARGE = [60, 160] as const;
const ONE_OR_TWO = 60;
/** Seeds tried for a pool before it is laid as two smaller. */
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

/** The sizes of the pools `n` tiles of carried water are laid as: large first, then medium and small. */
export function sizesFor(n: number, salt: number): number[] {
  if (n < ONE_OR_TWO) {
    const first = Math.ceil(n * (0.55 + 0.2 * hash(n, 1, salt)));
    return n >= 24 && hash(n, 2, salt) < 0.5 ? [first, n - first] : [n];
  }
  const large = Math.min(n, Math.max(LARGE[0], Math.round(n / 2)));
  const ponds = Math.min(3, Math.ceil(large / LARGE[1]));
  const sizes = Array.from({ length: ponds }, (_, k) =>
    k < ponds - 1 ? Math.floor(large / ponds) : large - Math.floor(large / ponds) * (ponds - 1),
  );
  let rest = n - large;
  for (let k = 0; rest > 0; k++) {
    // Medium ones while there is much left, then small.
    const size = rest > 40 ? 18 + (hashU(salt, k, 0x3ed) % 22) : Math.min(rest, 6 + (hashU(salt, k, 0x5a1) % 9));
    sizes.push(Math.min(size, rest));
    rest -= Math.min(size, rest);
  }
  return sizes;
}

/**
 * A pond of `size` tiles of `room` round a seed: grown a tile at a time, the nearest first, nearness swelling and
 * shrinking round it (`wave`), so its shore has bays and spits.
 */
function pond(g: SiteGround, seed: number, size: number, room: ReadonlySet<number>, salt: number): number[] {
  if (size < 12) return blob(g.w, g.h, seed, size, room, salt);
  const [cx, cz] = [seed % g.w, Math.floor(seed / g.w)];
  const every = 3 + Math.sqrt(size) / 3;
  const far = (i: number): number => {
    const [x, z] = [i % g.w, Math.floor(i / g.w)];
    return ((x - cx) ** 2 + (z - cz) ** 2) * (0.45 + 1.1 * wave(x, z, salt, every)) * (0.9 + 0.2 * hash(i, 3, salt));
  };
  const reach = size * 1.6;
  const bed = new Set([seed]);
  const edge = new Map<number, number>();
  const near = new Int32Array(4);
  const add = (i: number): void => {
    for (const j of besideOf(i, g.w, g.h, near))
      if (
        j >= 0 &&
        room.has(j) &&
        !bed.has(j) &&
        !edge.has(j) &&
        ((j % g.w) - cx) ** 2 + (Math.floor(j / g.w) - cz) ** 2 <= reach
      )
        edge.set(j, far(j));
  };
  add(seed);
  while (bed.size < size && edge.size > 0) {
    let best = -1;
    let at = Infinity;
    for (const [j, f] of edge)
      if (f < at) {
        [best, at] = [j, f];
      }
    edge.delete(best);
    bed.add(best);
    add(best);
  }
  return [...bed];
}

/**
 * Whether a pool's tiles, laid with the water carried on so far (`carried`), keep the shore natural round it: a tile of
 * land between it and any other pool carried on (`apart`), so each keeps its own size and shore.
 */
function natural(carried: Uint8Array, bed: readonly number[], w: number, h: number, apart: boolean): boolean {
  const near = new Int32Array(4);
  if (apart && bed.some((i) => besideOf(i, w, h, near).some((j) => j >= 0 && carried[j] === 1))) return false;
  const xs = bed.map((i) => i % w);
  const zs = bed.map((i) => Math.floor(i / w));
  const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
  if (bed.length >= 6 && bed.length / ((x1 - x0 + 1) * (z1 - z0 + 1)) >= FILL) return false;
  // The water round it, a window wide enough to hold any shore it could join.
  const [ax, az] = [Math.max(0, x0 - SIDE - 2), Math.max(0, z0 - SIDE - 2)];
  const [bw, bh] = [Math.min(w, x1 + SIDE + 3) - ax, Math.min(h, z1 + SIDE + 3) - az];
  const window = new Uint8Array(bw * bh);
  for (let z = 0; z < bh; z++) for (let x = 0; x < bw; x++) window[z * bw + x] = carried[(z + az) * w + x + ax] ?? 0;
  for (const i of bed) window[(Math.floor(i / w) - az) * bw + (i % w) - ax] = 1;
  return straightSide(window, bw, bh) <= SIDE;
}

/**
 * Lays `n` tiles of water carried on as ponds on the tiles `free` allows, in the sizes `sizesFor` gives: each grown
 * round a seed (`pond`), seeded first beside water already there (the site's own, or water kept where a piece draws from
 * it), so it widens that water's banks, else in the lowest ground; each natural (`natural`), else tried from another
 * seed, and laid as two of half the size where none is. Marks each tile in `carried`. Gives how many it found no room for.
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
  // Apart first; what has no room so is laid against the pools laid, rather than not at all.
  let apart = true;
  const sizes = sizesFor(n, salt);
  for (let k = 0; left > 0; k++) {
    if (sizes.length === 0) {
      if (!apart) break;
      apart = false;
      sizes.push(...sizesFor(left, salt));
    }
    const size = Math.min(left, sizes.shift() ?? 0);
    if (size <= 0) continue;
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
    // Grown to most of its size where it has the room, else smaller; natural either way.
    const beds = seeds
      .map(({ i }, t) => pond(g, i, size, room, hashU(salt, k, t)))
      .filter((b) => natural(carried, b, g.w, g.h, apart));
    const bed = beds.find((b) => b.length >= size * 0.75) ?? beds.toSorted((a, b) => b.length - a.length)[0];
    if (bed === undefined || bed.length === 0) {
      if (size > 1) sizes.unshift(Math.ceil(size / 2), Math.floor(size / 2));
      continue;
    }
    for (const j of bed) {
      on.water[j] = 1;
      carried[j] = 1;
    }
    left -= bed.length;
    if (bed.length < size) sizes.unshift(size - bed.length);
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
