/** A shell is a piece of the outside yard. Its floor has that player's wallet, research,
 * history and tick. A negative site addresses it without granting a claim on the map. */
import { DESIGN_ROOMS, FACTORY_TILES, HATCH_CAPACITY, SHELL_PRICE } from "./content/machines.ts";
import { around } from "./kinds/ports.ts";
import { type Land, landOf, toward } from "./land.ts";
import { emptyPlace } from "./newyard.ts";
import { placeOf, yardsOf } from "./outposts.ts";
import { outsOf, pieceOf } from "./sizes.ts";
import { BOX, factorySize, FIXED, HATCH, isFactory, NONE } from "./tables.ts";
import type { Factory, Opening, Yard } from "./yard.ts";

const floors = new Map<number, Land>();
/** A socket floor keeps its original pitch and ports, including when copied. */
export function floorSize(kind: number, walls = true) {
  const size = factorySize(kind);
  return size && !walls ? DESIGN_ROOMS[size.side - 1] : size;
}

/** All copies share the same immutable floor. The rim belongs to the walls. */
export function factoryLand(kind: number, walls = true): Land {
  const key = walls ? kind : -kind;
  const prior = floors.get(key);
  if (prior) return prior;
  const room = floorSize(kind, walls);
  if (!room) throw new Error("Missing Modular Machine size");
  const w = room.w + 2,
    h = room.h + 2,
    n = w * h;
  const plot = new Uint8Array(n).fill(NONE);
  for (let z = 1; z < h - 1; z++) plot.fill(0, z * w + 1, z * w + w - 1);
  const land = landOf({
    w,
    h,
    plot,
    deposit: new Uint8Array(n).fill(NONE),
    water: new Uint8Array(n),
    trunk: new Uint8Array(n),
    plots: [{ id: "yard", name: "Modular Machine floor", why: "", price: 0, ring: 0, step: 0 }],
    depot: [w >> 1, h >> 1],
    origin: [0, 0],
  });
  floors.set(key, land);
  return land;
}

export const isFloor = (land: Land): boolean => {
  for (const l of floors.values()) if (land === l) return true;
  return false;
};

export function roomAtTile(y: Yard, t: number): Factory | undefined {
  return y.factories.get(pieceOf(y, t));
}

/** One scale per size for the whole estate. Quotes for groups advance it once per shell. */
export function shellPrice(y: Yard, kind: number, extra = 0): number {
  const size = factorySize(kind);
  if (!size) return 0;
  let count = extra;
  for (const yard of yardsOf(y))
    for (const f of yard.factories.values()) if (f.paid && yard.kind[f.tile] === kind) count++;
  return Math.min(SHELL_PRICE.limit, size.price * SHELL_PRICE.multiplier ** count);
}

export function floorArea(kind: number, walls = true): number {
  const size = floorSize(kind, walls);
  return size ? size.w * size.h : 0;
}

export function factoryWhy(y: Yard, kind: number, extra = 0, walls = true): string | null {
  if (y.inside && (isFactory(kind) || kind === BOX)) return "Modular Machines cannot go inside one another";
  const size = floorSize(kind, walls);
  if (!size) return null;
  let cells = size.w * size.h + extra;
  for (const yard of yardsOf(y))
    for (const f of yard.factories.values()) cells += (f.floor.land.w - 2) * (f.floor.land.h - 2);
  return cells > FACTORY_TILES ? "There is no more room for another Modular Machine floor" : null;
}

export const factoryId = (factory: Factory): number => -(factory.floor.site ?? 0);

function hasContents(f: Factory): boolean {
  return f.ports.some((p) => p.count > 0) || f.floor.kind.some((k) => k !== NONE && FIXED[k] !== 1);
}

export function filledFactory(y: Yard, tile: number): boolean {
  const f = roomAtTile(y, tile);
  return !!f && hasContents(f);
}

/** Name the occupied floors in this removal once, even when the selection covers several faces.
 * A new machine at the old coordinates must never inherit the old one's confirmation. */
export function dismantleIds(y: Yard, tiles: readonly number[]): number[] {
  if (!y.factories.size) return [];
  const selected = new Set<Factory>();
  for (const tile of tiles) {
    const f = roomAtTile(y, tile);
    if (f) selected.add(f);
  }
  return [...selected].filter(hasContents).map(factoryId);
}

/** The wall openings run in the same order as the shell's local ports, even around a corner. */
export function makeFactory(y: Yard, tile: number, kind: number, site: number, walls = true, paid = 0): Factory {
  const size = factorySize(kind);
  if (!size || y.inside) throw new Error("A Modular Machine needs an outside");
  const land = factoryLand(kind, walls);
  const floor = placeOf(y.home ?? y, { ...emptyPlace(land), site });
  const { w, h } = land;
  const ports = around(size.side, size.side).map(([x, z, side], index): Opening => {
    const lane = side & 1 ? x : z;
    const distance = Math.floor((((side & 1 ? w : h) - 2) * (lane + 0.5)) / size.side) + 1;
    const wall = side & 1 ? (side === 1 ? (h - 1) * w : 0) + distance : distance * w + (side === 0 ? w - 1 : 0);
    const dir = (side + 2) & 3;
    floor.kind[wall] = HATCH;
    floor.dir[wall] = dir;
    floor.set[wall] = index;
    return {
      wall,
      inner: toward(land, wall, dir),
      side,
      lane,
      cargo: new Uint8Array(HATCH_CAPACITY),
      count: 0,
      inward: false,
    };
  });
  const f: Factory = { yard: y, tile, floor, ports, walls, paid, running: false, plan: 0, version: 0 };
  floor.inside = f;
  if (site < 0) y.factories.set(tile, f);
  return f;
}

/** Physical endpoint of the same lane after the outside has turned. */
export function outerTile(f: Factory, port: number): number {
  const o = outsOf(f.yard, f.tile)[port];
  return o ? f.tile + o.dx + o.dy * f.yard.land.w : -1;
}
