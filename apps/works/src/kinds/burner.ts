import {
  BURNS,
  type Burns,
  feedingPieces,
  type Fuel,
  ITEM_INFO,
  MINUTE,
  type Status,
  type Yard,
} from "@sequoia-leaf/factory";
import type { Row, Stat } from "@sequoia-leaf/kit/card.ts";
import { perMinute } from "@sequoia-leaf/kit/say.ts";

import type { MachinePrint, StandingPrint } from "../ui/cards.ts";
import { itemRef } from "../ui/refs.ts";
import type { Purpose } from "../ui/relations.ts";
import { neighbours } from "../ui/stoppage.ts";

const burnRate = (f: Fuel, clock: number): string => perMinute((MINUTE / f.ticks) * clock);

/** One row in the order the burner takes its fuels. Read stock and rate
 * together. Mark the fuel still alight even when the next one is different. */
export function fuelRows({ kind, clock }: MachinePrint, label: string, piece?: StandingPrint): Row[] {
  const b = BURNS[kind];
  if (!b) return [];
  const things = b.fuels.map((f) => {
    const ref = itemRef(f.fuel);
    const note = burnRate(f, clock);
    if (!piece) return { ref, note };
    const have = piece.holding.find(([n]) => n === f.fuel)?.[1] ?? 0;
    return { ref, note, count: `${have} / ${b.holds}`, lit: piece.burning?.fuel === f.fuel };
  });
  return [{ label, things }];
}

/** The network it supplies, beside the amount of power. */
export function powerVia({ connection }: StandingPrint): Stat[] {
  return connection ? [{ label: "Power to", value: connection.via.name, ref: connection.via.ref }] : [];
}

const choices = new Intl.ListFormat("en-GB", { type: "disjunction" });
const list = new Intl.ListFormat("en-GB");

/** The fuel order, the pieces facing the firebox and the live connection.
 * A cold burner and one outside the network have different remedies. */
export function burnerAt(w: Yard, i: number, burns: Burns, st: Status, burning: Fuel | null) {
  const fuels = burns.fuels.map((f) => f.fuel);
  const items = fuels.map((fuel) => ({ ref: itemRef(fuel), name: ITEM_INFO[fuel]?.many ?? "" }));
  const purpose: Purpose = {
    what: `Burns ${choices.format(items.map((t) => t.name))} for power.`,
    next: "",
    mentions: items,
  };
  const from = neighbours(w, i, feedingPieces(w, i, fuels));
  const links = list.format(from.map((m) => `the ${m.name}`));
  if (st.state === "unpowered") return { purpose, from, line: st.line };
  const state = burning ? `Burning ${ITEM_INFO[burning.fuel]?.many}.` : "Out of fuel.";
  const inlet = links ? ` ${burning ? "Fed by" : "Check"} ${links}.` : "";
  return { purpose, from, line: state + inlet };
}
