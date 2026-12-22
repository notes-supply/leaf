import { approachRoads, type HighStreet, trace } from "./high-street.ts";
import { bends, type Diversion, regradeRoads } from "./lanes.ts";
import type { RegionFile } from "./regions.ts";
import { type Point, SIZE, type Town } from "./world.ts";

export { bends, regradeRoads };

const ROAD = 5;
export const SETTS = 0xf3;
export const PAVEMENT = 0xe3;
export const VERGE = 0xd0;
const groundKind = (b: number | undefined) => (b ?? 4) & 15;
const middleOf = ({ square: q }: Town): Point => ({ x: q.x + Math.floor(q.w / 2), y: q.y + Math.floor(q.h / 2) });

function meadowEdges(
  land: Uint8Array,
  plots: Uint8Array,
  stride: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
) {
  const edges: number[] = [];
  for (let y = Math.max(3, y0); y < y1 && y < stride - 3; y++)
    for (let x = Math.max(3, x0); x < x1 && x < stride - 3; x++) {
      const k = x + y * stride;
      if (plots[k] || groundKind(land[k]) !== 1) continue;
      let woods = 0,
        edge = false;
      for (let b = -3; b <= 3; b++)
        for (let a = -3; a <= 3; a++) {
          const t = land[k + a + b * stride];
          if (groundKind(t) === 1) woods++;
          if (t === PAVEMENT || t === VERGE || t === SETTS || groundKind(t) === ROAD) edge = true;
        }
      if (edge && woods < 28) edges.push(k);
    }
  for (const k of edges) land[k] = 0;
}

function approaches(street: HighStreet, ground: Uint8Array, sites: Uint8Array, stride: number, left = 0, top = 0) {
  const t = street.town,
    q = t.square,
    c = middleOf(t);
  const a = (x: number, y: number) => (y - top) * stride + x - left;
  const rx = q.w / 2 + 12,
    ry = q.h / 2 + 12;
  const hedges = () => {
    if (stride === SIZE)
      meadowEdges(
        ground,
        sites,
        stride,
        c.x - left - rx - 7,
        c.y - top - ry - 7,
        c.x - left + rx + 7,
        c.y - top + ry + 7,
      );
  };
  hedges();
  for (let dy = -ry; dy < ry; dy++)
    for (let dx = -rx; dx < rx; dx++) {
      const i = a(c.x + dx, c.y + dy),
        k = groundKind(ground[i]);
      if (sites[i]) continue;
      if (k === 5 && ![1, 2].includes((ground[i] ?? 0) >> 4)) ground[i] = 0;
      if (Math.abs(dx + 0.5) > q.w / 2 || Math.abs(dy + 0.5) > q.h / 2 || !(k === 12 || ground[i] === 3)) continue;
      const wave = Math.sin((dx + dy) * 0.51 + t.id) * 0.7 + Math.sin(dy * 0.96 + t.id * 0.4) * 0.36;
      const u = dx + 0.5,
        v = dy + 0.5;
      const crossing = Math.hypot((u + 2.6 * Math.cos(t.id)) * 0.69, v - 2.6) - 3.4;
      const bank = Math.abs(u + v * 0.78 - 1.6 * Math.sin(t.id)) - 1.4;
      const d = Math.min(crossing, v < 3 ? bank : Infinity) + wave;
      ground[i] = d < -0.54 ? SETTS : d < 0.22 ? PAVEMENT : VERGE;
    }
  trace(street, (x, y, d, through) => {
    const i = a(x, y),
      g = ground[i] ?? 4;
    if (sites[i] || [4, 7, 8, 10].includes(groundKind(g))) return;
    if (through && d <= 1.09) {
      ground[i] = 53;
      return;
    }
    if (groundKind(g) === 5) return;
    const wear = d + 0.26 * Math.sin(x * 1.07 + y * 0.29) + 0.32 * Math.cos(y * 0.87 - x * 0.26);
    if (wear < 1.17) ground[i] = SETTS;
    else if (wear < 1.85 && g !== SETTS) ground[i] = PAVEMENT;
  });
  hedges();
}

export interface RoadPlan {
  left: number;
  top: number;
  changes: readonly Diversion[];
  towns: readonly HighStreet[];
}
export function roadsOf(file: RegionFile): RoadPlan {
  return {
    left: file.at[0],
    top: file.at[1],
    changes: bends(file),
    towns: file.towns.map((town) => approachRoads(file, town)),
  };
}
export function surfaceRoads(plan: RoadPlan, ground: Uint8Array, sites: Uint8Array, size: number) {
  regradeRoads(plan.changes, ground, sites, size, plan.left, plan.top);
  for (const town of plan.towns) approaches(town, ground, sites, size, plan.left, plan.top);
}
