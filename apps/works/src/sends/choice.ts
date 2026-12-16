/** A choice of landing, or a warning before taking a dock up. */
import { dismantleIds, type Yard } from "@sequoia-leaf/factory";
import { dialog } from "@sequoia-leaf/kit/dialog.ts";
import { el } from "@sequoia-leaf/kit/dom.ts";
import { coinsText } from "@sequoia-leaf/kit/say.ts";

import { S } from "../state.ts";

interface Choice {
  label: string;
  choose: (() => void) | null;
}

export function dockChoice(title: string, words: string, choices: Choice[]): void {
  if (document.querySelector(".dock-shade")) return;
  const heading = el("h2", "k-title", { text: title });
  const list = el("div", "k-scroll", {}, el("p", "k-read", { text: words }));
  const cancel = el("button", "k-btn wood sm", { type: "button", text: "Cancel", onclick: close });
  const board = el("section", "k-panel moment dock-choice", {}, heading, list, cancel);
  const scrim = el("div", "k-scrim dock-shade", {}, board);
  scrim.dataset.cards = "";
  for (const { label, choose } of choices) {
    const button = el("button", "k-btn sm", {
      type: "button",
      text: label,
      onclick: () => {
        close();
        choose?.();
      },
    });
    button.disabled = !choose;
    list.append(button);
  }
  document.body.append(scrim);
  const done = dialog(board, heading, close);
  function close(): void {
    scrim.remove();
    done();
  }
}

/** Where a dock stands relative to the centre of its depot or house. */
export function dockPlace(y: Yard, tile: number): string {
  const x = (tile % y.land.w) - y.land.depot[0];
  const z = Math.floor(tile / y.land.w) - y.land.depot[1];
  return [x && `${Math.abs(x)} ${x < 0 ? "west" : "east"}`, z && `${Math.abs(z)} ${z < 0 ? "north" : "south"}`]
    .filter(Boolean)
    .join(", ");
}

/** One warning for a single piece or a selection. Undo handles occupied floors separately. */
export function askBeforeRemoving(
  tiles: readonly number[],
  remove: (dismantle?: readonly number[]) => void,
  w = S.world,
  refund?: number,
): boolean {
  const n = w.routes.filter(
    (r) =>
      (r.from === w.site && tiles.includes(r.load)) || (r.town === null && r.to === w.site && tiles.includes(r.drop)),
  ).length;
  const ids = refund === undefined ? [] : dismantleIds(w, tiles);
  if (!n && !ids.length) return false;
  const home = S.home;
  const rev = w.rev;
  const route = "Removing the dock loses the carts and their loads.";
  const title = ids.length
    ? tiles.length === 1
      ? "Remove this Modular Machine?"
      : "Remove the selection?"
    : `End ${n} ${n === 1 ? "route" : "routes"}?`;
  const words =
    ids.length && refund !== undefined
      ? "You get back " +
        coinsText(refund) +
        " for the machine and its pieces. Goods inside and at the walls will be lost." +
        (n ? " " + route : "")
      : route;
  dockChoice(title, words, [
    {
      label: ids.length ? "Remove anyway" : "Remove",
      choose: () => {
        if (S.home === home && w.rev === rev && (!ids.length || w === S.world)) remove(ids.length ? ids : undefined);
      },
    },
  ]);
  return true;
}
