/** The page maps the art pixels under a finger or a pair of feet to tiles
 * in Leaf’s room plan. */
import {
  type Change,
  type Decor,
  obstruction,
  occupant,
  type Room,
  SHELLS,
  type Tile,
} from "@sequoia-leaf/core/interiors.ts";
import type { Solid } from "@sequoia-leaf/factory";

import { TILE } from "../art/belts.ts";

export interface InHand {
  kind: Decor;
  turned: boolean;
  index: number;
}

export function drop(room: number, tool: InHand, p: Tile): Change {
  const { kind, turned, index } = tool;
  const { x, y } = p;
  return index < 0 ? { action: "place", room, kind, x, y, turned } : { action: "move", room, index, x, y, turned };
}

/** Tall furniture overlaps the square just behind it. Prefer the footprint,
 * but let a press on a lampshade or the top shelf reach the same object. */
export function hit(room: Room, tile: Tile, pixel: Tile) {
  const index = occupant(room, tile);
  if (index !== -1) return index;
  if (pixel.y % TILE >= 5) {
    const upper = occupant(room, { x: tile.x, y: tile.y + 1 });
    const kind = room.items[upper]?.kind;
    if (kind && ["lamp", "bookcase", "citrus", "easel", "globe", "gramophone", "aquarium", "fern"].includes(kind))
      return upper;
  }
  return occupant(room, tile, true);
}

export function footing(room: Room, rev: number): Solid {
  const { w, h } = SHELLS[room.kind];
  const tiles = Array.from({ length: w * h }, (_, i) => {
    const p = { x: i % w, y: Math.floor(i / w) };
    return occupant(room, p) >= 0 || obstruction(room, p) ? "occupied" : null;
  });
  return {
    version: () => rev,
    at: (x, y) =>
      x < 0 || y < 0 || x >= w * TILE || y >= h * TILE
        ? "wall"
        : (tiles[Math.floor(y / TILE) * w + Math.floor(x / TILE)] ?? null),
  };
}
