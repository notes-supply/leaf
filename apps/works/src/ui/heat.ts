/** Trace just the edges that the heat calculation uses. Pieces meeting at a corner
 * do not exchange heat. An unpowered neighbour cannot take heat. */
import {
  direction,
  feedingPieces,
  GENERATOR,
  holderOf,
  ITEM_INFO,
  type Kind,
  KIT,
  litAt,
  piecesTiles,
  REACTOR,
  ROD,
  SPENT,
  spentAt,
  type Status,
  touchingPieces,
  type Yard,
} from "@sequoia-leaf/factory";
import type { Mention } from "@sequoia-leaf/kit/card.ts";

import { itemNames, machineMention, tileRef } from "./refs.ts";
import { outletTile, piecePurpose, type Purpose } from "./relations.ts";
import { neighbours } from "./stoppage.ts";

export interface Rods {
  readonly spent: number;
  readonly to: Mention | null;
  readonly names: readonly Mention[];
  readonly generators: readonly Mention[];
}

function contacts(w: Yard, i: number, kind: Kind) {
  const beside = touchingPieces(w, i).filter((t) => w.kind[t] === kind);
  const powered = beside.filter((t) => litAt(w, t));
  // Only live neighbours exchange heat. With none, distinguish a missing
  // piece from one that just needs a power connection.
  const unpowered = beside.length > 0 && !powered.length;
  return { pieces: onSides(w, i, kind, unpowered ? beside : powered), unpowered };
}

function onSides(w: Yard, i: number, kind: Kind, tiles: readonly number[]): Mention[] {
  if (tiles.length < 2) return neighbours(w, i, tiles);
  // A wide piece can touch an edge off centre. Name the shared side
  // as seen from this machine, even if the two centres are diagonal.
  const own = piecesTiles(w, i);
  const sides = tiles.map((t) => {
    const other = piecesTiles(w, t);
    return w.land.step.findIndex((step) => own.some((p) => other.includes(p + step)));
  });
  const piece = machineMention(kind).name;
  return tiles.map((t, n) => {
    const side = sides[n] ?? 0;
    const same = tiles.filter((_, m) => sides[m] === side);
    const number = same.length > 1 ? " " + (same.indexOf(t) + 1) : "";
    return { ref: tileRef(t), name: `${direction(side)} ${piece}${number}` };
  });
}

const list = new Intl.ListFormat("en-GB");
const named = (pieces: readonly Mention[]) => list.format(pieces.map((m) => "the " + m.name));

function reactorLine(st: Status, input: readonly Mention[], heat: ReturnType<typeof contacts>, target: Mention) {
  const links = named(input);
  if (st.state === "waiting") {
    if (heat.unpowered) return `Heat full. No power reaches ${named(heat.pieces)}.`;
    if (!heat.pieces.length) return `Heat full. Needs a ${target.name} beside it.`;
    return heat.pieces.length === 1 ? `Heat full. Waiting for the ${target.name}.` : "Heat full. Waiting for room.";
  }
  if (st.state === "cold" && st.trouble) return `Out of ${ITEM_INFO[ROD]?.many}.` + (links ? ` Check ${links}.` : "");
  if (st.state === "giving" || st.state === "cold")
    return (st.state === "giving" ? "Burning." : "Cold.") + (links ? ` Fed by ${links}.` : "");
  return st.line;
}

export function reactorAt(w: Yard, i: number, st: Status) {
  const heat = contacts(w, i, GENERATOR);
  const beside = heat.pieces;
  const one = beside.length === 1 ? beside[0] : null;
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
  const line = reactorLine(st, input, heat, target);
  const rods: Rods = {
    spent: spentAt(KIT, w, holderOf(w, i)),
    to: outlet,
    names: [...input, ...itemNames(ROD), ...(heat.unpowered ? beside : [target])],
    generators: heat.unpowered ? [] : beside,
  };
  return { rods, purpose, line };
}

/** Trace just the reactors close enough to give this generator heat. */
export function generatorAt(w: Yard, i: number, st: Status) {
  const { pieces: sources, unpowered } = contacts(w, i, REACTOR);
  const one = sources.length === 1 ? sources[0] : null;
  const purpose: Purpose = {
    what: one ? `Turns heat from the ${one.name} into power.` : "Turns heat into power.",
    next: "",
    mentions: one ? [one] : [],
  };
  let line = st.line;
  if (st.state === "cold") {
    if (unpowered) line = `No power reaches ${named(sources)}.`;
    else if (!sources.length) line = `Needs a ${machineMention(REACTOR).name} against one side.`;
    else line = "Waiting for heat.";
  }
  return { sources, purpose, line };
}
