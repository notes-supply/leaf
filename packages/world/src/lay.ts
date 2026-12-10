// What the land maker shares: how a way is fitted through points and painted on the ground, how a site is named, and a
// heap for the cheapest-way searches. `make.ts` lays a region with them, and `estates.ts` adds to a country already laid
// with the same, so what it adds looks as what was there.
import type { XY } from "./regions.ts";
import { along, type Edge, edgeLength, GROUNDS, type Piece, pieceLength, roadOver, WIDTH } from "./world.ts";

const O: XY = [0, 0];
/** Whether two points are more than `d` apart. */
export const farOff = (p: XY, q: XY, d: number): boolean => Math.hypot(p[0] - q[0], p[1] - q[1]) > d;
export const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
export const unit = (a: XY, b: XY): XY => {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  return [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
};

/** Pieces through points, each corner an arc as wide as the runs either side allow up to `radii[1]`; a corner without room for `radii[0]` is dropped. */
export function fit(start: readonly XY[], radii: XY): Piece[] {
  const points = [...start];
  for (;;) {
    const corners = points.slice(1, -1).map((c, i) => {
      const [p, n] = [points[i] ?? c, points[i + 2] ?? c];
      const [u, v] = [unit(p, c), unit(c, n)];
      const turn = Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1]);
      const room = 0.45 * Math.min(Math.hypot(c[0] - p[0], c[1] - p[1]), Math.hypot(n[0] - c[0], n[1] - c[1]));
      return { c, u, v, turn, r: Math.min(radii[1], room / Math.tan(Math.abs(turn) / 2)) };
    });
    const worst = corners.reduce((k, c, i) => (c.r < (corners[k]?.r ?? Infinity) ? i : k), -1);
    if (worst >= 0 && (corners[worst]?.r ?? 0) < radii[0]) {
      points.splice(worst + 1, 1);
      continue;
    }
    const pieces: Piece[] = [];
    let from: XY = points[0] ?? O;
    for (const { c, u, v, turn, r } of corners) {
      if (Math.abs(turn) < 1e-3) continue;
      const t = r * Math.tan(Math.abs(turn) / 2);
      const t1: XY = [c[0] - u[0] * t, c[1] - u[1] * t];
      const side = Math.sign(turn);
      const centre: XY = [t1[0] - u[1] * r * side, t1[1] + u[0] * r * side];
      const a0 = Math.atan2(t1[1] - centre[1], t1[0] - centre[0]);
      pieces.push({ line: [from[0], from[1], t1[0], t1[1]] }, { arc: [centre[0], centre[1], r, a0, a0 + turn] });
      from = [c[0] + v[0] * t, c[1] + v[1] * t];
    }
    const end = points.at(-1) ?? O;
    return [...pieces, { line: [from[0], from[1], end[0], end[1]] } satisfies Piece].filter(
      (p) => pieceLength(p) > 1e-6,
    );
  }
}

/** Fewer points along much the same line (Ramer–Douglas–Peucker). */
export function simplify(points: readonly XY[], eps: number): XY[] {
  const [a, b] = [points[0] ?? O, points.at(-1) ?? O];
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  let [far, at] = [0, -1];
  points.forEach((p, i) => {
    const d = Math.abs((b[0] - a[0]) * (a[1] - p[1]) - (a[0] - p[0]) * (b[1] - a[1])) / len;
    if (d > far) [far, at] = [d, i];
  });
  if (far <= eps || at <= 0 || at >= points.length - 1) return [a, b];
  return [...simplify(points.slice(0, at + 1), eps).slice(0, -1), ...simplify(points.slice(at), eps)];
}

/** Pieces made to meet exactly: each starts where the reader puts the end of the one before, the first at `from`, a last straight run at `to`. */
export function chain(pieces: readonly Piece[], from: XY, to: XY): Piece[] {
  let at = from;
  return pieces.map((p, i) => {
    const last = i === pieces.length - 1;
    let q: Piece;
    if ("line" in p) q = { line: [at[0], at[1], last ? to[0] : p.line[2], last ? to[1] : p.line[3]] };
    else {
      const [cx, cy, , a0, a1] = p.arc;
      const start = Math.atan2(at[1] - cy, at[0] - cx);
      q = { arc: [cx, cy, Math.hypot(at[0] - cx, at[1] - cy), start, start + (a1 - a0)] };
    }
    const end = along({ a: 0, b: 0, kind: "lane", pieces: [q] }, pieceLength(q));
    at = [end.x, end.y];
    return q;
  });
}

/** A binary heap of cells, cheapest first. */
export class Heap {
  readonly items: number[] = [];
  readonly key: Float32Array;
  constructor(key: Float32Array) {
    this.key = key;
  }
  less = (a: number, b: number): boolean => (this.key[this.items[a] ?? 0] ?? 0) < (this.key[this.items[b] ?? 0] ?? 0);
  swap(a: number, b: number): void {
    [this.items[a], this.items[b]] = [this.items[b] ?? 0, this.items[a] ?? 0];
  }
  push(c: number): void {
    this.items.push(c);
    for (let i = this.items.length - 1; i > 0 && this.less(i, (i - 1) >> 1); i = (i - 1) >> 1)
      this.swap(i, (i - 1) >> 1);
  }
  pop(): number {
    const top = this.items[0] ?? -1;
    const last = this.items.pop() ?? -1;
    if (this.items.length === 0) return top;
    this.items[0] = last;
    for (let i = 0; ;) {
      const [l, r] = [2 * i + 1, 2 * i + 2];
      let m = i;
      if (l < this.items.length && this.less(l, m)) m = l;
      if (r < this.items.length && this.less(r, m)) m = r;
      if (m === i) return top;
      this.swap(m, i);
      i = m;
    }
  }
}

// Each way is painted on the centre line the graph publishes (`edges`): in every column it crosses, the `WIDTH` tiles
// whose middles lie nearest its line (in every row, where it runs nearer north and south), so a way is one width all
// along, centred within half a tile. A stretch ends square, at a gate or a square's side; where ways meet, a round
// fills the corner, but not at a square's mouth, which stays clean paving. A square's way paints nothing.
const PAINT_STEP = 0.1;
/** |cos| − |sin| of a heading within which (about 3° of the diagonal) a way is painted by columns and rows both. */
const DIAGONAL_BAND = Math.SQRT2 * Math.sin((3 * Math.PI) / 180);
const ROAD = GROUNDS.indexOf("road");

/**
 * The ways `paint` names (by index; all where none are named) painted on a region's ground `N` tiles a side, each road tile saying what it was
 * laid over (`ROAD_UNDER`), so the page draws that ground beside a way's own edges. Where ways meet is counted over all.
 */
export function paintWays(
  ground: Uint8Array,
  N: number,
  edges: readonly Edge[],
  nodes: readonly XY[],
  paint: readonly number[] = edges.map((_, i) => i),
): void {
  const pave = (x: number, y: number): void => {
    if (x < 0 || y < 0 || x >= N || y >= N) return;
    const b = ground[y * N + x] ?? 0;
    if ((b & 15) !== ROAD) ground[y * N + x] = ROAD | (roadOver(b) << 4);
  };
  const meets = new Map<number, number>();
  for (const e of edges) for (const n of [e.a, e.b]) meets.set(n, (meets.get(n) ?? 0) + (e.kind === "square" ? 99 : 1));
  for (const i of paint) {
    const e = edges[i];
    if (e === undefined) continue;
    const wide = WIDTH[e.kind];
    if (wide === 0) continue;
    const length = edgeLength(e);
    // Each column (or row) the way crosses, painted once for each time it crosses, from the point nearest where the line
    // crosses its middle; within a few degrees of the diagonal by columns and rows both, so a bend crossing it has no seam.
    const runs = [true, false].map((flat) => ({ flat, c: NaN, best: Infinity, first: 0 }));
    const flush = (r: (typeof runs)[number]): void => {
      if (r.best <= PAINT_STEP / 2 + 1e-9)
        for (let k = r.first; k < r.first + wide; k++)
          if (r.flat) pave(r.c, k);
          else pave(k, r.c);
      [r.c, r.best] = [NaN, Infinity];
    };
    for (let k = 0; k <= Math.ceil(length / PAINT_STEP); k++) {
      const p = along(e, Math.min(k * PAINT_STEP, length));
      const [tx, ty] = [Math.cos(p.heading), Math.sin(p.heading)];
      const lean = Math.abs(tx) - Math.abs(ty);
      for (const r of runs) {
        if (r.flat ? lean < -DIAGONAL_BAND : lean > DIAGONAL_BAND) {
          flush(r);
          continue;
        }
        const [c, at, t, u] = r.flat ? [Math.floor(p.x), p.x, tx, ty] : [Math.floor(p.y), p.y, ty, tx];
        if (c !== r.c) flush(r);
        const off = Math.abs((c + 0.5 - at) / t);
        if (off < r.best)
          [r.c, r.best, r.first] = [
            c,
            off,
            Math.floor((r.flat ? p.y : p.x) + ((c + 0.5 - at) * u) / t - wide / 2 + 0.5),
          ];
      }
    }
    for (const r of runs) flush(r);
    for (const n of [e.a, e.b]) {
      const at = nodes[n] ?? O;
      const meet = meets.get(n) ?? 0;
      if (meet > 1 && meet < 99)
        for (let y = Math.floor(at[1] - wide / 2); y <= at[1] + wide / 2; y++)
          for (let x = Math.floor(at[0] - wide / 2); x <= at[0] + wide / 2; x++)
            if (Math.hypot(x + 0.5 - at[0], y + 0.5 - at[1]) < wide / 2 - 0.5) pave(x, y);
    }
  }
}

const G = (g: (typeof GROUNDS)[number]): number => GROUNDS.indexOf(g);

/** The words a site's name is made of, by what lies round it: one of the first, one of the second. */
export const WORDS: Record<"water" | "wood" | "rock" | "sand" | "open", readonly [string, string]> = {
  water: [
    "Heron Otter Mill Reed Willow Alder Kingfisher Still Swan Ferry",
    "Bank Ford Reach Bend Pool Mere Water Brook",
  ],
  wood: [
    "Oak Ash Birch Elm Hazel Alder Rowan Beech Holly Yew Dark Deep Old Green",
    "Wood Copse Grove Holt Spinney Shaw Hurst Thicket",
  ],
  rock: ["Grey Stony Flint Raven Hawk Windy High Rough", "Crag Scar Tor Edge Stones Knoll Rocks"],
  sand: ["Pale Sandy Yellow Golden Bright Wide", "Sands Dunes Links Shore"],
  open: [
    "Long Broad Little High Low Green Fair Old Windy Sunny Still Bright Oak Ash Birch Elm Hazel Rowan Fox Hare Lark Wren Owl Raven Badger Kestrel Linnet Thrush Robin Finch",
    "Field Lea Meadow Green Close Croft Acre Rise Down Hill End Lane",
  ],
};

/** Every word of every kind, for a site whose own kind's names the world has used up. */
const ANY: readonly [string, string] = [
  Object.values(WORDS)
    .map((w) => w[0])
    .join(" "),
  Object.values(WORDS)
    .map((w) => w[1])
    .join(" "),
];

/**
 * A site's name from what lies within 60 tiles of its box (sampled every 4, on a region `N` tiles a side): water, sand,
 * rock, wood or open country, by their shares. Words picked by `hash` of its world id and a try, none `used`, no word
 * twice: its own kind's; any words, once the world has used most of those; then with its town's name. The name is added
 * to `used`.
 */
export function siteName(
  box: { readonly x: number; readonly y: number; readonly w: number; readonly h: number },
  id: number,
  town: string,
  on: { readonly N: number; readonly kindAt: (x: number, y: number) => number },
  hash: (x: number, y: number, s: number) => number,
  used: Set<string>,
): string {
  const { N, kindAt } = on;
  const seen = new Map<number, number>();
  for (let y = box.y - 60; y < box.y + box.h + 60; y += 4)
    for (let x = box.x - 60; x < box.x + box.w + 60; x += 4)
      if (x >= 0 && y >= 0 && x < N && y < N) seen.set(kindAt(x, y), (seen.get(kindAt(x, y)) ?? 0) + 1);
  const all = [...seen.values()].reduce((a, b) => a + b, 0);
  const share = (...g: number[]): number => g.reduce((n, k) => n + (seen.get(k) ?? 0), 0) / all;
  const character =
    share(G("water"), G("shallows")) > 0.04
      ? "water"
      : share(G("sand")) > 0.08
        ? "sand"
        : share(G("rock"), G("face"), G("stone")) > 0.1
          ? "rock"
          : share(G("trees")) > 0.25
            ? "wood"
            : "open";
  let name = "";
  for (let k = 0; name === "" || used.has(name) || name.split(" ")[0] === name.split(" ")[1]; k++) {
    const [before, after] = (k < 64 ? WORDS[character] : ANY).map((words) => words.split(" "));
    name = `${before?.[Math.floor(hash(id, k, 41) * before.length)]} ${after?.[Math.floor(hash(id, k, 43) * after.length)]}`;
    if (k >= 4096) name = `${name} by ${town}`;
  }
  used.add(name);
  return name;
}
