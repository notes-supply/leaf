/**
 * A region's waters as bytes (`waters.ts`, written as `columns.ts` writes): what the land reads of
 * them once they are worked out (`WatersSent`), with the seed and the land version they are of and a
 * check over them. So that they are worked out on a thread of their own and handed over as bytes:
 * a page's thread gives them to its page (`workedWaters`), and the world gives them to the thread
 * its plan is worked out on. Whoever is given them finds out when they are not whole or not of its
 * seed (`readWaters`), and works them out itself.
 */
import { KIND, Reader, Writer } from "./columns.ts";
import { GRID, type Reach } from "./drawing.ts";
import { LAND_VERSION } from "./land.ts";
import { Waters, type WatersSent } from "./waters.ts";

/** Word by word: another where any bit of them is. */
function checkOf(columns: readonly (Float64Array | Int32Array | Uint8Array)[]): number {
  let h = 2166136261;
  for (const c of columns) {
    const words = new Int32Array(c.buffer, c.byteOffset, Math.floor(c.byteLength / 4));
    for (let k = 0; k < words.length; k++) h = Math.imul(h ^ (words[k] ?? 0), 16777619);
    const tail = new Uint8Array(c.buffer, c.byteOffset + words.length * 4, c.byteLength - words.length * 4);
    for (const b of tail) h = Math.imul(h ^ b, 16777619);
    h = Math.imul(h ^ c.length, 16777619);
  }
  return h >>> 0;
}

/** The waters' columns as they are written: the squares that hold a lake and their lakes, the lakes' levels, the raised squares and how much, the reaches, the points. */
function watersColumns(w: WatersSent): (Float64Array | Int32Array | Uint8Array)[] {
  const lakeAt: number[] = [];
  const lakeOf: number[] = [];
  const raisedAt: number[] = [];
  const raised: number[] = [];
  for (let i = 0; i < w.lakeOf.length; i++)
    if ((w.lakeOf[i] ?? -1) >= 0) {
      lakeAt.push(i);
      lakeOf.push(w.lakeOf[i] ?? -1);
    }
  for (let i = 0; i < w.raised.length; i++)
    if ((w.raised[i] ?? 0) !== 0) {
      raisedAt.push(i);
      raised.push(w.raised[i] ?? 0);
    }
  const p = w.points;
  return [
    Int32Array.from([w.lakeOf.length]),
    Int32Array.from(lakeAt),
    Int32Array.from(lakeOf),
    Float64Array.from(w.lakes),
    Int32Array.from(raisedAt),
    Float64Array.from(raised),
    Int32Array.from(w.reaches.flatMap((r) => [r.first, r.end, r.source ? 1 : 0])),
    Float64Array.from(p.x),
    Float64Array.from(p.y),
    Float64Array.from(p.level),
    Float64Array.from(p.half),
    Uint8Array.from(p.shallow),
    Uint8Array.from(p.on),
  ];
}

/** With the seed they say they are of. */
export function watersBytes(waters: WatersSent & { readonly seed: number }): Uint8Array<ArrayBuffer> {
  const w = new Writer(KIND.waters);
  const columns = watersColumns(waters);
  w.f64([waters.seed, LAND_VERSION, checkOf(columns)]);
  for (const c of columns)
    if (c instanceof Float64Array) w.f64(c);
    else if (c instanceof Int32Array) w.i32(c);
    else w.u8(c);
  return w.bytes();
}

/** A seed's waters, worked out now, as bytes: what a thread of its own does for a page. */
export const workedWaters = (seed: number): Uint8Array<ArrayBuffer> => watersBytes(new Waters(seed));

/** In the order they are written (`watersColumns`). */
type WatersColumns = readonly [
  Int32Array,
  Int32Array,
  Int32Array,
  Float64Array,
  Int32Array,
  Float64Array,
  Int32Array,
  Float64Array,
  Float64Array,
  Float64Array,
  Float64Array,
  Uint8Array,
  Uint8Array,
];

/** What the waters say of themselves (their seed, land version and check) and their columns; null where they are cut short or written otherwise. */
function readWatersColumns(r: Reader): { said: Float64Array; columns: WatersColumns } | null {
  try {
    const said = r.f64();
    const columns: WatersColumns = [
      r.i32(),
      r.i32(),
      r.i32(),
      r.f64(),
      r.i32(),
      r.f64(),
      r.i32(),
      r.f64(),
      r.f64(),
      r.f64(),
      r.f64(),
      r.u8(),
      r.u8(),
    ];
    return { said, columns };
  } catch {
    return null;
  }
}

/**
 * A region's waters from their bytes, if they are whole and of this seed and land version; else
 * null, and whoever reads them works them out itself. The rivers' points are read where they lie in
 * the bytes, which the waters then hold.
 */
export function readWaters(bytes: Uint8Array, seed: number): WatersSent | null {
  let r: Reader;
  try {
    r = new Reader(bytes, KIND.waters);
  } catch {
    return null;
  }
  const read = readWatersColumns(r);
  if (read === null || !r.done) return null;
  const { said, columns } = read;
  const sound = said[0] === seed && said[1] === LAND_VERSION && said[2] === checkOf(columns);
  return sound && columns[0][0] === GRID * GRID ? watersFrom(columns) : null;
}

/** Read whole. */
function watersFrom(columns: WatersColumns): WatersSent {
  const [squares, lakeAt, lakeIs, lakes, raisedAt, raisedBy, reachFields, x, y, level, half, shallow, on] = columns;
  const size = squares[0] ?? 0;
  const lakeOf = new Int32Array(size).fill(-1);
  for (let k = 0; k < lakeAt.length; k++) lakeOf[lakeAt[k] ?? 0] = lakeIs[k] ?? -1;
  const raised = new Float64Array(size);
  for (let k = 0; k < raisedAt.length; k++) raised[raisedAt[k] ?? 0] = raisedBy[k] ?? 0;
  const reaches: Reach[] = [];
  for (let k = 0; k + 2 < reachFields.length; k += 3)
    reaches.push({ first: reachFields[k] ?? 0, end: reachFields[k + 1] ?? 0, source: reachFields[k + 2] === 1 });
  // The points are read where they lie in the bytes.
  return { lakeOf, lakes: Array.from(lakes), raised, reaches, points: { x, y, level, half, shallow, on } };
}
