import { describe, expect, it } from "bun:test";

import { CRITTERS, newState } from "@sequoia-leaf/critters";

import { ctx, done, HOUR, matched } from "./fixtures.ts";
import { readNotes, readView } from "./wire.ts";

/** Two values the same, whatever their types. */
function same(read: unknown, made: unknown): void {
  expect(read).toEqual(made);
}
/** What Leaf sends: the rules' own view and notes, through JSON. */
const sent = (v: unknown): unknown => JSON.parse(JSON.stringify(v));
describe("reading what Leaf sends of Critters", () => {
  it("reads the rules' own view at every step of a game, and the notes each command gave", () => {
    let state = newState(ctx(0));
    same(readView(sent(CRITTERS.view(state, ctx(0)))), CRITTERS.view(state, ctx(0)));
    const steps: [unknown, number][] = [
      [{ do: "start", species: "tump" }, 1],
      [{ do: "name", n: 1, name: "Moss" }, 2],
      [{ do: "walk", place: "guild-lanes", minutes: 60, sap: 1 }, 3],
      [{ do: "home" }, HOUR + 10],
      [{ do: "buy", item: "glass", count: 2 }, HOUR + 11],
    ];
    for (const [command, now] of steps) {
      const answer = done(state, command, now);
      state = answer.state;
      const read: unknown = readNotes(sent(answer.notes));
      expect(read).toEqual(sent(answer.notes));
      const view = CRITTERS.view(state, ctx(now));
      same(readView(sent(view)), view);
    }
    // A walk out, with its stretches, reads too; and a throw's note, caught or slipped.
    state = done(state, { do: "walk", place: "guild-lanes", minutes: 60, sap: 0 }, HOUR + 20).state;
    const out = CRITTERS.view(state, ctx(HOUR + 20 + 45 * 60_000));
    expect(out.walk?.stretches.length).toBeGreaterThan(0);
    same(readView(sent(out)), out);
    const waiting = out.sightings[0];
    if (waiting) {
      const thrown = done(
        CRITTERS.advance(state, ctx(HOUR * 2)),
        { do: "throw", sighting: waiting.n, jar: "clay" },
        HOUR * 2,
      );
      const read: unknown = readNotes(sent(thrown.notes));
      expect(read).toEqual(sent(thrown.notes));
    }
  });

  it("reads nothing from what these rules could not have made", () => {
    const view = CRITTERS.view(newState(ctx(0)), ctx(0));
    expect(readView(sent({ ...view, bag: { clay: -1 } }))).toBeNull();
    expect(readView(sent({ ...view, walk: { place: "x" } }))).toBeNull();
    expect(readView(null)).toBeNull();
    expect(readNotes([{ t: "caught", sighting: 3 }])).toBeNull();
    expect(readNotes([{ t: "something else" }])).toBeNull();
    expect(readNotes([{ t: "matched", match: {} }])).toBeNull();
    expect(readView(sent({ ...view, battles: { ...view.battles, matches: [{ kind: "match" }] } }))).toBeNull();
    expect(readNotes("no")).toBeNull();
  });

  it("reads a match as the rules made it: in its note, and among the last matches of the view", () => {
    const { state, notes } = matched("match");
    const read: unknown = readNotes(sent(notes));
    expect(read).toEqual(sent(notes));
    const view = CRITTERS.view(state, ctx(HOUR));
    expect(view.battles.matches).toHaveLength(1);
    expect(view.battles.matches[0]?.rating).not.toBeNull();
    same(readView(sent(view)), view);
    // A spar keeps no rating, and reads the same.
    const spar = matched("spar");
    expect(CRITTERS.view(spar.state, ctx(HOUR)).battles.matches[0]?.rating).toBeNull();
    same(readView(sent(CRITTERS.view(spar.state, ctx(HOUR)))), CRITTERS.view(spar.state, ctx(HOUR)));
  });
});
