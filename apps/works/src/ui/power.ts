/** Connections on the yard. A wire points back along the same line the yard draws. */
import {
  besideWater,
  DEPOT,
  direction,
  HOUSE,
  isKind,
  litAt,
  NONE,
  piecesTiles,
  powerRoot,
  PYLON,
  REACH,
  rootReach,
  squared,
  WHEEL,
  type Yard,
} from "@sequoia-leaf/factory";
import type { Entry, Mention } from "@sequoia-leaf/kit/card.ts";
import { tilesText } from "@sequoia-leaf/kit/say.ts";

import { layout } from "../layout.ts";
import { machineMention, plotMention, tileRef } from "./refs.ts";
import { piecePurpose, type Purpose } from "./relations.ts";

export interface Connection {
  readonly via: Mention;
  readonly line: string;
}

export interface PylonPrint extends Connection {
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
  const depot = powerRoot(w, i);
  const from = wire?.from ?? depot;
  const via = sourceAt(w, depot, from);
  return {
    via,
    line: wire
      ? `Linked to the ${via.name}${from === depot ? "" : " " + along(w, i, from)}.`
      : w.inside?.walls && !litAt(w.inside.yard, w.inside.tile)
        ? "The walls have no power. Connect this machine to power outside."
        : `Out of reach. Connect to the ${via.name} or a powered pylon.`,
    branches: wire?.to.map((to) => ({ ref: tileRef(to), note: along(w, i, to) })) ?? [],
    reach: Math.floor((REACH.pylon * w.open.reach) / 10_000),
    span: Math.floor((REACH.link * w.open.reach) / 10_000),
  };
}

/** The two ends a post can point back to are a live post and the building at the head of the line. */
function sourceAt(w: Yard, depot: number, from: number): Mention {
  if (w.inside && from === depot) {
    const { yard, tile, walls } = w.inside;
    const side = from < w.land.w ? 3 : from >= w.land.w * (w.land.h - 1) ? 1 : from % w.land.w ? 0 : 2;
    const kind = yard.kind[tile] ?? NONE;
    return {
      ref: machineMention(isKind(kind) ? kind : DEPOT).ref,
      name: walls ? direction(side) + " wall" : "floor socket",
    };
  }
  const source = w.kind[depot] === HOUSE ? HOUSE : DEPOT;
  return { ...machineMention(from === depot ? source : PYLON), ref: tileRef(from) };
}

/** The rules decide whether the piece is connected. Point to the
 * nearest live post or the depot. Any tile under the piece can count,
 * so look one reach from each such tile, never across the whole yard. */
export function connectionAt(w: Yard, i: number): Connection | null {
  if (!litAt(w, i)) return null;
  const { w: width, h: height } = w.land;
  let depot = powerRoot(w, i);
  const reach = squared(REACH.pylon, w.open.reach);
  const radius = Math.floor(Math.sqrt(reach));
  const root = squared(rootReach(w));
  let nearest = Infinity;
  let from = depot;
  for (const tile of piecesTiles(w, i)) {
    const x = tile % width;
    const y = Math.floor(tile / width);
    const feed = powerRoot(w, tile);
    const d = (x - (feed % width)) ** 2 + (y - Math.floor(feed / width)) ** 2;
    if (d <= root && d < nearest) {
      nearest = d;
      depot = feed;
      from = feed;
    }
    for (let z = Math.max(0, y - radius); z <= Math.min(height - 1, y + radius); z++) {
      for (let col = Math.max(0, x - radius); col <= Math.min(width - 1, x + radius); col++) {
        const t = z * width + col;
        if (w.kind[t] !== PYLON || w.lit[t] !== 1) continue;
        const dist = (x - col) ** 2 + (y - z) ** 2;
        if (dist <= reach && dist < nearest) {
          from = t;
          nearest = dist;
        }
      }
    }
  }
  if (nearest === Infinity) return null;
  const via = sourceAt(w, depot, from);
  return { via, line: `In reach of the ${via.name}${from === depot ? "" : " " + along(w, i, from)}.` };
}

export function wheelAt(w: Yard, i: number): Purpose {
  const purpose = piecePurpose(WHEEL);
  const plot = w.land.plots[w.land.plot[i] ?? NONE];
  if (!plot || !besideWater(w.land, i)) return purpose;
  const source = plotMention(plot);
  return { what: `${purpose.what.slice(0, -1)} beside the stream in ${source.name}.`, next: "", mentions: [source] };
}
