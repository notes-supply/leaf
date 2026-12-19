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
      const span = pieceLength(p);
      if (!("line" in p) || span < (start || end ? 10 : 28)) {
        pieces.push(p);
        continue;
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
        for (const q of nearby) {
          const clearance = Math.max(q.x - px, px - q.x - q.w, q.y - py, py - q.y - q.h);
          width = Math.min(width, Math.max(0, clearance - half - 2));
        }
        const drift = Math.sin(seed + j * 1.32) * 0.78 + Math.cos(seed * 0.6 + j * 2.85) * 0.22;
        const bend = width * (drift < 0 ? -1 : 1) * (0.4 + 0.6 * Math.abs(drift));
        points.push(put(d, bend));
      }
      if (!end) points.push(put(span - lead));
      points.push([u, v]);
      const way = fit(points, [5, 36]);
      if (way.length < 2) pieces.push(p);
      else pieces.push(...way);
    }
    if (pieces.length !== before.pieces.length) changes.push({ index, before, after: { ...before, pieces } });
  }
  plans.set(file, changes);
  return changes;
}

export function relayRoads(
  changes: readonly Diversion[],
  ground: Uint8Array,
  sites: Uint8Array,
  size: number,
  left: number,
  top: number,
) {
  const stroke = (edge: Edge, lift: boolean) => {
    const half = ROAD_HALF[edge.kind] + (lift ? 0.68 : 0.03);
    const dab = (x: number, y: number) => {
      for (let j = Math.max(0, Math.floor(y - half)); j <= y + half && j < size; j++) {
        for (let i = Math.max(0, Math.floor(x - half)); i <= x + half && i < size; i++) {
          const a = j * size + i;
          if (sites[a] || (i + 0.5 - x) ** 2 + (j + 0.5 - y) ** 2 > half * half) continue;
          const old = ground[a] ?? 0;
          if (lift) {
            if ((old & 15) === 5) ground[a] = ROAD_UNDER[old >> 4] ?? old;
          } else if ((old & 15) !== 5) ground[a] = 5 | (roadOver(old) << 4);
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
}
