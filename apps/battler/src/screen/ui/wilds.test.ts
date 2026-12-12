import { describe, expect, test } from "bun:test";

import { LEGACY_ERA, type Party, type RaidNote, type RunView, startRun, wayOn, wingOf } from "@sequoia-leaf/raid";

import { type BackLines, backLines, bossOfWing, ruleLine, ruleTitle, shiftedLine } from "./wilds.ts";

/** A row of the card by its label: its value, or null where the card has no such row. */
const fact = (b: BackLines, label: string): string | null => b.facts.find(([l]) => l === label)?.[1] ?? null;

const party = (who: string, title: string, boss = false): Party => ({
  who,
  title,
  figures: [{ kind: boss ? "oldbramble" : "rock", stars: 1, seat: 3, items: [], fed: 0 }],
  boons: [],
  might: 100,
});
function runAt(room: number, across: Party | null, result: "win" | "loss" | "draw" = "loss"): RunView {
  const run = startRun(3, { era: LEGACY_ERA, way: wayOn({ id: "wilds" }) });
  run.room = room;
  run.resolve = 9;
  run.stage = { phase: "plan", picks: [] };
  if (across) {
    run.record.push({ room: room - 1, kind: "spar", result, standing: [0, 2], boss: null });
    run.last = { seed: 1, era: LEGACY_ERA, sides: [party("You", ""), across] };
  }
  return run;
}

describe("the card that picks a run of the Wilds back up", () => {
  test("says where the run is in its wing, the wing's rule, the boss waiting, the best ever and the last room", () => {
    const run = runAt(36, party("Hodge", "brought Moss Fangs"));
    run.wing = { rule: "fog", at: wingOf(36), stumps: [] };
    expect(backLines(run, 44)).toEqual({
      facts: [
        ["Room", "37"],
        ["Health", "9"],
        ["Boss waiting", "Swipe, room 40"],
        ["Best ever", "room 44"],
        ["Last room", "lost to Hodge's party"],
      ],
      rule: "Fog: No attack reaches further than 2 hexes.",
    });
  });
  test("before the first rule, with a rule to pick, and with none in an old run's wing, it says when one is picked", () => {
    const first = backLines(runAt(2, null), 0);
    expect(first.rule).toBe("After the boss in room 5, you pick a rule for each 5 rooms.");
    expect([fact(first, "Boss waiting"), fact(first, "Best ever"), fact(first, "Last room")]).toEqual([
      "Snag, room 5",
      null,
      null,
    ]);
    const picking = runAt(5, party("Greg", "brought Mist Fangs"), "win");
    picking.stage = { phase: "plan", picks: [{ kind: "rule", options: ["fog", "long"] }] };
    expect(backLines(picking, 5).rule).toBe("You pick the rule for rooms 6 to 10 next.");
    expect(fact(backLines(picking, 5), "Last room")).toBe("won against Greg's party");
    const drawn = backLines(runAt(22, party("Crab #7", "brought Ember Slingers"), "draw"), 22);
    expect(drawn.rule).toBe("No rule in these rooms. You pick one after the boss in room 25.");
    expect(fact(drawn, "Last room")).toBe("a draw with Crab #7's party");
    expect(fact(backLines(runAt(22, party("a Barrow Gnome", "brought Moss Fangs")), 22), "Last room")).toBe(
      "lost to Hodge's party",
    );
    expect(fact(backLines(runAt(5, party("The forest", "Old Bramble", true)), 0), "Last room")).toBe("lost to Snag");
    expect(fact(backLines(runAt(22, party("Nipper", "brought Ember Slingers")), 22), "Last room")).toBe(
      "lost to Crab #7's party",
    );
    expect(fact(backLines(runAt(5, party("The forest", "Zero", true)), 0), "Last room")).toBe(
      "lost to The Crab Nobody Counted",
    );
  });
  test("names the forest's party by its plan: a boss by its name, the rest as words", () => {
    expect(fact(backLines(runAt(8, party("The forest", "Gnats in the brambles")), 0), "Last room")).toBe(
      "lost to gnats in the brambles",
    );
    expect(fact(backLines(runAt(5, party("The forest", "Snag", true)), 0), "Last room")).toBe("lost to Snag");
  });
});

describe("the rule's words", () => {
  test("a rule holds on the room's card only in its own wing", () => {
    const run = runAt(7, null);
    run.wing = { rule: "elbow", at: 1, stumps: [] };
    expect(ruleLine(run)).toBe("Elbow Room: A figure that starts with no friend touching it has 30% more attack.");
    expect(ruleLine(run, 10)).toBeNull();
    run.wing = null;
    expect(ruleLine(run)).toBeNull();
  });
  test("the pick is titled with its wing's rooms, and the boss beside it is the wing's last room's", () => {
    expect(ruleTitle(5)).toBe("A rule for rooms 6 to 10");
    expect(ruleTitle(35)).toBe("A rule for rooms 36 to 40");
    expect(bossOfWing(5)).toEqual({ room: 10, name: "Swipe", kind: "hoardmagpie" });
    expect(bossOfWing(10)).toEqual({ room: 15, name: "The Crab Nobody Counted", kind: "bigcrab" });
  });
  test("figures moved off closed hexes are named in one line", () => {
    const run = startRun(3, { era: LEGACY_ERA, way: wayOn({ id: "wilds" }) });
    run.board[4] = { id: 50, kind: "rock", stars: 1, items: [], fed: 0, fights: 0 };
    run.bench[0] = { id: 51, kind: "finch", stars: 1, items: [], fed: 0, fights: 0 };
    const notes: RaidNote[] = [
      { t: "shifted", piece: 50, from: 0, to: { on: "board", at: 4 } },
      { t: "shifted", piece: 51, from: 6, to: { on: "bench", at: 0 } },
    ];
    expect(shiftedLine(notes, run)).toBe("Moved off closed hexes: Rock, Twig.");
    expect(shiftedLine([], run)).toBeNull();
  });
});
