/**
 * Live: players in the same place see each other move as it happens. This is the wire between the
 * game and Leaf, shared by both so that they cannot disagree about it.
 *
 * One WebSocket into a room (`livePath`); opening it is entering the room, and Leaf's welcome is the
 * first thing it says. Two kinds of frame travel on it:
 *
 * - **Binary, the hot path.** A player's motion (`encodeMove`, 23 bytes) from the game, and the
 *   room's changes since the last tick (`encodeSnapshot`, 15 bytes and 24 a player) from Leaf. They
 *   are fixed-size, little-endian, and the first byte says which (`Op`).
 * - **Text, the cold path.** Everything else is a small JSON object with a `t`: joining and leaving a
 *   room, who is in it, clock pings, and actions (`ToServer`, `ToClient`).
 *
 * In a room of the town, who is about elsewhere in the game comes too: Leaf's whole lists as the
 * page comes in (`about`, numbered), and then what changed in them (`aboutChanged`, each numbered one
 * more), which the page makes into the next lists itself (`about.ts`).
 *
 * A visit's room (`visitRoom`) carries what Leaf does to the visited state (`did`); a Works yard's
 * visit room also carries the live motion of players walking in the yard, while other visit rooms
 * stay still. A camp's room (`campRoom`) moves as the town's does, and hears when the owner changes
 * the camp (`changed`).
 *
 * Some of what Leaf says is the player's own, not their room's (`Nudge`): that a raid sitting they
 * are at moved on, told to every connection they have, in whatever room it is, or none.
 *
 * A connection opened into a room of a listening kind (`RoomKind.listens`: the open tables',
 * `SITTINGS_ROOM`) is a listener: it hears what Leaf says there and what it tells the player, and is
 * nowhere the player can be seen. A player has at most one presence connection (in the town, a camp,
 * a visit) and one listener, each beside the other: a new one of either kind replaces only the old
 * one of its kind. A listener sends nothing but pings, and cannot join another room; a presence
 * connection cannot join a listening one.
 *
 * Why Leaf closes a connection is said by its close code alone (`CLOSE`).
 *
 * Motion is state, never an event: each frame says all of where a player is, and only the newest
 * counts. Even a jump is state, a counter that goes up by one each time (`jump`), so no later frame
 * can lose it. Positions are in a room's own units (the town's are its art pixels) and kept inside
 * its bounds. `facing`, `pose` and the high bits of `flags` are the game's to define: Leaf passes
 * them on.
 */

import { type AboutChange, readAboutChange } from "./about.ts";
import { type GameId, gameId } from "./games.ts";
import { parsePlayerId, type PlayerId } from "./player.ts";

export const LIVE_PATH = "/v1/game/live";
/**
 * The wire's version. Version 1 had no jump count, and no client ever spoke it. Version 2 was told
 * all of who is about at every change; version 3 is told what changed (`aboutChanged`).
 */
export const LIVE_VERSION = 3;
/**
 * The oldest version Leaf still speaks, for pages loaded before it spoke the newest: a page of
 * version 2 cannot be told to load again, and is served as it was until it does.
 */
export const LIVE_OLDEST = 2;

/** Where a game opens its live connection into a room of a kind (`ROOMS`). */
export const livePath = (room: string): string => `${LIVE_PATH}?v=${LIVE_VERSION}&room=${encodeURIComponent(room)}`;

/** How often Leaf sends a room's changes, a second. */
export const SERVER_HZ = 30;
/** How often, at most, the game sends its player's motion, a second. */
export const CLIENT_HZ = 20;
/**
 * How far behind the newest snapshots, as they reach it, the game draws other players, in
 * milliseconds: past the gap between two of a walker's snapshots (50 ms for the game's next send, 33
 * for Leaf's tick), so that there are always two to go between.
 */
export const INTERP_MS = 100;

/** What a binary frame is, by its first byte. */
export const Op = { Move: 1, Snapshot: 2 } as const;

/** What `flags` mean to Leaf; bits 1 to 7 are the game's. */
export const Flag = {
  /** The player is moving. */
  Moving: 1,
} as const;

/** Where a player is and how they are moving, in the room's units. */
export interface Motion {
  x: number;
  y: number;
  /** Units a second, for drawing them a little ahead when a snapshot is late. */
  vx: number;
  vy: number;
  facing: number;
  pose: number;
  flags: number;
  /**
   * How many times the player has jumped (came through a door, was set down), wrapping at 256: the
   * game counts its own player's; Leaf counts each player's for everybody else, from the game's
   * count and their connections. When it changes they are drawn where they are at once, not on the way.
   */
  jump: number;
}

/** A player's motion in a snapshot: their number in the room, and the last of their moves it is. */
export interface Entry extends Motion {
  id: number;
  seq: number;
}

export interface Snapshot {
  /** Leaf's tick, counting up. */
  tick: number;
  /** Leaf's clock when it was sent, in milliseconds since 1970. */
  time: number;
  entries: Entry[];
}

export const MOVE_BYTES = 23;
export const SNAPSHOT_HEAD_BYTES = 15;
export const ENTRY_BYTES = 24;

const u8 = (n: number): number => n & 0xff;
const u16 = (n: number): number => n & 0xffff;

function writeMotion(view: DataView, at: number, m: Motion): void {
  view.setFloat32(at, m.x, true);
  view.setFloat32(at + 4, m.y, true);
  view.setFloat32(at + 8, m.vx, true);
  view.setFloat32(at + 12, m.vy, true);
  view.setUint8(at + 16, u8(m.facing));
  view.setUint8(at + 17, u8(m.pose));
  view.setUint8(at + 18, u8(m.flags));
  view.setUint8(at + 19, u8(m.jump));
}

function readMotion(view: DataView, at: number): Motion | null {
  const x = view.getFloat32(at, true);
  const y = view.getFloat32(at + 4, true);
  const vx = view.getFloat32(at + 8, true);
  const vy = view.getFloat32(at + 12, true);
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(vx) || !Number.isFinite(vy)) return null;
  return {
    x,
    y,
    vx,
    vy,
    facing: view.getUint8(at + 16),
    pose: view.getUint8(at + 17),
    flags: view.getUint8(at + 18),
    jump: view.getUint8(at + 19),
  };
}

const viewOf = (bytes: Uint8Array): DataView => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

/**
 * A frame of `length` bytes to write, and a view to write it by, over the same new memory. Made
 * from the memory up, rather than viewing the bytes' `buffer`, which JavaScriptCore must make
 * anew for a typed array that has not been asked for it yet.
 */
function frameOf(length: number): { bytes: Uint8Array<ArrayBuffer>; view: DataView } {
  const memory = new ArrayBuffer(length);
  return { bytes: new Uint8Array(memory), view: new DataView(memory) };
}

/** The game's move: its number for it (counting up, wrapping at 65536) and its player's motion. */
export function encodeMove(seq: number, m: Motion): Uint8Array<ArrayBuffer> {
  const { bytes, view } = frameOf(MOVE_BYTES);
  view.setUint8(0, Op.Move);
  view.setUint16(1, u16(seq), true);
  writeMotion(view, 3, m);
  return bytes;
}

/**
 * Where a move is read from: Leaf takes thousands a second, each a frame fresh off its socket, and
 * copying one here costs less than asking the frame for its `buffer` (see `frameOf`). It holds a
 * move only within one call of `decodeMove`, which reads it whole before returning.
 */
const MOVE_READ = frameOf(MOVE_BYTES);

/** A move, or null for anything that is not exactly one (another length, another op, a number that is not finite). */
export function decodeMove(bytes: Uint8Array): { seq: number; motion: Motion } | null {
  if (bytes.byteLength !== MOVE_BYTES || bytes[0] !== Op.Move) return null;
  MOVE_READ.bytes.set(bytes);
  const { view } = MOVE_READ;
  const motion = readMotion(view, 3);
  return motion === null ? null : { seq: view.getUint16(1, true), motion };
}

/** A room's changes since the last tick, made once and sent to everyone in it. */
export function encodeSnapshot(tick: number, time: number, entries: readonly Entry[]): Uint8Array<ArrayBuffer> {
  const { bytes, view } = frameOf(SNAPSHOT_HEAD_BYTES + entries.length * ENTRY_BYTES);
  view.setUint8(0, Op.Snapshot);
  view.setUint32(1, tick >>> 0, true);
  view.setFloat64(5, time, true);
  view.setUint16(13, entries.length, true);
  let at = SNAPSHOT_HEAD_BYTES;
  for (const e of entries) {
    view.setUint16(at, u16(e.id), true);
    view.setUint16(at + 2, u16(e.seq), true);
    writeMotion(view, at + 4, e);
    at += ENTRY_BYTES;
  }
  return bytes;
}

/** A snapshot, or null for anything that is not exactly one. */
export function decodeSnapshot(bytes: Uint8Array): Snapshot | null {
  if (bytes.byteLength < SNAPSHOT_HEAD_BYTES || bytes[0] !== Op.Snapshot) return null;
  const view = viewOf(bytes);
  const count = view.getUint16(13, true);
  if (bytes.byteLength !== SNAPSHOT_HEAD_BYTES + count * ENTRY_BYTES) return null;
  const time = view.getFloat64(5, true);
  if (!Number.isFinite(time)) return null;
  const entries: Entry[] = [];
  for (let i = 0, at = SNAPSHOT_HEAD_BYTES; i < count; i++, at += ENTRY_BYTES) {
    const motion = readMotion(view, at + 4);
    if (motion === null) return null;
    entries.push({ id: view.getUint16(at, true), seq: view.getUint16(at + 2, true), ...motion });
  }
  return { tick: view.getUint32(1, true), time, entries };
}

// ---------- the cold path ----------

/**
 * What in town answers a touch: each kind of thing standing there, the water, the sky, a string of
 * lights, a crab, and the roll call.
 */
// One line each would be thirty.
// prettier-ignore
export const THINGS = [
  "trunk", "treasury", "counter", "chest", "barrel", "works", "belt", "pile", "gate", "signpost", "board",
  "pole", "stall", "post", "table", "seat", "tree", "fire", "grove", "mushroom", "flower", "bush", "fern",
  "rock",
  "reeds", "water", "sky", "lights", "crab", "roll",
] as const;
export type Thing = (typeof THINGS)[number];

/**
 * The actions there are: each kind, and the arguments it takes, or the shape they have. Only these
 * are passed on, so that nothing a player types, not even a word spelt out in a token, reaches
 * anybody else. A place that wants a new action adds it here.
 */
export const ACTS: Readonly<Record<string, readonly string[] | RegExp>> = {
  emote: ["wave", "cheer", "bow", "laugh", "heart", "sit", "dance", "crab"],
  /**
   * A touch on a thing in town, which answers on everybody's page: one of `THINGS`, and the point
   * on it (`post:96,150`), its number (`crab:3`), or neither (`roll`).
   */
  touch: new RegExp(`^(?:${THINGS.join("|")})(?::-?\\d{1,3}(?:,-?\\d{1,3})?)?$`),
};

/** Whether an action is one there is (`ACTS`). */
export function isAct(kind: string, arg: string): boolean {
  const args = Object.hasOwn(ACTS, kind) ? ACTS[kind] : undefined;
  return args instanceof RegExp ? args.test(arg) : (args?.includes(arg) ?? false);
}

/** What the game sends as text. */
export type ToServer =
  /**
   * Moves the player into a room of this kind (`ROOMS`) on a connection already open, leaving any
   * other; in one of that kind already, they are greeted there again.
   */
  | { t: "join"; room: string }
  | { t: "leave" }
  /** Something the player did that others in the room see once, one of `ACTS`: an emote, a wave. */
  | { t: "act"; kind: string; arg: string }
  /** The game's clock, for Leaf to send back with its own (`pong`). */
  | { t: "ping"; c: number }
  /** The page has missed a change to who is about: Leaf sends all of it again (`about`, numbered). */
  | { t: "about" }
  /**
   * In the country's room: also be told what a visit's room (`visitRoom`) is told, each batch done to
   * that state and that it changed, without being in it, counted in it or seen by it; null stops.
   * One at a time: another room changes it. Leaf answers `watching` (core's `country.ts`).
   */
  | { t: "watch"; room: string | null };

/** Somebody in a room. `id` is their number in it, the one their motion carries. */
export interface LiveMember {
  id: number;
  /** Their block-game account's id. */
  player: string;
  name: string;
  /** Their rank in the guild as the guild writes it; null for a guest or anybody without one. */
  rank: string | null;
  guest: boolean;
}

/** Why a connection closed, as its close code says; the game acts on the code alone. */
export const CLOSE = {
  /** The game closed it. */
  done: 1000,
  /** The game sent too much Leaf could not read, or too much too fast. */
  policy: 1008,
  /** A frame over 4 KiB. */
  tooBig: 1009,
  /** Leaf is restarting, as in a deploy, or turned the game away for a moment: reconnect soon. */
  restart: 1012,
  /** The player opened the game live somewhere else: do not reconnect from here. */
  replaced: 4001,
  /** The player's session ended (signed out, revoked): do not reconnect until they sign in again. */
  signedOut: 4003,
} as const;

/** Whether the game should try again after a connection closed with this code. */
export const reconnects = (code: number): boolean => code !== CLOSE.replaced && code !== CLOSE.signedOut;

/** What Leaf sends as text. */
export type ToClient =
  | {
      t: "welcome";
      v: number;
      /** The player's own number in the room. */
      you: number;
      /** The room, with its copy: `town/1`. */
      room: string;
      hz: number;
      /** Leaf's clock, in milliseconds since 1970. */
      time: number;
      /** Everybody in the room, the player too. A snapshot of everyone's motion follows. */
      roster: LiveMember[];
    }
  | { t: "joined"; member: LiveMember }
  | { t: "left"; id: number }
  | { t: "act"; id: number; kind: string; arg: string }
  | { t: "pong"; c: number; s: number }
  /**
   * Leaf's lists of who is about (`who`, as `GET /v1/game/presence` answers it), numbered (`v`). To
   * a page of version 3, as it comes into a room of the game's places, and again when it asks: each
   * change after is numbered one more (`aboutChanged`). To a page of version 2, at every change to
   * who is where (somebody came into the game, went, or is somewhere else in it), the same frame,
   * whose number it does not read. From a Leaf that sends no list, the page asks for it. A page from
   * before it was told ignores it, as it ignores anything it does not know.
   */
  | { t: "about"; who?: unknown; v?: number }
  /**
   * Who is about has changed, as the lists numbered `v - 1` became those numbered `v` (`about.ts`):
   * told to every page of version 3 in a room of the game's places. A page without lists `v - 1`
   * asks for all of them (`about`).
   */
  | ({ t: "aboutChanged"; v: number } & AboutChange)
  | { t: "error"; code: "unknown_room" | "not_in_room" | "bad_act" }
  /**
   * In a visit's room: a batch of commands Leaf has just done to the state visited, as it kept them.
   * `rev` is the state's stored revision after the batch, `did` each command done, in order, as the
   * game writes it (`Game.echo`), `after` the game's answer to the batch (`Game.answer`), and `ids`
   * each of those commands' ids as the page that sent them gave them, so that the owner's own page
   * knows its own; `room` the room it was told for (a visit's or a yard's), so that a page that
   * watches one room and then another gives each batch to the room it names.
   */
  | { t: "did"; rev: number; did: unknown[]; after: unknown; ids?: string[]; room?: string }
  /**
   * In a camp's room: Leaf has kept a batch of the owner's that changed what a visitor is shown of
   * the camp, and `rev` is the state's stored revision after it. A visitor's page reads the camp again.
   */
  | { t: "changed"; rev: number; room?: string }
  | Nudge;

/**
 * Leaf's word that something a page reads of it over HTTP has changed, never what: the page reads it
 * then, and is shown only what its reading shows it.
 *
 * - `sitting`: a raid sitting the player is at has moved on, and is stored at `rev` now
 *   (`GET /v1/game/sittings/{id}?rev=`). It is the player's own: told on their connection whatever
 *   room it is in, or none, to every member at the sitting before or after the change.
 * - `sittings`: the list of open tables has changed (`GET /v1/game/sittings`), told to everybody in
 *   the room of the open tables (`SITTINGS_ROOM`).
 */
export type Nudge = { t: "sitting"; id: string; rev: number } | { t: "sittings" };

/** Whether something Leaf said is a nudge (`Nudge`), the player's own, rather than their room's. */
export const isNudge = (m: ToClient): m is Nudge => m.t === "sitting" || m.t === "sittings";

/**
 * What a kind of room is: how far it reaches, how many fit in one copy of it before another is
 * opened, and its pace: the fastest anybody gets about in it, in its units a second. Leaf shows a
 * move further than that pace allows as a jump. In a `still` room nobody's motion or actions reach
 * anybody: it is for hearing what Leaf says there.
 */
export interface RoomKind {
  width: number;
  height: number;
  capacity: number;
  speed: number;
  still?: boolean;
  /** Only the room's owner (`visitOwnerOf`) may broadcast motion; visitor motion and acts are ignored. */
  ownerMovesOnly?: boolean;
  /** A connection opened into it is a listener, beside the player's presence, and in no room of the game's. */
  listens?: boolean;
}

/**
 * The room of everybody looking at the raid's open tables (the Versus card), whose connections are
 * listeners (`RoomKind.listens`): told when the list of them changes (`sittings`, a `Nudge`).
 */
export const SITTINGS_ROOM = "sittings";

/** The rooms there are. Each place that wants its players live adds itself here. */
export const ROOMS: Readonly<Record<string, RoomKind>> = {
  // The town's walk is 64 a second.
  town: { width: 512, height: 352, capacity: 32, speed: 160 },
  [SITTINGS_ROOM]: { width: 0, height: 0, capacity: 1000, speed: 0, still: true, listens: true },
};

/**
 * A visit's room: everybody visiting one player's state in a game (`visit:works:<uuid>`), in one
 * copy. Leaf tells them each batch of commands it does to that state as it does it (`did`).
 */
export const visitRoom = (game: GameId, player: PlayerId): string => `visit:${game}:${player}`;
const VISIT: RoomKind = { width: 0, height: 0, capacity: 1000, speed: 0, still: true };
// A Works yard spans up to 1792 x 1344 art pixels today (with room to grow) and runs at 128 px/s.
const WORKS_VISIT: RoomKind = { width: 4096, height: 4096, capacity: 1000, speed: 160, ownerMovesOnly: true };
const VISIT_ROOM = /^visit:([a-z]{1,16}):(.{36})$/;

/** Whose state a visit room belongs to (`visitRoom`), or undefined for any other room. */
export const visitOwnerOf = (name: string): PlayerId | undefined => {
  const visit = VISIT_ROOM.exec(name);
  if (visit === null) return undefined;
  const [, game = "", player = ""] = visit;
  return gameId(game) !== undefined ? parsePlayerId(player) : undefined;
};

/**
 * One yard's room (`yard:works:<uuid>:home`, or `:<site>` for an outpost): the watches of that one of a
 * player's yards (`docs/COUNTRY.md` 8 and 11), who are told the commands of each batch that name it,
 * and nothing done to the player's other yards. Nobody stands in it: it is heard, as a watch is. The
 * visit's room (`visitRoom`) is told every command, for a visitor's copy of the whole state.
 */
export const yardRoom = (game: GameId, player: PlayerId, site: number | null): string =>
  `yard:${game}:${player}:${site ?? "home"}`;
const YARD_ROOM = /^yard:([a-z]{1,16}):(.{36}):(home|0|[1-9]\d{0,9})$/;

/** Whose yard a yard's room is, and which (`yardRoom`: null for the home, else an outpost's site); undefined for any other room. */
export const yardRoomOf = (name: string): { readonly player: PlayerId; readonly site: number | null } | undefined => {
  const yard = YARD_ROOM.exec(name);
  if (yard === null) return undefined;
  const [, game = "", id = "", site = ""] = yard;
  const player = gameId(game) !== undefined ? parsePlayerId(id) : undefined;
  return player === undefined ? undefined : { player, site: site === "home" ? null : Number(site) };
};

/**
 * A camp's room: everybody at one player's camp, its owner too, walking about it as the town's room
 * has them (`camp:<uuid>`), one copy to a camp. Leaf tells them when the owner's camp changes (`changed`).
 */
export const campRoom = (player: PlayerId): string => `camp:${player}`;
// The camp's 416 by 320 art pixels, and out past the trail's posts to where whoever comes in appears;
// the town's pace.
const CAMP: RoomKind = { width: 432, height: 320, capacity: 32, speed: 160 };
const CAMP_ROOM = /^camp:(.{36})$/;

/** Whose camp a room's name says it is (`campRoom`), or undefined for any other room's. */
export const campOwnerOf = (name: string): PlayerId | undefined => parsePlayerId(CAMP_ROOM.exec(name)?.[1] ?? "");

/** Whether a connection into the room a name asks for is a listener (`RoomKind.listens`). */
export const listensIn = (name: string): boolean => roomKind(name)?.listens === true;

/** The kind of room a name asks for, if there is one: one of `ROOMS`, a camp's room, or a visit's room. */
export function roomKind(name: string): RoomKind | undefined {
  if (Object.hasOwn(ROOMS, name)) return ROOMS[name];
  const [, owner] = CAMP_ROOM.exec(name) ?? [];
  if (owner !== undefined) return parsePlayerId(owner) === owner ? CAMP : undefined;
  const visit = VISIT_ROOM.exec(name);
  if (visit === null) return undefined;
  const [, game = "", player = ""] = visit;
  if (gameId(game) === undefined || parsePlayerId(player) !== player) return undefined;
  return game === "works" ? WORKS_VISIT : VISIT;
}

// ---------- reading text frames ----------

const record = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const str = (v: unknown): v is string => typeof v === "string";

function readMember(v: unknown): LiveMember | null {
  if (!record(v) || !num(v.id) || !str(v.player) || !str(v.name) || typeof v.guest !== "boolean") return null;
  if (v.rank !== null && !str(v.rank)) return null;
  return { id: v.id, player: v.player, name: v.name, rank: v.rank, guest: v.guest };
}

const ERRORS = ["unknown_room", "not_in_room", "bad_act"] as const;

/** A welcome, or null for anything that is not one. */
function readWelcome(v: Record<string, unknown>): ToClient | null {
  if (!num(v.v) || !num(v.you) || !str(v.room) || !num(v.hz) || !num(v.time) || !Array.isArray(v.roster)) return null;
  const roster = v.roster.map(readMember);
  if (roster.some((m) => m === null)) return null;
  const { v: version, you, room, hz, time } = v;
  return { t: "welcome", v: version, you, room, hz, time, roster: roster.filter((m) => m !== null) };
}

/** Who is about, all of it: numbered (`v`), from a Leaf that speaks version 3; without the lists, from one that sent none. */
function readAbout(v: Record<string, unknown>): ToClient {
  if (!record(v.who)) return { t: "about" };
  return num(v.v) ? { t: "about", who: v.who, v: v.v } : { t: "about", who: v.who };
}

/** A change to who is about, numbered, or null for anything that is not one. */
function readAboutChanged(v: Record<string, unknown>): ToClient | null {
  const change = readAboutChange(v);
  return change !== null && num(v.v) ? { t: "aboutChanged", v: v.v, ...change } : null;
}

/** The room a batch or a change was told for, as Leaf names it (a watch hears another room's: `watch`). */
const roomOf = (v: Record<string, unknown>): { room?: string } => (typeof v.room === "string" ? { room: v.room } : {});

/** What Leaf sent as text, or null for anything that is not one of its messages. */
export function readToClient(text: string): ToClient | null {
  let v: unknown;
  try {
    v = JSON.parse(text);
  } catch {
    return null;
  }
  if (!record(v)) return null;
  switch (v.t) {
    case "welcome":
      return readWelcome(v);
    case "joined": {
      const member = readMember(v.member);
      return member ? { t: "joined", member } : null;
    }
    case "left":
      return num(v.id) ? { t: "left", id: v.id } : null;
    case "act":
      return num(v.id) && str(v.kind) && str(v.arg) ? { t: "act", id: v.id, kind: v.kind, arg: v.arg } : null;
    case "pong":
      return num(v.c) && num(v.s) ? { t: "pong", c: v.c, s: v.s } : null;
    case "about":
      return readAbout(v);
    case "aboutChanged":
      return readAboutChanged(v);
    case "error": {
      const code = ERRORS.find((c) => c === v.code);
      return code ? { t: "error", code } : null;
    }
    case "did": {
      if (!num(v.rev) || !Array.isArray(v.did) || !("after" in v)) return null;
      const ids = Array.isArray(v.ids) && v.ids.every(str) ? v.ids.filter(str) : undefined;
      return { t: "did", rev: v.rev, did: v.did, after: v.after, ...(ids ? { ids } : {}), ...roomOf(v) };
    }
    case "changed":
      return num(v.rev) ? { t: "changed", rev: v.rev, ...roomOf(v) } : null;
    default:
      return readNudge(v);
  }
}

/** A nudge (`Nudge`), or null for anything that is not one. */
function readNudge(v: Record<string, unknown>): Nudge | null {
  if (v.t === "sittings") return { t: "sittings" };
  return v.t === "sitting" && str(v.id) && num(v.rev) ? { t: "sitting", id: v.id, rev: v.rev } : null;
}
