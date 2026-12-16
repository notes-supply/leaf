import { type AboutChange, readAboutChange } from "./about.ts";
import { type GameId, gameId } from "./games.ts";
import { parsePlayerId, type PlayerId } from "./player.ts";
import type { StreetRequest } from "./street.ts";
import { HELD, type Held, type Line } from "./talk.ts";

export const LIVE_PATH = "/v1/game/live";
// Version 2 was told all of who is about at every change; version 3 is told what changed (`aboutChanged`);
// version 4 talks (`say`, `said`, `held`, `welcome.lines`); version 5 has items (`use`, `used`, `wore`, `data`,
// `LiveMember.wears`).
export const LIVE_VERSION = 5;
/** The first version that talks: Leaf tells talk only to pages of it or later. */
export const TALK_FROM = 4;
/** The first version with items: Leaf tells what is worn and used, and when data changes, only to pages of it or later. */
export const ITEMS_FROM = 5;
// The oldest version Leaf still speaks, for pages loaded before it spoke the newest: a page of version 2 cannot be told to load again, and is served as it was until it does.
export const LIVE_OLDEST = 2;

export const livePath = (room: string): string => `${LIVE_PATH}?v=${LIVE_VERSION}&room=${encodeURIComponent(room)}`;

export const SERVER_HZ = 30;
export const CLIENT_HZ = 20;
export const INTERP_MS = 100;

export const Op = { Move: 1, Snapshot: 2 } as const;

export const Flag = {
  Moving: 1,
  InCountry: 128,
} as const;

export interface Motion {
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: number;
  pose: number;
  flags: number;
  jump: number;
}

export interface Entry extends Motion {
  id: number;
  seq: number;
}

export interface Snapshot {
  tick: number;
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

// Made from the memory up, rather than viewing the bytes' `buffer`, which JavaScriptCore must make anew for a typed array that has not been asked for it yet.
function frameOf(length: number): { bytes: Uint8Array<ArrayBuffer>; view: DataView } {
  const memory = new ArrayBuffer(length);
  return { bytes: new Uint8Array(memory), view: new DataView(memory) };
}

export function encodeMove(seq: number, m: Motion): Uint8Array<ArrayBuffer> {
  const { bytes, view } = frameOf(MOVE_BYTES);
  view.setUint8(0, Op.Move);
  view.setUint16(1, u16(seq), true);
  writeMotion(view, 3, m);
  return bytes;
}

const MOVE_READ = frameOf(MOVE_BYTES);

export function decodeMove(bytes: Uint8Array): { seq: number; motion: Motion } | null {
  if (bytes.byteLength !== MOVE_BYTES || bytes[0] !== Op.Move) return null;
  MOVE_READ.bytes.set(bytes);
  const { view } = MOVE_READ;
  const motion = readMotion(view, 3);
  return motion === null ? null : { seq: view.getUint16(1, true), motion };
}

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

// prettier-ignore
export const THINGS = [
  "trunk", "treasury", "counter", "chest", "barrel", "works", "belt", "pile", "gate", "signpost", "board",
  "pole", "stall", "post", "table", "seat", "tree", "fire", "grove", "mushroom", "flower", "bush", "fern",
  "rock",
  "reeds", "water", "sky", "lights", "crab", "roll",
] as const;
export type Thing = (typeof THINGS)[number];

export const ACTS: Readonly<Record<string, readonly string[] | RegExp>> = {
  emote: ["wave", "cheer", "bow", "laugh", "heart", "sit", "dance", "crab"],
  touch: new RegExp(`^(?:${THINGS.join("|")})(?::-?\\d{1,3}(?:,-?\\d{1,3})?)?$`),
};

export function isAct(kind: string, arg: string): boolean {
  const args = Object.hasOwn(ACTS, kind) ? ACTS[kind] : undefined;
  return args instanceof RegExp ? args.test(arg) : (args?.includes(arg) ?? false);
}

export type ToServer =
  | StreetRequest
  | { t: "join"; room: string }
  | { t: "leave" }
  | { t: "act"; kind: string; arg: string }
  | { t: "ping"; c: number }
  | { t: "about" }
  | { t: "watch"; room: string | null }
  // `c` is the page's own number for the line, which `said` or `held` gives back to the sender.
  | { t: "say"; c: number; text: string }
  // A use of an item held, with a question when the item asks; `used` or `held` gives `c` back to the sender.
  | { t: "use"; c: number; item: string; text?: string };

export interface LiveMember {
  id: number;
  player: string;
  name: string;
  rank: string | null;
  guest: boolean;
  // The items they wear, one a slot, to a page of `ITEMS_FROM` or later; left out when none.
  wears?: string[];
}

export const CLOSE = {
  done: 1000,
  policy: 1008,
  tooBig: 1009,
  restart: 1012,
  replaced: 4001,
  signedOut: 4003,
} as const;

export const reconnects = (code: number): boolean => code !== CLOSE.replaced && code !== CLOSE.signedOut;

export type ToClient =
  | { t: "street"; state: unknown }
  | {
      t: "welcome";
      v: number;
      you: number;
      room: string;
      hz: number;
      time: number;
      roster: LiveMember[];
      // The room's last lines, oldest first, to a page that talks; left out when there are none.
      lines?: Line[];
    }
  | { t: "joined"; member: LiveMember }
  | { t: "left"; id: number }
  | { t: "act"; id: number; kind: string; arg: string }
  | { t: "pong"; c: number; s: number }
  | { t: "about"; who?: unknown; v?: number }
  | ({ t: "aboutChanged"; v: number } & AboutChange)
  | { t: "error"; code: "unknown_room" | "not_in_room" | "bad_act" }
  | { t: "did"; rev: number; did: unknown[]; after: unknown; ids?: string[]; room?: string }
  | { t: "changed"; rev: number; room?: string }
  // A line said in the room, to everyone in it; `c` only on the sender's own copy.
  | { t: "said"; line: Line; c?: number }
  // The sender's line, shown to nobody else; `until` when they are muted until then.
  | { t: "held"; c: number; why: Held; until?: number }
  // An item used in the room, to everyone in it: the question asked when it was shown, and what it drew as text;
  // `c` only on the user's own copy.
  | { t: "used"; id: number; item: string; text?: string; drew?: string; at: number; c?: number }
  // What a member of the room wears now.
  | { t: "wore"; id: number; wears: string[] }
  // Staff changed runtime data (`items`, `talk`): pages read it again.
  | { t: "data"; name: string; rev: number }
  | Nudge;

export type Nudge = { t: "sitting"; id: string; rev: number } | { t: "sittings" };

export const isNudge = (m: ToClient): m is Nudge => m.t === "sitting" || m.t === "sittings";

export interface RoomKind {
  width: number;
  height: number;
  capacity: number;
  speed: number;
  still?: boolean;
  ownerMovesOnly?: boolean;
  listens?: boolean;
}

export const SITTINGS_ROOM = "sittings";

export const ROOMS: Readonly<Record<string, RoomKind>> = {
  town: { width: 512, height: 480, capacity: 32, speed: 160 },
  [SITTINGS_ROOM]: { width: 0, height: 0, capacity: 1000, speed: 0, still: true, listens: true },
};

export const visitRoom = (game: GameId, player: PlayerId): string => `visit:${game}:${player}`;
const VISIT: RoomKind = { width: 0, height: 0, capacity: 1000, speed: 0, still: true };
const WORKS_VISIT: RoomKind = { width: 4096, height: 4096, capacity: 1000, speed: 160, ownerMovesOnly: true };
const VISIT_ROOM = /^visit:([a-z]{1,16}):(.{36})$/;

export const visitOwnerOf = (name: string): PlayerId | undefined => {
  const visit = VISIT_ROOM.exec(name);
  if (visit === null) return undefined;
  const [, game = "", player = ""] = visit;
  return gameId(game) !== undefined ? parsePlayerId(player) : undefined;
};

export const yardRoom = (game: GameId, player: PlayerId, site: number | null): string =>
  `yard:${game}:${player}:${site ?? "home"}`;
const YARD_ROOM = /^yard:([a-z]{1,16}):(.{36}):(home|0|[1-9]\d{0,9})$/;

export const yardRoomOf = (name: string): { readonly player: PlayerId; readonly site: number | null } | undefined => {
  const yard = YARD_ROOM.exec(name);
  if (yard === null) return undefined;
  const [, game = "", id = "", site = ""] = yard;
  const player = gameId(game) !== undefined ? parsePlayerId(id) : undefined;
  return player === undefined ? undefined : { player, site: site === "home" ? null : Number(site) };
};

export const campRoom = (player: PlayerId): string => `camp:${player}`;
// A camp as it grew: sixty-four squares by sixty of eight pixels, and the trail a walker comes in by past its east edge.
const CAMP: RoomKind = { width: 528, height: 480, capacity: 32, speed: 160 };
const CAMP_ROOM = /^camp:(.{36})$/;

export const campOwnerOf = (name: string): PlayerId | undefined => parsePlayerId(CAMP_ROOM.exec(name)?.[1] ?? "");

export const listensIn = (name: string): boolean => roomKind(name)?.listens === true;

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

const record = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const str = (v: unknown): v is string => typeof v === "string";

const strs = (v: unknown): v is string[] => Array.isArray(v) && v.every(str);

function readMember(v: unknown): LiveMember | null {
  if (!record(v) || !num(v.id) || !str(v.player) || !str(v.name) || typeof v.guest !== "boolean") return null;
  if (v.rank !== null && !str(v.rank)) return null;
  if (v.wears !== undefined && !strs(v.wears)) return null;
  const member = { id: v.id, player: v.player, name: v.name, rank: v.rank, guest: v.guest };
  return v.wears === undefined ? member : { ...member, wears: v.wears };
}

const ERRORS = ["unknown_room", "not_in_room", "bad_act"] as const;

function readLine(v: unknown): Line | null {
  if (!record(v) || !num(v.n) || !str(v.player) || !str(v.name) || !str(v.text) || !num(v.at)) return null;
  return { n: v.n, player: v.player, name: v.name, text: v.text, at: v.at };
}

function readLines(v: unknown): Line[] | null {
  if (!Array.isArray(v)) return null;
  const lines = v.map(readLine);
  return lines.some((l) => l === null) ? null : lines.filter((l) => l !== null);
}

function readWelcome(v: Record<string, unknown>): ToClient | null {
  if (!num(v.v) || !num(v.you) || !str(v.room) || !num(v.hz) || !num(v.time) || !Array.isArray(v.roster)) return null;
  const roster = v.roster.map(readMember);
  if (roster.some((m) => m === null)) return null;
  const lines = v.lines === undefined ? undefined : readLines(v.lines);
  if (lines === null) return null;
  const { v: version, you, room, hz, time } = v;
  const welcome = { t: "welcome", v: version, you, room, hz, time, roster: roster.filter((m) => m !== null) } as const;
  return lines === undefined ? welcome : { ...welcome, lines };
}

function readSaid(v: Record<string, unknown>): ToClient | null {
  const line = readLine(v.line);
  if (line === null) return null;
  return num(v.c) ? { t: "said", line, c: v.c } : { t: "said", line };
}

function readHeld(v: Record<string, unknown>): ToClient | null {
  const why = HELD.find((h) => h === v.why);
  if (!num(v.c) || why === undefined) return null;
  return num(v.until) ? { t: "held", c: v.c, why, until: v.until } : { t: "held", c: v.c, why };
}

function readUsed(v: Record<string, unknown>): ToClient | null {
  if (!num(v.id) || !str(v.item) || !num(v.at)) return null;
  if ((v.text !== undefined && !str(v.text)) || (v.drew !== undefined && !str(v.drew))) return null;
  if (v.c !== undefined && !num(v.c)) return null;
  return {
    t: "used",
    id: v.id,
    item: v.item,
    ...(str(v.text) ? { text: v.text } : {}),
    ...(str(v.drew) ? { drew: v.drew } : {}),
    at: v.at,
    ...(num(v.c) ? { c: v.c } : {}),
  };
}

function readAbout(v: Record<string, unknown>): ToClient {
  if (!record(v.who)) return { t: "about" };
  return num(v.v) ? { t: "about", who: v.who, v: v.v } : { t: "about", who: v.who };
}

function readAboutChanged(v: Record<string, unknown>): ToClient | null {
  const change = readAboutChange(v);
  return change !== null && num(v.v) ? { t: "aboutChanged", v: v.v, ...change } : null;
}

const roomOf = (v: Record<string, unknown>): { room?: string } => (typeof v.room === "string" ? { room: v.room } : {});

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
    case "street":
      return { t: "street", state: v.state };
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
    case "said":
      return readSaid(v);
    case "held":
      return readHeld(v);
    case "used":
      return readUsed(v);
    case "wore":
      return num(v.id) && strs(v.wears) ? { t: "wore", id: v.id, wears: v.wears } : null;
    case "data":
      return str(v.name) && num(v.rev) ? { t: "data", name: v.name, rev: v.rev } : null;
    default:
      return readNudge(v);
  }
}

function readNudge(v: Record<string, unknown>): Nudge | null {
  if (v.t === "sittings") return { t: "sittings" };
  return v.t === "sitting" && str(v.id) && num(v.rev) ? { t: "sitting", id: v.id, rev: v.rev } : null;
}
