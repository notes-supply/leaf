import { describe, expect, it } from "bun:test";

import { type Ctx, isRefused } from "@sequoia-leaf/core";
import { eraAt } from "@sequoia-leaf/raid/content/releases.ts";

import { encodePulls, PULLS, type Pulls, type PullsCommand, SHOWCASE_MOST } from "./game.ts";
import { readView } from "./wire.ts";

/** Wednesday 25 November 2026, 12:00 UTC: banner-1 is open. */
const T0 = Date.UTC(2026, 10, 25, 12);
const HOUR = 3_600_000;
const ctx = (now = T0, seed = 7): Ctx => ({
  now,
  player: { id: "mossback", guest: false },
  seed,
  room: 0,
  awards: [],
  postcards: {},
});
const command = (v: unknown): PullsCommand => {
  const c = PULLS.command(v);
  if (!c) throw new Error("the wire does not read the command");
  return c;
};
function done(state: Pulls, v: unknown, at = ctx()): Pulls {
  const answer = PULLS.apply(state, command(v), at);
  if (isRefused(answer)) throw new Error(`Refused: ${answer.refused}`);
  return answer.state;
}
const refused = (state: Pulls, v: unknown): string | null => {
  const answer = PULLS.apply(state, command(v), ctx());
  return isRefused(answer) ? answer.refused : null;
};
/** A player holding these figures, one copy each. */
const holding = (...ids: string[]): Pulls => ({
  ...PULLS.create(ctx()),
  have: Object.fromEntries(ids.map((id) => [`figure:${id}`, 1])),
});
const showcase = (...ids: string[]) => ({ do: "showcase", prizes: ids.map((id) => `figure:${id}`) });

describe("the showcase", () => {
  it("is the figures the player picked, in the order they said, and said again it is replaced whole", () => {
    const s = holding("greg", "moth", "worm");
    const shown = done(s, showcase("moth", "greg"));
    expect(shown.showcase).toEqual(["figure:moth", "figure:greg"]);
    expect(done(shown, showcase("greg", "worm", "moth")).showcase).toEqual([
      "figure:greg",
      "figure:worm",
      "figure:moth",
    ]);
    expect(done(shown, showcase()).showcase).toEqual([]);
  });
  it("changes nothing else, costs nothing and notes nothing", () => {
    const s = holding("greg", "moth");
    const answer = PULLS.apply(s, command(showcase("greg")), ctx());
    if (isRefused(answer)) throw new Error(answer.refused);
    expect({ ...answer.state, showcase: s.showcase }).toEqual(s);
    expect([answer.notes, answer.leaf ?? [], answer.coins ?? []]).toEqual([[], [], []]);
  });
  it("holds at most 6, none twice, and only figures the player has", () => {
    const seven = ["greg", "moth", "worm", "finch", "crab7", "slug", "jay"];
    const s = holding(...seven);
    expect(SHOWCASE_MOST).toBe(6);
    expect(PULLS.command(showcase(...seven))).toBeNull();
    expect(done(s, showcase(...seven.slice(0, 6))).showcase).toHaveLength(6);
    expect(refused(s, showcase("greg", "greg"))).toBe("repeated");
    expect(refused(s, showcase("heron"))).toBe("not_owned");
    expect(refused({ ...s, have: { ...s.have, "thing:rock": 1 } }, { do: "showcase", prizes: ["thing:rock"] })).toBe(
      "not_a_figure",
    );
  });
  it("is all that anybody else is shown: the figures in it, how many of each and when each was first got", () => {
    const pulled = done(PULLS.create(ctx()), { do: "pull", pool: "grove", n: 10, with: "leaf", era: eraAt(T0) });
    const [first = "", second] = Object.keys(pulled.have);
    const shown = done(pulled, { do: "showcase", prizes: [first] });
    const seen = PULLS.visit?.(shown, ctx(T0 + HOUR));
    expect(seen?.showcase).toEqual([first]);
    expect(Object.keys(seen?.have ?? {})).toEqual([first]);
    expect(Object.keys(seen?.first ?? {})).toEqual([first]);
    expect(second).toBeDefined();
    expect([seen?.history, seen?.seeds, seen?.pulls, seen?.free.waiting]).toEqual([[], 0, 0, 0]);
    expect(seen?.counters).toEqual({
      grove: { top: 0, mid: 0, owed: false },
      banner: { top: 0, mid: 0, owed: false },
    });
    expect(readView(JSON.parse(JSON.stringify(seen)))).toEqual(seen ?? null);
  });
});

describe("when a figure was first got", () => {
  it("is kept with how: the pool it was pulled from, Seeds, or a grant; a later copy leaves it as it was", () => {
    const era = eraAt(T0);
    const once = done(PULLS.create(ctx()), { do: "pull", pool: "grove", n: 1, with: "free", era });
    const [prize = ""] = Object.keys(once.have);
    expect(once.first).toEqual({ [prize]: { at: T0, how: "pull", pool: "grove" } });
    let s = once;
    for (let n = 0; n < 40 && (s.have[prize] ?? 0) < 2; n++)
      s = done(s, { do: "pull", pool: "banner-1", n: 10, with: "leaf", era }, ctx(T0 + HOUR, n));
    expect(s.have[prize]).toBeGreaterThan(1);
    expect(s.first[prize]).toEqual({ at: T0, how: "pull", pool: "grove" });
    expect(Object.keys(s.first).toSorted()).toEqual(Object.keys(s.have).toSorted());

    const rich = { ...PULLS.create(ctx()), seeds: 500 };
    expect(done(rich, { do: "exchange", prize: "figure:badger" }, ctx(T0 + HOUR)).first).toEqual({
      "figure:badger": { at: T0 + HOUR, how: "exchange" },
    });
  });
  it("is read from the history for pulls kept before it was: only while every copy is still there", () => {
    const at = (prize: string, hours: number, pool = "grove") => ({ prize, pool, at: T0 + hours * HOUR, top: 1 });
    const before = {
      ...PULLS.create(ctx()),
      have: { "figure:moth": 2, "figure:greg": 2, "figure:worm": 1 },
      history: [at("figure:moth", 1, "banner-1"), at("figure:greg", 2), at("figure:moth", 3)],
      pulls: 3,
    };
    const { first: _first, showcase: _showcase, looked: _looked, ...kept } = before;
    const read = PULLS.decode(JSON.stringify({ game: "pulls", v: 1, ...kept }));
    expect(read?.first).toEqual({ "figure:moth": { at: T0 + HOUR, how: "pull", pool: "banner-1" } });
    expect([read?.showcase, read?.looked]).toEqual([[], 0]);
    // Once kept it stays, whatever the history comes to hold.
    const later = PULLS.decode(encodePulls({ ...(read ?? before), history: [] }));
    expect(later?.first).toEqual(read?.first ?? {});
  });
});

describe("looking at the collection", () => {
  it("keeps Leaf's clock at the look, is sent by the page by itself, and changes nothing else", () => {
    const s = holding("greg");
    const looked = done(s, { do: "look" }, ctx(T0 + HOUR));
    expect(looked).toEqual({ ...s, looked: T0 + HOUR });
    expect(PULLS.chore?.(command({ do: "look" }))).toBe(true);
    expect(PULLS.chore?.(command(showcase("greg")))).toBe(false);
  });
});

describe("a showcase kept", () => {
  it("drops what the player no longer has, anything said twice, and whatever is past the sixth", () => {
    const s = holding("greg", "moth");
    const text = encodePulls({ ...s, showcase: ["figure:greg", "figure:heron", "figure:greg", "figure:moth"] });
    expect(PULLS.decode(text)?.showcase).toEqual(["figure:greg", "figure:moth"]);
  });
});
