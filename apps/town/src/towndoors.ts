import { dist, type Pt } from "@sequoia-leaf/kit/util.ts";
import { piece, PLACES, pondD } from "@sequoia-leaf/town/map/map.ts";
import type { PlaceId } from "@sequoia-leaf/town/map/rows.ts";

import { type Actor, hooks } from "./game.ts";
import { type GameId, isGame } from "./games.ts";
import type { Door } from "./touch.ts";
import { table } from "./town.ts";
import { openPanel, showCritters } from "./ui.ts";

const fire = () => piece("fire");

const AT: Partial<Record<PlaceId, (m: Actor) => boolean>> = {
  fire: (m) => m.seat?.at === "fire" || dist(m.x, m.y, fire().x, fire().y - 3) < 30,
  pond: (m) => pondD(m.x, m.y) < 13,
  table: (m) => m.seat?.at === "table",
};

export function makeTownDoors(goIn: (id: GameId) => void): readonly Door[] {
  return PLACES.map((pl) => {
    const { id } = pl;
    const game = isGame(id) ? id : null;
    return Object.assign({}, pl, {
      reach: id === "fire" ? 10 : 22,
      box: id === "camp" ? campGate() : undefined,
      at: AT[id],
      // The Hollow has no card: at its door Critters opens, as from the dock.
      use: id === "hollow" ? showCritters : () => openPanel(id),
      enter: game
        ? () => goIn(game)
        : id === "camp" || id === "grove"
          ? () => hooks.go({ to: id === "camp" ? "camp" : "grove" })
          : id === "hollow"
            ? showCritters
            : undefined,
    });
  });
}

function campGate(): { x: number; y: number; w: number; h: number } {
  const g = piece("gate");
  return { x: g.x - 14, y: g.y - 26, w: 28, h: 28 };
}

/** Where a game's door opens from: the Works' door, or over the stump. */
export function doorwayOf(game: GameId): Pt {
  if (game === "table") return { x: table.x, y: table.y - 19 };
  const p = piece("works");
  return { x: p.x + 29, y: p.y - 16 };
}
