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
import type { GroundSource } from "./ground-source.ts";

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
const { DRIVING_STEP, ROAD_STEP } = await import("./zoom.ts");
const { DRIVE, VIEW } = await import("./figure/feel.ts");
const { Painter } = await import("@sequoia-leaf/kit/painter.ts");
const { scope } = await import("@sequoia-leaf/kit/scope.ts");

afterAll(() => {
  setZoom(0);
  resize();
  drivenRoad.step = ROAD_STEP;
  leave();
  away();
  Object.defineProperty(globalThis.performance, "now", { value: realNow, configurable: true });
  Reflect.deleteProperty(globalThis, "window");
});

const AT: Place = { x: 4000, y: 3000 };
const FEET = { step: () => {}, pullUp: () => {}, bump: () => {}, aside: () => {} };

/** You out of your gate (at `start`), up in the trap on `ground` or not, driven east at `pace`. */
function you(start: Place = AT): { ground: Ground | null; at: Place; pace: number } {
  const me = { ground: null as Ground | null, at: { ...start }, pace: 0 };
  goesOut({
    figure: new Walker(start.x, start.y, FEET),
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
    // The view looks ahead of the trap the way it heads (east), as the real one does (`VIEW.ahead`).
    view: () => ({ x: me.at.x + me.pace * VIEW.ahead.seconds, y: me.at.y }),
    draw: () => {},
  });
  return me;
}

/** Ground painted at once, in one step: what the floor paints ahead is all there by the next frame. */
const AT_ONCE = {
  bounds: null,
  key: (b: { x: number; y: number }) => `${b.x},${b.y}`,
  *painting() {
    // Nothing to wait for.
  },
  rough: () => "#000000",
};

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

/** On the screen `screen`, you out of your gate on a floor never painted: you, and a frame (the floor painting ahead as the scene has it). */
function onScreen(
  screen: (typeof SCREENS)[number],
  ground: GroundSource = NEVER,
  fps = 60,
  start: Place = AT,
): { me: ReturnType<typeof you>; frame: (after?: () => void) => void; floor: ReturnType<typeof floorFor> } {
  Object.defineProperty(globalThis, "window", {
    value: { innerWidth: screen.w / screen.dpr, innerHeight: screen.h / screen.dpr, devicePixelRatio: screen.dpr },
    configurable: true,
  });
  const canvas = document.createElement("canvas");
  [canvas.width, canvas.height] = [screen.w, screen.h];
  const painter = Painter.open(canvas, scope());
  if (painter === null) throw new Error("no painter on the stand-in card");
  const floor = floorFor(ground, painter);
  drivenRoad.step = DRIVING_STEP;
  const me = you(start);
  S.visiting = null;
  setZoom(0);
  setCamera(
    { width: 0, height: 0, style: { transform: "" } },
    { x: -100_000, y: -100_000, w: 200_000, h: 200_000 },
    true,
  );
  resize();
  holdView(true);
  // A frame: the view eased, you moved, the view after you (`after` sees it then), and the floor painting ahead as the scene has it.
  const frame = (after?: () => void): void => {
    clock.ms += 1000 / fps;
    ease(1 / fps);
    me.at = { x: me.at.x + me.pace / fps, y: me.at.y };
    track(1 / fps);
    after?.();
    floor.paintAhead(
      { cleared: () => false, clearing: [], whose: "" },
      { x: S.cam.x, y: S.cam.y, w: S.view.w, h: S.view.h },
      clock.ms,
      1000 / fps,
    );
  };
  return { me, frame, floor };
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
  me.pace = DRIVE.road;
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
    me.pace = DRIVE.road;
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
    me.pace = DRIVE.road;
    let frames = 0;
    for (; frames < 120 && backInAsked() !== null; frames++) frame();
    expect(backInAsked()).toBeNull();
    expect(frames).toBeLessThanOrEqual(Math.ceil(DRIVE.breath * 60) + 2);
    me.ground = null;
    me.pace = 0;
    for (let k = 0; k < 200; k++) frame();
  });

  test("moving on a lane as it comes in, the view looking ahead, held or let go, at 60 and 30 frames a second and pixel ratios 1 and 2: the first near frame shows the box waited on, painted, and each waiting frame paints that box", () => {
    const missed: string[] = [];
    for (const fps of [60, 30])
      for (const dpr of [1, 2])
        for (const letGo of [false, true])
          for (let off = 0; off < 128; off += 8) {
            const { me, frame, floor } = onScreen({ w: 3840, h: 2160, dpr }, AT_ONCE, fps, {
              x: AT.x + off,
              y: AT.y + off / 2,
            });
            const run = `${fps} a second, ratio ${dpr}, ${letGo ? "let go" : "held"}, +${off}`;
            for (let k = 0; k < fps; k++) frame();
            me.ground = "road";
            me.pace = DRIVE.road;
            for (let k = 0; k < 4 * fps; k++) frame();
            if (letGo) pan(-300, -200);
            // Onto a lane at its pace: the view comes back in as you go on.
            me.ground = "lane";
            me.pace = DRIVE.lane;
            const seen = { off: null as number | null, lacks: 0, waited: null as ReturnType<typeof backInAsked> };
            const watch = (): void => {
              // Waiting this frame: the box waited on, as the frame's wait asked for it (before the floor paints).
              seen.waited = S.view.z < 1 && backIn.coming && backInAsked() !== null ? backIn.view : null;
              if (seen.off !== null || S.view.z < 1) return;
              const [w, shown] = [backIn.view, { x: S.cam.x, y: S.cam.y, w: S.view.w, h: S.view.h }];
              seen.off =
                w === null ? Number.POSITIVE_INFINITY : Math.max(Math.abs(shown.x - w.x), Math.abs(shown.y - w.y));
              seen.lacks = floor.lacking(shown)?.all ?? -1;
            };
            for (let k = 0; k < 4 * fps && seen.off === null; k++) {
              frame(watch);
              // Waiting, what the floor painted in the frame is the box waited on.
              if (seen.waited !== null && (floor.lacking(seen.waited)?.all ?? -1) !== 0)
                missed.push(`${run}: waiting, the box waited on not painted`);
            }
            if (seen.off === null || seen.off >= 1 || seen.lacks !== 0)
              missed.push(`${run}: shown ${seen.off} px off the box waited on, ${seen.lacks} chunks unpainted`);
            me.ground = null;
            me.pace = 0;
            for (let k = 0; k < 3 * fps; k++) frame();
          }
    expect(missed.slice(0, 6).join("; ")).toBe("");
  });
});
