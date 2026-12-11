import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";

import { isRefused } from "@sequoia-leaf/core";

import { CRITTERS, CRITTERS_VERSION } from "./game.ts";
import type { State } from "./shapes.ts";
import { ctxAt, GAME, MINUTE, T0 } from "./testkit.ts";

/**
 * States as Leaf stores them, made by the rules of their version and frozen in `../stored`. Each must read after
 * any change to the species, the places or the numbers: a change that breaks one needs a migration where the
 * state is read, never a player locked out of their critters.
 */
const STORED = new URL("../stored/", import.meta.url);
const FIXTURES = readdirSync(STORED).map((name): [string, string] => [
  name,
  readFileSync(new URL(name, STORED), "utf8"),
]);

const read = (text: string): State => {
  const state = CRITTERS.decode(text);
  if (!state) throw new Error("does not read");
  return state;
};

describe("every stored state kept as a fixture", () => {
  test.each(FIXTURES)("%s reads, reads the same once stored again, runs on and takes a command", (_, text) => {
    const state = read(text);
    expect(state.v).toBe(CRITTERS_VERSION);
    expect(read(CRITTERS.encode(state))).toEqual(state);
    const later = ctxAt(T0 + 9 * 60 * MINUTE);
    // Read by the game Leaf runs, and by one that knows the species the fixture was made with.
    for (const game of [CRITTERS, GAME]) {
      const on = game.advance(state, later);
      expect(game.view(on, later)).toBeDefined();
      expect(isRefused(game.apply(on, { do: "buy", item: "sap", count: 1 }, later))).toBe(false);
    }
  });

  test("there is one for each kind of state Leaf keeps", () => {
    expect(FIXTURES.map(([name]) => name).toSorted()).toEqual([
      "forms-held.json",
      "home-unwelcomed.json",
      "matched.json",
      "new-player.json",
      "walking.json",
    ]);
  });

  test("a walk stored half done keeps what it did and runs on until it comes home", () => {
    const [, walking] = FIXTURES.find(([name]) => name === "walking.json") ?? ["", ""];
    const kept = read(walking).walk?.stretches ?? [];
    const on = GAME.advance(read(walking), ctxAt(T0 + 480 * MINUTE)).walk;
    expect(on?.stretches.slice(0, kept.length)).toEqual([...kept]);
    expect(on?.stretches.length).toBeGreaterThan(kept.length);
    expect(on?.home).not.toBeNull();
  });

  test("a critter of a species these rules do not know is kept as it was caught", () => {
    const state = read(FIXTURES.find(([name]) => name === "home-unwelcomed.json")?.[1] ?? "");
    expect(CRITTERS.view(state, ctxAt(T0)).hollow.map((c) => [c.species, c.form])).toEqual(
      state.hollow.map((c) => [c.species, c.species]),
    );
  });

  test("a state of version 1, kept before matches, reads with none fought and its party not yet kept", () => {
    const state = read(FIXTURES.find(([name]) => name === "walking.json")?.[1] ?? "");
    expect(state.battles).toEqual({ ...state.battles, rating: 1000, won: 0, lost: 0, kept: null, matches: [] });
  });

  test("a state of version 2 keeps its matches, its rating and the party it last kept", () => {
    const text = FIXTURES.find(([name]) => name === "matched.json")?.[1] ?? "";
    const { battles } = read(text);
    expect(battles.matches.map((m) => [m.kind, m.result, m.rating?.now ?? null])).toEqual([
      ["match", "win", 1016],
      ["match", "loss", 999],
      ["spar", "loss", null],
    ]);
    expect(battles.kept?.party.map((c) => c.species)).toEqual(["fern", "puff", "digger"]);
    expect(JSON.stringify(battles)).not.toContain("Sprout");
  });

  test("text of another shape or version does not read", () => {
    const text = FIXTURES.find(([name]) => name === "new-player.json")?.[1] ?? "";
    expect(text).toContain('"v": 1');
    expect(CRITTERS.decode(text.replace('"v": 1', '"v": 3'))).toBeNull();
    expect(CRITTERS.decode(text.replace('"v": 1', '"v": 2'))).toBeNull();
    expect(CRITTERS.decode(text.replace('"game": "critters"', '"game": "pulls"'))).toBeNull();
    expect(CRITTERS.decode("{")).toBeNull();
  });
});
