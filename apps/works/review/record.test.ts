/**
 * A review page's recording of its frames (`record.ts`, `works.record`): one at a time, and as long as
 * asked on the clock it ran on. Two recordings at once shared the page's frame log, and the one that
 * ended first handed it back to the other with frames missing; after a script stepped the clock
 * (`works.frame`) a recording's end was set on the stepped clock and looked for on the screen's.
 */
import { afterAll, describe, expect, test } from "bun:test";

import { lap } from "../src/spent.ts";
import { recordFrames, stepClock } from "./record.ts";

const realNow = performance.now.bind(performance);
const drawn = () => ({
  picture: [8, 8] as const,
  z: 4,
  scale: 4,
  rung: null,
  waiting: 0,
  resting: false,
  lowered: false,
  behind: false,
  uploaded: 0,
});
/** The screen's frames, every 4 ms of real time, as a browser gives them: each stamped on the screen's own clock, and the page's frame begun in it. */
const screen = { on: true };
Object.defineProperty(globalThis, "requestAnimationFrame", {
  value: (f: (t: number) => void) =>
    setTimeout(() => {
      if (!screen.on) return;
      lap();
      lap("floor");
      f(realNow());
    }, 4),
  configurable: true,
});
afterAll(() => {
  screen.on = false;
  Object.defineProperty(globalThis.performance, "now", { value: realNow, configurable: true });
  Reflect.deleteProperty(globalThis, "requestAnimationFrame");
});

describe("a recording of the page's frames", () => {
  test("is one at a time: a second while one goes is refused with words, and the first keeps every frame", async () => {
    const first = recordFrames(200, drawn);
    await Bun.sleep(30);
    const refused = await recordFrames(100, drawn).then(
      () => null,
      (e: unknown) => (e instanceof Error ? e.message : String(e)),
    );
    expect(refused).toBe("A recording is going: one at a time");
    const { rows } = await first;
    // Every frame of the first's 200 ms, none lost to the second's 100: a frame comes every 4 ms, and no row spans a gap.
    expect(Math.max(...rows.map((r) => r.dt))).toBeLessThan(50);
    expect((rows.at(-1)?.t ?? 0) - (rows[0]?.t ?? 0)).toBeGreaterThan(150);
    // And with the first ended, a recording may start again.
    expect((await recordFrames(20, drawn)).rows.length).toBeGreaterThan(0);
  });

  test("says which clock it ran on, and is as long as asked on that clock", async () => {
    expect((await recordFrames(20, drawn)).clock).toBe("page");
    // A script steps the clock ten seconds on (`works.frame(10)`): the page's clock is the stepped one from then on.
    stepClock(10);
    const began = realNow();
    const recording = await Promise.race([recordFrames(60, drawn), Bun.sleep(1500).then(() => null)]);
    expect(recording?.clock).toBe("stepped");
    // 60 ms on the stepped clock, which runs at the real one's pace between steps: not ten seconds more.
    expect(realNow() - began).toBeLessThan(400);
    const rows = recording?.rows ?? [];
    expect((rows.at(-1)?.t ?? 0) - (rows[0]?.t ?? 0)).toBeGreaterThan(30);
  });
});
