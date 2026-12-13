/**
 * The generator, 3 by 2 tiles (`content/reactor.ts`): it takes heat from the reactors it touches, up to
 * `REACTOR_INFO.takes` units a tick, and gives it as power (`heat.ts`, where the taking is the tick's). It takes no
 * things; its row keeps the heat it took last tick (`Holders.fuel`), for its words and the power it says it makes.
 */
import { num } from "@sequoia-leaf/core";

import type { KeptPiece } from "../cells.ts";
import type { Yard } from "../yard.ts";
import { kind, type Words } from "./kind.ts";
import type { Kit } from "./kit.ts";
import { as, NO_POWER } from "./say.ts";

/** The power a generator gave last tick, in whole power. */
export const generatorGives = (k: Kit, y: Yard, i: number): number =>
  (y.holders.fuel[k.holderOf(y, i)] ?? 0) * k.REACTOR_INFO.unit;

function condition(k: Kit, y: Yard, i: number, lit: boolean): number {
  if (!lit) return as("unpowered", true);
  return generatorGives(k, y, i) > 0 ? as("giving") : as("cold", true);
}

function words(k: Kit, y: Yard, i: number, state: string): Words {
  if (state === "unpowered") return { line: NO_POWER };
  const gives = generatorGives(k, y, i);
  return { line: gives > 0 ? `Making ${num(gives)} power.` : "No reactor beside it gives heat." };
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
    what: "Turns the heat of the reactors beside it into power: up to 3,000 a tick.",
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
