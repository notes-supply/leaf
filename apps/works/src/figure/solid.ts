/**
 * What is solid in the country, on the page: the `Solid` a figure walks and a trap is driven by
 * there, by the Works' own walking rule (`footing.ts`), in the page's places (`origin.ts`). Solid is
 * off the country, deep water and a rock face (the land's ground: shallows, fords and bridges are
 * walked on), and the foot of whatever stands where the page draws it (`standingIn`): a tree's trunk
 * (the land's `TRUNK`), a town's things (the land's `THINGS`), its notice board, a boulder.
 * Undergrowth, reeds and fallen trunks are walked through.
 *
 * It is read from what is drawn, not from the land's own `Solids`, so nothing is solid that is not
 * seen: the land makes a town's gnomes solid, which are its people's and not drawn here, and the
 * trunks over a gate, which the page leaves out.
 *
 * The feet are found a block of 32 tiles at a time, when a place in it is first asked about, and
 * kept. A part of the plan that changes land (a town's lanes) is told (`changed`): its blocks are
 * found again, and the version moves, as it does when the page's places move.
 */
import type { Solid } from "@sequoia-leaf/factory";
import { EDGE, IN_THE_WAY, REGION, type Region, THINGS, type TileBox, TRUNK, WATER } from "@sequoia-leaf/land";

import { standingIn, type StandList } from "../art/country/standing.ts";
import { onMove, origin } from "../origin.ts";

/** Pixels of the art to a tile, and tiles to a block of feet. */
const PX = 16;
const BLOCK = 32;
const BLOCKS = REGION / BLOCK;
/** The most blocks kept: the oldest is let go past this, and found again if asked about. */
const KEPT = 1024;

/** How wide a thing's foot is about its spot, and how deep upward from it, in pixels, by its list and which of it. */
type Foot = readonly [wide: number, deep: number];
const FEET: Readonly<Partial<Record<StandList, readonly Foot[]>>> = {
  broad: [TRUNK],
  pines: [TRUNK],
  birches: [TRUNK],
  giants: [TRUNK],
  saplings: [TRUNK],
  // Each boulder's foot, as wide as its picture but its rounded edge.
  boulders: [
    [12, 4],
    [9, 3],
    [15, 5],
    [7, 3],
  ],
  board: [[20, 3]],
  hall: [THINGS.hall.foot],
  house: [THINGS.house.foot],
  shed: [THINGS.shed.foot],
  lamp: [THINGS.lamp.foot],
  crates: [THINGS.crates.foot],
  well: [THINGS.well.foot],
  sign: [THINGS.sign.foot],
};

/** A foot's box in the country's pixels, from `x0`, `y0` up to but not `x1`, `y1`. */
interface Box {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
}

/** What a tile of a block is to a walker: clear, deep water, a rock face, or ground with a foot on it. */
const CLEAR = 0;
const DEEP = 1;
const FACE = 2;
const FEET_ON = 3;
const SAYS = [null, WATER, IN_THE_WAY] as const;

/** One block: by the tile's place in it, what it is (above), and the feet on it. */
interface Block {
  readonly is: Uint8Array;
  readonly feet: readonly (readonly Box[] | undefined)[];
}

/** A foot's box laid on every tile of a block (`bx`, `by`) it covers, beside any other foot there: water and rock faces are solid whole. */
function lay(block: { is: Uint8Array; feet: Box[][] }, box: Box, bx: number, by: number): void {
  const [tx0, ty0] = [Math.max(bx * BLOCK, Math.floor(box.x0 / PX)), Math.max(by * BLOCK, Math.floor(box.y0 / PX))];
  const [tx1, ty1] = [
    Math.min((bx + 1) * BLOCK, Math.floor((box.x1 - 1) / PX) + 1),
    Math.min((by + 1) * BLOCK, Math.floor((box.y1 - 1) / PX) + 1),
  ];
  for (let ty = ty0; ty < ty1; ty++)
    for (let tx = tx0; tx < tx1; tx++) {
      const at = (ty - by * BLOCK) * BLOCK + (tx - bx * BLOCK);
      if (block.is[at] === DEEP || block.is[at] === FACE) continue;
      (block.feet[at] ??= []).push(box);
      block.is[at] = FEET_ON;
    }
}

/** A block (`bx`, `by`): its tiles' ground as a walker sees it, and the feet of what stands with a foot in it, every one on every tile it covers. */
function blockOf(region: Region, bx: number, by: number): Block {
  const { land } = region;
  const feet: Box[][] = [];
  const block = { is: new Uint8Array(BLOCK * BLOCK), feet };
  for (let ly = 0; ly < BLOCK; ly++)
    for (let lx = 0; lx < BLOCK; lx++) {
      const ground = land.at(bx * BLOCK + lx, by * BLOCK + ly);
      block.is[ly * BLOCK + lx] = ground === land.parts.water ? DEEP : ground === land.parts.face ? FACE : CLEAR;
    }
  const [x0, y0] = [bx * BLOCK * PX, by * BLOCK * PX];
  for (const s of standingIn(region, { x: x0, y: y0, w: BLOCK * PX, h: BLOCK * PX }).things) {
    const sizes = FEET[s.list];
    const [wide, deep] = sizes?.[s.n % sizes.length] ?? [0, 0];
    if (wide > 0)
      lay(block, { x0: Math.round(s.x - wide / 2), y0: s.y - deep, x1: Math.round(s.x + wide / 2), y1: s.y }, bx, by);
  }
  return block;
}

/** The country's solid on the page (above). `forget` stops it hearing the page's places move. */
export class CountrySolid implements Solid {
  readonly #region: Region;
  readonly #blocks = new Map<number, Block>();
  /** The running yard's corner in the country, as `origin.ts` last said it. */
  readonly #at: { x: number; y: number };
  #version = 0;
  /** The block last asked about, by its key. */
  #lastKey = -1;
  #last: Block | null = null;
  readonly forget: () => void;

  constructor(region: Region) {
    this.#region = region;
    this.#at = origin();
    this.forget = onMove(() => {
      const o = origin();
      [this.#at.x, this.#at.y] = [o.x, o.y];
      this.#version++;
    });
  }

  version(): number {
    return this.#version;
  }

  /** Land changed over a box of tiles (a part of the plan came): its feet are found again. */
  changed(box: TileBox): void {
    for (let by = Math.floor(box.y0 / BLOCK) - 1; by <= Math.floor(box.y1 / BLOCK) + 1; by++)
      for (let bx = Math.floor(box.x0 / BLOCK) - 1; bx <= Math.floor(box.x1 / BLOCK) + 1; bx++)
        this.#blocks.delete(by * BLOCKS + bx);
    this.#last = null;
    this.#version++;
  }

  /** The block of feet a tile is in, found the first time it is asked about; the last asked is kept to hand, as a walker's next look is nearly always in it. */
  #blockOf(bx: number, by: number): Block {
    const key = by * BLOCKS + bx;
    if (key === this.#lastKey && this.#last !== null) return this.#last;
    let block = this.#blocks.get(key);
    if (block === undefined) {
      block = blockOf(this.#region, bx, by);
      this.#blocks.set(key, block);
      if (this.#blocks.size > KEPT) this.#blocks.delete(this.#blocks.keys().next().value ?? key);
    }
    this.#lastKey = key;
    this.#last = block;
    return block;
  }

  // Asked thousands of times a search: no arrays made, no iterator.
  at(x: number, y: number): string | null {
    const cx = x + this.#at.x;
    const cy = y + this.#at.y;
    if (!(cx >= 0 && cy >= 0 && cx < REGION * PX && cy < REGION * PX)) return EDGE;
    const tx = Math.floor(cx / PX);
    const ty = Math.floor(cy / PX);
    const bx = Math.floor(tx / BLOCK);
    const by = Math.floor(ty / BLOCK);
    const block = this.#blockOf(bx, by);
    const at = (ty - by * BLOCK) * BLOCK + (tx - bx * BLOCK);
    const is = block.is[at] ?? CLEAR;
    if (is !== FEET_ON) return SAYS[is] ?? null;
    const feet = block.feet[at] ?? [];
    for (let k = 0; k < feet.length; k++) {
      const f = feet[k];
      if (f !== undefined && cx >= f.x0 && cx < f.x1 && cy >= f.y0 && cy < f.y1) return IN_THE_WAY;
    }
    return null;
  }
}
