/** A shell is a piece of the outside yard. Its floor has that player's wallet, research,
 * history and tick. A negative site addresses it without granting a claim on the map. */
import { FACTORY_TILES, HATCH_CAPACITY } from "./content/machines.ts";
import { around } from "./kinds/ports.ts";
import { type Land, landOf, toward } from "./land.ts";
import { emptyPlace } from "./newyard.ts";
import { placeOf, yardsOf } from "./outposts.ts";
import { outsOf, pieceOf } from "./sizes.ts";
import { BOX, factorySize, FIXED, HATCH, isFactory, NONE } from "./tables.ts";
import type { Factory, Opening, Yard } from "./yard.ts";

const floors = new Map<number, Land>();
/** The three immutable floor plans are shared by every copy. The rim belongs to the walls. */
export function factoryLand(kind: number): Land {
  const prior = floors.get(kind);
  if (prior) return prior;
  const room = factorySize(kind);
  if (!room) throw new Error("Missing Factory size");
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
    plots: [{ id: "yard", name: "Factory floor", why: "", price: 0, ring: 0, step: 0 }],
    depot: [w >> 1, h >> 1],
    origin: [0, 0],
  });
  floors.set(kind, land);
  return land;
}

export const isFloor = (land: Land): boolean => {
  for (const l of floors.values()) if (land === l) return true;
  return false;
};

export function roomAtTile(y: Yard, t: number): Factory | undefined {
  return y.factories.get(pieceOf(y, t));
}

export function floorArea(kind: number): number {
  const size = factorySize(kind);
  return size ? size.w * size.h : 0;
}

export function factoryWhy(y: Yard, kind: number, extra = 0): string | null {
  if (y.inside && (isFactory(kind) || kind === BOX)) return "A Factory cannot go inside another Factory";
  const size = factorySize(kind);
  if (!size) return null;
  let cells = size.w * size.h + extra;
  for (const yard of yardsOf(y))
    for (const f of yard.factories.values()) cells += (f.floor.land.w - 2) * (f.floor.land.h - 2);
  return cells > FACTORY_TILES ? "There is no more room for another Factory floor" : null;
}

export function filledFactory(y: Yard, tile: number): boolean {
  const f = roomAtTile(y, tile);
  return !!f && (f.ports.some((p) => p.count > 0) || f.floor.kind.some((k) => k !== NONE && FIXED[k] !== 1));
}

/** The wall openings run in the same order as the shell's local ports, even around a corner. */
export function installFactory(y: Yard, tile: number, kind: number): Factory {
  return makeFactory(y, tile, kind, -++y.factorySerial, true);
}

export function makeFactory(y: Yard, tile: number, kind: number, site: number, stand = false): Factory {
  const size = factorySize(kind);
  if (!size || y.inside) throw new Error("A Factory needs an outside");
  const land = factoryLand(kind);
  const floor = placeOf(y.home ?? y, { ...emptyPlace(land), site });
  const { w, h } = land;
  const ports = around(size.side, size.side).map(([x, z, side], index): Opening => {
    const lane = side & 1 ? x : z;
    const distance = Math.floor(((side & 1 ? size.w : size.h) * (lane + 0.5)) / size.side) + 1;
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
  const f: Factory = { yard: y, tile, floor, ports, running: false, plan: 0, version: 0 };
  floor.inside = f;
  if (stand) y.factories.set(tile, f);
  return f;
}

/** Physical endpoint of the same lane after the outside has turned. */
export function outerTile(f: Factory, port: number): number {
  const o = outsOf(f.yard, f.tile)[port];
  return o ? f.tile + o.dx + o.dy * f.yard.land.w : -1;
}
