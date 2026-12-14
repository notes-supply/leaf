import { beside, checkPlan, entryAt, freeFloor, landing, reshape, sharedWall, stairs, validSize } from "./floorplan.ts";
import { furnish, OLD_WINGS, suite } from "./house.ts";
import {
  type Building,
  type Damage,
  type Decor,
  type Door,
  type Finish,
  fitsMosaic,
  fitsWall,
  FITTINGS,
  footprint,
  item,
  LEARN,
  LIMITS,
  type Link,
  obstruction,
  occupant,
  type Opening,
  type Plot,
  type Room,
  ROOM_TIERS,
  SHELLS,
  type Tile,
  trimMosaic,
  type Wing,
} from "./rooms.ts";

export * from "./rooms.ts";
export * from "./floorplan.ts";
export * from "./house.ts";

export const ROSTER = { employees: 128 } as const;

export type RoomSource =
  | {
      readonly from: "copy" | "stored";
      readonly index: number;
    }
  | { readonly from: "old" };

export function sourceRoom(plan: Building, source?: RoomSource): Room | undefined {
  if (!source || source.from === "old") return;
  return source.from === "stored" ? plan.stored?.[source.index] : plan.rooms[source.index];
}

export interface Build {
  readonly action: "build";
  readonly room: number;
  readonly kind: Wing;
  readonly door: Door;
  readonly plot?: Plot;
  readonly entry?: Opening;
  readonly furnished?: boolean;
  readonly source?: RoomSource;
}
export interface Reshape {
  readonly action: "reshape";
  readonly room: number;
  readonly plot: Plot;
  readonly door: Door;
  readonly entry: Opening;
}
export type Change =
  | Build
  | { readonly action: "store"; readonly room: number }
  | Reshape
  | ({ readonly action: "finish"; readonly room: number; readonly name?: string } & Finish)
  | { readonly action: "connect"; readonly room: number; readonly to: number; readonly entry: Opening }
  | { readonly action: "wall"; readonly room: number; readonly to: number }
  | { readonly action: "discover"; readonly room: number }
  | { readonly action: "conceal"; readonly room: number }
  | { readonly action: "door"; readonly room: number; readonly shut: boolean }
  | { readonly action: "repair"; readonly room: number; readonly fault: Damage }
  | ({ readonly action: "place"; readonly room: number; readonly kind: Decor; readonly turned: boolean } & Tile)
  | ({
      readonly action: "move";
      readonly room: number;
      readonly to?: number;
      readonly index: number;
      readonly turned: boolean;
    } & Tile)
  | { readonly action: "remove" | "use"; readonly room: number; readonly index: number };

export function through(plan: Building, parent: number, door: Door): number {
  return plan.rooms.findIndex((r) => r.parent === parent && r.door === door);
}

export const CONFLICTS = {
  plan_tier: "You haven’t reached this room plan yet.",
  floor_tier: "Upstairs and downstairs open at tier " + ROOM_TIERS.floors + ".",
  shape_tier: "Free building opens at tier " + ROOM_TIERS.custom + ".",
  wall_space: "Give each wall fixture its own stretch of wall.",
  mosaic_edge: "Leave room for the mosaic or erase the edge first.",
  room_name: "Give the room a short name using letters, numbers or punctuation.",
  no_room: "There’s no room here.",
  shut: "Open the door first.",
  damaged: "Finish the repairs before copying this room.",
  no_door: "There’s no door here.",
  built: "That wing has already been built.",
  size: "Choose sides of 3 to 26 tiles, from the cellar to floor five.",
  extent: "Keep each floor within 96 × 96 tiles.",
  overlap: "There’s already a room here. Slide it along the wall.",
  exit: "Keep the front steps clear.",
  crossed: "Leave space between the openings.",
  room_limit: "This building has all 48 rooms.",
  stored_limit: "Place a stored room to make space.",
  attached: "Store the rooms beyond this one first and close any shortcuts.",
  link_limit: "This building has all 64 extra passages.",
  sealed: "Inspect the blocked passage first.",
  repaired: "That repair is finished.",
  missing: "Someone moved that piece.",
  full: "Put a piece away to make room.",
  outside: "Keep it on the floor.",
  occupied: "Something is already here.",
  blocked: "Leave a path to the doors and repairs.",
  fixed: "This piece has no moving parts.",
} as const;
export type Conflict = keyof typeof CONFLICTS;

/** A solid piece can sit on a rug. Two rugs or two solid pieces cannot overlap.
 * Use the same rule for a placement ghost and for the write inside the transaction. */
export function arrange(plan: Building, change: Change, tier = Number.POSITIVE_INFINITY): Building | Conflict {
  if (
    tier < ROOM_TIERS.custom &&
    (change.action === "reshape" || change.action === "connect" || change.action === "wall")
  )
    return "shape_tier";
  const at = change.room;
  const room = plan.rooms[at];
  if (!room) return "no_room";

  const update = (patch: Partial<Room>): Building => ({
    ...plan,
    rooms: plan.rooms.map((r, i) => (i === at ? { ...r, ...patch } : r)),
  });
  if (change.action === "door" || change.action === "discover" || change.action === "conceal") {
    if (room.parent < 0) return "no_door";
    if (landing(plan, room.parent) !== room.parent) return "shut";
    if (change.action === "discover") {
      if (room.seal === "hidden") return update({ seal: "boarded" });
      if (room.seal !== "boarded") return "repaired";
      const { seal: _, ...opened } = room;
      return { ...plan, rooms: plan.rooms.map((r, i) => (i === at ? { ...opened, shut: false } : r)) };
    }
    if (room.seal) return "sealed";
    if (change.action === "conceal") return update({ shut: true, seal: "hidden" });
    return update({ shut: change.shut });
  }
  if (landing(plan, at) !== at) return "shut";
  if (change.action === "store") {
    if (room.parent < 0) return "exit";
    if (plan.rooms.some((r) => r.parent === at) || plan.links?.some((l) => l.a === at || l.b === at)) return "attached";
    if ((plan.stored?.length ?? 0) >= LIMITS.stored) return "stored_limit";
    const renumber = (i: number) => (i > at ? i - 1 : i);
    const rooms: Room[] = [];
    for (const [i, r] of plan.rooms.entries()) {
      if (i !== at) rooms.push(r.parent > at ? { ...r, parent: renumber(r.parent) } : r);
    }
    const links = plan.links?.map(({ a, b, entry }) => ({ a: renumber(a), b: renumber(b), entry }));
    const stored = [...(plan.stored ?? []), { ...room, parent: -1 }];
    return { rooms, stored, ...(links ? { links } : {}) };
  }
  if (change.action === "finish") {
    const { floor, wall } = change;
    const tiles = change.mosaic ?? room.mosaic ?? [];
    const rail = change.mounts ?? room.mounts ?? [];
    if (!fitsMosaic(tiles, room.plot)) return "mosaic_edge";
    if (!fitsWall(rail, room.plot.w)) return "wall_space";
    const mosaic = trimMosaic(tiles);
    const name = (change.name ?? room.name ?? "").trim().replace(/ +/g, " ");
    if (name.length > LIMITS.name || !/^[\p{L}\p{M}\p{N} .'’!&()–-]*$/u.test(name)) return "room_name";
    const { name: _name, mosaic: _tiles, mounts: _rail, ...bare } = room;
    const finished = {
      ...bare,
      floor,
      wall,
      ...(name ? { name } : {}),
      ...(mosaic.length ? { mosaic } : {}),
      ...(rail.length ? { mounts: rail } : {}),
    };
    return { ...plan, rooms: plan.rooms.map((r, i) => (i === at ? finished : r)) };
  }
  if (change.action === "reshape") {
    if (at === 0 && (change.plot.x !== 0 || change.plot.y !== 0 || change.plot.level !== 0)) return "exit";
    const next = reshape(plan, change);
    return checkPlan(next) ?? next;
  }
  if (change.action === "connect" || change.action === "wall") {
    const other = plan.rooms[change.to];
    if (!other || other.parent === at || room.parent === change.to || !sharedWall(room.plot, other.plot))
      return "no_door";
    if (landing(plan, change.to) !== change.to) return "shut";
    const notBetween = (l: Link) => !((l.a === at && l.b === change.to) || (l.b === at && l.a === change.to));
    const links = (plan.links ?? []).filter(notBetween);
    if (change.action === "connect") {
      if (links.length >= LIMITS.links) return "link_limit";
      links.push({ a: at, b: change.to, entry: change.entry });
    } else if (links.length === (plan.links?.length ?? 0)) return "no_door";
    const next = { ...plan, links };
    return checkPlan(next) ?? next;
  }
  if (change.action === "build") {
    const origin = change.source;
    const source = sourceRoom(plan, origin);
    const old = origin?.from === "old" ? OLD_WINGS[change.kind] : undefined;
    if (origin && !source && !old) return "no_room";
    const unpack = origin?.from === "stored";
    const kind = source ? (source.kind === "hall" ? "empty" : source.kind) : change.kind;
    if (origin?.from === "copy" && tier < ROOM_TIERS.custom) return "shape_tier";
    if (tier < LEARN[kind]) return "plan_tier";
    if (tier < ROOM_TIERS.floors && stairs(change.door)) return "floor_tier";
    const pattern = SHELLS[kind];
    if (old && change.plot && (change.plot.w !== pattern.w || change.plot.h !== pattern.h)) return "size";
    if (tier < ROOM_TIERS.custom && change.plot && (change.plot.w !== pattern.w || change.plot.h !== pattern.h))
      return "shape_tier";
    if (plan.rooms.length >= LIMITS.rooms) return "room_limit";
    if (!change.plot && through(plan, at, change.door) >= 0) return "built";
    if (origin?.from === "copy" && source) {
      if (landing(plan, origin.index) !== origin.index) return "shut";
      if (source.damage.length) return "damaged";
    }
    const plot = change.plot ?? beside(room.plot, change.door, source?.plot ?? pattern);
    if (!validSize(plot)) return "size";
    const entry = change.entry ?? entryAt(room.plot, plot, change.door);
    const add = suite(kind, at, change.door, plot, entry);
    const placed = source
      ? {
          ...source,
          kind,
          parent: at,
          door: change.door,
          plot,
          entry,
          items: unpack || change.furnished !== false ? source.items : [],
        }
      : old
        ? { ...add, damage: old.damage, seal: old.seal, shut: true }
        : add;
    const rooms = [...plan.rooms, placed];
    const next = unpack
      ? { ...plan, rooms, stored: (plan.stored ?? []).filter((_, i) => i !== origin.index) }
      : { ...plan, rooms };
    const fault = checkPlan(next);
    if (fault) return fault;
    if (old || (change.furnished && !source)) rooms[plan.rooms.length] = furnish(next, plan.rooms.length);
    return next;
  }
  if (change.action === "repair") {
    if (!room.damage.includes(change.fault)) return "repaired";
    return update({ damage: room.damage.filter((d) => d !== change.fault) });
  }

  const items = [...room.items];
  const index = change.action === "place" ? items.length : change.index;
  const old = items[index];
  if (change.action !== "place" && !old) return "missing";
  if (change.action === "move" && old && change.to !== undefined && change.to !== at) {
    const added = arrange(plan, {
      action: "place",
      room: change.to,
      kind: old.kind,
      x: change.x,
      y: change.y,
      turned: change.turned,
    });
    if (typeof added === "string") return added;
    const target = added.rooms[change.to];
    if (!target) return "no_room";
    const moved = { ...old, x: change.x, y: change.y, turned: change.turned };
    items.splice(index, 1);
    const withPiece = { ...target, items: [...target.items.slice(0, -1), moved] };
    return {
      ...plan,
      rooms: plan.rooms.map((r, i) => (i === at ? { ...room, items } : i === change.to ? withPiece : r)),
    };
  }
  if (change.action === "remove") {
    items.splice(index, 1);
  } else if (change.action === "use" && old) {
    if (!FITTINGS[old.kind].use) return "fixed";
    items[index] = { ...old, on: !old.on };
  } else if (change.action === "place" || change.action === "move") {
    if (index >= LIMITS.items) return "full";
    const { x, y, turned } = change;
    const piece =
      change.action === "place" ? item(change.kind, x, y, false, turned) : old ? { ...old, x, y, turned } : null;
    if (!piece) return "missing";
    const { w, h } = footprint(piece);
    const shell = room.plot;
    if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0 || x + w > shell.w || y + h > shell.h)
      return "outside";
    const flat = !!FITTINGS[piece.kind].flat;
    for (let u = x; u < x + w; u++)
      for (let v = y; v < y + h; v++) {
        const tile = { x: u, y: v };
        const found = occupant(room, tile, flat);
        if ((found !== -1 && found !== index) || obstruction(room, tile)) return "occupied";
      }
    items[index] = piece;
    if (!flat && !freeFloor(plan, at, { ...room, items })) return "blocked";
  }
  return update({ items });
}

export type CompanyOrder =
  | { readonly action: "found" }
  | { readonly action: "join" | "decline" | "leave"; readonly id: number }
  | { readonly action: "invite" | "dismiss"; readonly id: number; readonly rev: number; readonly player: string }
  | { readonly action: "edit"; readonly id: number; readonly rev: number; readonly change: Change };

export interface CompanyKey {
  readonly id: number;
  readonly founder: string;
  readonly role: "founder" | "invited" | "employee";
}

export type OfficeOrder =
  { readonly action: "enter"; readonly id?: number } | Extract<CompanyOrder, { action: "edit" }>;

export interface Headquarters {
  readonly personal?: { readonly tier: number; readonly offices: readonly number[] };
  readonly id: number;
  readonly founder: string;
  readonly rev: number;
  readonly roster: readonly { readonly player: string; readonly joined: boolean }[];
  readonly building: Building;
}

export const COMPANY_ERRORS = {
  no_access: "You don’t have a key to this headquarters.",
  no_home: "Choose a home in the Works first.",
  not_founder: "Only the founder can change the roster.",
  no_invite: "That invitation isn’t open.",
  already_here: "They already have a key or an invitation.",
  not_here: "They are no longer on the roster.",
  no_neighbour: "Choose a player with a home in the Works.",
  no_seat: "The company is full.",
  stale: "The building changed. Try again on the updated floor.",
} as const;

/** Membership and invitations are distinct. A founder never needs a second
 * key and cannot accidentally give up the one holding the building. */
export function mayChange(
  hq: Headquarters,
  player: string,
  order: Exclude<CompanyOrder, { action: "found" }>,
): keyof typeof COMPANY_ERRORS | null {
  const owns = hq.founder === player;
  const mine = hq.roster.find((r) => r.player === player);
  if (order.action === "join" || order.action === "decline") return !mine || mine.joined ? "no_invite" : null;
  if (order.action === "leave") return mine?.joined ? null : "no_access";
  if (!owns && !mine?.joined) return "no_access";
  if ("rev" in order && hq.rev !== order.rev) return "stale";
  if (order.action === "edit") return null;
  if (!owns) return "not_founder";
  if ("player" in order) {
    const member = hq.roster.some((r) => r.player === order.player);
    if (order.action === "dismiss") return member ? null : "not_here";
    if (member || hq.founder === order.player) return "already_here";
    if (hq.roster.length >= ROSTER.employees) return "no_seat";
  }
  return null;
}

export interface Visit extends Tile {
  readonly room: number;
}

export interface Colleague extends Visit {
  readonly player: string;
}

/** A visitor can only be seen on open floor in an accessible room. Rugs
 * carry feet exactly as they carry desks. No position grants any action. */
export function canStand(building: Building, spot: Visit): boolean {
  const { room: at, x, y } = spot;
  const room = building.rooms[at];
  if (!room || landing(building, at) !== at) return false;
  const { w, h } = room.plot;
  return (
    Number.isInteger(x) &&
    Number.isInteger(y) &&
    x >= 0 &&
    y >= 0 &&
    x < w &&
    y < h &&
    occupant(room, spot) === -1 &&
    !obstruction(room, spot)
  );
}
