import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";

import { isRefused } from "@sequoia-leaf/core";

import { XP_MOST, xpAt } from "./grow.ts";
import type { State } from "./shapes.ts";
import { advanced, atLevel, ctxAt, did, GAME, MINUTE, started, T0, withCritter, withXp } from "./testkit.ts";
import { REFUSALS, TRADE_REFUSALS } from "./words.ts";

const view = (s: State, now = T0) => GAME.view(s, ctxAt(now));
const send = (s: State, place: string, minutes: number): State => did(s, { do: "walk", place, minutes, sap: 0 }).state;

describe("a refusal's words", () => {
  test("come from a module that loads nothing else, for a command, a match and a trade alike", () => {
    const text = readFileSync(new URL("./words.ts", import.meta.url), "utf8");
    expect(text).not.toMatch(/^\s*import\b/m);
    const refused = GAME.apply(GAME.create(ctxAt(T0)), { do: "home" }, ctxAt(T0));
    if (!isRefused(refused)) throw new Error("done");
    const words: Readonly<Record<string, string>> = REFUSALS;
    expect(words[refused.refused]).toBe("Pick your first critter first.");
    expect(REFUSALS.small_party).toBe("A match takes a party of 3 critters or more.");
    expect(TRADE_REFUSALS.walking).toEqual({
      you: "That critter is out on a walk.",
      they: "That critter of theirs is out on a walk.",
    });
  });
});

describe("the forms a player has held", () => {
  test("keep a form grown out of after the hollow holds none of it", () => {
    const s = started("fern");
    expect(view(s).forms).toEqual({ fern: [1] });
    const back = advanced(send(withXp(s, xpAt(16) - 1), "guild-lanes", 15), T0 + 15 * MINUTE);
    expect(view(back).hollow.map((c) => c.form)).toEqual(["Bracken"]);
    expect(view(back).forms).toEqual({ fern: [1, 2] });
  });

  test("gain a form brought by a trade", () => {
    const maker = withCritter(atLevel(started("fern"), 32), 2);
    const taker = started("puff");
    const done = GAME.between?.(maker, taker, { gives: [{ kind: "critter", n: 2 }], takes: [] });
    if (done === undefined || "refused" in done) throw new Error("not traded");
    expect(view(done.b).forms).toEqual({ puff: [1], fern: [3] });
  });

  test("are filled for a state stored before they were kept, from what its hollow holds", () => {
    const text = readFileSync(new URL("../stored/home-unwelcomed.json", import.meta.url), "utf8");
    const old = GAME.decode(text);
    if (old === null) throw new Error("does not read");
    expect(old.hollow.map((c) => c.species)).toEqual(["digger", "digger"]);
    expect(old.forms).toEqual({ digger: [1, 2] });
  });
});

describe("a walk's party as it set off", () => {
  test("is in the view, so a critter at the top level shows no change after a won fight", () => {
    const top = atLevel(started("fern"), 40);
    const back = advanced(send(top, "guild-lanes", 15), T0 + 15 * MINUTE);
    const shown = view(back);
    expect(shown.walk?.stretches.some((x) => x.meeting?.won === true)).toBe(true);
    expect(shown.walk?.setOff).toEqual([{ n: 1, xp: XP_MOST }]);
    expect(shown.hollow[0]?.xp).toBe(XP_MOST);
  });

  test("is each of the party's xp when the walk began, below the top level", () => {
    const s = atLevel(started("fern"), 10);
    const back = advanced(send(s, "guild-lanes", 60), T0 + 60 * MINUTE);
    const setOff = view(back).walk?.setOff[0]?.xp ?? 0;
    expect(setOff).toBe(xpAt(10));
    expect((view(back).hollow[0]?.xp ?? 0) - setOff).toBe(
      back.walk?.stretches.reduce((sum, x) => sum + (x.meeting?.won ? x.meeting.xp : 0), 0) ?? 0,
    );
  });
});
