/**
 * The parts of a region's plan as bytes (`plan.ts`), for the world to send a page and to keep on
 * disk: a header and columns of numbers, read by laying typed arrays over the bytes, never parsed
 * (`columns.ts`). Every number of the plan is written as a 64-bit float, so it reads back exactly;
 * a parcel's outline is the lengths of its runs of tiles out of it and in it by turns, over its box
 * as one line, row after row, each length in as few bytes as it needs. An outline is written from
 * the runs it is held as (`outline.ts`) and read into them: it is a byte a tile nowhere on the way.
 *
 * A part is read a step at a time (`townSteps`, `stretchSteps`): a step is a few lanes or a parcel,
 * so whoever reads it can stop between steps when its time is up (`Steps`). `readTown` and
 * `readStretch` read one whole at once. Read back, a part is what was written, exactly. Nothing
 * read from a part's bytes is laid over them once it is read: whoever read a part may let its
 * bytes go.
 */
import type { At } from "./cells.ts";
import { KIND, notOurs, Reader, Writer } from "./columns.ts";
import type { Lane, WayStretch } from "./lanes.ts";
import { Outline } from "./outline.ts";
import { type Cut, type Parcel, PARCEL_KINDS } from "./parcels.ts";
import type { PlanBase, StretchPart, TownPart } from "./plan.ts";
import type { Crossing, Road } from "./roads.ts";
import { type Town, TOWN_KINDS } from "./towns.ts";

export { PLAN_BYTES_VERSION } from "./columns.ts";

/** By their numbers. */
const WAY_ON = ["lane", "road"] as const;
const CROSSING_KINDS = ["bridge", "ford"] as const;
/** Numbers written for each lane, each parcel, each stretch of a way, each town, each road, each crossing. */
const LANE_FIELDS = 6;
const PARCEL_FIELDS = 14;
const WAY_FIELDS = 3;
const TOWN_FIELDS = 8;
const ROAD_FIELDS = 5;
const CROSSING_FIELDS = 2;
const LANES_A_STEP = 16;

/** Which must be in it. */
function numberIn<T>(list: readonly T[], v: T): number {
  const n = list.indexOf(v);
  if (n < 0) throw new Error(`The plan's bytes have no number for ${String(v)}.`);
  return n;
}

/** Which must be in it. */
function itemOf<T>(list: readonly T[], n: number): T {
  const v = list[n];
  if (v === undefined) throw notOurs();
  return v;
}

/** Seven bits to a byte, the low first. */
function putLength(out: number[], n: number): void {
  let v = n;
  while (v >= 128) {
    out.push((v % 128) + 128);
    v = Math.floor(v / 128);
  }
  out.push(v);
}

/**
 * An outline as the lengths of its runs over its box as one line, row after row, starting with
 * tiles out of it: so a run of its own tiles that ends a row and one that begins the next are one
 * length, and what is left of the box after its last tile is the last, where there is any.
 */
function runsOf(outline: Outline, out: number[]): void {
  const { w, h } = outline;
  // The run of its own tiles being gathered, as places along the line: none yet.
  let [from, to, any] = [0, 0, false];
  outline.walk((ly, x0, x1) => {
    const [a, b] = [ly * w + x0, ly * w + x1];
    if (any && a === to) {
      to = b;
      return;
    }
    if (any) putLength(out, to - from);
    putLength(out, a - to);
    [from, to, any] = [a, b, true];
  });
  if (any) putLength(out, to - from);
  if (!any || to < w * h) putLength(out, w * h - to);
}

/**
 * Reads outlines back from the lengths of their runs, one after another. The runs of the outline
 * being read are gathered in one room that every outline of the part uses in its turn, so reading a
 * part leaves nothing behind for the engine to clear away but the part.
 */
class Runs {
  readonly #bytes: Uint8Array;
  #at = 0;
  /** Three numbers each (`Outline`): made larger when an outline has more. */
  #room = new Int32Array(3 * 512);
  constructor(bytes: Uint8Array) {
    this.#bytes = bytes;
  }
  #length(): number {
    let [v, scale] = [0, 1];
    for (;;) {
      const b = this.#bytes[this.#at++] ?? 0;
      v += (b % 128) * scale;
      if (b < 128) return v;
      scale *= 128;
    }
  }
  /** The next outline, of a box `w` by `h`: each run of its own tiles along the line is cut where a row ends, into the runs of its rows. */
  outline(w: number, h: number): Outline {
    const size = w * h;
    let [i, own, filled] = [0, false, 0];
    while (i < size) {
      if (this.#at >= this.#bytes.length) throw notOurs();
      const end = Math.min(size, i + this.#length());
      if (own) filled = this.#rows(filled, w, i, end);
      i = end;
      own = !own;
    }
    return new Outline(w, h, this.#room.subarray(0, filled));
  }

  /**
   * A run of an outline's own tiles along its box as one line (`from` up to but not `end`, the box
   * `w` wide), cut where a row ends: into the room from `filled`, three numbers a run. Gives how
   * far the room is filled then.
   */
  #rows(filled: number, w: number, from: number, end: number): number {
    let at = filled;
    for (let a = from; a < end;) {
      const ly = Math.floor(a / w);
      const b = Math.min(end, (ly + 1) * w);
      if (at + 3 > this.#room.length) {
        const larger = new Int32Array(this.#room.length * 2);
        larger.set(this.#room);
        this.#room = larger;
      }
      this.#room[at] = ly;
      this.#room[at + 1] = a - ly * w;
      this.#room[at + 2] = b - ly * w;
      at += 3;
      a = b;
    }
    return at;
  }
}

/**
 * The stretches of the ways of one part's parcels, as they are read: each one that is the same as
 * one read before (the same lane or road, the same length) is that very one, held once. A gate's
 * way goes on from its own lane by every lane to the square, and all the gates along a branch share
 * those: of a region's seventy-seven thousand stretches of way, twelve thousand are different.
 * Nobody changes a stretch of a way; whoever wants another makes another (`settled`).
 */
class WaysRead {
  /** By their lane or road: few of each, of different lengths. */
  readonly #read = new Map<number, WayStretch[]>();

  /** The stretch of a way on a lane or road (`on`, its number in `WAY_ON`) of a number and a length. */
  stretch(on: number, id: number, length: number): WayStretch {
    const key = id * WAY_ON.length + on;
    const had = this.#read.get(key);
    for (const one of had ?? []) if (one.length === length) return one;
    const stretch: WayStretch = { on: itemOf(WAY_ON, on), id, length };
    if (had === undefined) this.#read.set(key, [stretch]);
    else had.push(stretch);
    return stretch;
  }
}

/** Parcels and their outlines, written as three columns of numbers (the parcels', their ways', the kinds) and one of runs. */
function writeCuts(w: Writer, cuts: readonly Cut[]): void {
  const fields: number[] = [];
  const kinds: number[] = [];
  const way: number[] = [];
  const runs: number[] = [];
  for (const { parcel: p, outline } of cuts) {
    const g = p.gate;
    fields.push(p.n, p.town, p.x, p.y, p.w, p.h, p.cut.x, p.cut.y, g === null ? 0 : 1, g?.x ?? 0, g?.y ?? 0);
    fields.push(p.area, p.hash, p.way.length);
    kinds.push(numberIn(PARCEL_KINDS, p.kind));
    for (const s of p.way) way.push(numberIn(WAY_ON, s.on), s.id, s.length);
    runsOf(outline, runs);
  }
  w.f64(fields);
  w.u8(kinds);
  w.f64(way);
  w.u8(runs);
}

/** The work stops between steps when its time is up; a whole reading gives back its `T`. */
export type Steps<T> = Generator<void, T, void>;

/** A parcel a step (`writeCuts`). */
function* cutSteps(r: Reader): Steps<Cut[]> {
  const [fields, kinds, way, runs] = [r.f64(), r.u8(), r.f64(), new Runs(r.u8())];
  const count = kinds.length;
  if (fields.length !== count * PARCEL_FIELDS) throw notOurs();
  const cuts: Cut[] = [];
  const ways = new WaysRead();
  let w = 0;
  for (let k = 0; k < count; k++) {
    const f = (i: number): number => fields[k * PARCEL_FIELDS + i] ?? 0;
    const steps: WayStretch[] = [];
    for (let s = 0; s < f(13); s++, w += WAY_FIELDS)
      steps.push(ways.stretch(way[w] ?? -1, way[w + 1] ?? 0, way[w + 2] ?? 0));
    const cut: At = { x: f(6), y: f(7) };
    const gate: At | null = f(8) === 1 ? { x: f(9), y: f(10) } : null;
    // In the order a parcel is made in (`parcels.ts`), so that it reads back as it was, its text too.
    const parcel: Parcel = {
      n: f(0),
      kind: itemOf(PARCEL_KINDS, kinds[k] ?? -1),
      town: f(1),
      cut,
      gate,
      way: steps,
      x: f(2),
      y: f(3),
      w: f(4),
      h: f(5),
      area: f(11),
      hash: f(12),
    };
    cuts.push({ parcel, outline: runs.outline(parcel.w, parcel.h) });
    yield;
  }
  if (w !== way.length) throw notOurs();
  return cuts;
}

/** Across and down by turns. */
const pointsOf = (points: readonly At[], out: number[]): void => {
  for (const p of points) out.push(p.x, p.y);
};

/** `first` up to but not `end`. */
function pointsAt(xy: Float64Array, first: number, end: number): At[] {
  const out: At[] = [];
  for (let k = first; k < end; k++) out.push({ x: xy[k * 2] ?? 0, y: xy[k * 2 + 1] ?? 0 });
  return out;
}

export function townBytes(part: TownPart): Uint8Array<ArrayBuffer> {
  const w = new Writer(KIND.town);
  w.i32([part.town]);
  const lanes: number[] = [];
  const points: number[] = [];
  for (const l of part.lanes) {
    lanes.push(l.id, l.length, l.toLane, l.toRoad, l.at, l.points.length);
    pointsOf(l.points, points);
  }
  w.f64(lanes);
  w.f64(points);
  writeCuts(w, part.cuts);
  return w.bytes();
}

/** A few lanes, or a parcel, a step. Throws where the bytes are not a town's part as this build writes one. */
export function* townSteps(bytes: Uint8Array): Steps<TownPart> {
  const r = new Reader(bytes, KIND.town);
  const town = r.i32()[0] ?? -1;
  const [fields, points] = [r.f64(), r.f64()];
  const lanes: Lane[] = [];
  let p = 0;
  for (let k = 0; k * LANE_FIELDS < fields.length; k++) {
    const f = (i: number): number => fields[k * LANE_FIELDS + i] ?? 0;
    lanes.push({ id: f(0), points: pointsAt(points, p, p + f(5)), length: f(1), toLane: f(2), toRoad: f(3), at: f(4) });
    p += f(5);
    if (k % LANES_A_STEP === LANES_A_STEP - 1) yield;
  }
  if (p * 2 !== points.length) throw notOurs();
  const cuts = yield* cutSteps(r);
  if (!r.done) throw notOurs();
  return { town, lanes, cuts };
}

export function stretchBytes(part: StretchPart): Uint8Array<ArrayBuffer> {
  const w = new Writer(KIND.stretch);
  w.i32([part.i, part.j]);
  writeCuts(w, part.cuts);
  return w.bytes();
}

/** A parcel a step. Throws where the bytes are not a stretch's part as this build writes one. */
export function* stretchSteps(bytes: Uint8Array): Steps<StretchPart> {
  const r = new Reader(bytes, KIND.stretch);
  const at = r.i32();
  const cuts = yield* cutSteps(r);
  if (!r.done) throw notOurs();
  return { i: at[0] ?? -1, j: at[1] ?? -1, cuts };
}

/** And gives back what it read. */
export function whole<T>(steps: Steps<T>): T {
  for (;;) {
    const next = steps.next();
    if (next.done === true) return next.value;
  }
}

/** Read whole at once. */
export const readTown = (bytes: Uint8Array): TownPart => whole(townSteps(bytes));

/** Read whole at once. */
export const readStretch = (bytes: Uint8Array): StretchPart => whole(stretchSteps(bytes));

/** Its towns and roads. */
export function baseBytes(base: PlanBase): Uint8Array<ArrayBuffer> {
  const w = new Writer(KIND.base);
  const towns: number[] = [];
  for (const t of base.towns)
    towns.push(t.id, t.x, t.y, numberIn(TOWN_KINDS, t.kind), t.ground, t.home, t.square[0], t.square[1]);
  w.f64(towns);
  const roads: number[] = [];
  const points: number[] = [];
  const crossings: number[] = [];
  for (const r of base.roads) {
    roads.push(r.id, r.from, r.to, r.points.length, r.crossings.length);
    pointsOf(r.points, points);
    for (const c of r.crossings) crossings.push(numberIn(CROSSING_KINDS, c.kind), c.from);
  }
  w.f64(roads);
  w.f64(points);
  w.f64(crossings);
  return w.bytes();
}

/** Throws where the bytes are not a base as this build writes one. */
export function readBase(bytes: Uint8Array): PlanBase {
  const r = new Reader(bytes, KIND.base);
  const [townFields, roadFields, points, crossingFields] = [r.f64(), r.f64(), r.f64(), r.f64()];
  const towns: Town[] = [];
  for (let k = 0; k * TOWN_FIELDS < townFields.length; k++) {
    const f = (i: number): number => townFields[k * TOWN_FIELDS + i] ?? 0;
    towns.push({
      id: f(0),
      x: f(1),
      y: f(2),
      kind: itemOf(TOWN_KINDS, f(3)),
      ground: f(4),
      home: f(5),
      square: [f(6), f(7)],
    });
  }
  const roads: Road[] = [];
  let [p, c] = [0, 0];
  for (let k = 0; k * ROAD_FIELDS < roadFields.length; k++) {
    const f = (i: number): number => roadFields[k * ROAD_FIELDS + i] ?? 0;
    const crossings: Crossing[] = [];
    for (let n = 0; n < f(4); n++, c += CROSSING_FIELDS)
      crossings.push({ kind: itemOf(CROSSING_KINDS, crossingFields[c] ?? -1), from: crossingFields[c + 1] ?? 0 });
    roads.push({ id: f(0), from: f(1), to: f(2), points: pointsAt(points, p, p + f(3)), crossings });
    p += f(3);
  }
  if (p * 2 !== points.length || c !== crossingFields.length || !r.done) throw notOurs();
  return { towns, roads };
}
