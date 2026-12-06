/**
 * The town's doors (`touch.ts`): each place, where the member stands to use it, how near counts, the
 * ground that is the door itself (the camp gate's way through, the country's gate's), being at it some
 * other way (sitting at it, along the shore), what using it opens, and what walking on into it does:
 * through a game's door (the Works, the stump, the country's gate), down the trail, into the Grove.
 * And the walk through a door that is not a seat, out and back in, and how the member fades on it.
 */
import type { Dir } from "@sequoia-leaf/kit/skin.ts";
import { clamp, dist, type Pt } from "@sequoia-leaf/kit/util.ts";
import { piece, place, PLACES, pondD } from "@sequoia-leaf/town/map/map.ts";
import type { PlaceId } from "@sequoia-leaf/town/map/rows.ts";

import { gateOut, gateway } from "./doorways.ts";
import { type Actor, hooks } from "./game.ts";
import { type GameId, isGame } from "./games.ts";
import type { Door } from "./touch.ts";
import { openPanel } from "./ui.ts";

/** The fire, which somebody sitting by or standing near is at. */
const fire = () => piece("fire");

const AT: Partial<Record<PlaceId, (m: Actor) => boolean>> = {
  fire: (m) => m.seat?.at === "fire" || dist(m.x, m.y, fire().x, fire().y - 3) < 30,
  pond: (m) => pondD(m.x, m.y) < 13,
  table: (m) => m.seat?.at === "table",
};

export function makeTownDoors(goIn: (id: GameId, of?: string) => void): readonly Door[] {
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

/** The camp gate's way through, under its roof. */
function campGate(): { x: number; y: number; w: number; h: number } {
  const g = piece("gate");
  return { x: g.x - 14, y: g.y - 26, w: 28, h: 28 };
}

/**
 * How seen the member is going through a game's door at `y`: into the dark of the Works' doorway (its
 * threshold `threshold`), away down the road through the country's gate; null for the stump, a seat.
 */
export function fadeAt(game: GameId, y: number, threshold: number): number | null {
  if (game === "works") return clamp((y - threshold) / 5, 0, 1);
  return game === "country" ? clamp((gateOut().y - y) / 8, 0, 1) : null;
}

/** The walk through a game's door going in: which way the member faces, and where they walk to; none at the stump, a seat. */
export function walkThrough(game: GameId, threshold: number): { dir: Dir; to: Pt } | null {
  if (game === "works") return { dir: 3, to: { x: place("works").stand.x, y: threshold } };
  // On out through the country's gate, towards us, and away down the road.
  return game === "country" ? { dir: 0, to: gateOut() } : null;
}

/** The walk back out of a game's door (not the stump's): from where, facing which way, to where. */
export function walkBack(game: "works" | "country", threshold: number): { from: Pt; dir: Dir; to: Pt } {
  const { stand } = place(game);
  if (game === "works") return { from: { x: stand.x, y: threshold }, dir: 0, to: { ...stand } };
  return { from: gateOut(), dir: 3, to: { ...stand } };
}
