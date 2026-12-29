import { fit } from "./lay.ts";
import type { RegionFile, XY } from "./regions.ts";
import { type Edge, type Piece, pieceLength, ROAD_HALF, ROAD_UNDER, roadOver } from "./world.ts";

export interface Diversion {
  index: number;
  before: Edge;
  after: Edge;
}

const plans = new WeakMap<RegionFile, Diversion[]>();

export function bends(file: RegionFile): Diversion[] {
  const planned = plans.get(file);
  if (planned) return planned;
  const gates = new Set(file.sites.map((s) => s.node));
  const forks = new Map<number, number>();
  for (const e of file.edges) for (const id of [e.a, e.b]) forks.set(id, (forks.get(id) ?? 0) + 1);
  const loose = (node: number) => !gates.has(node) && (forks.get(node) ?? 0) >= 3;
  const changes: Diversion[] = [];
  for (const [index, before] of file.edges.entries()) {
    if (before.kind === "square") continue;
    const half = ROAD_HALF[before.kind];
    const pieces: Piece[] = [];
    for (const [i, p] of before.pieces.entries()) {
      const start = i === 0 && loose(before.a),
        end = i === before.pieces.length - 1 && loose(before.b);
      pieces.push(...bow(file, half, p, start, end));
    }
    if (pieces.length !== before.pieces.length) changes.push({ index, before, after: { ...before, pieces } });
  }
  plans.set(file, changes);
  return changes;
}

function bow(file: RegionFile, half: number, p: Piece, start: boolean, end: boolean): Piece[] {
  const span = pieceLength(p);
  if (!("line" in p) || span < (start || end ? 10 : 18)) {
    return [p];
  }
  const [x, y, u, v] = p.line;
  const dx = (u - x) / span,
    dy = (v - y) / span;
  const margin = Math.min(5, span * 0.095);
  const room = margin + half + 0.6;
  const nearby = file.sites.filter(
    (q) =>
      q.x < Math.max(x, u) + room &&
      q.x + q.w > Math.min(x, u) - room &&
      q.y < Math.max(y, v) + room &&
      q.y + q.h > Math.min(y, v) - room,
  );
  const put = (d: number, offset = 0): XY => [x + dx * d - dy * offset, y + dy * d + dx * offset];
  const seed = x * 0.217 + y * 0.37 + u * 1.713 - v * 0.577;
  const lead = Math.min(4, span * 0.18);
  const points: XY[] = [[x, y]];
  if (!start) points.push(put(lead));
  const n = Math.max(1, Math.round(span / 22));
  for (let j = 1; j <= n; j++) {
    const d = (span * (j + 0.17 * Math.sin(seed - j * 1.532))) / (n + 1);
    const [px, py] = put(d);
    let width = margin;
    for (const t of file.towns) {
      const q = t.square;
      const distance = Math.hypot(q.x + q.w / 2 - px, q.y + q.h / 2 - py);
      const reach = t.kind === "capital" ? 550 : 135;
      if (distance < reach) width = Math.min(width, 0.8);
    }
    let left = width,
      right = width;
    for (const q of nearby) {
      const ex = Math.max(q.x - px, Math.min(0, q.x + q.w - px));
      const ey = Math.max(q.y - py, Math.min(0, q.y + q.h - py));
      const free = Math.max(0, Math.hypot(ex, ey) - half - 1.6);
      const normal = dx * ey - dy * ex;
      if (normal >= 0) right = Math.min(right, free);
      if (normal <= 0) left = Math.min(left, free);
    }
    const drift = Math.sin(seed + j * 1.32) * 0.78 + Math.cos(seed * 0.6 + j * 2.85) * 0.22;
    const toRight = drift > 0 ? right > left * 0.25 : left < right * 0.25;
    points.push(put(d, (toRight ? right : -left) * (0.4 + 0.6 * Math.abs(drift))));
  }
  if (!end) points.push(put(span - lead));
  points.push([u, v]);
  const crosses = nearby.some((q) => {
    if (
      points.every(([a]) => a <= q.x - half) ||
      points.every(([a]) => a >= q.x + q.w + half) ||
      points.every(([, b]) => b <= q.y - half) ||
      points.every(([, b]) => b >= q.y + q.h + half)
    )
      return false;
    const clearance = (q.w * Math.abs(dy) + q.h * Math.abs(dx)) / 2 + half;
    const side = ([a, b]: XY) => dx * (b - q.y - q.h / 2) - dy * (a - q.x - q.w / 2);
    return !points.every((p) => side(p) >= clearance) && !points.every((p) => side(p) <= -clearance);
  });
  if (crosses) {
    if (span < 35) return [p];
    const [ax, ay] = put(span / 2);
    const first = bow(file, half, { line: [x, y, ax, ay] }, start, false);
    const last = bow(file, half, { line: [ax, ay, u, v] }, false, end);
    return first.length === 1 && last.length === 1 ? [p] : [...first, ...last];
  }
  const way = fit(points, [5, 36]);
  return way.length > 1 ? way : [p];
}

export function regradeRoads(
  changes: readonly Diversion[],
  ground: Uint8Array,
  sites: Uint8Array,
  size: number,
  left: number,
  top: number,
  junctions: readonly Edge[] = [],
) {
  const stroke = (edge: Edge, lift: boolean) => {
    const half = ROAD_HALF[edge.kind] + (lift ? 0.68 : 0.03);
    const dab = (x: number, y: number) => {
      const bank = lift
        ? half
        : half +
          2.45 +
          1.15 * Math.sin((x + left) * 0.145 + (y + top) * 0.178) +
          0.58 * Math.cos((x + left) * 0.49 - (y + top) * 0.352);
      for (let j = Math.max(0, Math.floor(y - bank)); j <= y + bank && j < size; j++) {
        for (let i = Math.max(0, Math.floor(x - bank)); i <= x + bank && i < size; i++) {
          const a = j * size + i;
          const gap = (i + 0.5 - x) ** 2 + (j + 0.5 - y) ** 2;
          if (sites[a] || gap > bank * bank) continue;
          const old = ground[a] ?? 0;
          if (lift) {
            if ((old & 15) === 5) ground[a] = ROAD_UNDER[old >> 4] ?? old;
          } else if ((old & 15) !== 5) {
            const soil = (old & 15) === 1 || (old & 15) === 11 ? 0 : old;
            if (gap <= half * half) ground[a] = 5 | (roadOver(soil) << 4);
            else if (old !== soil) ground[a] = soil;
          }
        }
      }
    };
    for (const p of edge.pieces) {
      const steps = Math.max(1, Math.ceil(pieceLength(p) * 2));
      if ("line" in p) {
        const [x, y, u, v] = p.line;
        for (let j = 0; j <= steps; j++) dab(x - left + ((u - x) * j) / steps, y - top + ((v - y) * j) / steps);
      } else {
        const [x, y, r, a, b] = p.arc;
        for (let j = 0; j <= steps; j++) {
          const theta = a + ((b - a) * j) / steps;
          dab(x - left + r * Math.cos(theta), y - top + r * Math.sin(theta));
        }
      }
    }
  };
  for (const { before } of changes) stroke(before, true);
  for (const { after } of changes) stroke(after, false);
  for (const lane of junctions) stroke(lane, false);
}
