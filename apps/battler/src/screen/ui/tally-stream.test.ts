import { describe, expect, test } from "bun:test";

import { type FightEvent, type FightSetup, LAST_ERA, openFight, stepFight, tally } from "@sequoia-leaf/raid";
import { type UnitKind } from "@sequoia-leaf/raid/content/figures.ts";

import { TallyStream } from "./tally-stream.ts";

function party(kinds: readonly UnitKind[]) {
  return {
    who: "test",
    title: "",
    figures: kinds.map((kind, i) => ({
      kind,
      stars: 2 as const,
      seat: i * 2,
      items: [],
      fed: 0,
    })),
    boons: [],
    might: 100,
  };
}

describe("TallyStream", () => {
  test("matches tally(events, ids) at every step including summons and resets", () => {
    const setup: FightSetup = {
      seed: 42,
      era: LAST_ERA,
      sides: [
        party(["glorp", "clutch", "crab7", "moth", "worm"]),
        party(["badger", "slug", "emberkit", "finch", "rock"]),
      ],
    };
    const fight = openFight(setup);
    const seen: FightEvent[] = [];
    const stream = new TallyStream();
    const ids = (): number[] => fight.units.map((u) => u.id);

    // Before any events are shown (summoned opening units already exist in fight.units)
    const first = stream.update(seen, ids());
    expect(first.changed).toBe(true);
    expect(first.rows).toEqual(tally(seen, ids()));

    // Unchanged call skips work
    expect(stream.update(seen, ids()).changed).toBe(false);

    // Opening events one by one (including opening summons)
    for (const ev of fight.opening) {
      seen.push(ev);
      const res = stream.update(seen, ids());
      expect(res.changed).toBe(true);
      expect(res.rows).toEqual(tally(seen, ids()));
    }

    // Step through the whole fight, checking parity every 10 ticks and at the end
    let step = 0;
    while (!fight.over) {
      seen.push(...stepFight(fight));
      step++;
      if (step % 10 === 0 || fight.over) {
        const res = stream.update(seen, ids());
        expect(res.rows).toEqual(tally(seen, ids()));
      }
    }

    // Switching to a fresh event list resets cleanly
    const fresh: FightEvent[] = [];
    const afterReset = stream.update(fresh, [0, 1]);
    expect(afterReset.changed).toBe(true);
    expect(afterReset.rows).toEqual(tally(fresh, [0, 1]));
  });
});
