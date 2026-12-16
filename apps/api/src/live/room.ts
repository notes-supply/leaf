import {
  decodeMove,
  encodeSnapshot,
  type Entry,
  Flag,
  ITEMS_FROM,
  type Line,
  type LiveMember,
  type Motion,
  type RoomKind,
  roomKind,
  TALK_FROM,
  type ToClient,
  visitOwnerOf,
} from "@sequoia-leaf/core";
import type { Effect } from "effect";

/** What a use of an item showed: the item, the question asked when shown, and what it drew. */
export interface Used {
  readonly item: string;
  readonly text?: string;
  readonly drew?: string;
}

/** A member as a page of `version` is shown them: what they wear only to one that has items. */
export const memberFor = (member: LiveMember, version: number): LiveMember => {
  if (version >= ITEMS_FROM || member.wears === undefined) return member;
  const { wears: _, ...shown } = member;
  return shown;
};

/** What a member wears, as `LiveMember.wears` has it: left out when nothing. */
export const wearing = (wears: readonly string[]): { wears?: string[] } =>
  wears.length > 0 ? { wears: [...wears] } : {};

export interface Tally {
  direct: number;
  queued: number;
  passed: number;
}

export const noTally = (): Tally => ({ direct: 0, queued: 0, passed: 0 });

export interface Connection {
  writeIf(take: () => Uint8Array | null, tally: Tally): Effect.Effect<void>;
}

export interface Outbox {
  send(frame: string | Uint8Array): boolean;
  connection(): Connection | null;
  /** The live version the page speaks: it is sent nothing newer. */
  readonly speaks: number;
}

export interface Occupant {
  /** As the room shows them: made again when what they wear changes. */
  member: LiveMember;
  readonly outbox: Outbox;
  shown: Shown;
  greeted: number;
}

export interface Recipient {
  readonly occupant: Occupant;
  readonly connection: Connection;
  readonly greeted: number;
}

interface Shows {
  readonly occupant: Occupant;
  readonly entry: Entry;
}

export interface Told {
  readonly to: readonly Recipient[];
  for(r: Recipient): Uint8Array | null;
}

export interface Hall {
  readonly name: string;
  readonly kindName: string;
  readonly size: number;
  join(
    who: Omit<LiveMember, "id">,
    outbox: Outbox,
    time: number,
    hz: number,
    version: number,
    lines?: readonly Line[],
  ): Occupant;
  greet(o: Occupant, time: number, hz: number, version: number, lines?: readonly Line[]): void;
  leave(id: number): void;
  read(frame: Uint8Array): { readonly seq: number; readonly motion: Motion } | null;
  move(id: number, seq: number, m: Motion, time: number): boolean;
  reconnected(id: number): void;
  halt(id: number): void;
  abroad(id: number, away: boolean): void;
  act(id: number, kind: string, arg: string): void;
  said(id: number, line: Line, c: number): void;
  used(id: number, used: Used, at: number, c: number): void;
  wore(id: number, wears: readonly string[]): void;
  flush(tick: number, time: number): Told | null;
}

export class Snapshot implements Told {
  readonly to: readonly Recipient[];
  private readonly room: Room;
  private readonly tick: number;
  private readonly time: number;
  private shows: readonly Shows[];
  private frame: Uint8Array;
  private departed: number;

  constructor(room: Room, tick: number, time: number, shows: readonly Shows[], to: readonly Recipient[]) {
    this.room = room;
    this.tick = tick;
    this.time = time;
    this.shows = shows;
    this.to = to;
    this.frame = encodeSnapshot(
      tick,
      time,
      shows.map((s) => s.entry),
    );
    this.departed = room.departed;
  }

  for(r: Recipient): Uint8Array | null {
    const { occupant } = r;
    if (!this.room.has(occupant) || occupant.outbox.connection() !== r.connection || occupant.greeted !== r.greeted)
      return null;
    if (this.departed !== this.room.departed) {
      this.shows = this.shows.filter((s) => this.room.has(s.occupant));
      this.frame = encodeSnapshot(
        this.tick,
        this.time,
        this.shows.map((s) => s.entry),
      );
      this.departed = this.room.departed;
    }
    return this.shows.length === 0 ? null : this.frame;
  }
}

export type Shown =
  | { readonly state: "unseen" }
  | {
      readonly state: "seen";
      readonly motion: Motion;
      readonly seq: number;
      readonly movedAt: number;
      readonly changed: boolean;
      readonly jump: number;
      readonly heard: number | null;
    };

const MOST_SPEED = 1024;
export const QUIET_MS = 300;
const PACE_SLACK = 1.5;
const PACE_REACH = 8;

function outpaced(from: { x: number; y: number }, to: { x: number; y: number }, ms: number, pace: Pace) {
  const reach = pace.reach ?? PACE_REACH;
  return Math.hypot(to.x - from.x, to.y - from.y) > (pace.speed * Math.max(0, ms) * PACE_SLACK) / 1000 + reach;
}

export type Pace = Pick<RoomKind, "width" | "height" | "speed"> & { readonly reach?: number; readonly most?: number };

const clamp = (n: number, low: number, high: number): number => Math.min(high, Math.max(low, n));

export function moved(
  shown: Shown,
  seq: number,
  m: Motion,
  time: number,
  kind: Pace,
): { readonly shown: Shown; readonly went: boolean } {
  const x = clamp(m.x, 0, kind.width);
  const y = clamp(m.y, 0, kind.height);
  const was = shown.state === "seen" ? shown : null;
  const jumped = was === null || was.heard !== m.jump || outpaced(was.motion, { x, y }, time - was.movedAt, kind);
  const jump = ((was?.jump ?? 0) + (jumped ? 1 : 0)) & 0xff;
  const most = kind.most ?? MOST_SPEED;
  const motion = {
    x,
    y,
    vx: clamp(m.vx, -most, most),
    vy: clamp(m.vy, -most, most),
    facing: m.facing,
    pose: m.pose,
    flags: m.flags,
    jump,
  };
  return {
    shown: { state: "seen", motion, seq, movedAt: time, changed: true, jump, heard: m.jump },
    went: was !== null && (was.motion.x !== x || was.motion.y !== y),
  };
}

type Seen = Extract<Shown, { state: "seen" }>;

const stood = (shown: Seen): Seen =>
  (shown.motion.flags & Flag.Moving) !== 0
    ? {
        ...shown,
        motion: { ...shown.motion, vx: 0, vy: 0, flags: shown.motion.flags & ~Flag.Moving },
        changed: true,
      }
    : shown;

export const halted = (shown: Shown): Shown => (shown.state === "seen" ? stood(shown) : shown);

export const reconnected = (shown: Shown): Shown => (shown.state === "seen" ? { ...shown, heard: null } : shown);

export class Room implements Hall {
  readonly occupants = new Map<number, Occupant>();
  readonly name: string;
  readonly kindName: string;
  readonly kind: RoomKind;
  private lastId = 0;
  departed = 0;
  private readonly busy: Set<Room>;
  private readonly owner: string | undefined;

  constructor(kindName: string, copy: number, kind: RoomKind, busy: Set<Room> = new Set()) {
    this.kindName = kindName;
    this.name = `${kindName}/${copy}`;
    this.kind = kind;
    this.busy = busy;
    this.owner = kind.ownerMovesOnly === true ? visitOwnerOf(kindName) : undefined;
  }

  get size(): number {
    return this.occupants.size;
  }

  get full(): boolean {
    return this.occupants.size >= this.kind.capacity;
  }

  join(
    who: Omit<LiveMember, "id">,
    outbox: Outbox,
    time: number,
    hz: number,
    version: number,
    lines?: readonly Line[],
  ): Occupant {
    const id = this.freeId();
    const occupant: Occupant = { member: { id, ...who }, outbox, shown: { state: "unseen" }, greeted: 0 };
    this.occupants.set(id, occupant);
    // A page from before items is told them without what they wear.
    const joined = text({ t: "joined", member: occupant.member });
    const before =
      occupant.member.wears === undefined ? joined : text({ t: "joined", member: memberFor(occupant.member, 0) });
    for (const o of this.occupants.values())
      if (o.member.id !== id) o.outbox.send(o.outbox.speaks >= ITEMS_FROM ? joined : before);
    this.greet(occupant, time, hz, version, lines);
    return occupant;
  }

  greet(o: Occupant, time: number, hz: number, version: number, lines: readonly Line[] = []): void {
    o.greeted++;
    const roster = [...this.occupants.values()].map((each) => memberFor(each.member, version));
    const told = version >= TALK_FROM && lines.length > 0 ? { lines: [...lines] } : {};
    o.outbox.send(text({ t: "welcome", v: version, you: o.member.id, room: this.name, hz, time, roster, ...told }));
    const everyone = this.entries();
    if (everyone.length > 0) o.outbox.send(encodeSnapshot(0, time, everyone));
  }

  leave(id: number): void {
    if (!this.occupants.delete(id)) return;
    this.departed++;
    this.others(id, text({ t: "left", id }));
  }

  move(id: number, seq: number, m: Motion, time: number): boolean {
    const o = this.occupants.get(id);
    if (!o || this.kind.still === true) return false;
    if (this.kind.ownerMovesOnly === true && o.member.player !== this.owner) return false;
    const next = moved(o.shown, seq, m, time, this.kind);
    o.shown = next.shown;
    this.busy.add(this);
    return next.went;
  }

  read(frame: Uint8Array): { readonly seq: number; readonly motion: Motion } | null {
    return decodeMove(frame);
  }

  reconnected(id: number): void {
    const o = this.occupants.get(id);
    if (o) o.shown = reconnected(o.shown);
  }

  abroad(id: number, away: boolean): void {
    const o = this.occupants.get(id);
    if (!o || o.shown.state !== "seen") return;
    const shown = stood(o.shown);
    const flags = away ? shown.motion.flags | Flag.InCountry : shown.motion.flags & ~Flag.InCountry;
    o.shown = { ...shown, changed: true, motion: { ...shown.motion, flags } };
    this.busy.add(this);
  }

  halt(id: number): void {
    const o = this.occupants.get(id);
    if (!o) return;
    o.shown = halted(o.shown);
    if (o.shown.state === "seen" && o.shown.changed) this.busy.add(this);
  }

  act(id: number, kind: string, arg: string): void {
    if (!this.occupants.has(id) || this.kind.still === true || this.kind.ownerMovesOnly === true) return;
    this.others(id, text({ t: "act", id, kind, arg }));
  }

  said(id: number, line: Line, c: number): void {
    const everyone = text({ t: "said", line });
    const theirs = text({ t: "said", line, c });
    for (const o of this.occupants.values())
      if (o.outbox.speaks >= TALK_FROM) o.outbox.send(o.member.id === id ? theirs : everyone);
  }

  used(id: number, used: Used, at: number, c: number): void {
    const everyone = text({ t: "used", id, ...used, at });
    const theirs = text({ t: "used", id, ...used, at, c });
    for (const o of this.occupants.values())
      if (o.outbox.speaks >= ITEMS_FROM) o.outbox.send(o.member.id === id ? theirs : everyone);
  }

  wore(id: number, wears: readonly string[]): void {
    const o = this.occupants.get(id);
    if (!o) return;
    const { wears: _, ...member } = o.member;
    o.member = { ...member, ...wearing(wears) };
    const frame = text({ t: "wore", id, wears: [...wears] });
    for (const each of this.occupants.values()) if (each.outbox.speaks >= ITEMS_FROM) each.outbox.send(frame);
  }

  flush(tick: number, time: number): Snapshot | null {
    const changed: Shows[] = [];
    let walking = false;
    for (const o of this.occupants.values()) {
      if (o.shown.state !== "seen") continue;
      let shown = o.shown;
      if (time - shown.movedAt >= QUIET_MS) shown = stood(shown);
      if (shown.changed) {
        changed.push({ occupant: o, entry: entryOf(o, shown) });
        shown = { ...shown, changed: false };
      }
      o.shown = shown;
      if ((shown.motion.flags & Flag.Moving) !== 0) walking = true;
    }
    if (!walking) this.busy.delete(this);
    if (changed.length === 0) return null;
    const to: Recipient[] = [];
    for (const occupant of this.occupants.values()) {
      const connection = occupant.outbox.connection();
      if (connection) to.push({ occupant, connection, greeted: occupant.greeted });
    }
    return new Snapshot(this, tick, time, changed, to);
  }

  has(o: Occupant): boolean {
    return this.occupants.get(o.member.id) === o;
  }

  private entries(): Entry[] {
    const out: Entry[] = [];
    for (const o of this.occupants.values()) if (o.shown.state === "seen") out.push(entryOf(o, o.shown));
    return out;
  }

  private others(id: number, frame: string): void {
    for (const o of this.occupants.values()) if (o.member.id !== id) o.outbox.send(frame);
  }

  // The next number not in use, counting up from the last given and wrapping below 65536, never 0.
  private freeId(): number {
    for (;;) {
      this.lastId = this.lastId >= 0xffff ? 1 : this.lastId + 1;
      if (!this.occupants.has(this.lastId)) return this.lastId;
    }
  }
}

const text = (message: ToClient): string => JSON.stringify(message);

const entryOf = (o: Occupant, shown: Seen): Entry => ({ id: o.member.id, seq: shown.seq, ...shown.motion });

export class Rooms {
  private readonly byKind = new Map<string, Room[]>();
  private readonly working = new Set<Room>();

  knows(kindName: string): boolean {
    return roomKind(kindName) !== undefined;
  }

  hall(kindName: string): Hall | undefined {
    return this.place(kindName);
  }

  place(kindName: string): Room | undefined {
    const kind = roomKind(kindName);
    if (kind === undefined) return undefined;
    const copies = this.byKind.get(kindName) ?? [];
    const open = copies.find((room) => !room.full);
    if (open) return open;
    const taken = new Set(copies.map((room) => room.name));
    let n = 1;
    while (taken.has(`${kindName}/${n}`)) n++;
    const room = new Room(kindName, n, kind, this.working);
    this.byKind.set(
      kindName,
      [...copies, room].toSorted((a, b) => a.name.localeCompare(b.name, "en", { numeric: true })),
    );
    return room;
  }

  tidy(room: Hall): void {
    if (room.size > 0 || !(room instanceof Room)) return;
    this.working.delete(room);
    const left = (this.byKind.get(room.kindName) ?? []).filter((r) => r !== room);
    if (left.length > 0) this.byKind.set(room.kindName, left);
    else this.byKind.delete(room.kindName);
  }

  *all(): Iterable<Room> {
    for (const copies of this.byKind.values()) yield* copies;
  }

  *halls(): Iterable<Hall> {
    yield* this.all();
  }

  busy(): readonly Hall[] {
    return [...this.working];
  }
}
