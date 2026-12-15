import { BELT, CARTDOCK, GATHERING, ITEM_INFO, KIND_INFO } from "@sequoia-leaf/factory";
import { link, mentions, thing } from "@sequoia-leaf/kit/card.ts";
import { el } from "@sequoia-leaf/kit/dom.ts";

import { dockLink } from "../sends/ends.ts";
import { cartRef } from "../sends/road.ts";
import type { LoadSource } from "../sends/sources.ts";
import { itemRef, machineMention, tileRef } from "./refs.ts";

/** The loading yard opens at the sender. The piece in this yard opens by its own tile. */
function supply(source: LoadSource): HTMLElement {
  if ("gatherer" in source) {
    const load = thing(itemRef(source.load), { name: ITEM_INFO[source.load]?.name ?? "" });
    const gatherer = el("span", "k-named", { text: KIND_INFO[GATHERING]?.name ?? "" });
    link(gatherer, tileRef(source.gatherer));
    return el("div", "k-row k-wrap", {}, gatherer, load);
  }
  const { dock, from } = source;
  const name = el("span", "k-named", {
    text: from ? machineMention(CARTDOCK).name : (KIND_INFO[CARTDOCK]?.name ?? ""),
  });
  link(name, tileRef(dock.tile));
  if (!from || dock.route === null) {
    return el("div", "k-col k-tight", {}, el("div", "", {}, name, " · ", dock.where), "No route yet.");
  }
  const route = el("span", "k-named", { text: "Route" });
  link(route, cartRef(dock.route));
  return el(
    "div",
    "k-col k-tight",
    {},
    el("div", "", {}, dockLink(from)),
    el("div", "", {}, route, " to ", name),
    el("div", "k-dim", { text: dock.where }),
  );
}

/** Share the status row so a short sheet still shows where to look for loads. */
export function unpacking(status: HTMLElement, sources: readonly LoadSource[], idle: boolean): HTMLElement {
  if (sources.length)
    return el("div", "k-col k-tight load-sources", {}, status, el("div", "k-col", {}, ...sources.map(supply)));
  if (!idle) return status;
  const dock = machineMention(CARTDOCK);
  const belt = machineMention(BELT);
  const words = `Point a ${dock.name} here or connect one by ${belt.name}.`;
  return el("div", "k-col k-tight", {}, status, el("span", "", {}, ...mentions(words, [dock, belt])));
}
