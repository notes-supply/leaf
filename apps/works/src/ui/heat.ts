/** Trace just the edges that the heat calculation uses. Pieces meeting at a corner
 * do not exchange heat. An unpowered neighbour cannot take heat. */
import {
  feedingPieces,
  GENERATOR,
  holderOf,
  ITEM_INFO,
  type Kind,
  KIT,
  litAt,
  REACTOR,
  ROD,
  SPENT,
  spentAt,
  type Status,
  touchingPieces,
  type Yard,
} from "@sequoia-leaf/factory";
import type { Mention } from "@sequoia-leaf/kit/card.ts";

import { itemNames, machineMention } from "./refs.ts";
import { outletTile, piecePurpose, type Purpose } from "./relations.ts";
import { neighbours } from "./stoppage.ts";

export interface Rods {
  readonly spent: number;
  readonly to: Mention | null;
  readonly names: readonly Mention[];
  readonly generators: readonly Mention[];
}

function contacts(w: Yard, i: number, kind: Kind) {
  return neighbours(
    w,
    i,
    touchingPieces(w, i).filter((t) => w.kind[t] === kind && litAt(w, t)),
  );
}

const list = new Intl.ListFormat("en-GB");
const named = (pieces: readonly Mention[]) => list.format(pieces.map((m) => "the " + m.name));

function reactorLine(st: Status, input: readonly Mention[], generators: readonly Mention[], target: Mention) {
  const links = named(input);
  if (st.state === "waiting") {
    if (!generators.length) return `Heat full. Needs a ${target.name} beside it.`;
    return generators.length === 1 ? `Heat full. Waiting for the ${target.name}.` : "Heat full. Waiting for room.";
  }
  if (st.state === "cold" && st.trouble) return `Out of ${ITEM_INFO[ROD]?.many}.` + (links ? ` Check ${links}.` : "");
  if (st.state === "giving" || st.state === "cold")
    return (st.state === "giving" ? "Burning." : "Cold.") + (links ? ` Fed by ${links}.` : "");
  return st.line;
}

export function reactorAt(w: Yard, i: number, st: Status) {
  const generators = contacts(w, i, GENERATOR);
  const one = generators.length === 1 ? generators[0] : null;
  const target = one ?? machineMention(GENERATOR);
  const rod = piecePurpose(REACTOR);
  const purpose: Purpose = {
    what: `${rod.what.slice(0, -1)} to heat ${one ? "the " + target.name : "a " + target.name + " beside it"}.`,
    next: "",
    mentions: [...rod.mentions, target],
  };
  // A pair of belts on opposite edges must have different names as well as different links.
  const feeds = feedingPieces(w, i, [ROD]);
  const receiver = outletTile(w, i, SPENT);
  const input = neighbours(w, i, receiver === null ? feeds : [...feeds, receiver]);
  const outlet = receiver === null ? null : (input.pop() ?? null);
  const line = reactorLine(st, input, generators, target);
  const rods: Rods = {
    spent: spentAt(KIT, w, holderOf(w, i)),
    to: outlet,
    names: [...input, ...itemNames(ROD), target],
    generators,
  };
  return { rods, purpose, line };
}
