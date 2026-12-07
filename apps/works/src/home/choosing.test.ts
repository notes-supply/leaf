/**
 * Where choosing a home stands, step by step: Leaf's word heard (or still being worked out), a site
 * pressed and taken, and each way a take comes back. A refusal keeps the choice open: a site
 * somebody took a moment ago is marked theirs at once and the claims asked again.
 */
import { describe, expect, test } from "bun:test";

import {
  CHANGED,
  type Choosing,
  type Event,
  NO_ANSWER,
  NOT_SAVED,
  SHUT,
  STARTING,
  step,
  takeable,
} from "./choosing.ts";
import { moveWords } from "./panel.ts";
import type { Choice, Move } from "./routes.ts";

const SITES: Choice[] = [
  { site: 1, kind: "home", free: true, holds: true, yours: false },
  { site: 2, kind: "home", free: true, holds: true, yours: false },
  { site: 3, kind: "home", free: true, holds: false, yours: false },
  { site: 4, kind: "home", free: false, holds: true, yours: false },
];

/** The page's clock as Leaf's word is heard, in the tests that do not turn on it. */
const NOW = Date.parse("2026-12-07T04:48:00.000Z");
const run = (...events: Event[]): Choosing => events.reduce(step, STARTING);
const heard: Event = {
  do: "choices",
  answer: { is: "chosen", home: null, yard: true, sites: SITES, move: null },
  now: NOW,
};
const taking = (site: number): Event[] => [heard, { do: "pick", site }, { do: "take" }, { do: "saved", ok: true }];

describe("Leaf's word on the sites", () => {
  test("being worked out: no list yet, and asked again after the seconds Leaf says", () => {
    const c = run({ do: "choices", answer: { is: "coming", seconds: 4 }, now: NOW });
    expect([c.choices, c.again]).toEqual([null, 4]);
    expect(step(c, heard)).toMatchObject({ choices: SITES, again: null });
  });

  test("no answer: asked again, and said while there is no list", () => {
    expect(run({ do: "choices", answer: { is: "failed" }, now: NOW })).toMatchObject({ again: 5, said: NO_ANSWER });
  });

  test("a home Leaf knows of while the page's yard is still on the guild land: the page is behind, and opens again", () => {
    expect(
      run({ do: "choices", answer: { is: "chosen", home: 9, yard: true, sites: [], move: null }, now: NOW }).stage,
    ).toEqual({
      is: "home",
      site: 9,
    });
  });

  test("the country shut meanwhile", () => {
    expect(run({ do: "choices", answer: { is: "shut" }, now: NOW }).said).toBe(SHUT);
  });
});

describe("taking a site", () => {
  test("only a free site that holds the yard, and nobody's in the claims, may be taken", () => {
    const c = run(heard);
    expect([1, 2, 3, 4].map((s) => takeable(c, s))).toEqual([true, true, false, false]);
    expect(takeable(step(c, { do: "claims", claims: [{ site: 2, name: "Quillon" }] }), 2)).toBe(false);
    expect(run({ do: "pick", site: 1 }, { do: "take" }).stage.is).toBe("looking");
    expect(run(heard, { do: "pick", site: 3 }, { do: "take" }).stage.is).toBe("looking");
  });

  test("one press takes the site pressed, the yard saved first; nothing else is pressed meanwhile", () => {
    const pressed = run(heard, { do: "pick", site: 1 }, { do: "take" });
    expect(pressed.stage).toEqual({ is: "taking", site: 1, saved: false });
    const c = run(...taking(1));
    expect(c.stage).toEqual({ is: "taking", site: 1, saved: true });
    expect(step(c, { do: "pick", site: 2 }).picked).toBe(1);
  });

  test("a yard not saved in the time a take waits: the take is dropped, and the player told", () => {
    const c = run(heard, { do: "pick", site: 1 }, { do: "take" }, { do: "saved", ok: false });
    expect([c.stage, c.said, c.picked, takeable(c)]).toEqual([{ is: "looking" }, NOT_SAVED, 1, true]);
  });

  test("taken: the land Leaf made, and the home", () => {
    const c = run(...taking(1), { do: "taking", answer: { is: "taken", site: 1, town: 0, land: "ab", rev: 3 } });
    expect(c.stage).toEqual({ is: "taken", site: 1, land: "ab" });
  });

  test("its land being made: asked again after the seconds Leaf says, still taking", () => {
    const c = run(...taking(1), { do: "taking", answer: { is: "coming", seconds: 2 } });
    expect([c.stage.is, c.again]).toEqual(["taking", 2]);
  });

  test("somebody took it a moment ago: marked theirs, the site still pressed with why, the claims asked again", () => {
    const c = run(...taking(1), {
      do: "taking",
      answer: { is: "refused", code: "site_taken", message: "Somebody has taken that site" },
    });
    expect(c.stage.is).toBe("looking");
    expect(c.picked).toBe(1);
    expect(c.said).toBe("Somebody took this site a moment ago. Choose another.");
    expect(c.choices?.find((s) => s.site === 1)?.free).toBe(false);
    expect(c.ask).toBe(true);
    expect(takeable(c, 2)).toBe(true);
    expect(step(c, { do: "asked" }).ask).toBe(false);
  });

  test("somebody else took the site whose card is open: the next is pressed in its place, the one taken kept to say", () => {
    const c = run(heard, { do: "pick", site: 1 }, { do: "instead", site: 2 });
    expect([c.picked, c.lost, c.said, takeable(c)]).toEqual([2, 1, null, true]);
    expect(step(c, { do: "pick", site: 4 }).lost).toBeNull();
    expect(step(c, { do: "take" }).lost).toBeNull();
  });

  test("the yard changed on Leaf as it was taken: the site stays free, to be pressed again", () => {
    const c = run(...taking(1), {
      do: "taking",
      answer: { is: "refused", code: "site_taken", message: "Your yard changed as the site was taken. Try again" },
    });
    expect([c.said, c.choices?.find((s) => s.site === 1)?.free, takeable(c)]).toEqual([CHANGED, true, true]);
  });

  test("the yard does not fit: Leaf's plot named, the choice open", () => {
    const c = run(...taking(2), {
      do: "taking",
      answer: { is: "refused", code: "does_not_hold", message: "Clay Bank does not fit on that site" },
    });
    expect([c.stage.is, c.said]).toEqual(["looking", "Clay Bank does not fit on this site."]);
  });

  test("a home already: the home, and the page opens on it", () => {
    const c = run(...taking(2), { do: "taking", answer: { is: "refused", code: "has_home", message: "" } });
    expect(c.stage).toEqual({ is: "home", site: 2 });
  });

  test("no answer or the country shut: back to looking, saying so", () => {
    expect(run(...taking(1), { do: "taking", answer: { is: "failed" } })).toMatchObject({
      stage: { is: "looking" },
      said: NO_ANSWER,
    });
    expect(run(...taking(1), { do: "taking", answer: { is: "shut" } }).said).toBe(SHUT);
  });
});

/** The steps from a page whose yard stands in its home already. */
const movingFrom = (...events: Event[]): Choosing => events.reduce(step, { ...STARTING, moving: true });

describe("moving a home", () => {
  const OURS: Choice[] = [...SITES.slice(0, 3), { site: 4, kind: "home", free: false, holds: true, yours: true }];
  const moving = (move: Move, now = NOW): Event[] => [
    { do: "choices", answer: { is: "chosen", home: 4, yard: true, sites: OURS, move }, now },
  ];
  const allowed: Move = { allowed: true, code: null, message: null, from: null };
  const lately: Move = {
    allowed: false,
    code: "moved_lately",
    message: "You moved less than a day ago. You may move again from 2026-12-07T12:00:00.000Z",
    from: "2026-12-07T12:00:00.000Z",
  };
  const bought: Move = {
    allowed: false,
    code: "bought_land",
    message: "Your yard holds Iron Knoll, which is its site's own land, so it stays where it is",
    from: null,
  };

  test("a yard in its home is moved, not sent to open again: its home known, other free sites taken as a move", () => {
    const c = movingFrom(...moving(allowed), { do: "pick", site: 1 }, { do: "take" });
    expect([c.home, c.stage]).toEqual([4, { is: "taking", site: 1, saved: false }]);
    expect(takeable(movingFrom(...moving(allowed)), 4)).toBe(false);
  });

  test("while Leaf will not let it move, no site is taken, and the player is told why in words", () => {
    for (const move of [lately, bought]) {
      const c = movingFrom(...moving(move), { do: "pick", site: 1 }, { do: "take" });
      expect([takeable(c, 1), c.stage.is]).toEqual([false, "looking"]);
    }
    const now = Date.parse("2026-12-07T04:48:00.000Z");
    expect(moveWords(lately, now)).toBe(
      "You moved your home less than a day ago. You can move it again in 7 h 12 min.",
    );
    expect(moveWords(bought, now)).toBe("Your yard has one of this site's own plots, so it stays here.");
    expect(moveWords(bought, now, "Your yard has Iron Knoll, one of this site's own plots, so it stays here.")).toBe(
      "Your yard has Iron Knoll, one of this site's own plots, so it stays here.",
    );
    expect(moveWords(allowed, now)).toBeNull();
    expect(moveWords(null, now)).toBeNull();
  });

  test("a chooser left open as the day's wait ends asks Leaf again then, and a site may be taken", () => {
    const ends = Date.parse(lately.from ?? "");
    // Heard 90 seconds before the wait ends: asked again a second after it does.
    const waiting = movingFrom(...moving(lately, ends - 90_000));
    expect(waiting.again).toBe(91);
    const then = step({ ...waiting, picked: 1 }, moving(allowed, ends + 1000)[0] ?? { do: "asked" });
    expect([then.again, takeable(then)]).toEqual([null, true]);
    // A page's clock ahead of Leaf's: still waiting by Leaf's word, so asked again a few seconds on, not at once.
    expect(step(waiting, moving(lately, ends + 2000)[0] ?? { do: "asked" }).again).toBe(5);
    expect(movingFrom(...moving(bought)).again).toBeNull();
  });
});
