import {
  COUNTRY_ENTRY_BYTES,
  COUNTRY_HEAD_BYTES,
  type CountryEntry,
  Flag,
  hearing,
  hears,
  type Mode,
  NEAREST,
  SERVER_HZ,
  writeCountryEntry,
  writeCountryHead,
} from "@sequoia-leaf/core";

import { halted, type Occupant, QUIET_MS, type Recipient, type Told } from "./room.ts";

/**
 * Somebody in the country (`country.ts`): an occupant, with how they go, the cell they are heard
 * from, and, while their hearing is a crowd, the people they hear at the full rate (`near`), with
 * the tick and the cell they were chosen at. The tick keeps on them the last tick their motion
 * changed at (`changedTick`), and the last their entry was written at and where in that tick's
 * entries (`writtenTick`, `writtenAt`), so that every frame of a tick copies one entry written once.
 */
export interface Dweller extends Occupant {
  mode: Mode;
  /** The cell they are in, once their first move placed them; null before, when nobody hears them or is heard by them. */
  cell: number | null;
  near: Set<Dweller>;
  nearAt: number;
  nearCell: number | null;
  changedTick: number;
  writtenTick: number;
  writtenAt: number;
}

/** What a tick reads of the country, and changes: who has work, and whose motion is owed to those who hear them from afar. */
export interface Hearing {
  readonly cells: ReadonlyMap<number, ReadonlySet<Dweller>>;
  /** Who has work at the next tick: their motion changed since the last, or they are shown walking. */
  readonly active: Set<Dweller>;
  /** Whose motion changed since those who hear them from afar were told it, at their turn once a second. */
  readonly owing: Set<Dweller>;
  /** How many have left the room since it opened. */
  readonly departed: number;
  has(o: Occupant): boolean;
}

/** Somebody's motion in a frame, as the country shows them; none before their first move. */
export const entryOf = (o: Dweller): CountryEntry | null =>
  o.shown.state === "seen" ? { id: o.member.id, seq: o.shown.seq, ...o.shown.motion, mode: o.mode } : null;

/** A frame of `length` bytes, and a view to write it by, over the same new memory. */
function frameOf(length: number): { bytes: Uint8Array<ArrayBuffer>; view: DataView } {
  const memory = new ArrayBuffer(length);
  return { bytes: new Uint8Array(memory), view: new DataView(memory) };
}

/**
 * Everybody's entry at a tick, each written once (`Dweller.writtenAt`): whose motion changed, and
 * whose is owed to those hearing them from afar at their turn. Every frame of the tick is made from
 * these.
 */
function written(these: readonly Dweller[], tick: number): Uint8Array {
  const { bytes, view } = frameOf(these.length * COUNTRY_ENTRY_BYTES);
  let at = 0;
  for (const d of these) {
    const entry = d.writtenTick === tick ? null : entryOf(d);
    if (entry === null) continue;
    writeCountryEntry(view, at, entry);
    d.writtenTick = tick;
    d.writtenAt = at;
    at += COUNTRY_ENTRY_BYTES;
  }
  return bytes;
}

/**
 * A frame for one or more hearers: the entries of the people it shows, made into bytes once, when
 * the first of them is told it. Somebody who has left the room since is not shown: the frame is made
 * again without them, and a number given to somebody new is never taken for theirs.
 */
class Frame {
  private readonly country: Hearing;
  private readonly entries: Uint8Array;
  private readonly tick: number;
  private readonly time: number;
  private shows: readonly Dweller[];
  private bytes: Uint8Array | null = null;
  private departed: number;

  constructor(country: Hearing, entries: Uint8Array, tick: number, time: number, shows: readonly Dweller[]) {
    this.country = country;
    this.entries = entries;
    this.tick = tick;
    this.time = time;
    this.shows = shows;
    this.departed = country.departed;
  }

  get(): Uint8Array | null {
    if (this.departed !== this.country.departed) {
      this.shows = this.shows.filter((d) => this.country.has(d));
      this.bytes = null;
      this.departed = this.country.departed;
    }
    if (this.shows.length === 0) return null;
    this.bytes ??= this.made();
    return this.bytes;
  }

  /** The head, then each entry copied from where the tick wrote it. */
  private made(): Uint8Array {
    const { bytes, view } = frameOf(COUNTRY_HEAD_BYTES + this.shows.length * COUNTRY_ENTRY_BYTES);
    writeCountryHead(view, this.tick, this.time, this.shows.length);
    const from = this.entries;
    let to = COUNTRY_HEAD_BYTES;
    for (const d of this.shows)
      for (let at = d.writtenAt, end = at + COUNTRY_ENTRY_BYTES; at < end; at++) bytes[to++] = from[at] ?? 0;
    return bytes;
  }
}

/** Somebody a tick's frame is for, as they stood when it was made, and the frame. */
interface Hearer extends Recipient {
  readonly frame: Frame;
}

/** A tick of the country's: each hearer's frame, theirs alone or shared with their cell. */
class Heard implements Told {
  readonly to: readonly Hearer[];
  private readonly country: Hearing;

  constructor(to: readonly Hearer[], country: Hearing) {
    this.to = to;
    this.country = country;
  }

  /**
   * What to write to `r` now: their frame, but for anybody who has left since; or nothing, when it
   * is no longer for them (they have left the room, even to come back in as another, or have been
   * greeted since, on this connection or a new one), or nobody it showed is still there.
   */
  for(r: Hearer): Uint8Array | null {
    const { occupant } = r;
    if (!this.country.has(occupant) || occupant.outbox.connection() !== r.connection || occupant.greeted !== r.greeted)
      return null;
    return r.frame.get();
  }
}

/**
 * Everybody with work: whoever shown walking has gone quiet for `QUIET_MS` stops where they are;
 * whoever's motion changed is taken (and owed to those hearing them from afar), and counts as told
 * from now. Whoever is left standing has no work until a change.
 */
function settle(country: Hearing, tick: number, time: number): Dweller[] {
  const changed: Dweller[] = [];
  for (const o of country.active) {
    let shown = o.shown;
    if (shown.state === "seen" && time - shown.movedAt >= QUIET_MS) shown = halted(shown);
    if (shown.state === "seen" && shown.changed) {
      changed.push(o);
      country.owing.add(o);
      o.changedTick = tick;
      shown = { ...shown, changed: false };
    }
    o.shown = shown;
    if (shown.state !== "seen" || (shown.motion.flags & Flag.Moving) === 0) country.active.delete(o);
  }
  return changed;
}

/** Whose motion is owed and whose turn it is at this tick: once a second each, spread over the second by number. */
function dueAt(country: Hearing, tick: number): Dweller[] {
  const due: Dweller[] = [];
  for (const o of country.owing) {
    if (o.member.id % SERVER_HZ !== tick % SERVER_HZ) continue;
    due.push(o);
    country.owing.delete(o);
  }
  return due;
}

/** Who changed, by the cell they are in. */
function byCellOf(changed: readonly Dweller[]): Map<number, Dweller[]> {
  const byCell = new Map<number, Dweller[]>();
  for (const d of changed) {
    if (d.cell === null) continue;
    const there = byCell.get(d.cell);
    if (there) there.push(d);
    else byCell.set(d.cell, [d]);
  }
  return byCell;
}

/** Every cell with anybody in it that hears one of these cells. */
function cellsHearing(country: Hearing, these: Iterable<number>): Set<number> {
  const cells = new Set<number>();
  for (const cell of these) for (const c of hearing(cell)) if (country.cells.has(c)) cells.add(c);
  return cells;
}

/** Whoever is in these cells. */
const within = (country: Hearing, cells: readonly number[]): Dweller[] =>
  cells.flatMap((c) => [...(country.cells.get(c) ?? [])]);

/** How many people are in these cells. */
const counted = (country: Hearing, cells: readonly number[]): number =>
  cells.reduce((n, c) => n + (country.cells.get(c)?.size ?? 0), 0);

/** What a distance's key keeps of the place in a list it goes with: its lowest 16 bits. */
const SLOT = 65_536;

/**
 * Chooses the `NEAREST` people a hearer in a crowd hears at the full rate, of `around` (everybody
 * in their hearing): once a second, and at once in a new cell. Each is keyed by their distance and
 * their place in `around`, whole numbers in one float, and the keys sorted as numbers.
 */
function choose(r: Dweller, around: readonly Dweller[], tick: number): void {
  if (r.nearCell === r.cell && tick - r.nearAt < SERVER_HZ) return;
  r.nearAt = tick;
  r.nearCell = r.cell;
  if (r.shown.state !== "seen") return;
  const { x, y } = r.shown.motion;
  const keys = new Float64Array(around.length);
  let n = 0;
  for (const [i, q] of around.entries()) {
    if (q === r || q.shown.state !== "seen") continue;
    const { x: qx, y: qy } = q.shown.motion;
    keys[n++] = ((qx - x) ** 2 + (qy - y) ** 2) * SLOT + i;
  }
  const nearest = keys.subarray(0, n).toSorted().subarray(0, NEAREST);
  r.near = new Set();
  for (const key of nearest) {
    const q = around[key % SLOT];
    if (q) r.near.add(q);
  }
}

/** What a tick is making: its entries, and everybody a frame is for so far. */
interface Making {
  readonly country: Hearing;
  readonly tick: number;
  readonly time: number;
  readonly entries: Uint8Array;
  readonly to: Hearer[];
}

/**
 * The frames of the people of a crowded cell: each their own, of the nearest `NEAREST` that
 * changed, and of whoever in their hearing is owed and whose turn it is (`due`). One of the nearest
 * is owed too, when they were not among the nearest as they last changed: whoever is owed is told
 * at their turn, whoever hears them by then.
 */
function crowd(m: Making, cell: number, around: readonly number[], due: readonly Dweller[]): void {
  const people = within(m.country, around);
  const far = due.filter((d) => d.cell !== null && hears(cell, d.cell));
  for (const r of m.country.cells.get(cell) ?? []) {
    choose(r, people, m.tick);
    const shows: Dweller[] = [];
    for (const q of r.near) if (q.changedTick === m.tick) shows.push(q);
    for (const q of far) if (q !== r && !(q.changedTick === m.tick && r.near.has(q))) shows.push(q);
    const connection = r.outbox.connection();
    if (shows.length > 0 && connection)
      m.to.push({
        occupant: r,
        connection,
        greeted: r.greeted,
        frame: new Frame(m.country, m.entries, m.tick, m.time, shows),
      });
  }
}

/**
 * The country's tick at `time`: what each player hears of it, or null when nothing is to be told.
 * The movers that changed in a cell go to everybody who hears that cell. Where a cell's hearing
 * holds `NEAREST` others or fewer, its people all hear the same, and its frame is made once and
 * shared by them. Where it holds more (a crowd), each of its people has a frame of their own
 * (`crowd`).
 *
 * Whoever is owed is told again at their turn to every cell that hears them, crowd or not: a cell
 * that was a crowd when they changed may not be one now, and what its people were not told then
 * they are told within the second.
 */
export function told(country: Hearing, tick: number, time: number): Told | null {
  const changed = settle(country, tick, time);
  const due = dueAt(country, tick);
  if (changed.length === 0 && due.length === 0) return null;
  const m: Making = { country, tick, time, entries: written([...changed, ...due], tick), to: [] };
  const byCell = byCellOf(changed);
  const dueCells = due.flatMap((d) => (d.cell === null ? [] : [d.cell]));
  for (const cell of cellsHearing(country, [...byCell.keys(), ...dueCells])) {
    const around = hearing(cell);
    if (counted(country, around) - 1 > NEAREST) {
      crowd(m, cell, around, due);
      continue;
    }
    const shows = around.flatMap((c) => byCell.get(c) ?? []);
    for (const d of due) if (d.changedTick !== tick && d.cell !== null && hears(cell, d.cell)) shows.push(d);
    if (shows.length > 0)
      heardBy(country.cells.get(cell) ?? [], new Frame(country, m.entries, tick, time, shows), m.to);
  }
  return m.to.length === 0 ? null : new Heard(m.to, country);
}

/** Puts each of these with a connection among those a frame is for. */
function heardBy(these: Iterable<Dweller>, frame: Frame, to: Hearer[]): void {
  for (const occupant of these) {
    const connection = occupant.outbox.connection();
    if (connection) to.push({ occupant, connection, greeted: occupant.greeted, frame });
  }
}
