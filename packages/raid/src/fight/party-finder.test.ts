/**
 * Party Finder, the Graid emblem, on a figure with no true form, against Graid's sentence at each of
 * its steps and in each era that has it: the holder gets back up once, as itself, with the step's
 * share of its health (at the top step its share of a mana bar too), and the second time it falls it
 * stays down. At the first step only the first Graid figure of a side to fall gets up, the holder or
 * not. On a figure that is Graid already it adds nothing.
 */
import { describe, expect, test } from "bun:test";

import { catalogAt, type Era } from "../content/catalog.ts";
import { eraOf, LAST_ERA } from "../content/releases.ts";
import { traitNumber } from "../content/traits.ts";
import { cellAt } from "../hex.ts";
import type { Placed } from "../party.ts";
import { onCell, only, partyOfFigures, steps, stepUntil, stillSide, unitOf } from "../testkit.ts";
import { hurt, HZ, secs } from "./core.ts";
import { openFight } from "./engine.ts";
import type { Fight, FightEvent, Unit } from "./types.ts";

const ERAS: readonly (readonly [string, Era])[] = [
  ["Groot Night", eraOf("groot-night")],
  ["Up The Tree", eraOf("up-the-tree")],
  ["the last era", LAST_ERA],
];
/** Graid's number at a step, in an era. */
const graid = (era: Era, name: string, step: number): number => traitNumber(catalogAt(era), "graid", name, step);

const HOME = cellAt(3, 4);
const SEATS = [cellAt(1, 5), cellAt(5, 5), cellAt(2, 6), cellAt(4, 6)] as const;
/** Peep, holding Party Finder, at home. */
const HOLDER = onCell("peep", 0, HOME, 1, ["graidcharm"]);

/** Our figures, the rest seated behind the first, against one plain target nobody can lose to. */
function fight(era: Era, first: Placed, rest: readonly Placed["kind"][]): Fight {
  const ours = [first, ...rest.map((kind, i) => onCell(kind, 0, SEATS[i] ?? cellAt(i, 7)))];
  const f = openFight({
    seed: 7,
    era,
    sides: [partyOfFigures(ours), partyOfFigures([onCell("mud", 1, cellAt(3, 0))])],
  });
  stillSide(f, 1);
  return f;
}
/** Fells a figure at once, as dusk would: what its fall said. */
function fell(f: Fight, u: Unit): Extract<FightEvent, { t: "fall" }> | undefined {
  const out: FightEvent[] = [];
  f.out = out;
  hurt(f, u, 1e6, "true", "dusk", null);
  return only(out, "fall").find((e) => e.id === u.id);
}
/** How it got back up over the next two seconds: why, in what form, with what health. */
const risesOf = (f: Fight, u: Unit): [string, string, number][] =>
  only(steps(f, 2 * HZ), "rise")
    .filter((e) => e.id === u.id)
    .map((e) => [e.why, e.form, e.hp]);
/** The health a figure gets back up with at a step. */
const share = (era: Era, u: Unit, step: number): number => Math.round((u.maxHp * graid(era, "health", step)) / 100);

describe("Party Finder's holder, with no true form", () => {
  for (const [name, era] of ERAS) {
    test(`${name}, at the second step (two Graid figures and the holder): up once as itself with its share of health, then down for good`, () => {
      const f = fight(era, HOLDER, ["worm", "rock"]);
      expect(f.traits[0].graid).toBe(2);
      const peep = unitOf(f, "peep");
      expect(peep.rises).toBe(true);
      expect(graid(era, "health", 2)).toBeGreaterThan(0);
      expect(fell(f, peep)?.back).toBe(secs(graid(era, "wait", 2)));
      expect(risesOf(f, peep)).toEqual([["graid", "plain", share(era, peep, 2)]]);
      expect([peep.alive, peep.form, peep.hp]).toEqual([true, "plain", share(era, peep, 2)]);
      // The second time it falls it says nothing of getting back up, and does not.
      expect(fell(f, peep)?.back).toBeUndefined();
      expect(risesOf(f, peep)).toEqual([]);
      expect(peep.alive).toBe(false);
    });

    test(`${name}, at the first step: it gets up if it is the first Graid figure of its side to fall, and not after a true one`, () => {
      const first = fight(era, HOLDER, ["worm"]);
      expect(first.traits[0].graid).toBe(1);
      const [peep, worm] = [unitOf(first, "peep"), unitOf(first, "worm")];
      expect(fell(first, peep)?.back).toBeGreaterThan(0);
      expect(risesOf(first, peep)).toEqual([["graid", "plain", share(era, peep, 1)]]);
      expect(fell(first, worm)?.back).toBeUndefined();
      expect(risesOf(first, worm)).toEqual([]);
      // The Worm falls first: it gets up in its true form, and the holder after it stays down.
      const after = fight(era, HOLDER, ["worm"]);
      const [peep2, worm2] = [unitOf(after, "peep"), unitOf(after, "worm")];
      fell(after, worm2);
      expect(risesOf(after, worm2).map(([why, form]) => [why, form])).toEqual([["graid", "true"]]);
      expect(fell(after, peep2)?.back).toBeUndefined();
      expect(risesOf(after, peep2)).toEqual([]);
    });

    test(`${name}, at the top step: up with the top step's share of health and its mana bar at least that full`, () => {
      const f = fight(era, HOLDER, ["worm", "moth", "rock", "greg"]);
      expect(f.traits[0].graid).toBe(3);
      const peep = unitOf(f, "peep");
      peep.mana = 0;
      fell(f, peep);
      const rose = only(
        stepUntil(f, (e) => e.t === "rise" && e.id === peep.id, 2 * HZ),
        "rise",
      ).find((e) => e.id === peep.id);
      expect([rose?.form, rose?.hp]).toEqual(["plain", share(era, peep, 3)]);
      expect(graid(era, "mana", 3)).toBeGreaterThan(0);
      expect(peep.mana).toBe(Math.round((peep.manaFull * graid(era, "mana", 3)) / 100));
    });
  }

  test("on a Graid figure already, it adds nothing to the count, and its holder gets up in its true form once, not twice", () => {
    const era = eraOf("groot-night");
    const held = fight(era, onCell("worm", 0, HOME, 1, ["graidcharm"]), ["moth", "rock"]);
    const bare = fight(era, onCell("worm", 0, HOME), ["moth", "rock"]);
    expect([held.traits[0].graid, bare.traits[0].graid]).toEqual([2, 2]);
    const worm = unitOf(held, "worm");
    fell(held, worm);
    expect(risesOf(held, worm).map(([why, form]) => [why, form])).toEqual([["graid", "true"]]);
    expect(fell(held, worm)?.back).toBeUndefined();
    expect(risesOf(held, worm)).toEqual([]);
  });
});
