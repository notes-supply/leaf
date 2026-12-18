import { JOINED } from "./content/machines.ts";
import { around, outletName } from "./kinds/ports.ts";
import { toward } from "./land.ts";
import type { Kept, Piece } from "./pieces.ts";
import { type Out, pieceOf } from "./sizes.ts";
import { stackAt } from "./stock.ts";
import { ITEM_COUNT, JOINABLE, locked, NONE, TIMES_MOST } from "./tables.ts";
import { changed, dropHolder, holderOf, holderRow, put, type Yard } from "./yard.ts";

export interface Joined {
  readonly i: number;
  readonly w: number;
  readonly h: number;
  readonly tiles: readonly number[];
  readonly outs: readonly Out[];
  readonly capacity: number;
  readonly inputs: number;
  readonly spare: number[];
  readonly outlets: { to: number; side: number }[];
  readonly neighbours: number[];
  readonly limits: Uint32Array;
  readonly jobs: number[];
  readonly take: Uint32Array;
  readonly put: Uint32Array;
  active: number;
  r: number;
  first: number;
  free: number;
}

export const machineAt = (y: Yard, t: number): number => y.joined.get(t)?.i ?? pieceOf(y, t);
export const machineRow = (y: Yard, t: number): number =>
  y.joined.size ? (y.joined.get(t)?.r ?? holderOf(y, t)) : holderOf(y, t);

export function joinedTiles(y: Yard, tiles: readonly number[]): readonly number[] {
  if (!y.joined.size) return tiles;
  const whole = new Set<number>();
  for (const t of tiles) {
    if (whole.has(t)) continue;
    const g = y.joined.get(t);
    if (g) for (const i of g.tiles) whole.add(i);
    else whole.add(t);
  }
  return [...whole];
}

export const linksOf = (p: Pick<Piece, "kind" | "shut" | "first">): number =>
  JOINABLE[p.kind] ? (p.shut ?? 0) | (p.first === 0 ? 8 : 0) : 0;

export function linksKept(mask: number): Kept {
  return { ...(mask & 7 ? { shut: mask & 7 } : {}), ...(mask & 8 ? { first: 0 } : {}) };
}

export const linksAt = (y: Yard, i: number): number =>
  JOINABLE[y.kind[i] ?? NONE] ? (y.shut[i] ?? 0) | ((y.first[i] ?? 0) << 3) : 0;

export function link(y: Yard, i: number, mask: number): void {
  y.shut[i] = mask & 7;
  y.first[i] = (mask >> 3) & 1;
}

function adjacent(x: number, z: number, w: number, h: number): number {
  return (x + 1 < w ? 1 : 0) | (z + 1 < h ? 2 : 0) | (x ? 4 : 0) | (z ? 8 : 0);
}

function rectangle(y: Yard, start: number, restoring: boolean): number[] {
  const kind = y.kind[start] ?? NONE;
  if (!JOINABLE[kind] || y.joined.has(start)) return [];
  const found = new Set([start]);
  const W = y.land.w;
  let left = start % W,
    right = left,
    top = Math.floor(start / W),
    bottom = top;
  for (const i of found) {
    const mask = restoring ? linksAt(y, i) : 15;
    for (let d = 0; d < 4; d++) {
      if (!(mask & (1 << d))) continue;
      const t = toward(y.land, i, d);
      if (found.has(t) || y.kind[t] !== kind || y.joined.has(t)) continue;
      if (restoring && !(linksAt(y, t) & (1 << (d ^ 2)))) continue;
      found.add(t);
      left = Math.min(left, t % W);
      right = Math.max(right, t % W);
      top = Math.min(top, Math.floor(t / W));
      bottom = Math.max(bottom, Math.floor(t / W));
    }
  }
  if (found.size < 2 || found.size !== (right - left + 1) * (bottom - top + 1)) return [];
  const tiles: number[] = [];
  for (let z = top; z <= bottom; z++)
    for (let x = left; x <= right; x++) {
      const i = z * W + x;
      if (restoring && linksAt(y, i) !== adjacent(x - left, z - top, right - left + 1, bottom - top + 1)) return [];
      tiles.push(i);
    }
  return tiles;
}

export function joinTiles(y: Yard, t: number): readonly number[] {
  return y.joined.get(t)?.tiles ?? rectangle(y, t, false);
}

function attach(y: Yard, tiles: readonly number[]): void {
  const i = tiles[0];
  const end = tiles.at(-1);
  if (i === undefined || end === undefined) return;
  changed(y);
  const w = ((end - i) % y.land.w) + 1;
  const h = tiles.length / w;
  const r = holderRow(y, ~i);
  const a = y.holders;
  a.mixed[r] = new Uint32Array(ITEM_COUNT);
  const outs = around(w, h).map(([dx, dy, way]) => ({
    dx,
    dy,
    way,
    only: NONE,
    also: false,
    name: outletName(way, way & 1 ? w : h, way & 1 ? dx : dy),
  }));
  const g: Joined = {
    i,
    w,
    h,
    r,
    tiles,
    outs,
    capacity: (TIMES_MOST[y.kind[i] ?? NONE] ?? 1) * tiles.length * JOINED.outputs,
    inputs: tiles.length * JOINED.inputs,
    jobs: [],
    active: -1,
    spare: [],
    outlets: [],
    neighbours: [],
    limits: new Uint32Array(ITEM_COUNT),
    free: tiles.length,
    first: tiles.length,
    take: new Uint32Array(ITEM_COUNT),
    put: new Uint32Array(ITEM_COUNT),
  };
  let finished = 0;
  let spare = 0;
  for (const [j, t] of tiles.entries()) {
    y.joined.set(t, g);
    link(y, t, adjacent(j % w, Math.floor(j / w), w, h));
    const s = holderOf(y, t);
    let stack = 0;
    for (let p = 0; p < (a.kinds[s] ?? 0); p++) {
      stack = stackAt(a, s, p, stack);
      put(a, r, stack & 255, stack >>> 8);
    }
    if (a.making[s] !== NONE) g.jobs.push(t);
    else if (a.work[s]) {
      spare += a.work[s] ?? 0;
      g.spare.push(t);
    }
    if (a.last[r] === NONE && a.last[s] !== NONE) a.last[r] = a.last[s] ?? NONE;
    if (a.out[s] === NONE) g.free = Math.min(g.free, j);
    else {
      if (!finished) {
        g.first = j;
        a.out[r] = a.out[s] ?? NONE;
      }
      finished += 1 + (a.more[s] ?? 0);
    }
  }
  g.jobs.reverse();
  g.active = g.jobs.pop() ?? -1;
  const row = holderOf(y, g.active);
  a.work[r] = (a.work[row] ?? 0) + spare;
  a.making[r] = a.making[row] ?? NONE;
  a.more[r] = Math.max(0, finished - 1);
}

export function detach(y: Yard, g: Joined, split = false): void {
  changed(y);
  dropHolder(y, g.r);
  for (const t of g.tiles) {
    y.joined.delete(t);
    if (split) link(y, t, 0);
  }
}

export function restoreJoined(y: Yard, tiles: Iterable<number>): void {
  for (const i of tiles) {
    if (!linksAt(y, i) || y.joined.has(i)) continue;
    const group = y.open.joining ? rectangle(y, i, true) : [];
    if (group.length) attach(y, group);
    else link(y, i, 0);
  }
}

export function joinMachines(y: Yard, i: number, on: boolean): string | null {
  const lock = locked(y.open, { joining: true });
  if (lock) return lock;
  const g = y.joined.get(i);
  if (!on) {
    if (!g) return "These machines are already separate";
    detach(y, g, true);
  } else {
    if (g) return "These machines are already joined";
    const tiles = rectangle(y, i, false);
    if (!tiles.length) return "Place matching machines in a full rectangle first";
    if (tiles.some((t) => y.set[t] !== y.set[i])) for (const t of tiles) y.set[t] = NONE;
    attach(y, tiles);
  }
  return null;
}
