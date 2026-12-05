/**
 * Parcels: the plots of the region, cut from the country by its own lines: a home parcel from a
 * cell round a town (`homecut.ts`, `homes.ts`), a second-base or frontier parcel from a cell of the
 * country beyond (`wide.ts`). Here is what a parcel is and what a home needs of the land (`Needs`),
 * every tile of it counted: open ground to build on, a clear rectangle, and enough of each resource
 * every plot is given.
 *
 * A parcel is known by where it lies: its kind and the point it was cut from (`parcelId`), and its
 * box and outline hash the same wherever and whenever it is worked out (`shapeHash`).
 */
import { type At, type Cell, HOME_STEP, homeCell } from "./cells.ts";
import type { Land } from "./land.ts";
import { LAND_CHUNK } from "./land.ts";
import type { WayStretch } from "./lanes.ts";
import { vnoise } from "./noise.ts";
import { type Outline, outlineOf } from "./outline.ts";
import type { Town } from "./towns.ts";

/** As their numbers say them in a parcel's id. */
export const PARCEL_KINDS = ["home", "second", "frontier"] as const;
export type ParcelKind = (typeof PARCEL_KINDS)[number];

/** A parcel: its id (`parcelId`), kind and town (-1 for one of the country), its box (on multiples of 16 tiles) and the point it was cut from, its gate and the way from it to its town's square, how many tiles its outline holds, and the hash of its box and outline. */
export interface Parcel {
  readonly n: number;
  readonly kind: ParcelKind;
  readonly town: number;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly cut: At;
  readonly gate: At | null;
  readonly way: readonly WayStretch[];
  readonly area: number;
  readonly hash: number;
}

/** Runs along the box's rows (`outline.ts`). */
export interface Cut {
  readonly parcel: Parcel;
  readonly outline: Outline;
}

/** What a home parcel must hold, by the grounds' numbers: which grounds are open ground to build on, which is wood, and the resources every plot is given with the least of each. */
export interface Needs {
  readonly open: Uint8Array;
  readonly wood: number;
  readonly resources: readonly Resource[];
}

/** Its ground, how many tiles of it, and how many two-by-two blocks among them that share no tile. */
export interface Resource {
  readonly ground: number;
  readonly least: number;
  readonly blocks: number;
}

/** How many tiles a home parcel holds at least and at most. */
export const HOME_LEAST = 12_000;
export const HOME_MOST = 28_000;
/** Tiles, either way round. */
export const CLEAR_RECT = [48, 32] as const;
/** The most of a town's country (between its own ground and the reach of its home parcels) its home parcels cover: where the land would give more, the wildest are left wild (`thinned`). */
export const COVER_MOST = 0.42;
/** Tiles: so that they are left in tracts. */
const WILD_SCALE = 520;

/** How many tiles a town's home parcels may cover between them: `cover` of its country, between its own ground and the reach of its home parcels. */
export const coverOf = (town: Town, cover = COVER_MOST): number =>
  cover * Math.PI * (town.home * town.home - town.ground * town.ground);

/** 0 to 1, by a noise some hundreds of tiles across. */
export const wildness = (at: At, seed: number): number => vnoise(at.x / WILD_SCALE, at.y / WILD_SCALE, seed + 480);

/**
 * A town's home parcels, thinned where they would cover more than `cover` of its country
 * (`COVER_MOST`, where it is not given): the wildest left out first (`wildness`), so that wild tracts
 * remain between them as woods and heaths do. The rest in the order they were cut.
 */
export function thinned<T extends { readonly parcel: Pick<Parcel, "n" | "area" | "cut"> }>(
  cuts: readonly T[],
  town: Town,
  seed: number,
  cover = COVER_MOST,
): T[] {
  const most = coverOf(town, cover);
  let area = cuts.reduce((sum, c) => sum + c.parcel.area, 0);
  if (area <= most) return [...cuts];
  const wild = (c: T): number => wildness(c.parcel.cut, seed);
  const out = new Set(cuts);
  for (const c of cuts.toSorted((a, b) => wild(b) - wild(a) || a.parcel.n - b.parcel.n)) {
    if (area <= most) break;
    out.delete(c);
    area -= c.parcel.area;
  }
  return cuts.filter((c) => out.has(c));
}

/** Past every cut point's place. */
const KIND_STEP = 4294967296;

/** Its kind and the point it was cut from, as one whole number. */
export const parcelId = (kind: ParcelKind, x: number, y: number): number =>
  PARCEL_KINDS.indexOf(kind) * KIND_STEP + y * 65536 + x;

/** The kind and the cut point a parcel's id says. */
export function readParcelId(n: number): { readonly kind: ParcelKind; readonly x: number; readonly y: number } {
  const kind = PARCEL_KINDS[Math.floor(n / KIND_STEP)] ?? "home";
  const rest = n % KIND_STEP;
  return { kind, x: rest % 65536, y: Math.floor(rest / 65536) };
}

/** The rule of one home plot each, for now: a player may claim a home parcel only while none of their plots is one. */
export const mayClaimHome = (owned: readonly number[]): boolean => !owned.some((n) => readParcelId(n).kind === "home");

/**
 * A hash of a parcel's box and outline (FNV-1a over its numbers, then over every tile of its box in
 * turn, row by row: 1 for a tile that is the parcel's own and 0 for one that is not): the same on
 * every machine, and another for any other ground. It is in every claim a world keeps, so it is
 * worked out as it was when an outline was a byte a tile, from the outline's runs.
 */
export function shapeHash(x: number, y: number, w: number, h: number, outline: Outline): number {
  let h32 = 2166136261;
  for (const v of [x, y, w, h]) h32 = Math.imul(h32 ^ (v & 0xffff), 16777619) ^ Math.imul(h32 ^ (v >>> 16), 16777619);
  /** So many tiles in turn, each `own` (1 or 0). */
  const tiles = (own: number, count: number): void => {
    for (let k = 0; k < count; k++) h32 = Math.imul(h32 ^ own, 16777619);
  };
  let at = 0;
  outline.walk((ly, x0, x1) => {
    tiles(0, ly * w + x0 - at);
    tiles(1, x1 - x0);
    at = ly * w + x1;
  });
  tiles(0, w * h - at);
  return h32 >>> 0;
}

/** Row by row, read a chunk at a time. */
export function groundsOf(land: Land, x0: number, y0: number, w: number, h: number): Uint8Array {
  const out = new Uint8Array(w * h);
  for (let cy = Math.floor(y0 / LAND_CHUNK); cy <= Math.floor((y0 + h - 1) / LAND_CHUNK); cy++)
    for (let cx = Math.floor(x0 / LAND_CHUNK); cx <= Math.floor((x0 + w - 1) / LAND_CHUNK); cx++) {
      const chunk = land.chunk(cx, cy);
      for (let ty = Math.max(y0, cy * LAND_CHUNK); ty < Math.min(y0 + h, (cy + 1) * LAND_CHUNK); ty++)
        for (let tx = Math.max(x0, cx * LAND_CHUNK); tx < Math.min(x0 + w, (cx + 1) * LAND_CHUNK); tx++)
          out[(ty - y0) * w + (tx - x0)] = chunk[(ty - cy * LAND_CHUNK) * LAND_CHUNK + (tx - cx * LAND_CHUNK)] ?? 0;
    }
  return out;
}

/** Sides 0 to 3: west, east, north, south; -1 where the box ends there. */
export function beside(i: number, side: number, w: number, h: number): number {
  if (side === 0) return i % w > 0 ? i - 1 : -1;
  if (side === 1) return i % w < w - 1 ? i + 1 : -1;
  if (side === 2) return i >= w ? i - w : -1;
  return i < w * (h - 1) ? i + w : -1;
}

/** Takes a tile into the piece begun at `start`, where it is kept and no piece's yet: it is marked the piece's and waits its turn at `end`. Gives where the next one waits. */
function taken(keep: Uint8Array, seen: Int32Array, todo: Int32Array, end: number, j: number, start: number): number {
  if (keep[j] !== 1 || seen[j] !== -1) return end;
  seen[j] = start;
  todo[end] = j;
  return end + 1;
}

/** The largest piece of a shape, its tiles joined across and down (the first found, where two are as large); the rest left out. */
export function largest(keep: Uint8Array, w: number, h: number): number {
  const seen = new Int32Array(w * h).fill(-1);
  const todo = new Int32Array(w * h);
  const last = w * (h - 1);
  let [best, bestSize] = [-1, 0];
  for (let start = 0; start < w * h; start++) {
    if (keep[start] !== 1 || seen[start] !== -1) continue;
    let end = 1;
    todo[0] = start;
    seen[start] = start;
    // The four tiles beside each (`beside`: west, east, north, south), asked here without its call: a country's cell is some millions of tiles.
    for (let n = 0; n < end; n++) {
      const i = todo[n] ?? 0;
      const x = i % w;
      if (x > 0) end = taken(keep, seen, todo, end, i - 1, start);
      if (x < w - 1) end = taken(keep, seen, todo, end, i + 1, start);
      if (i >= w) end = taken(keep, seen, todo, end, i - w, start);
      if (i < last) end = taken(keep, seen, todo, end, i + w, start);
    }
    if (end > bestSize) [best, bestSize] = [start, end];
  }
  for (let i = 0; i < w * h; i++) if (seen[i] !== best) keep[i] = 0;
  return bestSize;
}

/** Whether a ground is land a parcel may hold: not water, shallows or a rock face, and not a road or a lane. A parcel is cut by these and holds none of them. */
export const mayHold = (parts: Land["parts"], ground: number | undefined): boolean =>
  ground !== parts.water && ground !== parts.shallows && ground !== parts.face && ground !== parts.road;

/**
 * The holes of a shape kept in a box (`keep`, 1 for each tile kept): each a run of tiles that are
 * not the shape's, joined across and down, that the shape encloses on every side, so none of them
 * is at the edge of the box or joined to one that is. Each hole is its tiles (`y * w + x` of each),
 * the first found first, and the holes are in the order of their first tiles.
 */
export function holesOf(keep: Uint8Array, w: number, h: number): Int32Array[] {
  // What each tile that is not the shape's is found to be: 0 not looked at yet, 1 outside the shape, 2 of a hole.
  const found = new Uint8Array(w * h);
  const todo = new Int32Array(w * h);
  /** Goes on from the first `end` tiles of `todo` to every tile joined to them that is not the shape's: all are marked, and how many they are is given. */
  const last = w * (h - 1);
  const spread = (from: number, mark: number): number => {
    let end = from;
    // The four tiles beside each (`beside`: west, east, north, south), asked here without a call.
    for (let n = 0; n < end; n++) {
      const i = todo[n] ?? 0;
      const x = i % w;
      if (x > 0 && keep[i - 1] !== 1 && found[i - 1] === 0) {
        found[i - 1] = mark;
        todo[end++] = i - 1;
      }
      if (x < w - 1 && keep[i + 1] !== 1 && found[i + 1] === 0) {
        found[i + 1] = mark;
        todo[end++] = i + 1;
      }
      if (i >= w && keep[i - w] !== 1 && found[i - w] === 0) {
        found[i - w] = mark;
        todo[end++] = i - w;
      }
      if (i < last && keep[i + w] !== 1 && found[i + w] === 0) {
        found[i + w] = mark;
        todo[end++] = i + w;
      }
    }
    return end;
  };
  let edge = 0;
  /** A tile at the edge of the box that is not the shape's: outside it. */
  const outside = (i: number): void => {
    if (keep[i] === 1 || found[i] !== 0) return;
    found[i] = 1;
    todo[edge++] = i;
  };
  for (let x = 0; x < w; x++) {
    outside(x);
    outside(last + x);
  }
  for (let y = 0; y < h; y++) {
    outside(y * w);
    outside(y * w + w - 1);
  }
  spread(edge, 1);
  const holes: Int32Array[] = [];
  for (let i = 0; i < w * h; i++) {
    if (keep[i] === 1 || found[i] !== 0) continue;
    found[i] = 2;
    todo[0] = i;
    holes.push(todo.slice(0, spread(1, 2)));
  }
  return holes;
}

/**
 * Why a hole wholly inside a parcel is left a hole: there is water in it (or shallows), a rock
 * face, or a road or a lane, none of which a parcel may hold; or the parcel with it would be larger
 * than its kind may be (`most`), or a home less than half open ground (`open`).
 */
export type HoleLeft = "water" | "face" | "road" | "most" | "open";

/** What a parcel's holes are given by: the most tiles a parcel of its kind may hold, the land's parts, and for a home what it needs (it stays half open ground). */
export interface HoleRule {
  readonly most: number;
  readonly parts: Land["parts"];
  readonly needs: Needs | null;
}

/** What came of a shape's holes: how many tiles it holds with those given, how many holes were given, and each one left, with how many tiles it is and why. */
export interface Holes {
  readonly area: number;
  readonly given: number;
  readonly left: readonly { readonly tiles: number; readonly why: HoleLeft }[];
}

/** Why a hole may be nobody's whatever the parcel round it: the first ground in it that no parcel may hold; null where every tile of it is land a parcel may hold. */
function notLand(hole: Int32Array, grounds: Uint8Array, parts: Land["parts"]): HoleLeft | null {
  let why: HoleLeft | null = null;
  for (const i of hole) {
    const g = grounds[i];
    if (g === parts.water || g === parts.shallows) return "water";
    if (g === parts.face) why = "face";
    else if (g === parts.road) why ??= "road";
  }
  return why;
}

/**
 * Gives a shape the holes wholly inside it (`holesOf`): a hole every tile of which is land a parcel
 * may hold (`mayHold`) is the parcel's, and its tiles are kept (`keep` is changed). The smallest
 * first, and so on until no more can be given, each only while the parcel with it is no larger than
 * its kind may be, and a home still half open ground: so every parcel there was is still one. A
 * hole with water, a rock face, a road or a lane in it is left a hole, all of it. `area` is how
 * many tiles the shape holds as it comes. Whoever has the shape's holes already (`holesOf`) gives
 * them, and they are not looked for again.
 */
export function giveHoles(
  keep: Uint8Array,
  grounds: Uint8Array,
  w: number,
  h: number,
  area: number,
  rule: HoleRule,
  found: readonly Int32Array[] = holesOf(keep, w, h),
): Holes {
  const holes = found.toSorted((a, b) => a.length - b.length || (a[0] ?? 0) - (b[0] ?? 0));
  if (holes.length === 0) return { area, given: 0, left: [] };
  const { needs } = rule;
  const isOpen = (i: number): boolean =>
    needs !== null && (needs.open[grounds[i] ?? 0] === 1 || lone(grounds, w, h, i, needs.wood));
  const openIn = (hole: Int32Array): number => hole.reduce((sum, i) => sum + (isOpen(i) ? 1 : 0), 0);
  let [held, open] = [area, needs === null ? 0 : openOf(keep, grounds, w, h, needs).count];
  /** Or null where it can. */
  const why = (hole: Int32Array): HoleLeft | null => {
    const not = notLand(hole, grounds, rule.parts);
    if (not !== null) return not;
    if (held + hole.length > rule.most) return "most";
    return needs !== null && (open + openIn(hole)) * 2 < held + hole.length ? "open" : null;
  };
  let left = holes;
  // A hole given may bring open ground with it, and one left before may then be given: so again, until a round gives none.
  for (let gave = true; gave;) {
    gave = false;
    const still: Int32Array[] = [];
    for (const hole of left) {
      if (why(hole) !== null) {
        still.push(hole);
        continue;
      }
      for (const i of hole) keep[i] = 1;
      [held, open, gave] = [held + hole.length, open + openIn(hole), true];
    }
    left = still;
  }
  return {
    area: held,
    given: holes.length - left.length,
    left: left.map((hole) => ({ tiles: hole.length, why: why(hole) ?? "open" })),
  };
}

/** Whether a shape holds a rectangle `rw` by `rh` of tiles all open ground to build on (`open[i]` 1), either way round. */
function holdsRect(open: Uint8Array, w: number, h: number, rw: number, rh: number): boolean {
  const sum = new Int32Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      sum[(y + 1) * (w + 1) + x + 1] =
        (open[y * w + x] ?? 0) +
        (sum[y * (w + 1) + x + 1] ?? 0) +
        (sum[(y + 1) * (w + 1) + x] ?? 0) -
        (sum[y * (w + 1) + x] ?? 0);
  const at = (x: number, y: number): number => sum[y * (w + 1) + x] ?? 0;
  for (const [a, b] of [
    [rw, rh],
    [rh, rw],
  ] as const)
    for (let y = 0; y + b <= h; y++)
      for (let x = 0; x + a <= w; x++)
        if (at(x + a, y + b) - at(x, y + b) - at(x + a, y) + at(x, y) === a * b) return true;
  return false;
}

/**
 * Whether a shape holds at least `least` tiles of a ground, and among them `blocks` blocks of two by
 * two that share no tile (a source on each, every tile of it on the ground): counted row by row, each
 * block the first whose tiles are not yet another's.
 */
function holdsGround(keep: Uint8Array, grounds: Uint8Array, w: number, h: number, need: Resource): boolean {
  const is = (i: number): boolean => keep[i] === 1 && grounds[i] === need.ground;
  let count = 0;
  for (let i = 0; i < w * h; i++) if (is(i)) count++;
  if (count < need.least) return false;
  const used = new Uint8Array(w * h);
  let blocks = 0;
  for (let y = 0; y < h - 1 && blocks < need.blocks; y++)
    for (let x = 0; x < w - 1 && blocks < need.blocks; x++) {
      const i = y * w + x;
      const four = [i, i + 1, i + w, i + w + 1];
      if (four.every((j) => is(j) && used[j] === 0)) {
        for (const j of four) used[j] = 1;
        blocks++;
      }
    }
  return blocks >= need.blocks;
}

/** Whether a tile is a single tree's: wood, with no wood beside it across, down or corner to corner. Building there clears one tree, so it is open ground. */
function lone(grounds: Uint8Array, w: number, h: number, i: number, wood: number): boolean {
  if (grounds[i] !== wood) return false;
  const [x, y] = [i % w, Math.floor(i / w)];
  for (let dy = -1; dy <= 1; dy++)
    for (let dx = -1; dx <= 1; dx++) {
      const [nx, ny] = [x + dx, y + dy];
      if ((dx !== 0 || dy !== 0) && nx >= 0 && ny >= 0 && nx < w && ny < h && grounds[ny * w + nx] === wood)
        return false;
    }
  return true;
}

/** Whether a shape holds what a home needs (`Needs`), every tile counted: open ground on half of it at least, the clear rectangle within that, and enough of each resource. */
export function holdsNeeds(
  keep: Uint8Array,
  grounds: Uint8Array,
  w: number,
  h: number,
  area: number,
  needs: Needs,
): boolean {
  const { open, count } = openOf(keep, grounds, w, h, needs);
  if (count * 2 < area) return false;
  return (
    needs.resources.every((r) => holdsGround(keep, grounds, w, h, r)) &&
    holdsRect(open, w, h, CLEAR_RECT[0], CLEAR_RECT[1])
  );
}

/** Its corners' bounds, on multiples of 16 tiles. */
export function cellBox(cell: Cell): {
  readonly x0: number;
  readonly y0: number;
  readonly w: number;
  readonly h: number;
} {
  const xs = cell.corners.map((p) => p.x);
  const ys = cell.corners.map((p) => p.y);
  const [x0, y0] = [Math.floor(Math.min(...xs) / 16) * 16, Math.floor(Math.min(...ys) / 16) * 16];
  return {
    x0,
    y0,
    w: Math.ceil((Math.max(...xs) + 1 - x0) / 16) * 16,
    h: Math.ceil((Math.max(...ys) + 1 - y0) / 16) * 16,
  };
}

/** A home parcel as a check reads it: its outline a byte a tile in the box of its cell (`cellBox`), for the check alone, and the land's grounds under that box. */
function homeRead(land: Land, cut: Cut): { keep: Uint8Array; grounds: Uint8Array; w: number; h: number } {
  const p = cut.parcel;
  const { x0, y0, w, h } = cellBox(
    homeCell(Math.floor(p.cut.x / HOME_STEP), Math.floor(p.cut.y / HOME_STEP), land.seed),
  );
  const keep = cut.outline.paint(new Uint8Array(w * h), w, p.x - x0, p.y - y0);
  return { keep, grounds: groundsOf(land, x0, y0, w, h), w, h };
}

/**
 * What came of a home parcel's holes, read from the land as it lies: those left, each with why, and
 * how many could still be given (none, in a plan that is sound: `homeFaults` says so where any).
 */
export function homeHoles(land: Land, cut: Cut, needs: Needs): Holes {
  const { keep, grounds, w, h } = homeRead(land, cut);
  return giveHoles(keep, grounds, w, h, cut.parcel.area, { most: HOME_MOST, parts: land.parts, needs });
}

/**
 * What a home parcel lacks of what a home needs (`Needs`), counted tile by tile over its outline as
 * it was cut, in the box of its cell (`cellBox`): none for a parcel that has it all. And a hole
 * wholly inside it that is land it may hold and was not given to it (`giveHoles`). Each lack a
 * sentence.
 */
export function homeFaults(land: Land, cut: Cut, needs: Needs): string[] {
  const p = cut.parcel;
  const { keep, grounds, w, h } = homeRead(land, cut);
  const { open, count } = openOf(keep, grounds, w, h, needs);
  const faults: string[] = [];
  if (count * 2 < p.area) faults.push(`open ground on ${count} of its ${p.area} tiles`);
  if (!holdsRect(open, w, h, CLEAR_RECT[0], CLEAR_RECT[1])) faults.push("no clear rectangle");
  for (const r of needs.resources)
    if (!holdsGround(keep, grounds, w, h, r)) faults.push(`too little of ground ${r.ground}`);
  if (p.area < HOME_LEAST || p.area > HOME_MOST) faults.push(`${p.area} tiles`);
  const { given } = giveHoles(keep, grounds, w, h, p.area, { most: HOME_MOST, parts: land.parts, needs });
  if (given > 0) faults.push(`${given} holes wholly inside it that are land it may hold`);
  return faults;
}

/** The tiles of a shape that are open ground to build on (`Needs.open`, or a single tree's, `lone`), and how many. */
function openOf(
  keep: Uint8Array,
  grounds: Uint8Array,
  w: number,
  h: number,
  needs: Needs,
): { open: Uint8Array; count: number } {
  const open = new Uint8Array(w * h);
  let count = 0;
  for (let i = 0; i < w * h; i++)
    if (keep[i] === 1 && (needs.open[grounds[i] ?? 0] === 1 || lone(grounds, w, h, i, needs.wood))) {
      open[i] = 1;
      count++;
    }
  return { open, count };
}

/**
 * A parcel of a shape kept in a box: its box drawn in to the shape on multiples of 16 tiles, its
 * outline in that box, and its id and hash. Null where the box is over three times its area. The
 * shape is a byte a tile while it is cut; what is handed on is its runs (`outlineOf`).
 */
export function tight(
  keep: Uint8Array,
  x0: number,
  y0: number,
  w: number,
  h: number,
  area: number,
  about: Pick<Parcel, "kind" | "town" | "cut" | "gate" | "way">,
): Cut | null {
  // The box of the tiles kept: the first and the last row with any, and along the rows between the first and the last tile.
  let [ax, ay, bx, by] = [w, h, -1, -1];
  for (let y = 0; y < h; y++) {
    const row = y * w;
    let first = 0;
    while (first < w && keep[row + first] !== 1) first++;
    if (first === w) continue;
    let end = w - 1;
    while (keep[row + end] !== 1) end--;
    if (ay === h) ay = y;
    by = y;
    if (first < ax) ax = first;
    if (end > bx) bx = end;
  }
  const [tx, ty] = [Math.floor((x0 + ax) / 16) * 16, Math.floor((y0 + ay) / 16) * 16];
  const [tw, th] = [Math.ceil((x0 + bx + 1 - tx) / 16) * 16, Math.ceil((y0 + by + 1 - ty) / 16) * 16];
  if (tw * th > area * 3) return null;
  const outline = outlineOf(keep, w, tx - x0, ty - y0, tw, th);
  const parcel: Parcel = {
    n: parcelId(about.kind, about.cut.x, about.cut.y),
    ...about,
    x: tx,
    y: ty,
    w: tw,
    h: th,
    area,
    hash: shapeHash(tx, ty, tw, th, outline),
  };
  return { parcel, outline };
}
