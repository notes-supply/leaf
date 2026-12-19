/** The same road at every magnification. Distances are in steps across and
 * branches down. On an upright phone the road runs down the page instead. */
import type { Goal } from "@sequoia-leaf/factory";

import type { Stage } from "./branches.ts";

export interface Point {
  readonly x: number;
  readonly y: number;
}
export interface Size {
  readonly width: number;
  readonly height: number;
}

export interface Band {
  readonly tier: number;
  readonly start: number;
  readonly length: number;
}

export interface Paper extends Size {
  readonly places: ReadonlyMap<Goal, Point>;
  readonly forks: ReadonlySet<Point>;
  readonly joins: ReadonlySet<Point>;
  readonly bands: readonly Band[];
  readonly lock: Point | null;
  readonly vertical: boolean;
}

const extent = (stage: Stage) => Math.max(0, ...stage.steps.map((s) => Math.abs(s.row)));

export function paperFor(stages: readonly Stage[], beyond: boolean, vertical: boolean): Paper {
  const point = (column: number, row: number): Point => (vertical ? { x: row, y: column } : { x: column, y: row });
  const places = new Map<Goal, Point>();
  const exits = new Set<Goal>();
  const forks = new Set<Point>();
  const joins = new Set<Point>();
  const bands: Band[] = [];
  const half = Math.max(1, ...stages.map(extent));
  const middle = half + 0.7;
  let start = 0;
  for (const stage of stages) {
    // Let shorter forks use some of the space above and below the trunk.
    const spacing = Math.min(vertical ? 1 : 1.2, half / Math.max(1, extent(stage)));
    const length = stage.width + 0.25;
    bands.push({ tier: stage.tier, start, length });
    for (const step of stage.steps) {
      const at = point(start + 0.625 + step.column, middle + spacing * step.row);
      places.set(step.goal, at);
      if (step.parents.length > 1) joins.add(at);
      for (const g of step.parents) {
        const from = places.get(g);
        if (from && exits.has(g)) forks.add(from);
        exits.add(g);
      }
    }
    start += length;
  }
  // Withhold both the names and the number of tiers still to come.
  const lock = beyond ? point(start + 0.625, middle) : null;
  const end = point(start + (beyond ? 1.25 : 0), 2 * middle);
  return { places, forks, joins, bands, lock, width: end.x, height: end.y, vertical };
}

/** The parent keeps its row until the last gutter before a join.
 * Long side requirements run outside the intervening tiers. Enter the
 * step from above or below, using the next gutter when a neighbour is in the way. */
export function elbows(paper: Paper, from: Point, to: Point): Point[] {
  const along = paper.vertical ? "y" : "x";
  const across = paper.vertical ? "x" : "y";
  const point = (c: number, r: number): Point => (paper.vertical ? { x: r, y: c } : { x: c, y: r });
  const a = from[along];
  const b = to[along];
  const first = from[across];
  const last = to[across];
  const mid = (paper.vertical ? paper.width : paper.height) / 2;
  const between = paper.bands.some((band) => a < band.start && band.start < b);
  if (!between || first === mid) {
    if (first === last) return [from, to];
    // A fork into a join in the same gutter looks like a four-way
    // crossing. Use the gap between the rows instead.
    if (b - a === 1 && paper.forks.has(from) && paper.joins.has(to)) {
      if (
        ![...paper.places.values()].some(
          (p) => (p[along] === a || p[along] === b) && (first - p[across]) * (last - p[across]) < 0,
        )
      ) {
        const half = (first + last) / 2;
        return [from, point(a, half), point(b, half), to];
      }
    }
    const bend = b - a <= 1.25 ? (a + b) / 2 : b - 0.5;
    return [from, point(bend, first), point(bend, last), to];
  }
  const span = [...paper.places.values()].filter((p) => a <= p[along] && p[along] <= b);
  const rows = span.map((p) => p[across]);
  const edge = first < mid ? Math.min(...rows) - 0.58 : Math.max(...rows) + 0.58;
  const out = (col: number, row: number) =>
    span.some((p) => col === p[along] && (row - p[across]) * (edge - p[across]) < 0) ? col + 0.5 : col;
  const enter = out(a, first);
  const exit = out(b, last);
  return [from, point(enter, first), point(enter, edge), point(exit, edge), point(exit, last), to];
}

export interface Camera extends Point {
  readonly zoom: number;
  readonly pitch: Size;
}

export interface Lens {
  readonly window: Size;
  readonly size: Size;
  readonly near: Size;
  readonly fit: number;
  readonly far: Size;
}

export function lensFor(paper: Size, room: Size, unit: number, vertical: boolean): Lens {
  // The phone's narrow lane limits the card width. Keep the same aspect
  // ratio as the desktop grid so its neighbours stay in sight at full zoom.
  const near = { width: unit * (vertical ? 106 : 121), height: unit * (vertical ? 62 : 70) };
  const far = {
    width: Math.min(near.width, room.width / paper.width),
    height: Math.min(near.height, room.height / paper.height),
  };
  return { window: room, size: paper, near, far, fit: Math.min(far.width / near.width, far.height / near.height) };
}

export const middleOf = (area: Size): Point => ({ x: area.width / 2, y: area.height / 2 });
export const screenAt = (c: Camera, p: Point): Point => ({
  x: c.x + p.x * c.pitch.width,
  y: c.y + p.y * c.pitch.height,
});
export const paperAt = (c: Camera, p: Point): Point => ({
  x: (p.x - c.x) / c.pitch.width,
  y: (p.y - c.y) / c.pitch.height,
});

// Allow the first and last steps to reach the middle, but keep the
// paper in reach when dragging beyond either end of the road.
const place = (wanted: number, space: number, length: number, step: number) => {
  const edge = Math.min(space / 2, step);
  return Math.max(edge - length * step, Math.min(space - edge, wanted));
};

/** The two axes fill the available space at fit and return to the kit's
 * natural proportions at reading distance. An anchor on the paper stays
 * under the pointer or the moving midpoint of two fingers throughout. */
export function look(lens: Lens, scale: number, anchor: Point, at: Point): Camera {
  const zoom = Math.max(lens.fit, Math.min(1.85, scale));
  const amount = zoom < 1 ? Math.log(zoom) / Math.log(lens.fit) : 0;
  const pitch = (near: number, far: number) => (zoom >= 1 ? near * zoom : near * Math.pow(far / near, amount));
  const width = pitch(lens.near.width, lens.far.width);
  const height = pitch(lens.near.height, lens.far.height);
  return {
    zoom,
    pitch: { width, height },
    x: place(at.x - anchor.x * width, lens.window.width, lens.size.width, width),
    y: place(at.y - anchor.y * height, lens.window.height, lens.size.height, height),
  };
}

export const studyTile: Size = { width: 76, height: 50 };
export const nameScale = 1.35;

function zoomFor(lens: Lens, axis: keyof Size, pitch: number) {
  const near = lens.near[axis];
  const far = lens.far[axis];
  if (pitch >= near) return pitch / near;
  if (pitch <= far) return lens.fit;
  return lens.fit ** (Math.log(pitch / near) / Math.log(far / near));
}

export function frameDrawing(lens: Lens, scale: number, p: Point, vertical: boolean): Camera {
  const centre = middleOf(lens.window);
  const axis = vertical ? "x" : "y";
  const size = vertical ? "width" : "height";
  const branch = p[axis] - lens.size[size] / 2;
  const fit = zoomFor(lens, size, lens.window[size] / (Math.abs(branch) + 1));
  const readable = Math.max(
    zoomFor(lens, "width", studyTile.width * nameScale),
    zoomFor(lens, "height", studyTile.height * nameScale),
  );
  const c = look(lens, Math.min(scale, Math.max(fit, readable)), p, centre);
  const room = Math.max(0, centre[axis] - c.pitch[size] / 2);
  const shift = (branch * c.pitch[size]) / 2;
  return { ...c, [axis]: c[axis] + Math.max(-room, Math.min(shift, room)) };
}

export const fitPaper = (lens: Lens): Camera => look(lens, lens.fit, middleOf(lens.size), middleOf(lens.window));
