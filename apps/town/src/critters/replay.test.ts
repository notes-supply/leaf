import { describe, expect, it } from "bun:test";

import { stepFight } from "@sequoia-leaf/raid/fight/engine.ts";

import { matched } from "./fixtures.ts";
import { openReplay, paceOf, WATCH_MOST } from "./replay.ts";

const matchOf = (kind: "match" | "spar") => {
  const note = matched(kind).notes.find((n) => n.t === "matched");
  if (note?.t !== "matched") throw new Error("no match");
  return note.match;
};

describe("a match played again", () => {
  it("steps to the end Leaf kept, every unit one of the match's own critters", () => {
    const match = matchOf("match");
    const replay = openReplay(match);
    expect(replay.plays).toBe(true);
    expect(replay.fight.units.map((u) => [u.side, replay.stood(u)?.species])).toEqual(
      expect.arrayContaining([...match.ours.map((c) => [0, c.species]), ...match.theirs.map((c) => [1, c.species])]),
    );
    expect(replay.fight.units).toHaveLength(match.ours.length + match.theirs.length);
    while (!replay.fight.over) stepFight(replay.fight);
    expect(replay.fight.result).toBe(match.result);
    expect(replay.fight.tick).toBe(replay.ticks);
  });

  it("is never watched for longer than its most, however long it was fought", () => {
    for (const ticks of [60, 300, 620, 2400]) expect(ticks / paceOf(ticks)).toBeLessThanOrEqual(WATCH_MOST);
    expect(paceOf(60)).toBe(paceOf(200));
  });

  it("is not played to another end than the one Leaf kept", () => {
    const match = matchOf("spar");
    const other = match.result === "win" ? "loss" : "win";
    expect(openReplay({ ...match, result: other }).plays).toBe(false);
  });
});
