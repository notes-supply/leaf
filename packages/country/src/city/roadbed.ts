import { type Piece, ROAD_HALF, type World } from "@sequoia-leaf/world";

import type { Crossing } from "./crossings.ts";

interface Stretch {
  piece: Piece;
  half: number;
}
const block = (x: number) => Math.floor(x / 32);
function on(piece: Piece, x: number, y: number, r: number) {
  if ("line" in piece) {
    const [a, b, c, d] = piece.line;
    const dx = c - a,
      dy = d - b;
    const t = Math.max(0, Math.min(1, ((x - a) * dx + (y - b) * dy) / (dx * dx + dy * dy || 1)));
    return (x - a - t * dx) ** 2 + (y - b - t * dy) ** 2 <= r * r;
  }
  const [cx, cy, radius, begin, end] = piece.arc;
  if (Math.abs(Math.hypot(x - cx, y - cy) - radius) > r) return false;
  const mid = (begin + end) / 2;
  const angle = Math.atan2(y - cy, x - cx) - mid;
  const half = Math.abs(end - begin) / 2;
  const a = mid + Math.min(half, Math.max(-half, Math.atan2(Math.sin(angle), Math.cos(angle))));
  return (x - cx - radius * Math.cos(a)) ** 2 + (y - cy - radius * Math.sin(a)) ** 2 <= r * r;
}

export class Roadbed {
  readonly #blocks = new Map<number, Stretch[]>();
  constructor(world: World, bridges: readonly Crossing[] = []) {
    const links = bridges.map(
      ({ land, isle }) => ({ kind: "road", pieces: [{ line: [land.x, land.y, isle.x, isle.y] }] }) as const,
    );
    for (const edge of [...world.edges, ...links]) {
      const half = ROAD_HALF[edge.kind];
      if (!half) continue;
      for (const piece of edge.pieces) {
        let x0: number, x1: number, y0: number, y1: number;
        if ("line" in piece) {
          const [a, b, c, d] = piece.line;
          x0 = Math.min(a, c);
          x1 = Math.max(a, c);
          y0 = Math.min(b, d);
          y1 = Math.max(b, d);
        } else {
          const [x, y, r] = piece.arc;
          x0 = x - r;
          x1 = x + r;
          y0 = y - r;
          y1 = y + r;
        }
        const stretch = { piece, half };
        for (let i = block(x0 - half); i <= block(x1 + half); i++)
          for (let j = block(y0 - half); j <= block(y1 + half); j++) {
            const id = j * 65536 + i;
            const list = this.#blocks.get(id);
            if (list) list.push(stretch);
            else this.#blocks.set(id, [stretch]);
          }
      }
    }
  }
  covers(x: number, y: number, margin = 0): boolean {
    const candidates = this.#blocks.get(block(x) + 65536 * block(y));
    if (candidates)
      for (const { piece, half } of candidates) if (half > margin && on(piece, x, y, half - margin)) return true;
    return false;
  }
}
