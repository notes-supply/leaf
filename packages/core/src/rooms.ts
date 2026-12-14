/** A room is a footprint on a storey, a finish, and movable furniture.
 * Positions on the plan are in tiles. Items and damage stay local to their room. */
export const WINGS = [
  "empty",
  "corridor",
  "bedroom",
  "quarters",
  "kitchen",
  "lab",
  "armoury",
  "study",
  "archive",
  "glasshouse",
  "studio",
  "lounge",
  "observatory",
] as const;
export const ROOMS = ["hall", ...WINGS] as const;
export type RoomKind = (typeof ROOMS)[number];
export type Wing = (typeof WINGS)[number];
export const SIDES = ["west", "north", "east", "south"] as const;
export const DOORS = [...SIDES, "up", "down"] as const;
export type Side = (typeof SIDES)[number];
export type Door = (typeof DOORS)[number];
export const DAMAGE = ["glass", "roots", "pump"] as const;
export type Damage = (typeof DAMAGE)[number];
export const FLOORS = ["oak", "birch", "walnut", "limestone", "slate", "terracotta", "woven", "checker"] as const;
export type Flooring = (typeof FLOORS)[number];
/** A patch of a different material can be as small as one tile. A gap
 * lets the underlying finish show through. Coordinates are room local. */
export type Mosaic = readonly (readonly (Flooring | null)[])[];
export const WALLS = ["plaster", "timber", "sage", "tile", "brick", "paper", "glass", "atlas"] as const;
export type Wall = (typeof WALLS)[number];
export const FIXTURES = ["window", "shelves", "pendant", "ivy", "hearth", "garland", "basin"] as const;
export type Fixture = (typeof FIXTURES)[number];
export interface Mount {
  readonly kind: Fixture;
  readonly x: number;
}
export const RAIL: Readonly<Record<Fixture, { w: number; name: string }>> = {
  window: { w: 4, name: "Arched window" },
  shelves: { w: 3, name: "Wall shelves" },
  pendant: { w: 1, name: "Hanging lamp" },
  ivy: { w: 1, name: "Ivy" },
  hearth: { w: 3, name: "Hearth" },
  garland: { w: 4, name: "String lights" },
  basin: { w: 3, name: "Wall fountain" },
};

export const SEALS = ["hidden", "boarded"] as const;
export type Seal = (typeof SEALS)[number];

export interface Size {
  readonly w: number;
  readonly h: number;
}
export interface Finish {
  readonly floor: Flooring;
  readonly wall: Wall;
  readonly mosaic?: Mosaic;
  readonly mounts?: readonly Mount[];
}
export const SHELLS: Readonly<Record<RoomKind, Size & Finish & { readonly name: string }>> = {
  hall: { w: 18, h: 12, name: "Great hall", floor: "oak", wall: "plaster" },
  study: { w: 10, h: 8, name: "Study", floor: "oak", wall: "sage" },
  archive: { w: 16, h: 10, name: "Library", floor: "walnut", wall: "timber" },
  glasshouse: { w: 16, h: 12, name: "Glasshouse", floor: "slate", wall: "glass" },
  kitchen: { w: 14, h: 10, name: "Kitchen", floor: "checker", wall: "brick" },
  studio: { w: 18, h: 11, name: "Atelier", floor: "oak", wall: "sage" },
  lounge: { w: 16, h: 10, name: "Common room", floor: "woven", wall: "brick" },
  empty: { w: 10, h: 8, name: "Room", floor: "oak", wall: "plaster" },
  corridor: { w: 14, h: 4, name: "Corridor", floor: "walnut", wall: "brick" },
  bedroom: { w: 9, h: 8, name: "Bedroom", floor: "oak", wall: "paper" },
  quarters: { w: 15, h: 9, name: "Crew quarters", floor: "walnut", wall: "sage" },
  lab: { w: 13, h: 10, name: "Research lab", floor: "slate", wall: "tile" },
  armoury: { w: 12, h: 9, name: "Armoury", floor: "terracotta", wall: "brick" },
  observatory: { w: 11, h: 9, name: "Observatory", floor: "walnut", wall: "atlas" },
};

/** These are the plans a yard has learned. A placed room carries no job
 * restrictions. Move the desk out of a study and use it for anything. */
export const ROOM_TIERS = { first: 3, living: 5, floors: 7, custom: 9 } as const;
export const LEARN: Readonly<Record<Wing, number>> = {
  study: ROOM_TIERS.first,
  archive: ROOM_TIERS.first,
  kitchen: ROOM_TIERS.living,
  quarters: ROOM_TIERS.living,
  glasshouse: ROOM_TIERS.living,
  lounge: ROOM_TIERS.living,
  corridor: ROOM_TIERS.floors,
  bedroom: ROOM_TIERS.floors,
  studio: ROOM_TIERS.floors,
  lab: ROOM_TIERS.floors,
  observatory: ROOM_TIERS.floors,
  armoury: ROOM_TIERS.floors,
  empty: ROOM_TIERS.custom,
};
export const DECOR = [
  "terminal",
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
  "bed",
  "bunks",
  "trunk",
  "locker",
  "stove",
  "counter",
  "table",
  "bench",
  "flasks",
  "scope",
  "orrery",
  "armour",
  "standard",
  "screen",
  "clock",
  "lantern",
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
  terminal: { name: "Work terminal", w: 2, h: 1 },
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
  bed: { name: "Patchwork bed", w: 2, h: 3, use: ["Turn down", "Make bed"] },
  bunks: { name: "Bunk beds", w: 3, h: 1, use: ["Draw curtains", "Open curtains"] },
  trunk: { name: "Sea chest", w: 2, h: 1, use: ["Open chest", "Close chest"] },
  locker: { name: "Wardrobe", w: 2, h: 1 },
  stove: { name: "Iron range", w: 2, h: 1, use: ["Simmer", "Serve soup"] },
  counter: { name: "Breadboard", w: 2, h: 1 },
  table: { name: "Supper table", w: 3, h: 2, use: ["Set table", "Clear table"] },
  bench: { name: "Pine bench", w: 3, h: 1 },
  flasks: { name: "Lab bench", w: 3, h: 1, use: ["Start study", "End study"] },
  scope: { name: "Telescope", w: 2, h: 1, use: ["Aim high", "Lower"] },
  orrery: { name: "Orrery", w: 2, h: 2, use: ["Wind stars", "Stop stars"] },
  armour: { name: "Dress armour", w: 1, h: 1 },
  standard: { name: "Guild banner", w: 1, h: 1 },
  screen: { name: "Folding screen", w: 3, h: 1 },
  clock: { name: "Longcase clock", w: 1, h: 1, use: ["Wind clock", "Stop clock"] },
  lantern: { name: "Floor lantern", w: 1, h: 1, use: ["Light", "Dim"] },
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

export interface Plot extends Tile, Size {
  readonly level: number;
}
/** The first tile of the gap in the wall, or the top left of the stairs on both floors. */
export interface Opening extends Tile {
  readonly span: number;
}
export interface OriginalRoom {
  readonly kind: RoomKind;
  readonly parent: number;
  readonly door: Door;
  readonly shut: boolean;
  readonly damage: readonly Damage[];
  readonly items: readonly Fitting[];
}
export interface Room extends OriginalRoom, Finish {
  readonly name?: string;
  readonly plot: Plot;
  readonly entry: Opening;
  readonly seal?: Seal;
}
export function fitsWall(mounts: readonly Mount[], width: number) {
  let edge = 0;
  for (const { kind, x } of mounts.toSorted((a, b) => a.x - b.x)) {
    if (!Number.isSafeInteger(x) || x < edge || x + RAIL[kind].w > width) return false;
    edge = x + RAIL[kind].w;
  }
  return true;
}

export function fitsMosaic(tiles: Mosaic, plot: Size) {
  return tiles.length <= plot.h && tiles.every((row) => row.length <= plot.w);
}

/** Leave off empty margins so a room can still shrink to its artwork. */
export function trimMosaic(tiles: Mosaic): Mosaic {
  return tiles
    .slice(0, tiles.findLastIndex((row) => row.some(Boolean)) + 1)
    .map((row) => row.slice(0, row.findLastIndex(Boolean) + 1));
}

export interface Link {
  readonly a: number;
  readonly b: number;
  readonly entry: Opening;
}
export interface Building {
  readonly rooms: readonly Room[];
  readonly links?: readonly Link[];
  /** Detached rooms keep their contents until someone places them again. */
  readonly stored?: readonly Room[];
}
export interface Joint extends Link {
  readonly door: Door;
  readonly extra: boolean;
}
export const LIMITS = {
  name: 24,
  rooms: 48,
  stored: 48,
  across: 96,
  storeys: 5,
  basement: -1,
  min: 3,
  max: 26,
  items: 64,
  links: 64,
} as const;
export const item = (kind: Decor, x: number, y: number, on = false, turned = false): Fitting => ({
  kind,
  x,
  y,
  on,
  turned,
});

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

export function contains(rect: Tile & Size, p: Tile) {
  return p.x >= rect.x && p.x < rect.x + rect.w && p.y >= rect.y && p.y < rect.y + rect.h;
}

export function local(plot: Tile, point: Tile): Tile {
  return { x: point.x - plot.x, y: point.y - plot.y };
}
export function absolute(plot: Tile, point: Tile): Tile {
  return { x: point.x + plot.x, y: point.y + plot.y };
}

export const roomName = (r: Room) => r.name ?? SHELLS[r.kind].name;
