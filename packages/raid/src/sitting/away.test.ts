import { describe, expect, test } from "bun:test";

import { bringTo, passAway } from "./away.ts";
import { advance } from "./clock.ts";
import { type Answer, type Call, command, openSitting } from "./commands.ts";
import type { Away } from "./lobby.ts";
import { CLOCK, type Member, membersIn, type Sitting, waitingOn } from "./sitting.ts";

const member = (n: number): Member => ({ id: `leaf-${n}`, name: `Member ${n}` });
const call = (now: number, n: number): Call => ({ now, seed: 7 + n, player: member(n) });
const T0 = 50_000;
const here: Away = () => null;
const gone =
  (...ids: number[]): Away =>
  (id) =>
    ids.some((n) => id === `leaf-${n}`) ? 0 : null;

function must(answer: Answer): Sitting {
  if (!answer.ok) throw new Error(answer.why);
  return answer.sitting;
}
function started(): Sitting {
  let t = openSitting(call(T0, 0));
  t = must(command(t, { do: "sit" }, call(T0, 1)));
  return must(command(t, { do: "start" }, call(T0, 0)));
}
function to(at: "plan" | "fight"): { t: Sitting; now: number } {
  let t = started();
  let now = T0;
  while (t.stage.at !== at) {
    if (t.stage.at === "over") throw new Error("over");
    now = t.stage.until;
    t = advance(t, now);
  }
  return { t, now: now + 1000 };
}
const ready = (t: Sitting, n: number, now: number): Sitting =>
  must(command(t, { do: "ready", on: true, room: t.room }, call(now, n)));

describe("a member gone from a started table", () => {
  test("is not waited for once everyone there is ready", () => {
    const { t, now } = to("plan");
    const mine = ready(t, 0, now);
    expect(bringTo(mine, here, now).stage.at).toBe("plan");
    const on = bringTo(mine, gone(1), now);
    expect(on.stage.at).toBe("fight");
    expect(waitingOn(on)).toEqual([0, 1]);
  });

  test("never cuts short the planning of those there, and may come back to theirs meanwhile", () => {
    const { t, now } = to("plan");
    expect(bringTo(t, gone(1), now)).toBe(t);
    expect(bringTo(ready(t, 0, now), here, now).stage.at).toBe("plan");
  });

  test("is not waited for to have watched the fight", () => {
    const { t, now } = to("fight");
    const mine = must(command(t, { do: "watched", room: t.room }, call(now, 0)));
    expect(bringTo(mine, here, now).stage.at).toBe("fight");
    expect(bringTo(mine, gone(1), now).stage.at).not.toBe("fight");
  });

  test("has a figure of the carousel taken for them once those there have theirs", () => {
    const t = started();
    expect(bringTo(t, gone(1), T0)).toBe(t);
    const mine = must(command(t, { do: "pick", offer: 0 }, call(T0, 0)));
    const on = bringTo(mine, gone(1), T0);
    if (on.stage.at !== "carousel") throw new Error("no carousel");
    expect(on.stage.ring.filter((o) => o.by === 1)).toHaveLength(1);
  });

  test("keeps their seat, and is waited for again in the next stage when back", () => {
    const { t, now } = to("plan");
    const on = bringTo(ready(t, 0, now), gone(1), now);
    expect(membersIn(on)).toEqual([0, 1]);
    const { stage } = on;
    if (stage.at !== "fight") throw new Error("no fight");
    expect(waitingOn(advance(on, stage.until))).toEqual(expect.arrayContaining([1]));
  });

  test("is waited for until they are gone as long as a starter may be, and with nobody there the clock runs on", () => {
    const { t, now } = to("plan");
    const mine = ready(t, 0, now);
    const since: Away = (id) => (id === "leaf-1" ? now - CLOCK.away + 1 : null);
    expect(passAway(mine, since, now)).toBe(mine);
    expect(passAway(mine, since, now + 1)).not.toBe(mine);
    expect(passAway(t, gone(0, 1), now)).toBe(t);
  });
});
