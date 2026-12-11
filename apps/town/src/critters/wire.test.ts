import { describe, expect, it } from "bun:test";

import { CRITTERS, newState, type State } from "@sequoia-leaf/critters";

import { readNotes, readView } from "./wire.ts";

const ctx = (now: number, seed = 7) => ({
  now,
  player: { id: "7e570000-0000-4000-8000-000000000001", guest: false },
  seed,
  room: 0,
  awards: [],
  postcards: {},
});
/** What the page shows of a view: all but the matches between players. */
const shown = (view: ReturnType<typeof CRITTERS.view>) =>
  Object.fromEntries(Object.entries(view).filter(([field]) => field !== "battles"));
/** Two values the same, whatever their types. */
function same(read: unknown, made: unknown): void {
  expect(read).toEqual(made);
}
/** What Leaf sends: the rules' own view and notes, through JSON. */
const sent = (v: unknown): unknown => JSON.parse(JSON.stringify(v));
const done = (state: State, command: unknown, now: number) => {
  const read = CRITTERS.command(command);
  if (read === null) throw new Error("not a command");
  const answer = CRITTERS.apply(state, read, ctx(now));
  if ("refused" in answer) throw new Error(answer.refused);
  return answer;
};

describe("reading what Leaf sends of Critters", () => {
  it("reads the rules' own view at every step of a game, and the notes each command gave", () => {
    const HOUR = 3_600_000;
    let state = newState(ctx(0));
    same(readView(sent(CRITTERS.view(state, ctx(0)))), shown(CRITTERS.view(state, ctx(0))));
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
      same(readView(sent(view)), shown(view));
    }
    // A walk out, with its stretches, reads too; and a throw's note, caught or slipped.
    state = done(state, { do: "walk", place: "guild-lanes", minutes: 60, sap: 0 }, HOUR + 20).state;
    const out = CRITTERS.view(state, ctx(HOUR + 20 + 45 * 60_000));
    expect(out.walk?.stretches.length).toBeGreaterThan(0);
    same(readView(sent(out)), shown(out));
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
    // A match's note is another screen's: passed over, never a fault.
    expect(
      readNotes([
        { t: "matched", match: {} },
        { t: "left", sighting: 3 },
      ]),
    ).toEqual([{ t: "left", sighting: 3 }]);
    expect(readNotes("no")).toBeNull();
  });
});
