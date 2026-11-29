import { describe, expect, test } from "bun:test";

import { advance } from "./clock.ts";
import { type Answer, type Call, command, openSitting } from "./commands.ts";
import { type Away, handedOn, mindAway } from "./lobby.ts";
import { CHAIRS, CLOCK, type Member, type Sitting } from "./sitting.ts";

const member = (n: number): Member => ({ id: `leaf-${n}`, name: `Member ${n}` });
const call = (now: number, n: number): Call => ({ now, seed: 7 + n, player: member(n) });
const T0 = 50_000;

function must(answer: Answer): Sitting {
  if (!answer.ok) throw new Error(answer.why);
  return answer.sitting;
}
/** A table opened by member 0 at `T0`, with members 1 up to `others` sitting down a second apart. */
function table(others: number): Sitting {
  let t = openSitting(call(T0, 0));
  for (let n = 1; n <= others; n++) t = must(command(t, { do: "sit" }, call(T0 + n * 1000, n)));
  return t;
}
/** Everyone there but these, who went at these moments. */
const awayOf =
  (gone: Record<string, number>): Away =>
  (id) =>
    gone[id] ?? null;
const open = (t: Sitting) => {
  if (t.stage.at !== "open") throw new Error(`The table is ${t.stage.at}`);
  return t.stage;
};

describe("the countdown", () => {
  test("starts when the second member sits, and starts the table with regulars when it is up", () => {
    const one = table(0);
    expect(open(one).until).toBe(T0 + CLOCK.open);
    const two = table(1);
    expect(open(two).until).toBe(T0 + 1000 + CLOCK.countdown);
    expect(advance(two, T0 + 1000 + CLOCK.countdown - 1).stage.at).toBe("open");
    const started = advance(two, T0 + 1000 + CLOCK.countdown);
    expect(started.stage.at).toBe("carousel");
    expect(started.seats).toHaveLength(CHAIRS);
    expect(started.seats.filter((s) => s.who.is === "member").map((s) => s.who.is === "member" && s.who.id)).toEqual([
      "leaf-0",
      "leaf-1",
    ]);
  });

  test("never moves when more sit", () => {
    expect(open(table(5)).until).toBe(T0 + 1000 + CLOCK.countdown);
  });

  test("stops when one is left alone, who waits as at a new table", () => {
    const two = table(1);
    const alone = must(command(two, { do: "leave" }, call(T0 + 5000, 1)));
    expect(open(alone).until).toBe(T0 + 5000 + CLOCK.open);
    expect(advance(alone, T0 + 1000 + CLOCK.countdown).stage.at).toBe("open");
    // A lone member's table closes at its deadline, never starting.
    expect(advance(alone, T0 + 5000 + CLOCK.open).stage).toEqual({ at: "over", ended: T0 + 5000 + CLOCK.open });
  });

  test("still lets the starter start at any time before", () => {
    const started = must(command(table(1), { do: "start" }, call(T0 + 2000, 0)));
    expect(started.stage.at).toBe("carousel");
  });
});

describe("a starter away", () => {
  test("hands the table on to the next member there after the away time, and it says so", () => {
    const t = table(2);
    const gone = awayOf({ "leaf-0": T0 + 3000 });
    expect(mindAway(t, gone, T0 + 3000 + CLOCK.away - 1)).toBe(t);
    const handed = mindAway(t, gone, T0 + 3000 + CLOCK.away);
    expect(handed.by).toBe("leaf-1");
    expect(handedOn(open(handed), handed.by)).toBe(true);
    expect(handedOn(open(t), t.by)).toBe(false);
    // The one away keeps their seat, and the countdown stands.
    expect(open(handed).sat.map((m) => m.id)).toEqual(["leaf-0", "leaf-1", "leaf-2"]);
    expect(open(handed).until).toBe(open(t).until);
  });

  test("skips members who are away too, and hands on to nobody when nobody is there", () => {
    const t = table(2);
    const gone = { "leaf-0": T0, "leaf-1": T0 };
    expect(mindAway(t, awayOf(gone), T0 + CLOCK.away).by).toBe("leaf-2");
    expect(mindAway(t, awayOf({ ...gone, "leaf-2": T0 }), T0 + CLOCK.away)).toBe(t);
  });

  test("who comes back sits as anyone does, and may only start it if it is handed back to them", () => {
    const handed = mindAway(table(1), awayOf({ "leaf-0": T0 }), T0 + CLOCK.away);
    // Back: nothing changes while the new starter is there.
    expect(mindAway(handed, awayOf({}), T0 + CLOCK.away + 5000)).toBe(handed);
    const refused = command(handed, { do: "start" }, call(T0 + CLOCK.away + 5000, 0));
    expect(refused.ok).toBe(false);
    expect(refused.ok ? null : refused.code).toBe("not_opener");
    expect(must(command(handed, { do: "start" }, call(T0 + CLOCK.away + 5000, 1))).stage.at).toBe("carousel");
  });

  test("alone, closes the table once away five minutes, and never before", () => {
    const t = table(0);
    const gone = awayOf({ "leaf-0": T0 + 1000 });
    expect(mindAway(t, gone, T0 + 1000 + CLOCK.alone - 1)).toBe(t);
    expect(mindAway(t, gone, T0 + 1000 + CLOCK.alone + 9000).stage).toEqual({
      at: "over",
      ended: T0 + 1000 + CLOCK.alone,
    });
  });

  test("leaves a lone starter who is there alone: it never starts or closes on them", () => {
    const t = table(0);
    expect(mindAway(t, awayOf({}), T0 + CLOCK.open - 1)).toBe(t);
    expect(advance(t, T0 + CLOCK.open - 1).stage.at).toBe("open");
  });
});
