import type { Dir } from "@sequoia-leaf/kit/skin.ts";
import { clamp, dist, type Pt } from "@sequoia-leaf/kit/util.ts";
import { piece, place, PLACES, pondD } from "@sequoia-leaf/town/map/map.ts";
import type { PlaceId } from "@sequoia-leaf/town/map/rows.ts";

import { gateOut, gateway } from "./doorways.ts";
import { type Actor, hooks } from "./game.ts";
import { type GameId, isGame } from "./games.ts";
import type { Door } from "./touch.ts";
import { openPanel } from "./ui.ts";

const fire = () => piece("fire");

const AT: Partial<Record<PlaceId, (m: Actor) => boolean>> = {
  fire: (m) => m.seat?.at === "fire" || dist(m.x, m.y, fire().x, fire().y - 3) < 30,
  pond: (m) => pondD(m.x, m.y) < 13,
  table: (m) => m.seat?.at === "table",
};

export function makeTownDoors(goIn: (id: GameId) => void): readonly Door[] {
  return PLACES.map((pl) => {
    const game = isGame(pl.id) ? pl.id : null;
    return Object.assign({}, pl, {
      reach: pl.id === "fire" ? 10 : 22,
      box: pl.id === "camp" ? campGate() : pl.id === "country" ? gateway() : undefined,
      at: AT[pl.id],
      use: () => openPanel(pl.id),
      enter: game
        ? () => goIn(game)
        : pl.id === "camp" || pl.id === "grove"
          ? () => hooks.go({ to: pl.id === "camp" ? "camp" : "grove" })
          : undefined,
    });
  });
}

function campGate(): { x: number; y: number; w: number; h: number } {
  const g = piece("gate");
  return { x: g.x - 14, y: g.y - 26, w: 28, h: 28 };
}

export function fadeAt(game: GameId, y: number, threshold: number): number | null {
  if (game === "works") return clamp((y - threshold) / 5, 0, 1);
  return game === "country" ? clamp((gateOut().y - y) / 8, 0, 1) : null;
}

export function walkThrough(game: GameId, threshold: number): { dir: Dir; to: Pt } | null {
  if (game === "works") return { dir: 3, to: { x: place("works").stand.x, y: threshold } };
  return game === "country" ? { dir: 0, to: gateOut() } : null;
}

export function walkBack(game: "works" | "country", threshold: number): { from: Pt; dir: Dir; to: Pt } {
  const { stand } = place(game);
  if (game === "works") return { from: { x: stand.x, y: threshold }, dir: 0, to: { ...stand } };
  return { from: gateOut(), dir: 3, to: { ...stand } };
}
