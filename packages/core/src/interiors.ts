/** Building plans are trees. A door leads into one room and its far side
 * always leads back out. Shutting a door leaves its contents intact. */
export const ROOMS = ["hall", "archive", "glasshouse", "kitchen", "studio", "lounge"] as const;
export type RoomKind = (typeof ROOMS)[number];
export const WINGS = ["archive", "glasshouse", "kitchen", "studio", "lounge"] as const;
export const DOORS = ["west", "north", "east"] as const;
export type Door = (typeof DOORS)[number];
export const DAMAGE = ["glass", "roots", "pump"] as const;
export type Damage = (typeof DAMAGE)[number];

export const SHELLS = {
  hall: { w: 18, h: 12, name: "Great hall" },
  archive: { w: 16, h: 10, name: "Library" },
  glasshouse: { w: 16, h: 12, name: "Glasshouse" },
  kitchen: { w: 14, h: 10, name: "Kitchen" },
  studio: { w: 18, h: 11, name: "Atelier" },
  lounge: { w: 16, h: 10, name: "Common room" },
} as const;

export const DECOR = [
  "desk",
  "chair",
  "bookcase",
  "globe",
  "lamp",
  "fern",
  "citrus",
  "roses",
  "runner",
  "rug",
  "sofa",
  "tea",
  "gramophone",
  "aquarium",
  "easel",
  "cat",
] as const;
export type Decor = (typeof DECOR)[number];

interface Details {
  readonly name: string;
  readonly w: number;
  readonly h: number;
  readonly flat?: boolean;
  readonly use?: readonly [string, string];
}
export const FITTINGS: Readonly<Record<Decor, Details>> = {
  desk: { name: "Drafting desk", w: 2, h: 1, use: ["Unroll plans", "Roll up plans"] },
  chair: { name: "Oak chair", w: 1, h: 1 },
  bookcase: { name: "Bookcase", w: 2, h: 1 },
  globe: { name: "Globe", w: 1, h: 1, use: ["Spin", "Stop"] },
  lamp: { name: "Reading lamp", w: 1, h: 1, use: ["Light", "Dim"] },
  fern: { name: "Fern", w: 1, h: 1 },
  citrus: { name: "Orange tree", w: 1, h: 1, use: ["Water", "Pick oranges"] },
  roses: { name: "Roses", w: 2, h: 1, use: ["Water", "Prune"] },
  runner: { name: "Runner", w: 2, h: 4, flat: true },
  rug: { name: "Woven rug", w: 4, h: 3, flat: true },
  sofa: { name: "Velvet sofa", w: 3, h: 1 },
  tea: { name: "Tea trolley", w: 2, h: 1, use: ["Brew tea", "Pour tea"] },
  gramophone: { name: "Gramophone", w: 1, h: 1, use: ["Wind up", "Stop"] },
  aquarium: { name: "Fish tank", w: 2, h: 1, use: ["Light", "Dim"] },
  easel: { name: "Easel", w: 1, h: 1, use: ["Paint", "Fresh canvas"] },
  cat: { name: "Cat basket", w: 1, h: 1, use: ["Pet", "Tuck in"] },
};

export interface Tile {
  readonly x: number;
  readonly y: number;
}
export interface Fitting extends Tile {
  readonly kind: Decor;
  readonly turned: boolean;
  readonly on: boolean;
}
export interface Room {
  readonly kind: RoomKind;
  readonly parent: number;
  readonly door: Door;
  readonly shut: boolean;
  readonly damage: readonly Damage[];
  readonly items: readonly Fitting[];
}
export interface Building {
  readonly rooms: readonly Room[];
}
export type Change =
  | { readonly action: "door"; readonly room: number; readonly shut: boolean }
  | { readonly action: "build"; readonly room: number; readonly door: Door; readonly kind: (typeof WINGS)[number] }
  | { readonly action: "repair"; readonly room: number; readonly fault: Damage }
  | ({ readonly action: "place"; readonly room: number; readonly kind: Decor; readonly turned: boolean } & Tile)
  | ({ readonly action: "move"; readonly room: number; readonly index: number; readonly turned: boolean } & Tile)
  | { readonly action: "remove" | "use"; readonly room: number; readonly index: number };

const limits = { depth: 2, items: 64 };
export const ROSTER = { employees: 128 } as const;

const item = (kind: Decor, x: number, y: number, on = false, turned = false): Fitting => ({ kind, x, y, on, turned });
const roomOf = (kind: RoomKind, parent: number, door: Door, items: readonly Fitting[]): Room => ({
  kind,
  parent,
  door,
  shut: false,
  damage: [],
  items,
});

export function headquarters(): Building {
  return {
    rooms: [
      roomOf("hall", -1, "north", [
        item("rug", 7, 4),
        item("desk", 8, 4, true),
        item("chair", 8, 3),
        item("chair", 9, 6),
        item("globe", 6, 4),
        item("lamp", 10, 4, true),
        item("bookcase", 4, 1),
        item("fern", 1, 2),
        item("citrus", 16, 2, true),
        item("runner", 2, 6, false, true),
        item("sofa", 2, 6),
        item("tea", 3, 8, true),
        item("lamp", 1, 6, true),
        item("cat", 5, 6),
        item("desk", 13, 6),
        item("chair", 13, 7),
        item("easel", 15, 5, true),
        item("roses", 15, 9, true),
        item("gramophone", 12, 4),
      ]),
      {
        ...roomOf("archive", 0, "west", [
          item("bookcase", 1, 2),
          item("bookcase", 1, 4),
          item("bookcase", 1, 6),
          item("bookcase", 13, 2),
          item("bookcase", 13, 4),
          item("bookcase", 13, 6),
          item("runner", 7, 3),
          item("desk", 7, 3, true),
          item("lamp", 8, 2, true),
          item("chair", 7, 4),
          item("globe", 10, 2),
          item("sofa", 4, 6),
          item("cat", 6, 7),
        ]),
        shut: true,
      },
      {
        ...roomOf("glasshouse", 0, "east", [
          item("fern", 2, 1),
          item("fern", 1, 3),
          item("citrus", 13, 2),
          item("roses", 2, 9),
          item("roses", 12, 9),
          item("aquarium", 7, 2),
          item("chair", 5, 7),
        ]),
        damage: [...DAMAGE],
      },
    ],
  };
}

export function through(plan: Building, parent: number, door: Door): number {
  return plan.rooms.findIndex((r) => r.parent === parent && r.door === door);
}

export function doorsOf(plan: Building, at: number): readonly Door[] {
  let room = plan.rooms[at];
  if (!room) return [];
  let depth = 0;
  while (room.parent >= 0) {
    if (++depth >= limits.depth) return [];
    room = plan.rooms[room.parent];
    if (!room) return [];
  }
  return depth === 0 ? DOORS : ["west", "east"];
}

/** If a colleague shuts a door, lead anyone behind it to the nearest open landing. */
export function landing(plan: Building, at: number): number {
  let room = plan.rooms[at];
  if (!room) return 0;
  let open = at;
  while (room.parent >= 0) {
    if (room.shut) open = room.parent;
    room = plan.rooms[room.parent];
    if (!room) return 0;
  }
  return open;
}

export function threshold(kind: RoomKind, door: Door | "out"): Tile {
  const { w, h } = SHELLS[kind];
  return { x: door === "west" ? 2 : door === "east" ? w - 3 : w / 2, y: door === "out" ? h - 1 : 0 };
}

export const REPAIRS: Record<Damage, Tile> = {
  glass: { x: 4, y: 3 },
  roots: { x: 8, y: 7 },
  pump: { x: 12, y: 5 },
};

export function footprint(piece: Fitting) {
  const { w, h } = FITTINGS[piece.kind];
  return piece.turned ? { w: h, h: w } : { w, h };
}

export function covers(piece: Fitting, p: Tile) {
  const { w, h } = footprint(piece);
  return p.x >= piece.x && p.x < piece.x + w && p.y >= piece.y && p.y < piece.y + h;
}

export function occupant(room: Room, p: Tile, flat = false) {
  return room.items.findIndex((a) => !!FITTINGS[a.kind].flat === flat && covers(a, p));
}

export function obstruction(room: Room, p: Tile) {
  return room.damage.find((d) => {
    const { x, y } = REPAIRS[d];
    return p.x >= x - 1 && p.x <= x && p.y >= y - 1 && p.y <= y;
  });
}

function freeFloor(plan: Building, at: number, room: Room) {
  const { w, h } = SHELLS[room.kind];
  const tiles = new Uint8Array(w * h);
  for (const piece of room.items) {
    if (FITTINGS[piece.kind].flat) continue;
    const size = footprint(piece);
    for (let y = piece.y; y < piece.y + size.h; y++) tiles.fill(1, y * w + piece.x, y * w + piece.x + size.w);
  }
  for (const damage of room.damage) {
    const { x, y } = REPAIRS[damage];
    for (const i of [y - 1, y]) tiles.fill(1, i * w + x - 1, i * w + x + 1);
  }
  const queue: number[] = [];
  function visit(i: number) {
    if (tiles[i] !== 0) return;
    tiles[i] = 2;
    queue.push(i);
  }
  visit((h - 1) * w + w / 2);
  if (!queue.length) return false;
  for (const i of queue) {
    if (i % w !== 0) visit(i - 1);
    if (i % w !== w - 1) visit(i + 1);
    visit(i - w);
    visit(i + w);
  }
  if (!doorsOf(plan, at).every((door) => tiles[threshold(room.kind, door).x] === 2)) return false;
  return room.damage.every((d) => {
    const { x, y } = REPAIRS[d];
    return (
      [x - 1, x].some((u) => tiles[(y - 2) * w + u] === 2 || tiles[(y + 1) * w + u] === 2) ||
      [y - 1, y].some((v) => tiles[v * w + x - 2] === 2 || tiles[v * w + x + 1] === 2)
    );
  });
}

export const CONFLICTS = {
  no_room: "There’s no room here.",
  shut: "Open the door first.",
  no_door: "There’s no door here.",
  built: "That wing has already been built.",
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
export function arrange(plan: Building, change: Change): Building | Conflict {
  const at = change.room;
  const room = plan.rooms[at];
  if (!room) return "no_room";
  const update = (patch: Partial<Room>) => ({
    rooms: plan.rooms.map((r, i) => (i === at ? { ...r, ...patch } : r)),
  });
  if (change.action === "door") {
    if (room.parent < 0) return "no_door";
    if (landing(plan, room.parent) !== room.parent) return "shut";
    return update({ shut: change.shut });
  }
  if (landing(plan, at) !== at) return "shut";
  if (change.action === "build") {
    if (!doorsOf(plan, at).includes(change.door)) return "no_door";
    if (through(plan, at, change.door) >= 0) return "built";
    return { rooms: [...plan.rooms, roomOf(change.kind, at, change.door, [])] };
  }
  if (change.action === "repair") {
    if (!room.damage.includes(change.fault)) return "repaired";
    return update({ damage: room.damage.filter((d) => d !== change.fault) });
  }

  const items = [...room.items];
  const index = change.action === "place" ? items.length : change.index;
  const old = items[index];
  if (change.action !== "place" && !old) return "missing";
  if (change.action === "remove") {
    items.splice(index, 1);
  } else if (change.action === "use" && old) {
    if (!FITTINGS[old.kind].use) return "fixed";
    items[index] = { ...old, on: !old.on };
  } else if (change.action === "place" || change.action === "move") {
    if (index >= limits.items) return "full";
    const { x, y, turned } = change;
    const piece =
      change.action === "place" ? item(change.kind, x, y, false, turned) : old ? { ...old, x, y, turned } : null;
    if (!piece) return "missing";
    const { w, h } = footprint(piece);
    const shell = SHELLS[room.kind];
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

export interface Headquarters {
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
  stale: "A colleague changed the room. Try again on the updated floor.",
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
  const { w, h } = SHELLS[room.kind];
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
