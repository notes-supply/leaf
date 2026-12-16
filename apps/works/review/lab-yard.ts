import { WALKS } from "@sequoia-leaf/country/figure/feel.ts";
/**
 * The movement lab in a yard alone (`lab.ts`): the page's own entry with this file in place of
 * `src/main.ts`, built as `bench.ts` and `motion.ts` are, on the aisle yard (`aisle.ts`: a row of
 * machines above a clear aisle). You stand in the aisle and the page is held, its screen moved only by
 * the lab, a frame of a length the lab chooses at a time (`Page.advance`); keys are the page's own
 * key events and a tap is the page's own `walkTo`. Your figure is seen where the page draws it (as
 * `view-motion.ts` reads it) and the ground's point where the page would draw a pixel of the floor.
 *
 *     window.lab.play(name, rate)   // the scene's frames, as JSON
 *     window.lab.begin(name)        // you at the scene's start, the page held; then
 *     window.lab.next(1 / 60)       // a frame stepped and drawn: the scene's seconds, or -1 at its end
 *     window.lab.scenes             // their names
 *
 * Places in this rig's scenes are the yard's pixels. With `?walk=new` the yard walks by the new model
 * (`WALKS.yards`), as it will once the owner turns it on; without, as a yard alone walks today.
 */
import { fromLeaf } from "@sequoia-leaf/kit/purse.ts";
import { FOOT_X, FOOT_Y } from "@sequoia-leaf/kit/skin.ts";
import { must } from "@sequoia-leaf/kit/util.ts";

import { holdView, look } from "../src/camera.ts";
import { comeIn, drawYou, walkTo } from "../src/figure/you.ts";
import { picture } from "../src/picture.ts";
import { resolution } from "../src/resolution.ts";
import { corner } from "../src/scene.ts";
import { eyeX, eyeY, S } from "../src/state.ts";
import { aisle, row, start } from "./aisle.ts";
import { frameTimes, play, type Pt, type Rate, type Rig, type Scene } from "./lab.ts";

WALKS.yards = new URLSearchParams(location.search).get("walk") === "new";
S.world = aisle();
S.alone = true;
fromLeaf({ coins: 1_000_000_000, leaf: 0, version: 0 });
const { page } = await import("../src/main.ts");
const opened = must(await page, "the yard opened");
const who = comeIn("Walker", null).character;
const here: Pt = { x: start * 16 + 8.375, y: row * 16 + 8.375 };

/** Each key the lab holds, as the page's keys name them. */
const CODES: Readonly<Record<string, string>> = {
  "1,0": "ArrowRight",
  "-1,0": "ArrowLeft",
  "0,1": "ArrowDown",
  "0,-1": "ArrowUp",
};
const held = new Set<string>();
const key = (type: string, code: string): void => {
  window.dispatchEvent(new KeyboardEvent(type, { code, key: code, bubbles: true }));
};

/** Where the page draws a place of the yard on the screen, in its pixels, as it draws your feet. */
function onScreen(x: number, y: number): Pt {
  const z = S.view.z;
  const area = picture.canvas.getBoundingClientRect();
  const [cx, cy] = [Math.floor(eyeX()) + corner.x, Math.floor(eyeY()) + corner.y];
  return {
    x: Math.round((x - cx - resolution.offset(eyeX())) * z + area.x * S.view.dpr),
    y: Math.round((y - cy - resolution.offset(eyeY())) * z + area.y * S.view.dpr),
  };
}

/** Where the page draws your feet now. */
function feet(): Pt {
  let at: Pt | null = null;
  const [cx, cy] = [Math.floor(eyeX()) + corner.x, Math.floor(eyeY()) + corner.y];
  drawYou(
    (_, x, y, depth) => {
      if (depth === who.y) at = onScreen(x + FOOT_X + cx, y + FOOT_Y + cy);
    },
    cx,
    cy,
  );
  return at ?? onScreen(who.x, who.y);
}

const ground = { x: 0, y: 0 };
const rig: Rig = {
  start(at) {
    for (const code of held) key("keyup", code);
    held.clear();
    opened.hold(true, 0, 0);
    who.put(at.x, at.y);
    look(at.x, at.y, true);
    holdView(true);
    for (let k = 0; k < 120; k++) opened.advance(1 / 60, null);
    [ground.x, ground.y] = [Math.round(at.x), Math.round(at.y)];
  },
  steer(dx, dy) {
    const want = new Set<string>();
    if (dx !== 0) want.add(CODES[`${dx},0`] ?? "");
    if (dy !== 0) want.add(CODES[`0,${dy}`] ?? "");
    for (const code of held) if (!want.has(code)) key("keyup", code);
    for (const code of want) if (!held.has(code)) key("keydown", code);
    held.clear();
    for (const code of want) held.add(code);
  },
  tap(to) {
    walkTo(to.x, to.y);
  },
  call() {},
  along() {},
  frame(dt) {
    opened.advance(dt, null);
  },
  seen() {
    const [f, g] = [feet(), onScreen(ground.x, ground.y)];
    return {
      // Where the figure is drawn, before rounding: its feet between their last two steps (the new walk), or kept within half a pixel of them (today's).
      x: who.drawX,
      y: who.drawY,
      sx: f.x,
      sy: f.y,
      gx: g.x,
      gy: g.y,
      z: S.view.z,
      speed: who.speed,
      face: who.way,
      phase: "foot",
      road: false,
    };
  },
};

/** The scenes in the aisle: keys round a square and on a diagonal, and a tap to the far side of the row of machines. */
const SCENES: readonly Scene[] = [
  {
    name: "walk east",
    start: here,
    trap: false,
    acts: [
      { at: 0.5, steer: [1, 0] },
      { at: 2.5, steer: [0, 0] },
    ],
    seconds: 3.5,
  },
  {
    name: "walk a square",
    start: here,
    trap: false,
    acts: [
      { at: 0.25, steer: [1, 0] },
      { at: 1.25, steer: [0, 1] },
      { at: 2.25, steer: [-1, 0] },
      { at: 3.25, steer: [0, -1] },
      { at: 4.25, steer: [0, 0] },
    ],
    seconds: 5,
  },
  {
    name: "walk a diagonal",
    start: here,
    trap: false,
    acts: [
      { at: 0.25, steer: [1, -1] },
      { at: 2.25, steer: [0, 0] },
    ],
    seconds: 3,
  },
  {
    name: "a tap round a machine",
    start: here,
    trap: false,
    acts: [{ at: 0.25, tap: { x: here.x + 8, y: here.y - 48 } }],
    seconds: 4,
  },
];
const named = (name: string): Scene =>
  must(
    SCENES.find((s) => s.name === name),
    `the scene ${name}`,
  );
/** The scene being stepped a frame at a time (`begin`, `next`), its seconds so far and its next act. */
const stepped: { scene: Scene | null; t: number; next: number } = { scene: null, t: 0, next: 0 };

declare global {
  interface Window {
    lab?: unknown;
  }
}
window.lab = {
  scenes: SCENES.map((s) => s.name),
  play: (name: string, rate: Rate): string =>
    JSON.stringify(play(rig, named(name), frameTimes(rate, named(name).seconds))),
  /** Gets a scene ready: you at its start, the page held. Then `next` steps and draws a frame of it at a time. */
  begin(name: string): string {
    Object.assign(stepped, { scene: named(name), t: 0, next: 0 });
    rig.start(named(name).start, false, 0);
    return "ready";
  },
  /** A frame of the scene, `dt` seconds, drawn: the scene's seconds so far, or -1 once it is over. */
  next(dt: number): number {
    const scene = stepped.scene;
    if (scene === null) return -1;
    const acts = scene.acts.toSorted((a, b) => a.at - b.at);
    for (let a = acts[stepped.next]; a !== undefined && a.at <= stepped.t + dt + 1e-9; a = acts[++stepped.next]) {
      if (a.steer) rig.steer(a.steer[0], a.steer[1], stepped.t + dt - a.at);
      if (a.tap) rig.tap(a.tap);
    }
    stepped.t += dt;
    opened.advance(dt, null);
    opened.draw(stepped.t * 1000);
    if (stepped.t < scene.seconds - 1e-9) return stepped.t;
    stepped.scene = null;
    rig.steer(0, 0, stepped.t);
    return -1;
  },
};
