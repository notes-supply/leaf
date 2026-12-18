/**
 * Where power reaches. It reaches out from the depot, and from every pylon joined to the depot
 * through other pylons (a kind that `reaches`); each marks the tiles within its reach. It is worked out once after a change
 * that may move it, when next read (`litOf`), however many pieces the change was.
 */
import { REACH } from "./content/machines.ts";
import { lit, pieceOf } from "./sizes.ts";
import { NONE, REACHES } from "./tables.ts";
import { changed, type Yard } from "./yard.ts";

/**
 * A reach in hundredths of a tile, made `percent` per cent as far, as the whole number its square may
 * be: a tile is within it when the square of its distance is no more.
 */
export const squared = (r: number, percent = 100): number => Math.floor((r * percent) ** 2 / 100_000_000);
/** Whether a whole-tile offset is within a reach given as `squared` gives it. */
const within = (dx: number, dy: number, r2: number): boolean => dx * dx + dy * dy <= r2;

/** Marks the tiles within a reach (`squared`) of (px, py). */
function mark(y: Yard, px: number, py: number, r2: number): void {
  const { w, h } = y.land;
  const most = Math.floor(Math.sqrt(r2));
  for (let ty = Math.max(0, py - most); ty <= Math.min(h - 1, py + most); ty++)
    for (let tx = Math.max(0, px - most); tx <= Math.min(w - 1, px + most); tx++)
      if (within(tx - px, ty - py, r2)) y.lit[ty * w + tx] = 1;
}

/** The nearest connection to the grid. A Factory has a continuous rail on each wall.
 * Use the same point for pylon cables, cards and the reach test. */
export function powerRoot(y: Yard, i: number): number {
  const { w, h, depot } = y.land;
  if (!y.inside?.walls) return depot[1] * w + depot[0];
  const x = i % w,
    z = Math.floor(i / w);
  const nearest = Math.min(x, w - 1 - x, z, h - 1 - z);
  if (nearest === z) return x;
  if (nearest === x) return z * w;
  return nearest === h - 1 - z ? (h - 1) * w + x : (z + 1) * w - 1;
}

export const rootReach = (y: Yard): number => (y.inside?.walls ? REACH.wall : REACH.depot);

/** Works out which tiles have power, and so the plumbing too. */
export function repower(y: Yard): Uint8Array {
  const { land } = y;
  const [cx, cy] = land.depot;
  const reach = squared(REACH.pylon, y.open.reach);
  const link = squared(REACH.link, y.open.reach);
  y.lit.fill(0);
  const wall = y.inside?.walls ? y.inside : null;
  if (wall) {
    if (!litAt(wall.yard, wall.tile)) {
      y.powered = true;
      changed(y);
      return y.lit;
    }
    const band = Math.floor(REACH.wall / 100);
    const { w, h } = land;
    y.lit.fill(1);
    // Only the rectangle beyond all four rails needs pylons.
    if (w > 2 * (band + 1))
      for (let z = band + 1; z < h - 1 - band; z++) y.lit.fill(0, z * w + band + 1, (z + 1) * w - band - 1);
  } else mark(y, cx, cy, squared(REACH.depot));
  const pylons: number[] = [];
  for (let i = 0; i < y.kind.length; i++) if (REACHES[y.kind[i] ?? NONE] === 1) pylons.push(i);
  const live = new Uint8Array(pylons.length);
  const found: number[] = [];
  pylons.forEach((i, n) => {
    const root = powerRoot(y, i);
    if (within((i % land.w) - (root % land.w), Math.floor(i / land.w) - Math.floor(root / land.w), link)) {
      live[n] = 1;
      found.push(n);
    }
  });
  // Out from the pylons beside the depot, each live one bringing in those within its link.
  for (let p = found.pop(); p !== undefined; p = found.pop()) {
    const i = pylons[p] ?? 0;
    const px = i % land.w;
    const py = Math.floor(i / land.w);
    mark(y, px, py, reach);
    pylons.forEach((j, q) => {
      if (live[q] === 0 && within((j % land.w) - px, Math.floor(j / land.w) - py, link)) {
        live[q] = 1;
        found.push(q);
      }
    });
  }
  y.powered = true;
  changed(y);
  // A move or a disconnected outside pylon can switch off all four rails.
  for (const f of y.factories.values()) {
    if (f.walls && f.floor.powered && litAt(y, f.tile) !== (f.floor.lit[0] === 1)) {
      f.floor.powered = false;
      changed(f.floor);
    }
  }
  return y.lit;
}

/** Which tiles power reaches, worked out first if a change may have moved it. */
export function litOf(y: Yard): Uint8Array {
  if (y.inside?.walls && !y.inside.yard.powered) repower(y.inside.yard);
  return y.powered ? y.lit : repower(y);
}

/** Whether power reaches the piece on a tile: any of its tiles, for a piece of more than one. */
export function litAt(y: Yard, i: number): boolean {
  const tiles = litOf(y);
  const group = y.joined.get(i);
  if (group) return group.tiles.some((t) => tiles[t] === 1);
  return i >= 0 && (y.part[i] === 0 ? tiles[i] === 1 : lit(y, tiles, pieceOf(y, i)) === 1);
}
