/**
 * The view coming back in from the driving rung (`camera.ts`, `floor.ts`), the floor on a stand-in card
 * whose ground is never painted: the way back in waits, and the view the floor paints ahead meanwhile
 * is the very one it waits on (`backInAsked`), where that is not the near step the view left the near
 * ones from. On the second reader's screens (3,840 by 2,160; 1,920 by 1,080 at twice; 2,560 by 1,440
 * at one and a half), the view left from where you stood, out along a road, in again on a lane.
 */
import { afterAll, describe, expect, test } from "bun:test";

import type { Place } from "@sequoia-leaf/factory";
import { FakeCard, standInCanvases } from "@sequoia-leaf/kit/standin-gl.ts";

import type { Ground } from "./figure/reins.ts";

const clock = { ms: 0 };
const realNow = performance.now.bind(performance);
Object.defineProperty(globalThis.performance, "now", { value: () => clock.ms, configurable: true });
const away = standInCanvases(new FakeCard());
const { backInAsked, drivenRoad, ease, holdView, pan, resize, setCamera, setZoom, track } = await import("./camera.ts");
const { floorFor } = await import("./floor.ts");
const { backIn } = await import("./floor-help.ts");
const { goesOut, leave } = await import("./figure/you.ts");
const { Walker } = await import("./figure/walker.ts");
const { S } = await import("./state.ts");
const { DRIVING_STEP } = await import("./zoom.ts");
const { DRIVE } = await import("./figure/feel.ts");
const { Painter } = await import("@sequoia-leaf/kit/painter.ts");
const { scope } = await import("@sequoia-leaf/kit/scope.ts");

afterAll(() => {
  setZoom(0);
  resize();
  drivenRoad.step = null;
  leave();
  away();
  Object.defineProperty(globalThis.performance, "now", { value: realNow, configurable: true });
  Reflect.deleteProperty(globalThis, "window");
});

const AT: Place = { x: 4000, y: 3000 };
const FEET = { step: () => {}, pullUp: () => {}, bump: () => {}, aside: () => {} };

/** You out of your gate, up in the trap on `ground` or not, driven east at `pace`. */
function you(): { ground: Ground | null; at: Place; pace: number } {
  const me = { ground: null as Ground | null, at: { ...AT }, pace: 0 };
  goesOut({
    figure: new Walker(AT.x, AT.y, FEET),
    get place() {
      return me.at;
    },
    get drawn() {
      return me.at;
    },
    get ground() {
      return me.ground;
    },
    get moving() {
      return me.pace > 0;
    },
    steer: () => {},
    step: () => {},
    tap: () => false,
    halt: () => {},
    put: () => {},
    view: () => me.at,
    draw: () => {},
  });
  return me;
}

/** Ground that is never painted: every step of a chunk's painting (a millisecond of the clock) is followed by another. */
const NEVER = {
  bounds: null,
  key: (b: { x: number; y: number }) => `${b.x},${b.y}`,
  *painting() {
    for (;;) {
      clock.ms += 1;
      yield;
    }
  },
  rough: () => "#000000",
};

const SCREENS = [
  { w: 3840, h: 2160, dpr: 1 },
  { w: 1920, h: 1080, dpr: 2 },
  { w: 2560, h: 1440, dpr: 1.5 },
];

type Box = { x: number; y: number; w: number; h: number };
const box = (b: Box | null): number[] | null => (b === null ? null : [b.x, b.y, b.w, b.h]);

/** On the screen `screen`, you out of your gate on a floor never painted: you, and a frame (the floor painting ahead as the scene has it). */
function onScreen(screen: (typeof SCREENS)[number]): { me: ReturnType<typeof you>; frame: () => void } {
  Object.defineProperty(globalThis, "window", {
    value: { innerWidth: screen.w / screen.dpr, innerHeight: screen.h / screen.dpr, devicePixelRatio: screen.dpr },
    configurable: true,
  });
  const canvas = document.createElement("canvas");
  [canvas.width, canvas.height] = [screen.w, screen.h];
  const painter = Painter.open(canvas, scope());
  if (painter === null) throw new Error("no painter on the stand-in card");
  const floor = floorFor(NEVER, painter);
  drivenRoad.step = DRIVING_STEP;
  const me = you();
  S.visiting = null;
  setZoom(0);
  setCamera(
    { width: 0, height: 0, style: { transform: "" } },
    { x: -100_000, y: -100_000, w: 200_000, h: 200_000 },
    true,
  );
  resize();
  holdView(true);
  const frame = (): void => {
    clock.ms += 1000 / 60;
    ease(1 / 60);
    me.at = { x: me.at.x + me.pace / 60, y: me.at.y };
    track(1 / 60);
    // The floor paints ahead as the scene has it, and never gets anywhere.
    floor.paintAhead(
      { cleared: () => false, clearing: [], whose: "" },
      { x: S.cam.x, y: S.cam.y, w: S.view.w, h: S.view.h },
      clock.ms,
      1000 / 60,
    );
  };
  return { me, frame };
}

/**
 * On the screen `screen`: out along a road from where you stood, and in again on a lane, the view
 * holding you or let go of you (`letGo`, a drag) while you drive. What was waited on, what was painted
 * ahead meanwhile, and what was shown once the move in was over.
 */
function backInOn(
  screen: (typeof SCREENS)[number],
  letGo: boolean,
): { left: Box | null; waited: number; asked: Box | null; shown: Box } {
  const { me, frame } = onScreen(screen);
  for (let k = 0; k < 60; k++) frame();
  me.ground = "road";
  me.pace = 832;
  for (let k = 0; k < 240; k++) frame();
  if (letGo) pan(-300, -200);
  const left = backIn.view;
  me.ground = "lane";
  me.pace = 0;
  let [waited, asked] = [0, null as Box | null];
  // Waited on until it is given up (`HELD_MOST`), then the move in, then a while for the view to settle.
  for (let k = 0; k < 360; k++) {
    frame();
    const now = backInAsked();
    if (now === null || !backIn.coming) continue;
    // What the floor paints ahead while it waits is what it waits on.
    expect(box(backIn.view)).toEqual(box(now));
    [asked, waited] = [now, waited + 1];
  }
  const shown = { x: S.cam.x, y: S.cam.y, w: S.view.w, h: S.view.h };
  me.ground = null;
  for (let k = 0; k < 200; k++) frame();
  return { left, waited, asked, shown };
}

describe("the view coming back in from the driving rung", () => {
  test("waits on the view the floor paints ahead, where that is not the step it left the near ones from", () => {
    for (const screen of SCREENS) {
      const { left, waited, asked } = backInOn(screen, false);
      expect(waited).toBeGreaterThan(10);
      expect([asked?.w, asked?.h]).not.toEqual([left?.w, left?.h]);
    }
  });

  test("shows the very view it waited on, holding you or let go of you", () => {
    for (const screen of SCREENS)
      for (const letGo of [false, true]) {
        const { waited, asked, shown } = backInOn(screen, letGo);
        expect(waited).toBeGreaterThan(10);
        // The move ends on the box waited on, to within a pixel of the yard.
        const off =
          asked === null ? [Infinity] : [shown.x - asked.x, shown.y - asked.y, shown.w - asked.w, shown.h - asked.h];
        expect([screen.w, letGo, off.every((d) => Math.abs(d) <= 1)]).toEqual([screen.w, letGo, true]);
      }
  });

  test("a wait the frame no longer asks for is given up: back out on the road, nothing is waited on or painted for coming in", () => {
    const { me, frame } = onScreen(SCREENS[0] ?? { w: 3840, h: 2160, dpr: 1 });
    for (let k = 0; k < 60; k++) frame();
    me.ground = "road";
    me.pace = 832;
    for (let k = 0; k < 240; k++) frame();
    me.ground = "lane";
    me.pace = 0;
    let waiting = 0;
    for (let k = 0; k < 120 && waiting < 5; k++) {
      frame();
      if (backInAsked() !== null) waiting++;
    }
    expect(waiting).toBe(5);
    // Back on the road before the wait is over: once the road is held a breath, the frame asks nothing.
    me.ground = "road";
    me.pace = 832;
    let frames = 0;
    for (; frames < 120 && backInAsked() !== null; frames++) frame();
    expect(backInAsked()).toBeNull();
    expect(frames).toBeLessThanOrEqual(Math.ceil(DRIVE.breath * 60) + 2);
    me.ground = null;
    me.pace = 0;
    for (let k = 0; k < 200; k++) frame();
  });
});
