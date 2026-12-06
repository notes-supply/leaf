/**
 * The stamp's stream carried on (`docs/COUNTRY.md`, section 6). On the guild land the stream runs off
 * the map's edge; on a site, where it leaves the stamp onto the site's own ground it runs on, as wide
 * as it was (two tiles), wandering a tile aside now and then, with a ford every `FORD_EVERY` tiles,
 * and ends in a pool `RUN` tiles or so out: sooner where the outline's edge or the stamp comes within
 * `MARGIN` tiles. So it rises and ends inside the site instead of stopping at the stamp's edge, and
 * the natural plots by it have a bank for waterwheels. What it lays is the stream for every rule.
 */
import { hash } from "@sequoia-leaf/core/plane.ts";
import { NONE } from "@sequoia-leaf/factory";

import type { SiteGround } from "./ground.ts";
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
  const edge = clearOf(on, g, (i) => g.inside[i] !== 1);
  const stamp = clearOf(on, g, (i) => on.plot[i] !== NONE);
  /** Whether the `s`th tile of a run may be stream: clear of the outline's edge, and of the stamp but where it leaves it. */
  const may = (i: number, s: number): boolean => (edge[i] ?? 0) >= MARGIN && (stamp[i] ?? 0) >= Math.min(s + 1, MARGIN);
  for (const [k, mouth] of mouthsOf(on, g.h).entries()) {
    const [dx, dy] = WAYS[mouth.way] ?? [0, 1];
    const [ax, ay] = [Math.abs(dy), Math.abs(dx)];
    const run = RUN[0] + Math.floor(hash(k, mouth.x * 4096 + mouth.y, salt) * RUN[1]);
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
