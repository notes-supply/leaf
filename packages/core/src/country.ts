import type { Entry, LiveMember, Motion } from "./live.ts";

export const COUNTRY_ROOM = "country";

export const PIXEL_UNITS = 16;
export const TILE_UNITS = 16 * PIXEL_UNITS;
export const COUNTRY_TILES = 65_536;
export const COUNTRY_UNITS = COUNTRY_TILES * TILE_UNITS;
export const CELL_TILES = 128;
export const CELL_UNITS = CELL_TILES * TILE_UNITS;
export const CELLS = COUNTRY_TILES / CELL_TILES;
export const NEAREST = 64;

export const MODES = ["foot", "trap"] as const;
export type Mode = (typeof MODES)[number];

export const PACES = { walk: 4, run: 8, trap: { road: 72, lane: 28 }, cart: 16 } as const;

export const PACE: Readonly<Record<Mode, number>> = {
  foot: PACES.run * TILE_UNITS,
  trap: PACES.trap.road * TILE_UNITS,
};

export const driveSeconds = (way: { readonly lanes: number; readonly roads: number }): number =>
  way.lanes / PACES.trap.lane + way.roads / PACES.trap.road;

export interface Going extends Motion {
  mode: Mode;
}

export interface CountryEntry extends Entry {
  mode: Mode;
}

export interface CountryFrame {
  tick: number;
  time: number;
  entries: CountryEntry[];
}

export const CountryOp = { Move: 3, Frame: 4 } as const;

export const COUNTRY_MOVE_BYTES = 18;
export const COUNTRY_HEAD_BYTES = 15;
export const COUNTRY_ENTRY_BYTES = 19;

const LAST = COUNTRY_UNITS - 1;
export const MOST_GOING = 32_767;

const placeOf = (n: number): number => Math.min(LAST, Math.max(0, Math.round(n)));
const speedOf = (n: number): number => Math.min(MOST_GOING, Math.max(-MOST_GOING, Math.round(n)));

function writeGoing(view: DataView, at: number, g: Going): void {
  const x = placeOf(g.x);
  const y = placeOf(g.y);
  view.setUint16(at, x & 0xffff, true);
  view.setUint8(at + 2, x >>> 16);
  view.setUint16(at + 3, y & 0xffff, true);
  view.setUint8(at + 5, y >>> 16);
  view.setInt16(at + 6, speedOf(g.vx), true);
  view.setInt16(at + 8, speedOf(g.vy), true);
  view.setUint8(at + 10, g.facing & 0xff);
  view.setUint8(at + 11, g.pose & 0xff);
  view.setUint8(at + 12, g.flags & 0xff);
  view.setUint8(at + 13, g.jump & 0xff);
  view.setUint8(at + 14, MODES.indexOf(g.mode));
}

function readGoing(view: DataView, at: number): Going | null {
  const mode = MODES[view.getUint8(at + 14)];
  if (mode === undefined) return null;
  return {
    x: view.getUint16(at, true) | (view.getUint8(at + 2) << 16),
    y: view.getUint16(at + 3, true) | (view.getUint8(at + 5) << 16),
    vx: view.getInt16(at + 6, true),
    vy: view.getInt16(at + 8, true),
    facing: view.getUint8(at + 10),
    pose: view.getUint8(at + 11),
    flags: view.getUint8(at + 12),
    jump: view.getUint8(at + 13),
    mode,
  };
}

function frameOf(length: number): { bytes: Uint8Array<ArrayBuffer>; view: DataView } {
  const memory = new ArrayBuffer(length);
  return { bytes: new Uint8Array(memory), view: new DataView(memory) };
}

const viewOf = (bytes: Uint8Array): DataView => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

export function encodeCountryMove(seq: number, g: Going): Uint8Array<ArrayBuffer> {
  const { bytes, view } = frameOf(COUNTRY_MOVE_BYTES);
  view.setUint8(0, CountryOp.Move);
  view.setUint16(1, seq & 0xffff, true);
  writeGoing(view, 3, g);
  return bytes;
}

const MOVE_READ = frameOf(COUNTRY_MOVE_BYTES);

export function decodeCountryMove(bytes: Uint8Array): { seq: number; motion: Going } | null {
  if (bytes.byteLength !== COUNTRY_MOVE_BYTES || bytes[0] !== CountryOp.Move) return null;
  MOVE_READ.bytes.set(bytes);
  const { view } = MOVE_READ;
  const motion = readGoing(view, 3);
  return motion === null ? null : { seq: view.getUint16(1, true), motion };
}

export function writeCountryEntry(view: DataView, at: number, e: CountryEntry): void {
  view.setUint16(at, e.id & 0xffff, true);
  view.setUint16(at + 2, e.seq & 0xffff, true);
  writeGoing(view, at + 4, e);
}

export function writeCountryHead(view: DataView, tick: number, time: number, count: number): void {
  view.setUint8(0, CountryOp.Frame);
  view.setUint32(1, tick >>> 0, true);
  view.setFloat64(5, time, true);
  view.setUint16(13, count, true);
}

export function encodeCountryFrame(tick: number, time: number, entries: readonly CountryEntry[]) {
  const { bytes, view } = frameOf(COUNTRY_HEAD_BYTES + entries.length * COUNTRY_ENTRY_BYTES);
  writeCountryHead(view, tick, time, entries.length);
  for (const [i, e] of entries.entries()) writeCountryEntry(view, COUNTRY_HEAD_BYTES + i * COUNTRY_ENTRY_BYTES, e);
  return bytes;
}

export function decodeCountryFrame(bytes: Uint8Array): CountryFrame | null {
  if (bytes.byteLength < COUNTRY_HEAD_BYTES || bytes[0] !== CountryOp.Frame) return null;
  const view = viewOf(bytes);
  const count = view.getUint16(13, true);
  if (bytes.byteLength !== COUNTRY_HEAD_BYTES + count * COUNTRY_ENTRY_BYTES) return null;
  const time = view.getFloat64(5, true);
  if (!Number.isFinite(time)) return null;
  const entries: CountryEntry[] = [];
  for (let i = 0, at = COUNTRY_HEAD_BYTES; i < count; i++, at += COUNTRY_ENTRY_BYTES) {
    const going = readGoing(view, at + 4);
    if (going === null) return null;
    entries.push({ id: view.getUint16(at, true), seq: view.getUint16(at + 2, true), ...going });
  }
  return { tick: view.getUint32(1, true), time, entries };
}

export const cellOf = (x: number, y: number): number =>
  Math.floor(placeOf(y) / CELL_UNITS) * CELLS + Math.floor(placeOf(x) / CELL_UNITS);

export function hearing(cell: number): number[] {
  const cx = cell % CELLS;
  const cy = Math.floor(cell / CELLS);
  const out: number[] = [];
  for (let y = Math.max(0, cy - 1); y <= Math.min(CELLS - 1, cy + 1); y++)
    for (let x = Math.max(0, cx - 1); x <= Math.min(CELLS - 1, cx + 1); x++) out.push(y * CELLS + x);
  return out;
}

export const hears = (a: number, b: number): boolean =>
  Math.abs((a % CELLS) - (b % CELLS)) <= 1 && Math.abs(Math.floor(a / CELLS) - Math.floor(b / CELLS)) <= 1;

export interface Mark {
  key: string;
  x: number;
  y: number;
  body: unknown;
}

export type CountryToClient =
  | { t: "met"; people: LiveMember[] }
  | { t: "parted"; ids: number[] }
  | { t: "marks"; put: Mark[]; gone: string[] }
  | { t: "watching"; room: string | null };

const record = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const whole = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v);
const str = (v: unknown): v is string => typeof v === "string";

function readMember(v: unknown): LiveMember | null {
  if (!record(v) || !whole(v.id) || !str(v.player) || !str(v.name) || typeof v.guest !== "boolean") return null;
  if (v.rank !== null && !str(v.rank)) return null;
  return { id: v.id, player: v.player, name: v.name, rank: v.rank, guest: v.guest };
}

function readMark(v: unknown): Mark | null {
  return record(v) && str(v.key) && whole(v.x) && whole(v.y) && "body" in v
    ? { key: v.key, x: v.x, y: v.y, body: v.body }
    : null;
}

function all<A>(v: unknown, read: (v: unknown) => A | null): A[] | null {
  if (!Array.isArray(v)) return null;
  const out: A[] = [];
  for (const each of v) {
    const a = read(each);
    if (a === null) return null;
    out.push(a);
  }
  return out;
}

export function readCountry(text: string): CountryToClient | null {
  let v: unknown;
  try {
    v = JSON.parse(text);
  } catch {
    return null;
  }
  if (!record(v)) return null;
  if (v.t === "met") {
    const people = all(v.people, readMember);
    return people === null ? null : { t: "met", people };
  }
  if (v.t === "parted") {
    const ids = all(v.ids, (id) => (whole(id) ? id : null));
    return ids === null ? null : { t: "parted", ids };
  }
  if (v.t === "watching") return v.room === null || str(v.room) ? { t: "watching", room: v.room } : null;
  if (v.t !== "marks") return null;
  const put = all(v.put, readMark);
  const gone = all(v.gone, (key) => (str(key) ? key : null));
  return put === null || gone === null ? null : { t: "marks", put, gone };
}
