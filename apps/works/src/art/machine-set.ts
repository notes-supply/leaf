/** What the set of machines' pictures holds (`makeMachines`, in `machines.ts`). */
import type { ArmArt } from "./arm.ts";
import type { Sprite } from "./pal.ts";

type Canvas = HTMLCanvasElement;

export interface Machines {
  /** gnome[hat][pose]. */
  gnome: Sprite[][];
  gnomeLeft: Sprite[][];
  /** gatherer[thing][grade - 1][pose]: a gatherer on the land in the hat of what he gathers (`GATHERED`), his grade's brim; and turned. */
  gatherer: Sprite[][][];
  gathererLeft: Sprite[][][];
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
  /** hood[look][side]: the three looks, the fourth grade's (`grade4.ts`), then the line grades' (`hoods.ts`, `hoodOf`). */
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
  /** A small arrow pointing into a machine in hand, by the side it takes from. */
  inlet: Canvas[];
  /** crate[big ? 1 : 0][open ? 1 : 0]. */
  crate: Sprite[][];
  arm: ArmArt;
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
   * third and the three of the fourth: pips[0], pips[1] and pips[2]. Lines wear none: their look
   * tells their grade.
   */
  pips: Canvas[];
}
