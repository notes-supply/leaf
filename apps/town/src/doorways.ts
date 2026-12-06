/**
 * Where the view closes in as the member goes into each game, and opens out as they come back: the
 * Works' doorway, the stump's board, and while the country is open its gate (`country-gate`, which the
 * town has only then: asked for only as it is gone through). And the bottom of the country's gate,
 * where the member fades going out and appears coming back in.
 */
import type { Pt } from "@sequoia-leaf/kit/util.ts";
import { piece } from "@sequoia-leaf/town/map/map.ts";

import type { GameId } from "./games.ts";
import { table } from "./town.ts";

/** The doorway of a game's place in town. */
export function doorwayOf(game: GameId): Pt {
  if (game === "table") return { x: table.x, y: table.y - 19 };
  const p = piece(game === "works" ? "works" : "country-gate");
  return game === "works" ? { x: p.x + 29, y: p.y - 16 } : { x: p.x, y: p.y - 20 };
}

/** The country's gate's ground, the way through it under its beam: a press there walks the member out. */
export function gateway(): { x: number; y: number; w: number; h: number } {
  const g = piece("country-gate");
  return { x: g.x - 14, y: g.y - 32, w: 28, h: 34 };
}

/** Whether somebody is in the country's gate, under its beam. */
export function inGateway(p: Pt): boolean {
  const b = gateway();
  return p.x >= b.x && p.x < b.x + b.w && p.y >= b.y && p.y < b.y + b.h;
}

/** The way through the country's gate, at the town's bottom edge: where the member fades out, and appears coming back in. */
export function gateOut(): Pt {
  const g = piece("country-gate");
  return { x: g.x, y: g.y + 1 };
}
