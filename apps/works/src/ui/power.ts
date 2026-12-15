/** Connections on the yard. A wire points back along the same line the yard draws. */
import { at, DEPOT, direction, HOUSE, PYLON, REACH, type Yard } from "@sequoia-leaf/factory";
import type { Entry, Mention } from "@sequoia-leaf/kit/card.ts";
import { tilesText } from "@sequoia-leaf/kit/say.ts";

import { layout } from "../layout.ts";
import { machineMention, tileRef } from "./refs.ts";

export interface PylonPrint {
  readonly via: Mention;
  readonly line: string;
  readonly branches: readonly Entry[];
  readonly reach: number;
  readonly span: number;
}

/** Describe offsets in tiles. Two wires can run in nearly the same direction. */
function along(w: Yard, i: number, to: number): string {
  const width = w.land.w;
  const dx = (to % width) - (i % width);
  const dy = Math.floor(to / width) - Math.floor(i / width);
  const leg = (d: number, side: number) => (d ? `${tilesText(Math.abs(d))} ${direction(d < 0 ? side + 2 : side)}` : "");
  return [leg(dx, 0), leg(dy, 1)].filter(Boolean).join(" and ");
}

export function pylonAt(w: Yard, i: number): PylonPrint {
  const wire = layout(w).pylons.get(i);
  const depot = at(w, ...w.land.depot);
  const from = wire?.from ?? depot;
  const source = w.kind[depot] === HOUSE ? HOUSE : DEPOT;
  const via = { ...machineMention(from === depot ? source : PYLON), ref: tileRef(from) };
  return {
    via,
    line: wire
      ? `Linked to the ${via.name}${from === depot ? "" : " " + along(w, i, from)}.`
      : `Out of reach. Connect to the ${via.name} or a powered pylon.`,
    branches: wire?.to.map((to) => ({ ref: tileRef(to), note: along(w, i, to) })) ?? [],
    reach: Math.floor((REACH.pylon * w.open.reach) / 10_000),
    span: Math.floor((REACH.link * w.open.reach) / 10_000),
  };
}
