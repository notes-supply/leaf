import {
  cellOf,
  COUNTRY_ROOM,
  COUNTRY_UNITS,
  type CountryToClient,
  decodeCountryMove,
  encodeCountryFrame,
  type Going,
  hearing,
  hears,
  type LiveMember,
  type Mark,
  type Mode,
  MOST_GOING,
  type Motion,
  PACE,
  type ToClient,
} from "@sequoia-leaf/core";
import { Context, Layer } from "effect";

import { AppConfig } from "../config.ts";
import { type Dweller, entryOf, type Hearing, told } from "./hearing.ts";
import { halted, type Lone, moved, type Occupant, type Outbox, reconnected, type Told } from "./room.ts";

/** The country's last unit each way: places are kept from 0 to it. */
const LAST = COUNTRY_UNITS - 1;
/**
 * How far past its pace a move may go before it is shown as a jump, as a share of the pace: a
 * quarter of a second's going, for moves that arrive bunched together.
 */
const REACH = 1 / 4;

const text = (m: ToClient | CountryToClient): string => JSON.stringify(m);

/** A place each way, as a whole number of units kept in the country. */
const kept = (n: number): number => Math.min(LAST, Math.max(0, Math.round(n)));

/** How somebody's motion says they go: in a trap, or on foot. Every move the country reads says (`Going`). */
const modeOf = (m: Motion): Mode => ("mode" in m && m.mode === "trap" ? "trap" : "foot");

/**
 * The country: thousands of people in one land, each hearing only who is near (core's
 * `country.ts`). One room, always there, with no copies; it takes nobody while it is shut
 * (`COUNTRY_OPEN`), and to Live it is then no room at all.
 *
 * A player is in no cell, hearing nobody and heard by nobody, until their first move says where
 * they are. From then on they hear the people in their cell and the eight round it: whenever a move
 * takes somebody into another cell, whoever comes into their hearing meets them and they meet
 * whoever they come into hearing of (`met`, and a frame of motion), and those they leave behind part
 * (`parted`), both ways. Leaving the room is parting from everybody who heard them. What somebody
 * does (`act`) goes to those who hear them. Nobody is ever told the whole room.
 *
 * Marks (`mark`, `unmark`) are things Leaf puts at a place: whoever hears a mark's cell is told it as
 * they come into hearing of it and whenever it changes, and that it is gone as they leave it or it
 * is dropped. The room knows nothing of what one means.
 *
 * At a tick, the motion that changed goes to those who hear it (`hearing.ts`). It is plain state,
 * changed by one thing at a time, as a `Room` is.
 */
export class Country implements Lone, Hearing {
  readonly name = COUNTRY_ROOM;
  readonly kindName = COUNTRY_ROOM;
  /** Whether it takes anybody: `COUNTRY_OPEN`. */
  readonly open: boolean;
  readonly people = new Map<number, Dweller>();
  /** Who is in each cell that has anybody in it. */
  readonly cells = new Map<number, Set<Dweller>>();
  /** Who has work at the next tick: their motion changed since the last, or they are shown walking. */
  readonly active = new Set<Dweller>();
  /** Whose motion changed since those who hear them from afar were told it, at their turn once a second. */
  readonly owing = new Set<Dweller>();
  /** How many have left since it opened, for a frame being told to see that somebody has (`hearing.ts`). */
  departed = 0;
  private readonly marks = new Map<string, Mark>();
  /** The marks in each cell that has any, by key. */
  private readonly markCells = new Map<number, Map<string, Mark>>();
  private lastId = 0;

  constructor(open: boolean) {
    this.open = open;
  }

  get size(): number {
    return this.people.size;
  }

  /** Whether it has work at the next tick: anybody's motion to tell, near or far. */
  get working(): boolean {
    return this.active.size > 0 || this.owing.size > 0;
  }

  takes(kindName: string): boolean {
    return this.open && kindName === COUNTRY_ROOM;
  }

  /** Lets somebody in, in no cell until their first move, and greets them. Nobody else hears of it until then. */
  join(who: Omit<LiveMember, "id">, outbox: Outbox, time: number, hz: number, version: number): Dweller {
    const id = this.freeId();
    const o: Dweller = {
      member: { id, ...who },
      outbox,
      shown: { state: "unseen" },
      greeted: 0,
      mode: "foot",
      cell: null,
      near: new Set(),
      nearAt: Number.NEGATIVE_INFINITY,
      nearCell: null,
      changedTick: -1,
      writtenTick: -1,
      writtenAt: 0,
    };
    this.people.set(id, o);
    this.greet(o, time, hz, version);
    return o;
  }

  /**
   * Tells somebody who they hear (the roster of their welcome, themselves too), then where those
   * are, then the marks they hear: as they come in, and again whenever they connect again.
   */
  greet(o: Occupant, time: number, hz: number, version: number): void {
    const d = this.people.get(o.member.id);
    if (d !== o || d === undefined) return;
    d.greeted++;
    const around = d.cell === null ? [d] : this.heardIn(d.cell);
    const roster = around.map((each) => each.member);
    d.outbox.send(text({ t: "welcome", v: version, you: d.member.id, room: this.name, hz, time, roster }));
    this.sendMotion(d, around, time);
    if (d.cell !== null) this.tellMarks(d, hearing(d.cell), []);
  }

  /** Lets somebody go: everybody who heard them parts from them. */
  leave(id: number): void {
    const o = this.people.get(id);
    if (o === undefined) return;
    this.people.delete(id);
    this.departed++;
    this.active.delete(o);
    this.owing.delete(o);
    if (o.cell === null) return;
    this.out(o, o.cell);
    const parted = text({ t: "parted", ids: [id] });
    for (const q of this.heardIn(o.cell)) {
      q.near.delete(o);
      q.outbox.send(parted);
    }
  }

  /** A move as the game sends it in the country (core's `decodeCountryMove`). */
  read(frame: Uint8Array): { readonly seq: number; readonly motion: Going } | null {
    return decodeCountryMove(frame);
  }

  /**
   * Takes somebody's move at `time`: kept in the country and below what 16 bits say, and shown as a
   * jump when it goes further than the faster of the modes before and after it allows (`PACE`). A
   * move into another cell, or their first, meets and parts as their hearing changes. Says whether
   * they went anywhere.
   */
  move(id: number, seq: number, m: Motion, time: number): boolean {
    const o = this.people.get(id);
    if (o === undefined) return false;
    const mode = modeOf(m);
    const speed = Math.max(PACE[o.mode], PACE[mode]);
    const next = moved(o.shown, seq, m, time, {
      width: LAST,
      height: LAST,
      speed,
      reach: speed * REACH,
      most: MOST_GOING,
    });
    o.shown = next.shown;
    o.mode = mode;
    this.active.add(o);
    if (next.shown.state === "seen") {
      const cell = cellOf(next.shown.motion.x, next.shown.motion.y);
      if (cell !== o.cell) this.relocate(o, cell, time);
    }
    return next.went;
  }

  /** Somebody's game has a new connection: whatever it counts its jumps from, its first move is one. */
  reconnected(id: number): void {
    const o = this.people.get(id);
    if (o) o.shown = reconnected(o.shown);
  }

  /** Somebody has stopped where they are, as when their connection drops: whoever hears them sees them stand. */
  halt(id: number): void {
    const o = this.people.get(id);
    if (!o) return;
    o.shown = halted(o.shown);
    if (o.shown.state === "seen" && o.shown.changed) this.active.add(o);
  }

  /** Tells whoever hears somebody what they did. */
  act(id: number, kind: string, arg: string): void {
    const o = this.people.get(id);
    if (o === undefined || o.cell === null) return;
    const frame = text({ t: "act", id, kind, arg });
    for (const q of this.heardIn(o.cell)) if (q !== o) q.outbox.send(frame);
  }

  /** The tick at `time`: what changed goes to those who hear it (`hearing.ts`). */
  flush(tick: number, time: number): Told | null {
    return told(this, tick, time);
  }

  /** Whether somebody is in the room still, as this occupant: not gone, nor gone and come back in as another. */
  has(o: Occupant): boolean {
    return this.people.get(o.member.id) === o;
  }

  /** Everybody in a cell's hearing: in it and the eight round it. */
  heardIn(cell: number): Dweller[] {
    const out: Dweller[] = [];
    for (const c of hearing(cell)) for (const q of this.cells.get(c) ?? []) out.push(q);
    return out;
  }

  /**
   * Puts a mark at a place (whole units, kept in the country), or changes the one of that key:
   * whoever hears it is told it, and whoever heard it where it was and does not hear it now, that
   * it is gone.
   */
  mark(key: string, x: number, y: number, body: unknown): void {
    const mark: Mark = { key, x: kept(x), y: kept(y), body };
    const was = this.marks.get(key);
    const cell = cellOf(mark.x, mark.y);
    if (was !== undefined) this.unplace(was);
    this.marks.set(key, mark);
    const here = this.markCells.get(cell) ?? new Map<string, Mark>();
    here.set(key, mark);
    this.markCells.set(cell, here);
    const put = text({ t: "marks", put: [mark], gone: [] });
    for (const q of this.heardIn(cell)) q.outbox.send(put);
    if (was === undefined) return;
    const gone = text({ t: "marks", put: [], gone: [key] });
    for (const q of this.heardIn(cellOf(was.x, was.y)))
      if (q.cell !== null && !hears(q.cell, cell)) q.outbox.send(gone);
  }

  /** Drops a mark: whoever hears it is told it is gone. */
  unmark(key: string): void {
    const was = this.marks.get(key);
    if (was === undefined) return;
    this.marks.delete(key);
    this.unplace(was);
    const gone = text({ t: "marks", put: [], gone: [key] });
    for (const q of this.heardIn(cellOf(was.x, was.y))) q.outbox.send(gone);
  }

  /** Takes a mark out of its cell's. */
  private unplace(mark: Mark): void {
    const cell = cellOf(mark.x, mark.y);
    const here = this.markCells.get(cell);
    here?.delete(mark.key);
    if (here?.size === 0) this.markCells.delete(cell);
  }

  /**
   * Moves somebody into `to` from the cell they were in, if any: they meet whoever is in the cells
   * they come into hearing of, who meet them; part from whoever is in the cells they leave hearing
   * of, both ways; and are told the marks of those cells, put and gone.
   */
  private relocate(o: Dweller, to: number, time: number): void {
    const from = o.cell;
    const came = hearing(to).filter((c) => from === null || !hears(from, c));
    const went = from === null ? [] : hearing(from).filter((c) => !hears(to, c));
    if (from !== null) this.out(o, from);
    const met = this.inCells(came);
    const parted = this.inCells(went);
    o.cell = to;
    const here = this.cells.get(to) ?? new Set<Dweller>();
    here.add(o);
    this.cells.set(to, here);
    if (parted.length > 0) {
      o.outbox.send(text({ t: "parted", ids: parted.map((q) => q.member.id) }));
      const gone = text({ t: "parted", ids: [o.member.id] });
      for (const q of parted) {
        q.near.delete(o);
        o.near.delete(q);
        q.outbox.send(gone);
      }
    }
    if (met.length > 0) {
      o.outbox.send(text({ t: "met", people: met.map((q) => q.member) }));
      this.sendMotion(o, met, time);
      const meets = text({ t: "met", people: [o.member] });
      for (const q of met) {
        q.outbox.send(meets);
        this.sendMotion(q, [o], time);
      }
    }
    this.tellMarks(o, came, went);
  }

  /** Takes somebody out of their cell's people. */
  private out(o: Dweller, cell: number): void {
    const here = this.cells.get(cell);
    here?.delete(o);
    if (here?.size === 0) this.cells.delete(cell);
  }

  /** Everybody in these cells. */
  private inCells(cells: readonly number[]): Dweller[] {
    const out: Dweller[] = [];
    for (const c of cells) for (const q of this.cells.get(c) ?? []) out.push(q);
    return out;
  }

  /** Tells somebody where these are, those seen, in one frame (tick 0), if there are any. */
  private sendMotion(to: Dweller, these: readonly Dweller[], time: number): void {
    const entries = these.flatMap((q) => entryOf(q) ?? []);
    if (entries.length > 0) to.outbox.send(encodeCountryFrame(0, time, entries));
  }

  /** Tells somebody the marks of the cells they came into hearing of, and that those of the cells they left are gone. */
  private tellMarks(o: Dweller, came: readonly number[], went: readonly number[]): void {
    const put = came.flatMap((c) => [...(this.markCells.get(c)?.values() ?? [])]);
    const gone = went.flatMap((c) => [...(this.markCells.get(c)?.keys() ?? [])]);
    if (put.length > 0 || gone.length > 0) o.outbox.send(text({ t: "marks", put, gone }));
  }

  /** The next number not in use, counting up from the last given and wrapping below 65536, never 0. */
  private freeId(): number {
    for (;;) {
      this.lastId = this.lastId >= 0xffff ? 1 : this.lastId + 1;
      if (!this.people.has(this.lastId)) return this.lastId;
    }
  }
}

/**
 * The country's room, made once for Leaf: shut unless `COUNTRY_OPEN` is on. Live puts players in it,
 * and the rest of Leaf puts marks in it.
 */
export class CountryRoom extends Context.Service<CountryRoom, Country>()("leaf/CountryRoom") {
  static readonly layer = Layer.effect(
    CountryRoom,
    AppConfig.useSync(({ countryOpen }) => new Country(countryOpen)),
  );
}
