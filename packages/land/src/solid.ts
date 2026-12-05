/**
 * What is solid: the one rule a character is moved and checked by. A place is solid where the region
 * ends, on deep water (shallows and bridges are walked on), on a rock face, at a tree's trunk
 * (`TRUNK`, at its foot, where the land says it stands: `Land.tree`), at the foot of a thing that
 * stands in the town (`THINGS`), and on a tile where something stands, as the caller says
 * (`Standing`): nothing, unless it says otherwise.
 *
 * The land and the town are the same everywhere. What stands on a tile (a piece of a yard, a
 * building) is known to whoever holds it, so the caller says it.
 */
import type { Region } from "./game.ts";
import { REGION } from "./land.ts";
import { THINGS } from "./town.ts";

/** Pixels of the art to a tile. */
export const PX = 16;
/** How much of a tree's trunk is solid: so many pixels wide about its foot, and so many deep from its foot upward. Trunks stand at least 10 pixels apart, so a figure passes between any two. */
export const TRUNK = [4, 3] as const;

/** The place is water. */
export const WATER = "water";
/** The place is off the region. */
export const EDGE = "edge";
/** Something stands at the place. */
export const IN_THE_WAY = "in-the-way";

/** What is solid at a place. */
export interface Solid {
  /** Pixels of the art; null where it is clear. */
  at(x: number, y: number): string | null;
}

/** Pixels of the art: from `x0`, `y0` up to but not `x1`, `y1`. */
interface Box {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
}

const tileKey = (tx: number, ty: number): number => ty * REGION + tx;

/** What stands on the land, as the caller knows it. */
export interface Standing {
  /** Whether something stands on a tile of the region: a piece, a building. */
  stands(tx: number, ty: number): boolean;
}

/** Nothing stands anywhere. */
export const NOTHING_STANDS: Standing = { stands: () => false };

/** As one side knows it. */
export class Solids implements Solid {
  readonly #region: Region;
  readonly #standing: Standing;
  /** By the tiles each touches. */
  readonly #feet = new Map<number, Box[]>();

  /** `standing` says where something stands on the land (nothing, by default). */
  constructor(region: Region, standing: Standing = NOTHING_STANDS) {
    this.#region = region;
    this.#standing = standing;
    for (const prop of region.layout.props) {
      const [wide, deep] = THINGS[prop.is].foot;
      const box = {
        x0: Math.round(prop.x * PX - wide / 2),
        y0: Math.round(prop.y * PX - deep),
        x1: Math.round(prop.x * PX + wide / 2),
        y1: Math.round(prop.y * PX),
      };
      for (let ty = Math.floor(box.y0 / PX); ty <= Math.floor((box.y1 - 1) / PX); ty++)
        for (let tx = Math.floor(box.x0 / PX); tx <= Math.floor((box.x1 - 1) / PX); tx++) {
          const list = this.#feet.get(tileKey(tx, ty));
          if (list === undefined) this.#feet.set(tileKey(tx, ty), [box]);
          else list.push(box);
        }
    }
  }

  /** Whether a tree's trunk stands at a point (pixels of the art): the trunk of the point's square, where its tile is still wood. */
  #trunkAt(x: number, y: number): boolean {
    const tree = this.#region.land.treeAt(x, y);
    if (tree === null) return false;
    const { fx, fy } = tree;
    const [wide, deep] = TRUNK;
    if (!(x >= fx - wide / 2 && x < fx + wide / 2 && y >= fy - deep && y < fy)) return false;
    return this.#region.land.at(tree.tx, tree.ty) === this.#region.land.parts.wood;
  }

  at(x: number, y: number): string | null {
    if (!(x >= 0 && y >= 0 && x < REGION * PX && y < REGION * PX)) return EDGE;
    const { land } = this.#region;
    const [tx, ty] = [Math.floor(x / PX), Math.floor(y / PX)];
    const ground = land.at(tx, ty);
    // Deep water, a rock face and a trunk are the land's; then the town's things, then what the caller says stands.
    if (ground === land.parts.water) return WATER;
    if (ground === land.parts.face || this.#trunkAt(x, y)) return IN_THE_WAY;
    for (const box of this.#feet.get(tileKey(tx, ty)) ?? [])
      if (x >= box.x0 && x < box.x1 && y >= box.y0 && y < box.y1) return IN_THE_WAY;
    return this.#standing.stands(tx, ty) ? IN_THE_WAY : null;
  }
}
