/**
 * Lands whose plots are not rectangles, for the page's tests (`src/shapes.test.ts`) and its review
 * page of plots (`review/plots.ts`):
 *
 * - `ELL`: the rules' small land (`packages/factory/test/plots.test.ts`), drawn again here: the yard
 *   plot, an L round its east side, a ring round a hole with an island in the hole, and a plot that
 *   meets the L only at a corner.
 * - `GROWN`: a yard plot of 12 by 10 tiles and about twenty plots grown round it over a noisy ground,
 *   each from its own start tile, a step costing more where the ground changes, so that borders wander
 *   along wood edges and wet ground as natural plots' will (`docs/COUNTRY.md`, section 6). It stands
 *   in for that rule, which is another's; only its shapes matter here.
 */
import { item, type Land, landOf, NONE, type PlotParts, type Wants } from "@sequoia-leaf/factory";
import { hash, vnoise } from "@sequoia-leaf/kit/util.ts";

/** A plot as these lands give it: its id, its ring, its base price and its clearing; named from its id, opened at its ring. */
type Row = readonly [id: string, ring: number, price: number, clearing?: Wants];
const partsOf = (rows: readonly Row[]): PlotParts[] =>
  rows.map(([id, ring, price, clearing]) => ({
    id,
    name: `The ${id.slice(0, 1).toUpperCase()}${id.slice(1)}`,
    why: "",
    price,
    ring,
    step: Math.min(ring, 2),
    ...(clearing ? { clearing } : {}),
  }));

/** A land of `w` by `h` tiles whose plot at each tile is `at` gives (`NONE` for none), with no ground but what `ground` lays. */
function made(
  w: number,
  h: number,
  at: (x: number, y: number) => number,
  plots: readonly PlotParts[],
  depot: readonly [number, number],
  ground: (x: number, y: number, i: number, parts: Ground) => void = () => undefined,
): Land {
  const parts: Ground = {
    deposit: new Uint8Array(w * h).fill(NONE),
    water: new Uint8Array(w * h),
    ford: new Uint8Array(w * h),
    trunk: new Uint8Array(w * h),
  };
  const plot = new Uint8Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      plot[y * w + x] = at(x, y);
      ground(x, y, y * w + x, parts);
    }
  return landOf({ w, h, ...parts, plot, plots, depot });
}
interface Ground {
  readonly deposit: Uint8Array;
  readonly water: Uint8Array;
  readonly ford: Uint8Array;
  readonly trunk: Uint8Array;
}

/** The small land, a letter a tile: `Y` the yard, `L` the L, `H` the ring round the hole, `I` the island in it, `C` the corner plot. */
const ELL_MAP = [
  "YYYYYLLLL...",
  "YYYYYLLLL...",
  "YYYYYLL.....",
  "YYYYYLL.....",
  "HHHHHH.CCC..",
  "HHIIHH.CCC..",
  "HHIIHH.CCC..",
  "HHIIHH......",
  "HHHHHH......",
];
export const ELL: Land = made(
  12,
  9,
  (x, y) => {
    const n = "YLHIC".indexOf(ELL_MAP[y]?.[x] ?? ".");
    return n < 0 ? NONE : n;
  },
  partsOf([
    ["yard", 0, 0],
    ["ell", 1, 300],
    ["ring", 1, 500],
    ["island", 2, 40_000, { plank: 10 }],
    ["corner", 1, 700],
  ]),
  [1, 1],
);

/** The grown land's size, and its yard plot's box. */
const [GW, GH] = [72, 54];
const YARD = { x: 30, y: 22, w: 12, h: 10 } as const;
/** The ground under each tile of the grown land: 0 meadow, 1 wood, 2 wet. */
const kindAt = (x: number, y: number): number => {
  const n = vnoise(x / 8, y / 8, 41) * 0.75 + vnoise(x / 3, y / 3, 42) * 0.25;
  return n < 0.4 ? 2 : n > 0.58 ? 1 : 0;
};
/** Whether a tile is within the grown land's outline: a wandering blob round its middle. */
const within = (x: number, y: number): boolean =>
  Math.hypot((x + 0.5 - GW / 2) / (GW / 2), (y + 0.5 - GH / 2) / (GH / 2)) <
  0.9 + (vnoise(x / 6, y / 6, 7) - 0.5) * 0.3;
const inYard = (x: number, y: number): boolean =>
  x >= YARD.x && y >= YARD.y && x < YARD.x + YARD.w && y < YARD.y + YARD.h;
/** Where the stream runs across the grown land, south of the yard: its row at each column, and as far down as the next column's, so it is unbroken. */
const rowOf = (x: number): number => Math.round(GH * 0.76 + Math.sin(x / 7) * 3);
const wet = (x: number, y: number): boolean =>
  within(x, y) && y >= Math.min(rowOf(x), rowOf(x + 1)) && y <= Math.max(rowOf(x), rowOf(x + 1));

/**
 * Which plot each tile of the grown land is on: the yard, then each plot grown from its start tile at
 * once, the cheapest way first (a step 1 within a ground, 6 across a change of it), so each is in one piece.
 */
function grow(): Uint8Array {
  const plot = new Uint8Array(GW * GH).fill(NONE);
  const cost = new Float64Array(GW * GH).fill(Infinity);
  const open: [number, number, number][] = [];
  for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++) if (inYard(x, y)) plot[y * GW + x] = 0;
  for (let row = 0; row < 5; row++)
    for (let col = 0; col < 6; col++) {
      const x = Math.floor(((col + 0.5) / 6) * GW + (hash(col, row, 3) - 0.5) * 6);
      const y = Math.floor(((row + 0.5) / 5) * GH + (hash(col, row, 4) - 0.5) * 6);
      if (!within(x, y) || inYard(x, y)) continue;
      cost[y * GW + x] = 0;
      open.push([0, y * GW + x, open.length + 1]);
    }
  while (open.length > 0) {
    open.sort((a, b) => b[0] - a[0] || b[2] - a[2]);
    const [c, i, n] = open.pop() ?? [0, 0, 0];
    if (plot[i] !== NONE) continue;
    plot[i] = n;
    const [x, y] = [i % GW, Math.floor(i / GW)];
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      const [ax, ay] = [x + dx, y + dy];
      const j = ay * GW + ax;
      if (ax < 0 || ay < 0 || ax >= GW || ay >= GH || !within(ax, ay) || plot[j] !== NONE) continue;
      const step = c + (kindAt(ax, ay) === kindAt(x, y) ? 1 : 6);
      if (step < (cost[j] ?? Infinity)) {
        cost[j] = step;
        open.push([step, j, n]);
      }
    }
  }
  return plot;
}

/** Each plot's ring: how many plots it is from the yard, through plots that share an edge. */
function ringsOf(plot: Uint8Array, count: number): number[] {
  const ring = Array.from({ length: count }, (_, n) => (n === 0 ? 0 : Infinity));
  for (let changed = true; changed;) {
    changed = false;
    for (let i = 0; i < plot.length; i++)
      for (const j of [i + 1, i + GW]) {
        const [a, b] = [plot[i] ?? NONE, plot[j] ?? NONE];
        if (a === NONE || b === NONE || a === b || (j === i + 1 && j % GW === 0) || j >= plot.length) continue;
        const best = Math.min(ring[a] ?? Infinity, ring[b] ?? Infinity) + 1;
        for (const p of [a, b])
          if (best < (ring[p] ?? Infinity)) {
            ring[p] = best;
            changed = true;
          }
      }
  }
  return ring;
}

/** The grown land's plots' names, by their place: the yard's first. */
const NAMES = ["yard", "fern", "hollow", "reeds", "ashes", "brook", "copse", "ridge", "marsh", "heath"];

/** The grown land: its ground as its kinds of ground say, a stream with a ford, redwoods in the woods. */
function grown(): Land {
  const plot = grow();
  const count = Math.max(...[...plot].filter((n) => n !== NONE)) + 1;
  const ring = ringsOf(plot, count);
  const rows = Array.from({ length: count }, (_, n): Row => {
    const r = Math.min(ring[n] ?? 3, 3);
    const id = n < NAMES.length ? (NAMES[n] ?? "yard") : `plot-${n}`;
    const price = [0, 4_000, 26_000, 90_000][r] ?? 90_000;
    return r >= 2 ? [id, r, price, { plank: 20 + n }] : [id, r, price];
  });
  return made(
    GW,
    GH,
    (x, y) => plot[y * GW + x] ?? NONE,
    partsOf(rows),
    [YARD.x + 6, YARD.y + 4],
    (x, y, i, g) => {
      const kind = kindAt(x, y);
      if (inYard(x, y)) return;
      if (wet(x, y)) [g.water[i], g.ford[i]] = [1, x === 20 ? 1 : 0];
      const clear = (ax: number, ay: number): boolean => within(ax, ay) && !inYard(ax, ay) && !wet(ax, ay);
      if (!clear(x, y)) return;
      const stands = [clear(x + 1, y), clear(x, y + 1), clear(x + 1, y + 1)].every(Boolean);
      if (kind === 1 && x % 6 === 2 && y % 5 === 1 && hash(x, y, 9) > 0.35 && stands)
        for (const j of [i, i + 1, i + GW, i + GW + 1]) g.trunk[j] = 1;
      const lies = hash(x, y, 10);
      if (kind === 2 && lies > 0.75) g.deposit[i] = item("clay");
      if (kind === 1 && lies > 0.8) g.deposit[i] = item("deadfall");
    },
  );
}
export const GROWN: Land = grown();
