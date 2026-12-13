/**
 * The ports most pieces of more than one tile have (`KindDef.ports`), as they face east: a size is
 * tiles across and down, the front the east side, the left the north.
 */
import type { Ports } from "./kind.ts";

type Side = readonly [x: number, y: number, side: number];

/** Every outward tile-side of a box of w by h tiles. */
export function around(w: number, h: number): Ports["in"] {
  const edges: Side[] = [];
  for (let y = 0; y < h; y++) edges.push([w - 1, y, 0], [0, y, 2]);
  for (let x = 0; x < w; x++) edges.push([x, h - 1, 1], [x, 0, 3]);
  return edges;
}

/** Only an outlet's forward edge is reserved. The other edge of a corner tile still takes parts. */
export function machinePorts(w: number, h: number, out: Ports["out"]): Ports {
  const inputs = around(w, h).filter(([x, y, side]) => side !== 0 || !out.some(({ at }) => at[0] === x && at[1] === y));
  return { in: inputs, out };
}

/** A tile of its front, from its left as it faces: 0 the leftmost. */
export const front = (w: number, fromLeft: number): readonly [number, number] => [w - 1, fromLeft];

/** What a piece's ways out are called, by how many it has, from its left as it faces: "left", "middle", "right". */
export const wayNames = (n: number): readonly string[] =>
  n === 3 ? ["left", "middle", "right"] : n === 2 ? ["left", "right"] : ["front"];
