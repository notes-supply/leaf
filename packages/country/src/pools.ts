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
/** Seeds tried for a pool before it is laid as two smaller; a pool of `SMALL` tiles or fewer tries every one. */
const SEEDS_TRIED = 24;
const SMALL = 4;
/**
 * The least pond worth standing beside (13-12, the lead): carried water under it is never a pond of its own inside a plot,
 * but joins water already there or lies along the plot's edge (`poolsOn`).
 */
export const POND_LEAST = 12;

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
    return n >= 24 && n - first >= POND_LEAST && hash(n, 2, salt) < 0.5 ? [first, n - first] : [n];
  }
  const large = Math.min(n, Math.max(LARGE[0], Math.round(n / 2)));
  const ponds = Math.min(3, Math.ceil(large / LARGE[1]));
  const sizes = Array.from({ length: ponds }, (_, k) =>
    k < ponds - 1 ? Math.floor(large / ponds) : large - Math.floor(large / ponds) * (ponds - 1),
  );
  let rest = n - large;
  for (let k = 0; rest > 0; k++) {
    // Medium ones while there is much left, then small ones, none under `POND_LEAST`: the last's few join the one before.
    const size =
      rest > 40 ? 18 + (hashU(salt, k, 0x3ed) % 22) : Math.min(rest, POND_LEAST + (hashU(salt, k, 0x5a1) % 9));
    const take = rest - size < POND_LEAST ? rest : size;
    sizes.push(take);
    rest -= take;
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
// `cuts` says of a pool whether it would close ground off from where the yard reaches it: such a pool is not laid.
export function poolsOn(
  g: SiteGround,
  on: Laying,
  carried: Uint8Array,
  free: (i: number) => boolean,
  n: number,
  salt: number,
  cuts: (tiles: readonly number[]) => boolean = () => false,
): number {
  const near = new Int32Array(4);
  // Seeds in order: beside water that is not carried water first, then the lowest ground; ties by the site's chance.
  const joins = (i: number): number =>
    besideOf(i, g.w, g.h, near).some((j) => j >= 0 && on.water[j] === 1 && carried[j] !== 1) ? 0 : 1;
  const order = Array.from(on.plot.keys())
    .filter(free)
    .map((i) => ({ i, by: joins(i) * 1024 + (g.high[i] ?? 0) + hash(i, 0, salt) * 24 }))
    .toSorted((x, z) => x.by - z.by)
    .map(({ i }) => i);
  let left = n;
  // Apart first; what has no room so is laid against the pools laid, rather than not at all.
  let apart = true;
  const sizes = sizesFor(n, salt);
  // Water under `POND_LEAST` is no pond of its own: it lies beside water already there (a pond just laid, the site's own,
  // or water kept where a piece draws from it), joining it; only where none has room, anywhere, as before.
  const besideWater = (i: number): boolean => besideOf(i, g.w, g.h, near).some((j) => j >= 0 && on.water[j] === 1);
  // Whether a small pool with no room beside water is laid anywhere instead (its water is never left out).
  let anywhere = false;
  for (let k = 0; left > 0; k++) {
    if (sizes.length === 0) {
      if (!apart) break;
      apart = false;
      sizes.push(...sizesFor(left, salt));
    }
    const size = Math.min(left, sizes.shift() ?? 0);
    if (size <= 0) continue;
    const small = size < POND_LEAST;
    const room = new Set(order.filter((i) => free(i) && (!small || anywhere || besideWater(i))));
    if (room.size === 0) {
      // A small pool with no tile beside water is laid anywhere instead: its water is never left out.
      if (small && !anywhere) {
        anywhere = true;
        sizes.unshift(size);
        continue;
      }
      break;
    }
    // The first seeds in order that are free yet, grown to most of the size where they have the room; else the largest grown.
    let best: number[] | null = null;
    let bed: number[] | null = null;
    let t = 0;
    for (const i of order) {
      // A small pool tries every seed it may: it costs little, and the first are often by the pools laid.
      if (t >= SEEDS_TRIED && size > SMALL) break;
      if (!room.has(i)) continue;
      const grown = pond(g, i, size, room, hashU(salt, k, t++));
      // Small water joins what it meets, so it is never laid apart.
      if (!natural(carried, grown, g.w, g.h, apart && !small) || cuts(grown)) continue;
      if (grown.length >= size * 0.75) {
        bed = grown;
        break;
      }
      if (best === null || grown.length > best.length) best = grown;
    }
    bed ??= best;
    if (bed === null || bed.length === 0) {
      // Halved where both halves are ponds still; else laid small, beside water.
      if (Math.floor(size / 2) >= POND_LEAST) sizes.unshift(Math.ceil(size / 2), Math.floor(size / 2));
      else if (!small) sizes.unshift(POND_LEAST - 1, size - (POND_LEAST - 1));
      else if (size > 1) sizes.unshift(Math.ceil(size / 2), Math.floor(size / 2));
      else if (!anywhere) {
        // One tile with no room where it may lie: laid anywhere, never left out.
        anywhere = true;
        sizes.unshift(size);
      }
      continue;
    }
    anywhere = false;
    for (const j of bed) {
      on.water[j] = 1;
      carried[j] = 1;
    }
    left -= bed.length;
    if (bed.length < size) sizes.unshift(size - bed.length);
  }
  return left;
}

/** Each straight shore of a mask over `most` tiles: its tiles in order along it, and the way out of the mask beside them. */
function shoresOver(
  mask: Uint8Array,
  w: number,
  h: number,
  most: number,
): { readonly tiles: readonly number[]; readonly out: number }[] {
  const at = (x: number, z: number): boolean => x >= 0 && z >= 0 && x < w && z < h && mask[z * w + x] === 1;
  const found: { tiles: number[]; out: number }[] = [];
  for (const [ax, sx, sz] of [
    [1, 0, -1],
    [1, 0, 1],
    [0, -1, 0],
    [0, 1, 0],
  ] as const) {
    const lines = ax === 1 ? h : w;
    const along = ax === 1 ? w : h;
    for (let l = 0; l < lines; l++) {
      let run: number[] = [];
      for (let t = 0; t <= along; t++) {
        const [x, z] = ax === 1 ? [t, l] : [l, t];
        if (t < along && at(x, z) && !at(x + sx, z + sz)) {
          run.push(z * w + x);
          continue;
        }
        if (run.length > most) found.push({ tiles: run, out: sz * w + sx });
        run = [];
      }
    }
  }
  return found;
}

/** The most bays and spits a shore pass lays. */
const BREAKS_MOST = 20_000;

/**
 * The last pass over the water carried on (`carried`): every straight shore over `SIDE` tiles is broken till none is
 * left. A bay where the land beside it may take water (`bay`: ground nothing stands on, of the shore's own plot), at
 * the tile nearest its middle that splits it into shores of `SIDE` or fewer; else a spit, a tile of its water turned to
 * land and that tile's water laid alone on the plot's lowest free ground, clear of any other. Adds water and never
 * takes any. Gives how many straight shores over `SIDE` are left, which a test holds at none.
 */
export function shoresOn(
  g: SiteGround,
  on: Laying,
  carried: Uint8Array,
  bay: (i: number, plot: number) => boolean,
): number {
  // Of a shore `n` long, the tiles to break it at, nearest the middle first, each leaving shores of `SIDE` or fewer
  // where one break can; else the middle.
  const placesOf = (n: number): number[] => {
    const all = Array.from({ length: n }, (_, p) => p).toSorted(
      (a, b) => Math.abs(a - (n - 1) / 2) - Math.abs(b - (n - 1) / 2),
    );
    return all.filter((p) => Math.max(p, n - 1 - p) <= SIDE).length > 0
      ? all.filter((p) => Math.max(p, n - 1 - p) <= SIDE)
      : all.filter((p) => p >= SIDE - 1 && p <= n - SIDE);
  };
  const alone = (i: number): boolean => {
    const [x, z] = [i % g.w, Math.floor(i / g.w)];
    for (let dz = -1; dz <= 1; dz++)
      for (let dx = -1; dx <= 1; dx++) {
        const [a, b] = [x + dx, z + dz];
        if (a >= 0 && b >= 0 && a < g.w && b < g.h && on.water[b * g.w + a] === 1) return false;
      }
    return true;
  };
  for (let k = 0; k < BREAKS_MOST; k++) {
    const shore = shoresOver(carried, g.w, g.h, SIDE)[0];
    if (shore === undefined) return 0;
    const places = placesOf(shore.tiles.length);
    const plot = on.plot[shore.tiles[0] ?? 0] ?? 0;
    // A bay: water on the land beside the shore.
    const by = places
      .map((p) => (shore.tiles[p] ?? 0) + shore.out)
      .find((o) => o >= 0 && o < carried.length && bay(o, on.plot[o - shore.out] ?? plot));
    if (by !== undefined) {
      on.water[by] = 1;
      carried[by] = 1;
      continue;
    }
    // A spit: a tile of the shore turned to land, a ford last, its water laid alone where the plot's ground is lowest.
    const at = places.map((p) => shore.tiles[p] ?? 0).find((i) => on.ford[i] !== 1) ?? shore.tiles[places[0] ?? 0] ?? 0;
    const own = on.plot[at] ?? plot;
    const to = Array.from(on.plot.keys())
      .filter((i) => i !== at && bay(i, own) && alone(i))
      .toSorted((a, b) => (g.high[a] ?? 0) - (g.high[b] ?? 0) || a - b)[0];
    if (to === undefined) return shoresOver(carried, g.w, g.h, SIDE).length;
    [on.water[at], carried[at], on.ford[at]] = [0, 0, 0];
    [on.water[to], carried[to]] = [1, 1];
  }
  return shoresOver(carried, g.w, g.h, SIDE).length;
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
