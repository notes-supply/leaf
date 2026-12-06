/**
 * Two yards drawn in one frame (`scene.ts`): the running yard and a neighbour's held still beside it,
 * on the kit's stand-in graphics card, each compared with itself drawn alone, box for box (every box
 * the card is asked to draw from the art's atlas: its place, the part of the atlas, its tint).
 *
 * - The running yard, with a belt being laid and its smog easing from one step to another, is drawn
 *   as it is drawn with no still beside it: nothing of the still reaches its frame.
 * - The still is drawn as the same yard drawn running alone at the moment it was taken, with nothing of
 *   the page's: its power lines, its smog at its own strength, its belts unbent by the belt being laid.
 */
import { afterAll, expect, test } from "bun:test";

import { build, create, decode, encode, kind, TUNNEL, type Yard } from "@sequoia-leaf/factory";
import { scope } from "@sequoia-leaf/kit/scope.ts";
import { FakeCard, type SentBox, standInCanvases } from "@sequoia-leaf/kit/standin-gl.ts";

import type { YardGround } from "../ground-source.ts";

// The picture's canvas is made as its module loads: the stand-in card first, then the scene.
const card = new FakeCard();
/**
 * The floor asks the window's width as it is made (a large screen's window is larger): a desktop's,
 * for this file's test alone, given back after it.
 */
function aWindow(): () => void {
  if (typeof globalThis.window !== "undefined") return () => {};
  Object.defineProperty(globalThis, "window", { value: { innerWidth: 1440, innerHeight: 900 }, configurable: true });
  return () => void Reflect.deleteProperty(globalThis, "window");
}
const away = standInCanvases(card);
const { landArt, makeArt } = await import("../art/index.ts");
const { resetHaze } = await import("../haze.ts");
const { openPicture, picture, stage } = await import("../picture.ts");
const { drawYard, letStillGo, sizeBuffers } = await import("../scene.ts");
const { IDLE } = await import("../hand.ts");
const { S } = await import("../state.ts");
const { leave } = await import("../figure/you.ts");
const { bits, floaters, rings } = await import("../fx.ts");
const { atOnce } = await import("../steps.ts");
const { showStills } = await import("./drawn.ts");
afterAll(() => {
  showStills([]);
  S.hand = IDLE;
  away();
});

/** A yard with a belt by its depot, two pylons strung between, and smog on its first plot. */
function aYard(seed: number, smog: number): Yard {
  const y = create({ seed, tier: 6 });
  const [dx, dy] = y.land.depot;
  for (const [k, x, yy] of [
    ["belt", dx + 3, dy + 4],
    ["belt", dx + 4, dy + 4],
    ["pylon", dx - 4, dy + 3],
    ["pylon", dx + 6, dy + 3],
  ] as const)
    expect(build(y, kind(k), x, yy, 0, Number.POSITIVE_INFINITY).ok).toBe(true);
  // A tunnel whose far mouth a belt being laid would bend.
  expect(build(y, TUNNEL, dx - 8, dy - 6, 0, Number.POSITIVE_INFINITY, { span: 3 }).ok).toBe(true);
  y.smog.level[0] = smog;
  y.rev++;
  return y;
}

/** The tile of a yard's tunnel's far mouth. */
function farMouth(y: Yard): { x: number; y: number } {
  const i = y.span.findIndex((s) => s < 0);
  if (i < 0) throw new Error("no far mouth");
  return { x: i % y.land.w, y: Math.floor(i / y.land.w) };
}

/** The atlas: the texture most of a frame's boxes are drawn from (it grows as pictures come, and stays one). */
function atlasOf(): number {
  const counts = new Map<number, number>();
  for (const b of card.batches) counts.set(b.from, (counts.get(b.from) ?? 0) + b.boxes.length);
  return [...counts].toSorted((p, q) => q[1] - p[1])[0]?.[0] ?? -1;
}

/** A frame drawn at the screen's moment `t`, the camera's corner at `camX`; the boxes drawn from the atlas whose left edge lies in `from`..`to` of the picture, each moved by `dx`. */
function frame(t: number, camX: number, from: number, to: number, dx: number): string[] {
  S.t = t;
  S.cam = { x: camX, y: 0 };
  card.clear();
  drawYard(art, { lead: 0, pace: 1 });
  const atlas = atlasOf();
  const boxes: SentBox[] = card.batches.filter((b) => b.from === atlas).flatMap((b) => b.boxes);
  return boxes
    .filter((b) => b.x >= from && b.x < to)
    .map((b) => `${b.x + dx},${b.y},${b.w},${b.h}|${b.sx},${b.sy}|${b.tint.map((v) => v.toFixed(3)).join(",")}`);
}

/**
 * One plain ground for both yards' frames, painted at once: the floor is not what is compared here, and
 * a floor painting its chunks a frame at a time would differ between two runs of frames.
 */
const plain: YardGround = {
  land: create({ seed: 4 }).land,
  bounds: null,
  key: () => "plain",
  *painting() {},
  rough: () => "#203040",
  colour: () => null,
};

const own = aYard(4, 3_000_000);
const them = aYard(5, 9_000_000);
const art = { ...makeArt(own.land), ground: plain };
/** Your art as made, put back after their yard has been drawn alone with theirs. */
const makeArtOwn = { ...art };
/** Their land's own art, made once; with the page's shared art, what the still and their yard drawn alone are drawn with. */
const theirs = atOnce(landArt(them.land));
const theirArt = { ...art, ...theirs };
const W = own.land.w * 16;
/** Their land's corner on the page: beside yours, with a gap no light or tree reaches across. */
const GAP = 640;
const AT = W + GAP;

test("two yards in one frame: each drawn as it is drawn alone, with a belt being laid and smog easing", () => {
  const unwindow = aWindow();
  // The page as this test found it, given back after: its view, camera, yard, hand and clock; and nobody of yours standing about.
  const was = { view: S.view, cam: S.cam, world: S.world, hand: S.hand, t: S.t };
  leave();
  // And no effect of the page's left from before (a ring where something was built, a spark, a word).
  for (const fx of [rings, bits, floaters]) fx.length = 0;
  try {
    picture.canvas = document.createElement("canvas");
    expect(
      openPicture(
        scope(),
        {},
        () => {},
        () => {},
        () => {},
      ),
    ).toBe(true);
    S.view = { w: AT + them.land.w * 16, h: Math.max(own.land.h, them.land.h) * 16, z: 1, dpr: 1 };
    sizeBuffers(S.view.w, S.view.h, 1);
    const [bx, by] = them.land.depot;
    // A belt being laid in your yard, which would bend the far mouth of their tunnel, its tile in your yard's numbering.
    const far = farMouth(them);
    const run = {
      legs: [],
      turns: [{ ...far, dir: 1 as const }],
      cost: 0,
      why: null,
      yard: own,
      rev: own.rev,
      coins: 0,
    };
    const laying = { is: "beltTaps" as const, from: { x: bx + 3, y: by + 3 }, run, aim: null };

    /** Yours, two frames apart, your smog stepping down between: with their still beside, or none. */
    const mine = (beside: boolean): string[][] => {
      resetHaze();
      showStills(beside ? [{ yard: them, at: { x: AT, y: 0 }, t: 50, art: theirs, tag: "1.000000000005" }] : []);
      S.world = own;
      S.hand = laying;
      own.smog.level[0] = 3_000_000;
      const first = frame(100, 0, -40, W + 40, 0);
      own.smog.level[0] = 400_000;
      own.rev++;
      return [first, frame(100.5, 0, -40, W + 40, 0)];
    };
    // Every picture both yards are drawn with onto the card first, so that none moves on it between frames.
    mine(true);
    Object.assign(art, theirArt);
    showStills([]);
    S.world = them;
    frame(50, -AT, 0, 0, 0);
    Object.assign(art, makeArtOwn);
    const alone = mine(false);
    const beside = mine(true);
    expect(beside[0]).toEqual(alone[0]);
    expect(beside[1]).toEqual(alone[1]);

    // Theirs, as a still beside yours with the belt being laid, and as their yard drawn alone at its moment.
    const still = frame(101, 0, AT - 40, AT + them.land.w * 16 + 40, -AT);
    resetHaze();
    showStills([]);
    S.world = them;
    S.hand = IDLE;
    Object.assign(art, theirArt);
    const runningAlone = frame(50, -AT, AT - 40, AT + them.land.w * 16 + 40, -AT);
    expect(still.length).toBeGreaterThan(0);
    expect(still).toEqual(runningAlone);
  } finally {
    Object.assign(S, was);
    unwindow();
  }
});

test("a wired still refreshed a hundred times and let go leaves the card as it found it: its sheets and who hears it", () => {
  const unwindow = aWindow();
  const was = { view: S.view, cam: S.cam, world: S.world, hand: S.hand, t: S.t };
  leave();
  try {
    const p = stage.on?.p;
    if (!p) throw new Error("no painter");
    S.world = own;
    S.hand = IDLE;
    Object.assign(art, makeArtOwn);
    showStills([]);
    // Your own yard's lines baked first: what is counted is what the stills add.
    frame(200, 0, 0, 0, 0);
    const before = { sheets: p.memory.sheets, hearing: p.hearing };
    let last: Yard | null = null;
    for (let k = 0; k < 100; k++) {
      // Asked again each minute and moved on: another yard, the same pylons strung.
      const again = decode(encode(them), them.land);
      if (!again) throw new Error("their yard does not read back");
      showStills([{ yard: again, at: { x: AT, y: 0 }, t: 50, art: theirs, tag: `${k}.000000000005` }]);
      frame(200 + k, 0, 0, 0, 0);
      if (last) letStillGo(last);
      last = again;
    }
    if (last) letStillGo(last);
    showStills([]);
    frame(400, 0, 0, 0, 0);
    expect({ sheets: p.memory.sheets, hearing: p.hearing }).toEqual(before);
  } finally {
    Object.assign(S, was);
    unwindow();
  }
});
