/**
 * A game's card in town: what it is, what is waiting there, and the way in (`GAMES`): the Works', the
 * stump's, and while the country is open its gate's.
 */
import { el, shown } from "@sequoia-leaf/kit/dom.ts";

import { hooks } from "./game.ts";
import { type GameId, GAMES } from "./games.ts";
import { button, slot } from "./hud.ts";
import { town } from "./leaf.ts";
import { icon } from "./sprites.ts";

/** A game's card: what it is, what is waiting there, and the way in. */
export function doorCard(id: GameId): (body: HTMLElement) => null {
  return (body) => {
    const game = GAMES[id];
    const go = button("wide", [game.go], () => {
      hooks.go({ to: "game", game: id });
    });
    go.dataset.first = "";
    body.append(
      el("div", "k-row", {}, slot(shown(icon(id), 2), 34), el("div", "k-grow k-read", { text: game.about })),
      el("div", "k-paper", {}, el("div", "k-read", { text: game.waiting(town().doors) })),
      go,
    );
    return null;
  };
}
