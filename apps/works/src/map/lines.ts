/**
 * The plan's roads and lanes as a map draws them (`draw.ts`, `ways.ts`), found by the box of tiles a
 * block reads (`LineIndex`), and the towns' squares as boxes of tiles (setts there): of the plan alone
 * and no page, for the page and its land worker (`land.worker.ts`) alike.
 */
import { REGION } from "@sequoia-leaf/land";

import type { Bounds } from "./zoom.ts";

/** A line of roads or lanes, in tiles. */
export interface Line {
  readonly points: readonly { readonly x: number; readonly y: number }[];
  /** A road between towns, or a town's lane. */
  readonly kind: "road" | "lane";
}

/** A plan's roads and lanes as lines that say which they are. */
export const linesOf = (roads: readonly Pick<Line, "points">[], lanes: readonly Pick<Line, "points">[]): Line[] => [
  ...roads.map((r) => ({ points: r.points, kind: "road" as const })),
  ...lanes.map((l) => ({ points: l.points, kind: "lane" as const })),
];

/** A town's square as a box of tiles, from its middle and its half width and height. */
export const squareBox = (t: {
  readonly x: number;
  readonly y: number;
  readonly square: readonly number[];
}): Bounds => {
  const [w = 0, h = 0] = t.square;
  return { x0: t.x - w, y0: t.y - h, x1: t.x + w + 1, y1: t.y + h + 1 };
};

/** Whether a tile is on one of the squares. */
export const onSquare =
  (squares: readonly Bounds[]) =>
  (x: number, y: number): boolean =>
    squares.some((s) => x >= s.x0 && x < s.x1 && y >= s.y0 && y < s.y1);

/** Tiles along a side of the squares lines are kept by, and how many such squares cross the country. */
const LINE_CELL = 64;
const CELLS_ACROSS = REGION / LINE_CELL;

/** The squares each line's segments pass through (their boxes, a tile's room round them), each with its lines. */
function cellsOf(lines: readonly Line[]): Map<number, Line[]> {
  const cells = new Map<number, Line[]>();
  const add = (key: number, l: Line, seen: Set<number>): void => {
    if (seen.has(key)) return;
    seen.add(key);
    const list = cells.get(key);
    if (list === undefined) cells.set(key, [l]);
    else list.push(l);
  };
  for (const l of lines) {
    const seen = new Set<number>();
    for (let k = 1; k < l.points.length; k++) {
      const [a, b] = [l.points[k - 1], l.points[k]];
      if (a === undefined || b === undefined) continue;
      const [cx0, cx1] = [
        Math.floor((Math.min(a.x, b.x) - 2) / LINE_CELL),
        Math.floor((Math.max(a.x, b.x) + 2) / LINE_CELL),
      ];
      const [cy0, cy1] = [
        Math.floor((Math.min(a.y, b.y) - 2) / LINE_CELL),
        Math.floor((Math.max(a.y, b.y) + 2) / LINE_CELL),
      ];
      for (let cy = cy0; cy <= cy1; cy++) for (let cx = cx0; cx <= cx1; cx++) add(cy * CELLS_ACROSS + cx, l, seen);
    }
  }
  return cells;
}

/** The plan's lines by the squares of `LINE_CELL` tiles they pass through, made again when the plan has more of them. */
export class LineIndex {
  readonly #lines: () => readonly Line[];
  #cells: { count: number; cells: Map<number, Line[]> } = { count: -1, cells: new Map() };

  constructor(lines: () => readonly Line[]) {
    this.#lines = lines;
  }

  /** The lines that pass through the squares a box of tiles touches; every line where the box spans more squares than there are lines, which is quicker than looking in each. */
  near(box: Bounds): Line[] {
    const all = this.#lines();
    const [cx0, cx1] = [Math.floor(box.x0 / LINE_CELL), Math.floor(box.x1 / LINE_CELL)];
    const [cy0, cy1] = [Math.floor(box.y0 / LINE_CELL), Math.floor(box.y1 / LINE_CELL)];
    if ((cx1 - cx0 + 1) * (cy1 - cy0 + 1) > all.length) return [...all];
    if (all.length !== this.#cells.count) this.#cells = { count: all.length, cells: cellsOf(all) };
    const near = new Set<Line>();
    for (let cy = cy0; cy <= cy1; cy++)
      for (let cx = cx0; cx <= cx1; cx++)
        for (const l of this.#cells.cells.get(cy * CELLS_ACROSS + cx) ?? []) near.add(l);
    return [...near];
  }
}
