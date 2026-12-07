/**
 * The feet of what stands in the country, a block of 32 tiles at a time (`solid.ts`): by each tile of a
 * block, whether it is clear, deep water or a rock face, and the feet with a foot on it. Made from the
 * region alone, so the land's workers make them off the page's thread (`map/land.worker.ts`), sent
 * packed (`packFeet`, `unpackFeet`); the page makes them only with no worker to ask.
 */
import { REGION, type Region, THINGS, TRUNK } from "@sequoia-leaf/land";

import { standingIn, type StandList } from "../art/country/standing.ts";

/** Pixels of the art to a tile, and tiles to a block of feet. */
export const PX = 16;
export const BLOCK = 32;
export const BLOCKS = REGION / BLOCK;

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
export interface Box {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
}

/** What a tile of a block is to a walker: clear, deep water, a rock face, or ground with a foot on it. */
export const CLEAR = 0;
const DEEP = 1;
const FACE = 2;
export const FEET_ON = 3;

/** One block: by the tile's place in it, what it is (above), and the feet on it. */
export interface Block {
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
export function blockOf(region: Region, bx: number, by: number): Block {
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

/** A block as sent from a worker: its tiles' kinds, each foot's box once (`x0, y0, x1, y1`), and which feet lie on which tiles (tile, foot). */
export interface Packed {
  readonly is: Uint8Array<ArrayBuffer>;
  readonly boxes: Int32Array<ArrayBuffer>;
  readonly on: Uint32Array<ArrayBuffer>;
}

/** A block packed to be sent: each foot once, however many tiles it lies on. */
export function packFeet(block: Block): Packed {
  const index = new Map<Box, number>();
  const on: number[] = [];
  block.feet.forEach((feet, tile) => {
    for (const f of feet ?? []) {
      if (!index.has(f)) index.set(f, index.size);
      on.push(tile, index.get(f) ?? 0);
    }
  });
  const boxes = new Int32Array(index.size * 4);
  for (const [f, k] of index) boxes.set([f.x0, f.y0, f.x1, f.y1], k * 4);
  return { is: new Uint8Array(block.is), boxes, on: new Uint32Array(on) };
}

/** A block as sent, read back: each foot one box again, laid on its tiles. */
export function unpackFeet(p: Packed): Block {
  const boxes: Box[] = [];
  for (let k = 0; k + 3 < p.boxes.length; k += 4)
    boxes.push({ x0: p.boxes[k] ?? 0, y0: p.boxes[k + 1] ?? 0, x1: p.boxes[k + 2] ?? 0, y1: p.boxes[k + 3] ?? 0 });
  const feet: Box[][] = [];
  for (let k = 0; k + 1 < p.on.length; k += 2) {
    const [tile, foot] = [p.on[k] ?? 0, boxes[p.on[k + 1] ?? 0]];
    if (foot !== undefined) (feet[tile] ??= []).push(foot);
  }
  return { is: p.is, feet };
}
