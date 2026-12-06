import { afterEach, describe, expect, test } from "bun:test";

import { type FightEvent, type FightSetup, RISE_WHYS, type RiseWhy } from "@sequoia-leaf/raid";
import type { UnitKind } from "@sequoia-leaf/raid/content/figures.ts";
import { eraOf } from "@sequoia-leaf/raid/content/releases.ts";
import { at, partyOfFigures } from "@sequoia-leaf/raid/testkit.ts";

import { feetAt, FV } from "./board.ts";
import { goneNow, liesDown, standsUp, stepLying } from "./getsup.ts";
import { leadOf } from "./looks.ts";
import { type Actor, actorFor, TUMBLE } from "./motion.ts";
import { advance, openPlayback } from "./playback.ts";

type Rise = Extract<FightEvent, { t: "rise" }>;
type Fall = Extract<FightEvent, { t: "fall" }>;

const NIGHT = eraOf("groot-night");
const FOES: readonly UnitKind[] = ["badger", "hearthcat", "heron", "kettle", "apothecary"];
const setupOf = (ours: FightSetup["sides"][0], seed: number): FightSetup => ({
  seed,
  era: NIGHT,
  sides: [ours, partyOfFigures(FOES.map((k, i) => at(k, i + 1, i < 3 ? 0 : 1, 2)))],
});

/** Two Graid figures and Peep holding Party Finder: Graid at its second step, every Graid figure up once. */
const PARTY_FINDER = setupOf(
  partyOfFigures([at("peep", 3, 0, 1, ["graidcharm"]), at("worm", 2, 0), at("rock", 4, 0)]),
  2,
);
const SECOND_WIND = setupOf(partyOfFigures([at("badger", 3, 0), at("crab7", 2, 0)], { boons: ["secondwind"] }), 1);
const SEQWAWA = setupOf(partyOfFigures([at("badger", 3, 0), at("crab7", 2, 0), at("seqwawa", 3, 3)]), 1);

/** What became of one figure on the table, as the page played its fight. */
interface Seen {
  /** Each `rise`, with the actor as it was the frame it was shown. */
  rises: { ev: Rise; standing: boolean; form: Actor["form"]; to: { x: number; y: number }; hp: number }[];
  /** Each `fall`, and the clock when the actor was first gone after it and before its next `rise`: null if it never was. */
  falls: { ev: Fall; at: number; goneAt: number | null; up: boolean }[];
  /** Gone at the end. */
  gone: boolean;
}

/**
 * Plays a fight as the page does, a frame at a time: each `fall` and `rise` through `getsup.ts`
 * (what `fightshow.ts` does with them before anything is drawn), who stays down, and who is gone
 * for a puff; then a second more, as the table shows the end. Gives back what became of `id`.
 */
function watch(setup: FightSetup, id: number): Seen {
  const pb = openPlayback(setup, leadOf);
  FV.pb = pb;
  FV.ours = 0;
  FV.actors = pb.fight.units.map((u) => actorFor(u, feetAt(u.cell), u.summoned ? Infinity : -Infinity));
  const seen: Seen = { rises: [], falls: [], gone: false };
  for (let frame = 0; frame < 200_000 && !(pb.fight.over && pb.clock > pb.fight.tick + 20); frame++) {
    const moved = advance(pb, 1 / 60, 1);
    if (pb.fight.over) pb.clock = Math.max(pb.clock, pb.fight.tick);
    for (const u of pb.fight.units) FV.actors[u.id] ??= actorFor(u, feetAt(u.cell), pb.clock);
    const mine = moved.happened.filter((c) => (c.ev.t === "fall" || c.ev.t === "rise") && c.ev.id === id);
    for (const { ev, at: step } of moved.happened) {
      if (ev.t === "fall") liesDown(ev, step);
      else if (ev.t === "rise") standsUp(ev, step);
    }
    stepLying();
    goneNow(pb.clock);
    const a = FV.actors[id];
    if (!a) continue;
    for (const { ev, at: step } of mine) {
      if (ev.t === "fall") seen.falls.push({ ev, at: step, goneAt: null, up: false });
      if (ev.t !== "rise") continue;
      const last = seen.falls.at(-1);
      if (last) last.up = true;
      const standing = !a.gone && !a.rising && a.fallAt === Infinity && a.unit.alive;
      seen.rises.push({ ev, standing, form: a.form, to: a.move?.to ?? { x: a.x, y: a.y }, hp: a.unit.hp });
    }
    const last = seen.falls.at(-1);
    if (last && !last.up && last.goneAt === null && a.gone) last.goneAt = pb.clock;
  }
  seen.gone = FV.actors[id]?.gone ?? false;
  return seen;
}

/** The id in the fight of our first figure of a kind. */
const idOf = (setup: FightSetup, kind: UnitKind): number =>
  openPlayback(setup, leadOf).fight.units.find((u) => u.side === 0 && u.kind === kind)?.id ?? -1;

afterEach(() => {
  FV.pb = null;
  FV.actors = [];
});

describe("a figure the rules stand back up", () => {
  test("holding Party Finder, with no true form: lies where it fell for the wait, stands as itself on the rules' cell with their health, and goes after its second fall", () => {
    const peep = idOf(PARTY_FINDER, "peep");
    const seen = watch(PARTY_FINDER, peep);
    const [first, second] = seen.falls;
    expect(first?.ev.back).toBeGreaterThan(0);
    // Never puffed away while it waits.
    expect(first?.goneAt).toBeNull();
    expect(seen.rises).toHaveLength(1);
    const rose = seen.rises[0];
    expect(rose?.ev.why).toBe("graid");
    expect([rose?.standing, rose?.form, rose?.hp]).toEqual([true, "plain", rose?.ev.hp]);
    expect(rose?.to).toEqual(feetAt(rose?.ev.cell ?? -1));
    // It got up somewhere other than where it fell, and went there.
    expect(rose?.ev.cell).not.toBe(first?.ev.cell);
    // Down for good the second time: gone once its tumble is over.
    expect(second?.ev.back).toBeUndefined();
    expect((second?.goneAt ?? 0) - (second?.at ?? 0)).toBeGreaterThanOrEqual(TUMBLE);
    expect(seen.gone).toBe(true);
  });

  test("a true form, Second Wind and Seqwawa's roots each leave it standing in the rules' form, on their cell, with their health", () => {
    const worm = watch(PARTY_FINDER, idOf(PARTY_FINDER, "worm"));
    const wind = watch(SECOND_WIND, idOf(SECOND_WIND, "badger"));
    const roots = watch(SEQWAWA, idOf(SEQWAWA, "crab7"));
    for (const [seen, why, form] of [
      [worm, "graid", "true"],
      [wind, "wind", "plain"],
      [roots, "seqwawa", "plain"],
    ] as const) {
      const rose = seen.rises[0];
      expect([rose?.ev.why, rose?.standing, rose?.form, rose?.hp]).toEqual([why, true, form, rose?.ev.hp]);
      expect(rose?.to).toEqual(feetAt(rose?.ev.cell ?? -1));
    }
    // Seqwawa stands up one that was gone, in its puff, on a hex beside where it fell.
    expect(roots.falls[0]?.goneAt).not.toBeNull();
    expect(roots.rises[0]?.ev.cell).not.toBe(roots.falls[0]?.ev.cell);
  });

  test("these fights rise every way the rules have, so a new way of getting up needs a fight here", () => {
    const whys = [
      watch(PARTY_FINDER, idOf(PARTY_FINDER, "peep")),
      watch(SECOND_WIND, idOf(SECOND_WIND, "badger")),
      watch(SEQWAWA, idOf(SEQWAWA, "crab7")),
    ].flatMap((s) => s.rises.map((r) => r.ev.why));
    expect(new Set(whys)).toEqual(new Set(RISE_WHYS));
  });

  test("whatever the rules' `why`, a rise stands the actor up, in their form, going to their cell", () => {
    const unit = openPlayback(PARTY_FINDER, leadOf).fight.units[0];
    if (!unit) throw new Error("nobody");
    for (const why of RISE_WHYS satisfies readonly RiseWhy[]) {
      const a = actorFor(unit, feetAt(unit.cell), -Infinity);
      Object.assign(a, { fallAt: 10, gone: true, rising: false });
      FV.actors = [a];
      const cell = unit.cell + 1;
      standsUp({ t: "rise", id: unit.id, hp: 1, why, form: "true", cell }, 40);
      expect([why, a.gone, a.rising, a.fallAt, a.form, a.move?.to]).toEqual([
        why,
        false,
        false,
        Infinity,
        "true",
        feetAt(cell),
      ]);
    }
  });

  test("one the rules said would get up, and never did, goes as anyone does once its step has passed", () => {
    const pb = openPlayback(PARTY_FINDER, leadOf);
    FV.pb = pb;
    const unit = pb.fight.units[0];
    if (!unit) throw new Error("nobody");
    const a = actorFor(unit, feetAt(unit.cell), -Infinity);
    FV.actors = [a];
    liesDown({ t: "fall", id: unit.id, by: -1, cell: unit.cell, back: 20 }, 0);
    stepLying();
    expect([goneNow(TUMBLE + 1), a.rising]).toEqual([[], true]);
    // The fight goes past the step it should have stood on, and nothing stood it up.
    pb.fight.tick = 21;
    stepLying();
    expect([goneNow(TUMBLE + 1), a.rising, a.gone]).toEqual([[a], false, true]);
  });
});
