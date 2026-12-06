/**
 * Where choosing a home stands, step by step: Leaf's word heard (or still being worked out), a site
 * pressed and taken, and each way a take comes back. A refusal keeps the choice open: a site
 * somebody took a moment ago is marked theirs at once and the claims asked again.
 */
import { describe, expect, test } from "bun:test";

import { CHANGED, type Choosing, type Event, NO_ANSWER, SHUT, STARTING, step, takeable } from "./choosing.ts";
import type { Choice } from "./routes.ts";

const SITES: Choice[] = [
  { site: 1, kind: "home", free: true, holds: true, yours: false },
  { site: 2, kind: "home", free: true, holds: true, yours: false },
  { site: 3, kind: "home", free: true, holds: false, yours: false },
  { site: 4, kind: "home", free: false, holds: true, yours: false },
];

const run = (...events: Event[]): Choosing => events.reduce(step, STARTING);
const heard: Event = { do: "choices", answer: { is: "chosen", home: null, sites: SITES } };
const taking = (site: number): Event[] => [heard, { do: "pick", site }, { do: "take" }];

describe("Leaf's word on the sites", () => {
  test("being worked out: no list yet, and asked again after the seconds Leaf says", () => {
    const c = run({ do: "choices", answer: { is: "coming", seconds: 4 } });
    expect([c.choices, c.again]).toEqual([null, 4]);
    expect(step(c, heard)).toMatchObject({ choices: SITES, again: null });
  });

  test("no answer: asked again, and said while there is no list", () => {
    expect(run({ do: "choices", answer: { is: "failed" } })).toMatchObject({ again: 5, said: NO_ANSWER });
  });

  test("a player who has a home is told so", () => {
    expect(run({ do: "choices", answer: { is: "chosen", home: 9, sites: [] } }).stage).toEqual({ is: "home", site: 9 });
  });

  test("the country shut meanwhile", () => {
    expect(run({ do: "choices", answer: { is: "shut" } }).said).toBe(SHUT);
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

  test("one press takes the site pressed; nothing else is pressed meanwhile", () => {
    const c = run(...taking(1));
    expect(c.stage).toEqual({ is: "taking", site: 1 });
    expect(step(c, { do: "pick", site: 2 }).picked).toBe(1);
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
    expect([c.stage.is, c.said]).toEqual(["looking", "Clay Bank does not fit on that site."]);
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
