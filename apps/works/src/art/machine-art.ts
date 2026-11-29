import type { Sprite } from "./pal.ts";

type Canvas = HTMLCanvasElement;

export interface Machines {
  /** gnome[hat][pose]. */
  gnome: Sprite[][];
  gnomeLeft: Sprite[][];
  /** waddle[hat][carrying ? 1 : 0][step]: a gnome walking, two steps, empty-handed or with his arms up. */
  waddle: Sprite[][][];
  /** The rake a gatherer of the second grade keeps stood beside him, and the same on his other side. */
  rake: Sprite;
  rakeLeft: Sprite;
  basket: Canvas;
  /** The wheelbarrow a gatherer of the third grade has in his basket's place, its handles to the left, and turned. */
  barrow: Canvas;
  barrowLeft: Canvas;
  /**
   * What has a grade is drawn in two looks, `[0]` as the first grade and `[1]` with the brass of the
   * second and third (`lookOf`). Each mill face, cold first and then the steps of its work:
   * saw[look][step].
   */
  saw: Sprite[][];
  kiln: Sprite[][];
  press: Sprite[][];
  bench: Sprite[][];
  /** workshop[look][lit ? 1 : 0][step]. */
  workshop: Sprite[][][];
  /** study[look][state]: unlit, lit with nothing to study, and the three steps of a page turned. */
  study: Sprite[][];
  /** stop[cart]: its cart waiting empty, waiting with a load, rolling under, gone, and coming back. */
  stop: Sprite[];
  /** pylon[tall ? 1 : 0][light: 0 out, 1 dim, 2 bright]. */
  pylon: Sprite[][];
  wheel: Sprite[];
  boiler: Sprite[];
  /** hood[look][side], with a fourth look for the fourth grade (`grade4.ts`). */
  hood: Sprite[][];
  /** splitter[dir] and joiner[dir]: what marks the tile, pointing each way. */
  splitter: Canvas[];
  joiner: Canvas[];
  /** heads[way][dir]: one arrowhead of a splitter pointing `dir`, by itself: the way ahead, to the left, to the right. */
  heads: Canvas[][];
  vane: Canvas[];
  /** pointer[dir], dim and bright. */
  pointer: Canvas[];
  pointerLit: Canvas[];
  /** crate[big ? 1 : 0][open ? 1 : 0]. */
  crate: Sprite[][];
  depot: Sprite;
  /** The depot's brass flywheel, for when the plan is bought. */
  fly: Canvas[];
  flag: Sprite[];
  /** pennant[side]: a splitter's flag on the way it puts first, standing on that side of its tile (`FLAG_AT`). */
  pennant: Sprite[];
  gate: Sprite;
  fenceAcross: Sprite;
  fenceDown: Sprite;
  /**
   * The mark every piece of the second grade wears in the top-left corner of its tile, the two of the
   * third and the three of the fourth: pips[0], pips[1] and pips[2]. A belt has the same mark as part of its tile (`belts.ts`); a
   * splitter, joiner or sorter has it laid over its arrowheads or its board.
   */
  pips: Canvas[];
  /** The same marks, each on a tile of its own and clear but for it: laid over many tiles in one go. */
  tilePips: Canvas[];
}
