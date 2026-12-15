/** Dock links keep the yard as well as the tile. The same tile number means something else across the road. */
import { CARTDOCK, KIND_INFO, LOADING, routeAt, type Yard, yardAt } from "@sequoia-leaf/factory";
import { link } from "@sequoia-leaf/kit/card.ts";
import { el } from "@sequoia-leaf/kit/dom.ts";

import { machineRef } from "../ui/refs.ts";

export interface DockEnd {
  readonly site: number | null;
  readonly tile: number;
  readonly route: number | null;
  readonly load: boolean;
  readonly yard: string;
  readonly where: string;
}

export type Ends = { readonly from: DockEnd; readonly to: DockEnd };

/** A move or a change of destination can invalidate the link while the other land comes into view. */
export function stillThere(home: Yard, end: DockEnd): boolean {
  const y = yardAt(home, end.site);
  return (
    !!y &&
    y.kind[end.tile] === (end.load ? LOADING : CARTDOCK) &&
    (routeAt(y, end.tile, end.load)?.id ?? null) === end.route
  );
}

export const dockLinks: { open(end: DockEnd): Promise<void> } = { open: () => Promise.resolve() };

export function dockLink(end: DockEnd, text = end.yard): HTMLButtonElement {
  const kind = KIND_INFO[end.load ? LOADING : CARTDOCK]?.name;
  return el("button", "k-named freight-end", {
    type: "button",
    text,
    "aria-label": `Show ${kind} · ${end.yard} · ${end.where}`,
    "data-dock": end.load ? "loading" : "arrival",
    onclick: () => void dockLinks.open(end),
  });
}

function dockLine(end: DockEnd): HTMLElement {
  const k = end.load ? LOADING : CARTDOCK;
  const dock = el("span", "k-named", { text: KIND_INFO[k]?.name ?? "" });
  link(dock, machineRef(k));
  return el("div", "", {}, end.load ? "From " : "To ", dockLink(end), el("div", "k-dim", {}, dock, " · ", end.where));
}

/** The name goes to the exact dock, even if several routes run between those yards. */
export function endpoints(pair: Ends): HTMLElement {
  return el("div", "k-col", {}, dockLine(pair.from), dockLine(pair.to));
}
