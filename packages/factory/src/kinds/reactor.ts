/**
 * The reactor, 3 by 3 tiles (`content/reactor.ts`): it takes fuel rods on the nine tile-sides of its back and sides,
 * holding a few waiting, and burns one at a time for heat, which the generators touching it take as power
 * (`heat.ts`, where the burning is the tick's). Its row keeps how long the rod it burns has left (`Holders.work`) and
 * the heat it holds (`Holders.fuel`); each rod burned leaves a spent rod waiting at its front (`Holders.out` and
 * `more`), which leaves by its middle way out.
 */
import { powerText } from "@sequoia-leaf/core";

import type { KeptPiece } from "../cells.ts";
import { MINUTE } from "../content/machines.ts";
import { REACTOR_INFO } from "../content/reactor.ts";
import type { Counts, Yard } from "../yard.ts";
import { firstOut, handPorts, readyPorts } from "./big.ts";
import { keep, stockOnto } from "./holder.ts";
import { kind, type Words } from "./kind.ts";
import type { Kit } from "./kit.ts";
import { front, machinePorts } from "./ports.ts";
import { as, NO_POWER } from "./say.ts";

/** How many spent rods a reactor's row holds waiting at its front. */
export const spentAt = (k: Kit, y: Yard, r: number): number =>
  y.holders.out[r] === k.SPENT ? 1 + (y.holders.more[r] ?? 0) : 0;

const wants = (k: Kit, _y: Yard, _i: number, n: number): boolean => n === k.ROD;
const room = (k: Kit, y: Yard, i: number, n: number): boolean =>
  n === k.ROD && k.held(y.holders, k.holderOf(y, i), n) < k.REACTOR_INFO.rods;

function condition(k: Kit, y: Yard, i: number, lit: boolean): number {
  if (!lit) return as("unpowered", true);
  const h = y.holders;
  const r = k.holderOf(y, i);
  const burning = (h.work[r] ?? 0) > 0;
  if (!burning && spentAt(k, y, r) >= k.REACTOR_INFO.spentMost) return as("blocked", true);
  if (burning && (h.fuel[r] ?? 0) + k.REACTOR_INFO.heat * (1 + k.REACTOR_INFO.neighbours) > k.REACTOR_INFO.holds)
    return as("waiting", true);
  if (burning) return as("giving");
  return as("cold", (h.count[r] ?? 0) === 0);
}

function words(k: Kit, y: Yard, i: number, state: string): Words {
  if (state === "unpowered") return { line: NO_POWER };
  const r = k.holderOf(y, i);
  const rods = k.held(y.holders, r, k.ROD);
  const waiting = rods === 0 ? "" : ` ${rods} ${rods === 1 ? "rod waits" : "rods wait"}.`;
  if (state === "blocked") return { line: "Full of spent rods: nothing takes them.", stuck: k.SPENT };
  if (state === "waiting") return { line: `Running hot: no generator takes its heat.${waiting}` };
  if (state === "giving") return { line: `Burning a fuel rod.${waiting}` };
  return { line: rods === 0 ? "Cold: no fuel rods." : `Cold.${waiting}` };
}

/** What it takes and leaves a minute while it burns: a rod in and a spent rod out every `rodTicks`. */
function flow(k: Kit, y: Yard, i: number, made: Counts, needed: Counts): void {
  if ((y.holders.work[k.holderOf(y, i)] ?? 0) === 0) return;
  const per = k.MINUTE / k.REACTOR_INFO.rodTicks;
  needed[k.ROD] = (needed[k.ROD] ?? 0) + per;
  made[k.SPENT] = (made[k.SPENT] ?? 0) + per;
}

/** A kept reactor: the rods it held, the spent rods waiting at its front, the rod it was burning and its heat. */
function onto(k: Kit, y: Yard, i: number, r: number, o: KeptPiece): void {
  const h = y.holders;
  stockOnto(k, y, i, r, o, 1e6);
  if (o.out === k.SPENT) {
    h.out[r] = k.SPENT;
    h.more[r] = Math.min(k.whole(o.more, 255) ?? 0, k.REACTOR_INFO.spentMost - 1);
  }
  h.work[r] = k.whole(o.work, k.REACTOR_INFO.rodTicks) ?? 0;
  h.fuel[r] = k.whole(o.fuel, k.REACTOR_INFO.holds) ?? 0;
}

const heatPower = powerText(REACTOR_INFO.heat * REACTOR_INFO.unit);

export const reactor = kind({
  name: "reactor",
  info: {
    name: "Reactor",
    cost: 600_000,
    draw: 0,
    gives: 0,
    what: `Burns a fuel rod for ${REACTOR_INFO.rodTicks / MINUTE} minutes. Makes enough heat for ${heatPower} power, plus ${heatPower} for each burning reactor beside it, up to ${REACTOR_INFO.neighbours} neighbours. Only generators beside it turn that heat into power. Spent rods leave through the outlet.`,
  },
  holds: true,
  size: [3, 3],
  ports: machinePorts(3, 3, [{ at: front(3, 1), sends: "out" }]),
  rules: {
    next: firstOut,
    wants,
    room,
    give: keep,
    hands: handPorts,
    ready: readyPorts,
    condition,
    words,
    flow,
    most: (k, _y, _i, n) => (n === k.ROD ? k.REACTOR_INFO.rods : 0),
    onto,
  },
});
