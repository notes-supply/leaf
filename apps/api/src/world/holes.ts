/**
 * Lands that left ground inside their home's outline on no plot (12-13: a great estate's far side, "off the map", and
 * slivers at built yards' edges, before leaf#923) filled: natural plots for sale grown over that ground, every other tile
 * as it was (`filledHome`). The sweep lays them one at a time
 * in the land worker (`relay.ts`), each gated as a re-lay is (`lostOf`) and more: no piece given back or moved, no plot
 * it owns counted at fewer tiles (owned tiles laid, all told, never fewer: `lostOf`), and the plot it could buy next never dearer (`price`). One the gate refuses is held as it is.
 */
import * as F from "@sequoia-leaf/factory";

import type { Bodies } from "../play/games.ts";
import { filledHome, holesOf, type Home, landsOf, type Placing } from "./land.ts";
import { gatesAt, lookOf, lostOf, outputLost, SWEEP_LOOK } from "./relay-gate.ts";

/** What laying a holed land again came to: the laying, or why not; what the gate held it for; and the holes it had. */
export interface HolesLaid {
  readonly laid: Placing;
  readonly held: readonly string[];
  readonly holes: number;
}

/** A plot's id with what a re-lay kept it apart by taken off: one plot by any move (`baseId` in `packages/country`). */
const baseId = (id: string): string => id.replace(/^(?:[rn]-)+/, "");

/**
 * Each plot a yard owns, by its id with what a re-lay kept it apart by taken off: the tiles its rules count (`laid` false:
 * what its price and rise read), or the tiles laid of it.
 */
export function ownedTiles(y: F.Yard, laid = false): Map<string, number> {
  const count = new Map<number, number>();
  if (laid) for (const q of y.land.plot) if (q !== F.NONE) count.set(q, (count.get(q) ?? 0) + 1);
  return new Map(
    y.plots.map((p) => [baseId(y.land.plots[p]?.id ?? ""), laid ? (count.get(p) ?? 0) : (y.land.plots[p]?.tiles ?? 0)]),
  );
}

/** The yard on `home` laid again whole where its land has holes; `unchanged` where it has none. */
export function holesRelay(home: Home, text: string, bodies: Bodies, pace: () => void = () => undefined): HolesLaid {
  const before = F.decode(text, landsOf(text, bodies));
  if (before === null) return { laid: { refused: "unreadable", why: "That yard does not read" }, held: [], holes: 0 };
  const holes = holesOf(home, before.land);
  if (holes === 0) return { laid: { refused: "unchanged", why: "Its land has no holes" }, held: [], holes };
  const made = filledHome(home, text, bodies, pace);
  if ("refused" in made) return { laid: made, held: [], holes };
  pace();
  const held = [...lostOf(text, bodies, made, false, gatesAt(home))];
  const after = F.decode(made.text, landsOf(made.text, new Map([...bodies, [made.record.id, made.record.body]])));
  if (after === null) return { laid: made, held: ["unreadable"], holes };
  // The sweep's look and output holds (`sweepHolds`): the look held only where filling made it worse than the kept land's.
  const [was, is] = [lookOf(before).worst, lookOf(after).worst];
  if ([...is].some(([name, past]) => past > SWEEP_LOOK && past > (was.get(name) ?? 0))) held.push("look");
  if (holesOf(home, after.land) > 0) held.push("holes left");
  if (held.length === 0) held.push(...outputLost(before, after));
  if ((made.returned ?? []).length > 0) held.push("pieces moved");
  const had = ownedTiles(before);
  const has = ownedTiles(after);
  if ([...had].some(([id, n]) => (has.get(id) ?? 0) < n)) held.push("plot smaller");
  return { laid: made, held, holes };
}
