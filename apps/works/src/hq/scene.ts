/** The floor and shadows change when somebody edits this room. The people,
 * fish and other small moving things share one pass ordered by their feet. */
import {
  type Building,
  type Fitting,
  FITTINGS,
  footprint,
  obstruction,
  occupant,
  REPAIRS,
  type Room,
  SHELLS,
  type Tile,
} from "@sequoia-leaf/core/interiors.ts";
import type { Solid } from "@sequoia-leaf/factory";
import { GOLD, INK } from "@sequoia-leaf/kit/palette.ts";
import { R } from "@sequoia-leaf/kit/pix.ts";
import { type Ctx } from "@sequoia-leaf/kit/util.ts";

import { TILE } from "../art/belts.ts";
import { corners, SIDE, TOP } from "../interiors/floor.ts";
import { cast, centre, paint } from "./furniture.ts";
import { garden, rubble } from "./glass.ts";
import { workfloor } from "./workfloor.ts";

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

export function marks(g: Ctx, piece: Fitting, blocked = false) {
  const { w, h } = footprint(piece);
  for (let i = 0; i < w; i++)
    for (let j = 0; j < h; j++) corners(g, (piece.x + i) * TILE, (piece.y + j) * TILE, blocked);
}

export function repairMarker(g: Ctx, p: Tile, t: number) {
  const x = p.x * TILE,
    y = p.y * TILE - 23 + Math.round(1.5 * Math.sin(t * 4));
  R(g, x - 4, y - 4, 9, 10, INK);
  R(g, x - 5, y - 3, 11, 8, INK);
  R(g, x - 4, y - 3, 9, 7, GOLD[1]);
  R(g, x - 3, y - 4, 7, 9, GOLD[1]);
  R(g, x - 1, y + 5, 3, 2, GOLD[1]);
  R(g, x, y - 3, 1, 4, INK);
  R(g, x, y + 2, 1, 1, INK);
}

export interface Actor {
  readonly y: number;
  draw(): void;
}

export function scene(plan: Building, at: number, seed: number) {
  const room = plan.rooms[at];
  if (!room) throw new Error("Missing room");
  const { w } = SHELLS[room.kind];
  const floor = workfloor(plan, at, seed);
  const base = floor.getContext("2d");
  if (!base) throw new Error("No canvas");
  base.setTransform(1, 0, 0, 1, SIDE, TOP);
  const items = room.items.map((piece, index) => ({ piece, index, ...centre(piece) }));

  const props = items.filter((a) => !FITTINGS[a.piece.kind].flat).toSorted((a, b) => a.y - b.y);
  for (const a of props) cast(base, a.piece, a.x, a.y);
  for (const fault of room.damage) rubble(base, fault);
  return {
    floor,
    draw(g: Ctx, t: number, actors: readonly Actor[], selected = -1) {
      let next = 0;
      for (const a of props) {
        while ((actors[next]?.y ?? Infinity) < a.y) actors[next++]?.draw();
        paint(g, a.piece, a.x, a.y, t);
      }
      while (next < actors.length) actors[next++]?.draw();
      garden(g, room, (w * TILE) / 2, t);
      const item = room.items[selected];
      if (item) marks(g, item);
      for (const fault of room.damage) repairMarker(g, REPAIRS[fault], t);
    },
  };
}
