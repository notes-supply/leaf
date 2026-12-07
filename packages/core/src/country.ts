/**
 * The country's room of Live (`COUNTRY_ROOM`): thousands of people in one land 65,536 tiles each
 * way, each hearing only who is near. Its frames are its own; the other rooms' (`live.ts`) do not
 * change, and everything a page says or hears there that is not motion, a meeting, a parting or a
 * mark is as it is in any room (`ToServer`, `ToClient`).
 *
 * - **Places** are two whole numbers, in sixteenths of an art pixel from the country's corner
 *   (`PIXEL_UNITS`), so a place fits 24 bits each way.
 * - **Modes.** A mover is on foot or in a trap (`Mode`), and the mode goes with every move. A move
 *   further than its mode's pace allows (`PACE`) is shown to everybody else as a jump.
 * - **Hearing.** The country is cut into cells of 128 tiles. A player hears the people in their own
 *   cell and the eight round it: of nobody else are they told anything. When somebody comes into
 *   their hearing they are told who (`met`) and then where (a frame of their motion); when somebody
 *   leaves it, that they went (`parted`). Who comes into the room or leaves it, and what they do
 *   (`act`), is told to those who hear them alone.
 * - **Crowds.** A player hears at most the `NEAREST` people nearest them at the full rate; the rest
 *   of their hearing moves once a second.
 * - **Marks** are things with a fixed place that Leaf puts in the room (`Mark`): a player is told a
 *   mark when its cell comes into hearing and whenever it changes, and that it is gone when it is
 *   dropped or leaves their hearing (`marks`). The room knows nothing of what a mark means.
 *
 * Motion is binary, little-endian: the game's move (`encodeCountryMove`, `COUNTRY_MOVE_BYTES`), and
 * Leaf's frame of the movers a player hears that changed (`encodeCountryFrame`), as `live.ts` has
 * them for the other rooms.
 */

import type { Entry, LiveMember, Motion } from "./live.ts";

/** The country's room: one, with no copies. */
export const COUNTRY_ROOM = "country";

/** Units in an art pixel: a place is in sixteenths of one. */
export const PIXEL_UNITS = 16;
/** A tile is 16 art pixels each way, the Works' tile. */
export const TILE_UNITS = 16 * PIXEL_UNITS;
/** The country is 65,536 tiles each way. */
export const COUNTRY_TILES = 65_536;
/** The country each way in units: 2 to the 24th, so a place is 24 bits each way. */
export const COUNTRY_UNITS = COUNTRY_TILES * TILE_UNITS;
/** A cell of hearing is 128 tiles each way. */
export const CELL_TILES = 128;
export const CELL_UNITS = CELL_TILES * TILE_UNITS;
/** Cells each way: 512. */
export const CELLS = COUNTRY_TILES / CELL_TILES;
/** The most people a player hears at the full rate, the nearest; the rest of their hearing moves once a second. */
export const NEAREST = 64;

/** How a mover goes: on foot or in a trap. Its number on the wire is its place here. */
export const MODES = ["foot", "trap"] as const;
export type Mode = (typeof MODES)[number];

/**
 * How fast things go in the country, in tiles a second: the one table the rules (a figure's walk and
 * run, `footing.ts`; a cart, `CART_PACE`), the page (the pony trap, `apps/works/src/figure/feel.ts`
 * `DRIVE`) and Leaf (the fastest a member may move, `PACE`) all read, so they cannot disagree. A trap
 * goes the roads between towns at `trap.road`, and lanes and towns' squares at `trap.lane`; a drive's
 * time is its lanes' and roads' tiles each at its pace (`driveSeconds`).
 */
export const PACES = { walk: 4, run: 8, trap: { road: 72, lane: 28 }, cart: 16 } as const;

/** The fastest each mode goes, in units a second (Leaf's allowance): on foot a run, in a trap its road pace (`PACES`). */
export const PACE: Readonly<Record<Mode, number>> = {
  foot: PACES.run * TILE_UNITS,
  trap: PACES.trap.road * TILE_UNITS,
};

/** How long the trap takes over a drive, in seconds: its lanes at the lane pace and its roads at the road pace (`PACES`), setting off and drawing up aside. */
export const driveSeconds = (way: { readonly lanes: number; readonly roads: number }): number =>
  way.lanes / PACES.trap.lane + way.roads / PACES.trap.road;

/** Somebody's motion in the country: where (whole units), how fast (whole units a second), and how they go. */
export interface Going extends Motion {
  mode: Mode;
}

/** Somebody's motion in a frame: their number in the room, and the last of their moves it is. */
export interface CountryEntry extends Entry {
  mode: Mode;
}

export interface CountryFrame {
  /** Leaf's tick; 0 for the motion that follows a welcome or a meeting. */
  tick: number;
  /** Leaf's clock when it was made, in milliseconds since 1970. */
  time: number;
  entries: CountryEntry[];
}

/** What a binary frame of the country is, by its first byte; the other rooms' are 1 and 2 (`Op`). */
export const CountryOp = { Move: 3, Frame: 4 } as const;

export const COUNTRY_MOVE_BYTES = 18;
export const COUNTRY_HEAD_BYTES = 15;
export const COUNTRY_ENTRY_BYTES = 19;

/** The most a place may be, each way: the country's last unit. */
const LAST = COUNTRY_UNITS - 1;
/** The fastest a motion may say anybody goes, each way, in units a second: what 16 bits carry. */
export const MOST_GOING = 32_767;

const placeOf = (n: number): number => Math.min(LAST, Math.max(0, Math.round(n)));
const speedOf = (n: number): number => Math.min(MOST_GOING, Math.max(-MOST_GOING, Math.round(n)));

/**
 * Writes somebody's motion at `at` (16 bytes): `x`, `y` u24, `vx`, `vy` i16, `facing`, `pose`,
 * `flags`, `jump` u8, then the mode's number. Places are kept in the country, speeds in 16 bits.
 */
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

/** Somebody's motion written at `at` (`writeGoing`), or null for a mode there is not. */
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

/** A frame of `length` bytes and a view to write it by, over the same new memory. */
function frameOf(length: number): { bytes: Uint8Array<ArrayBuffer>; view: DataView } {
  const memory = new ArrayBuffer(length);
  return { bytes: new Uint8Array(memory), view: new DataView(memory) };
}

const viewOf = (bytes: Uint8Array): DataView => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

/** The game's move in the country: its number for it (counting up, wrapping at 65536) and its player's motion. */
export function encodeCountryMove(seq: number, g: Going): Uint8Array<ArrayBuffer> {
  const { bytes, view } = frameOf(COUNTRY_MOVE_BYTES);
  view.setUint8(0, CountryOp.Move);
  view.setUint16(1, seq & 0xffff, true);
  writeGoing(view, 3, g);
  return bytes;
}

/**
 * Where a move is read from, as `live.ts` reads the other rooms': Leaf takes thousands a second,
 * each fresh off its socket, and copying one here costs less than asking it for its `buffer`. It
 * holds a move only within one call of `decodeCountryMove`.
 */
const MOVE_READ = frameOf(COUNTRY_MOVE_BYTES);

/** A move in the country, or null for anything that is not exactly one. */
export function decodeCountryMove(bytes: Uint8Array): { seq: number; motion: Going } | null {
  if (bytes.byteLength !== COUNTRY_MOVE_BYTES || bytes[0] !== CountryOp.Move) return null;
  MOVE_READ.bytes.set(bytes);
  const { view } = MOVE_READ;
  const motion = readGoing(view, 3);
  return motion === null ? null : { seq: view.getUint16(1, true), motion };
}

/** Writes somebody's entry in a frame at `at` (`COUNTRY_ENTRY_BYTES`): `id`, `seq` u16, then their motion. */
export function writeCountryEntry(view: DataView, at: number, e: CountryEntry): void {
  view.setUint16(at, e.id & 0xffff, true);
  view.setUint16(at + 2, e.seq & 0xffff, true);
  writeGoing(view, at + 4, e);
}

/** Writes a frame's head (`COUNTRY_HEAD_BYTES`): the op, `tick` u32, `time` f64, and how many entries follow. */
export function writeCountryHead(view: DataView, tick: number, time: number, count: number): void {
  view.setUint8(0, CountryOp.Frame);
  view.setUint32(1, tick >>> 0, true);
  view.setFloat64(5, time, true);
  view.setUint16(13, count, true);
}

/** A frame of the movers somebody hears, made whole. Leaf makes its tick's frames from entries written once (`writeCountryEntry`). */
export function encodeCountryFrame(tick: number, time: number, entries: readonly CountryEntry[]) {
  const { bytes, view } = frameOf(COUNTRY_HEAD_BYTES + entries.length * COUNTRY_ENTRY_BYTES);
  writeCountryHead(view, tick, time, entries.length);
  for (const [i, e] of entries.entries()) writeCountryEntry(view, COUNTRY_HEAD_BYTES + i * COUNTRY_ENTRY_BYTES, e);
  return bytes;
}

/** A frame of the country, or null for anything that is not exactly one. */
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

/** In a cell, from the country's corner: which cell a place is in, as one number (`y * CELLS + x`). */
export const cellOf = (x: number, y: number): number =>
  Math.floor(placeOf(y) / CELL_UNITS) * CELLS + Math.floor(placeOf(x) / CELL_UNITS);

/** The cells a player in `cell` hears: their own and the eight round it, those inside the country. */
export function hearing(cell: number): number[] {
  const cx = cell % CELLS;
  const cy = Math.floor(cell / CELLS);
  const out: number[] = [];
  for (let y = Math.max(0, cy - 1); y <= Math.min(CELLS - 1, cy + 1); y++)
    for (let x = Math.max(0, cx - 1); x <= Math.min(CELLS - 1, cx + 1); x++) out.push(y * CELLS + x);
  return out;
}

/** Whether somebody in cell `a` hears somebody in cell `b`, as each hears the other. */
export const hears = (a: number, b: number): boolean =>
  Math.abs((a % CELLS) - (b % CELLS)) <= 1 && Math.abs(Math.floor(a / CELLS) - Math.floor(b / CELLS)) <= 1;

// ---------- the cold path ----------

/**
 * A thing with a fixed place that Leaf put in the room, by its key: where it is, and a small body
 * of JSON that says what it is to whoever put it there. The room passes it on as it is.
 */
export interface Mark {
  key: string;
  x: number;
  y: number;
  body: unknown;
}

/** What Leaf says as text in the country beside what it says in any room (`ToClient`). */
export type CountryToClient =
  /** These came into the player's hearing: who each is. A frame of their motion follows at once. */
  | { t: "met"; people: LiveMember[] }
  /** These left the player's hearing, or the room. */
  | { t: "parted"; ids: number[] }
  /** Marks that came into the player's hearing or changed (`put`), and those dropped or out of hearing (`gone`), by key. */
  | { t: "marks"; put: Mark[]; gone: string[] }
  /**
   * The visit's room the connection now watches (`watch`), or none: what that room is told (`did`,
   * `changed`) comes after this and not before, so a page reads the yard again on hearing it, as a
   * visit does at its room's welcome.
   */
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

/** All of a list read by `read`, or null if any of it does not read. */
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

/** What Leaf said as text that only the country says, or null for anything else. */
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
