import type { Pt } from "@sequoia-leaf/kit/util.ts";
import { piece } from "@sequoia-leaf/town/map/map.ts";

import type { GameId } from "./games.ts";
import { table } from "./town.ts";

export function doorwayOf(game: GameId): Pt {
  if (game === "table") return { x: table.x, y: table.y - 19 };
  const p = piece(game === "works" ? "works" : "country-gate");
  return game === "works" ? { x: p.x + 29, y: p.y - 16 } : { x: p.x, y: p.y - 20 };
}

export function gateway(): { x: number; y: number; w: number; h: number } {
  const g = piece("country-gate");
  return { x: g.x - 14, y: g.y - 32, w: 28, h: 34 };
}

export function inGateway(p: Pt): boolean {
  const b = gateway();
  return p.x >= b.x && p.x < b.x + b.w && p.y >= b.y && p.y < b.y + b.h;
}

export function gateOut(): Pt {
  const g = piece("country-gate");
  return { x: g.x, y: g.y + 1 };
}
