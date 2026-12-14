/**
 * The generator, 3 by 2 tiles (`content/reactor.ts`): it takes heat from the reactors it touches, up to
 * `REACTOR_INFO.takes` units a tick, and gives it as power (`heat.ts`, where the taking is the tick's). It takes no
 * things; its row keeps the heat it took last tick (`Holders.fuel`), for its words and the power it says it makes.
 */
import { num, powerText } from "@sequoia-leaf/core";

import type { KeptPiece } from "../cells.ts";
import { REACTOR_INFO } from "../content/reactor.ts";
import type { Yard } from "../yard.ts";
import { kind, type Words } from "./kind.ts";
import type { Kit } from "./kit.ts";
import { secondsTo } from "./launchpad.ts";
import { as, NO_POWER } from "./say.ts";

/** The power a generator gave last tick, in whole power. */
export const generatorGives = (k: Kit, y: Yard, i: number): number =>
  (y.holders.fuel[k.holderOf(y, i)] ?? 0) * k.REACTOR_INFO.unit;

function condition(k: Kit, y: Yard, i: number, lit: boolean): number {
  if (!lit) return as("unpowered", true);
  return generatorGives(k, y, i) > 0 ? as("giving") : as("cold", true);
}

/**
 * Whether the generator on tile `i` took more heat last tick than its reactors make, from what they had stored: how
 * many ticks the store lasts at that rate, and the power it gives after, what they make up to what it takes. Null
 * when it does not. The tick's own lists say who touches whom and which neighbours burn (`Wire.heat`); where another
 * generator shares a reactor, the store runs down sooner than this says.
 */
function fromStore(k: Kit, y: Yard, i: number, took: number): { ticks: number; after: number } | null {
  const heat = y.wire?.heat;
  const g = heat ? heat.generators.indexOf(i) : -1;
  if (!heat || g < 0) return null;
  const info = k.REACTOR_INFO;
  let stored = 0;
  let made = 0;
  for (let f = heat.fromAt[g] ?? 0; f < (heat.fromAt[g + 1] ?? 0); f++) {
    const at = heat.from[f] ?? 0;
    const row = k.holderOf(y, heat.reactors[at] ?? 0);
    stored += y.holders.fuel[row] ?? 0;
    // One with its rod alight makes heat again as soon as it has room: one full waits a tick with it.
    if ((y.holders.work[row] ?? 0) === 0) continue;
    let alongside = 0;
    for (let n = heat.nearAt[at] ?? 0; n < (heat.nearAt[at + 1] ?? 0); n++)
      alongside += heat.burns[heat.near[n] ?? 0] ?? 0;
    made += info.heat * (1 + Math.min(info.neighbours, alongside));
  }
  if (stored === 0 || took <= made) return null;
  return { ticks: Math.ceil(stored / (took - made)), after: Math.min(made, info.takes) * info.unit };
}

function words(k: Kit, y: Yard, i: number, state: string): Words {
  if (state === "unpowered") return { line: NO_POWER };
  const gives = generatorGives(k, y, i);
  if (gives === 0) return { line: "No reactor beside it gives heat." };
  // Heat a reactor stored while nothing took it runs out: the card counts it down, so the drop is no surprise.
  const store = fromStore(k, y, i, gives / k.REACTOR_INFO.unit);
  if (store === null) return { line: `Making ${num(gives)} power.` };
  const after = store.after === 0 ? "none" : num(store.after);
  return { line: `Making ${num(gives)} power from stored heat: ${secondsTo(store.ticks)} left, then ${after}.` };
}

/** A kept generator: the heat it took last tick. */
function onto(k: Kit, y: Yard, _i: number, r: number, o: KeptPiece): void {
  y.holders.fuel[r] = k.whole(o.fuel, k.REACTOR_INFO.takes) ?? 0;
}

export const generator = kind({
  name: "generator",
  info: {
    name: "Generator",
    cost: 150_000,
    draw: 0,
    gives: 3_000,
    what: `Makes up to ${powerText(REACTOR_INFO.takes * REACTOR_INFO.unit)} power from the heat of reactors beside it.`,
  },
  holds: true,
  size: [3, 2],
  ports: { in: [], out: [] },
  rules: {
    wants: () => false,
    room: () => false,
    condition,
    words,
    most: () => 0,
    onto,
  },
});
