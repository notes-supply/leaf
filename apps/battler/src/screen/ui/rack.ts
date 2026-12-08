import { link } from "@sequoia-leaf/kit/card.ts";
import { el } from "@sequoia-leaf/kit/dom.ts";
import { boonIn, catalogOf, kindsOn, rackName, type RunView } from "@sequoia-leaf/raid";

import { boonIcon, itemIcon } from "../art/icons.ts";
import { countWord, type Stack, stacksOf } from "../stacks.ts";
import { boonRef, itemRef, pic } from "./cards.ts";
import { rackDrawn } from "./drawn.ts";

const DRAWN = { key: "", scroll: 0 };
export function forgetRack(): void {
  DRAWN.key = "";
  DRAWN.scroll = 0;
}

function rackTile(run: RunView, tile: Stack): HTMLElement {
  if (tile.count === 0) return el("span", "k-slot item none", { "data-kind": tile.item }, pic(itemIcon(tile.item)));
  const name = rackName(catalogOf(run), tile.item);
  const slot = el(
    "button",
    "k-slot item",
    {
      type: "button",
      "data-item": tile.item,
      "data-kind": tile.item,
      "aria-label": tile.count > 1 ? `${name}, ${tile.count}` : name,
    },
    pic(itemIcon(tile.item)),
    tile.count > 1 ? el("b", "n", { text: countWord(tile.count) }) : null,
  );
  link(slot, itemRef(tile.item, true), { acts: true, side: true });
  return slot;
}

export function renderRack(run: RunView): void {
  const rack = document.getElementById("rack");
  if (!rack) return;
  const key = rackDrawn(run);
  if (key === DRAWN.key) return;
  DRAWN.key = key;
  const scrolled = DRAWN.scroll;
  rack.replaceChildren();
  rack.classList.toggle("empty", kindsOn(run.rack).length === 0 && run.boons.length === 0);
  const { parts, rest } = stacksOf(run);
  const made = el(
    "div",
    "made",
    {
      onscroll: (e: Event) => {
        if (e.currentTarget instanceof HTMLElement) DRAWN.scroll = e.currentTarget.scrollTop;
      },
    },
    ...rest.map((tile) => rackTile(run, tile)),
  );
  rack.append(el("div", "k-plaque items", {}, el("div", "parts", {}, ...parts.map((t) => rackTile(run, t))), made));
  if (scrolled > 0) made.scrollTop = scrolled;
  if (run.boons.length > 0) {
    const boons = el("div", "k-plaque boons", {});
    for (const boon of run.boons) {
      const { name } = boonIn(catalogOf(run), boon);
      const slot = el(
        "button",
        "k-slot boon",
        { type: "button", "aria-label": name },
        pic(boonIcon(catalogOf(run), boon)),
      );
      link(slot, boonRef(boon));
      boons.append(slot);
    }
    rack.append(boons);
  }
}
