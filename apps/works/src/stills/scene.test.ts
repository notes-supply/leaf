/**
 * Two yards drawn in one frame (`scene.ts`): the running yard and a neighbour's held still beside it,
 * on the kit's stand-in graphics card. Each keeps its own memory of its pieces: the still's read once,
 * at the moment it was taken, and never again; the running yard's read as ever, and not forgotten for
 * the still drawn between its frames.
 */
import { afterAll, expect, test } from "bun:test";

import { build, create, kind, ownedFirst } from "@sequoia-leaf/factory";
import { scope } from "@sequoia-leaf/kit/scope.ts";
import { FakeCard, standInCanvases } from "@sequoia-leaf/kit/standin-gl.ts";

// The picture's canvas is made as its module loads: the stand-in card first, then the scene.
/**
 * The floor asks the window's width as it is made (a large screen's window is larger): a desktop's,
 * for this file's test alone, given back after it.
 */
function aWindow(): () => void {
  if (typeof globalThis.window !== "undefined") return () => {};
  Object.defineProperty(globalThis, "window", { value: { innerWidth: 1440, innerHeight: 900 }, configurable: true });
  return () => void Reflect.deleteProperty(globalThis, "window");
}
const card = new FakeCard();
const away = standInCanvases(card);
const { landArt, makeArt } = await import("../art/index.ts");
const { openPicture, picture } = await import("../picture.ts");
const { drawYard, rememberedOf, sizeBuffers } = await import("../scene.ts");
const { S } = await import("../state.ts");
const { leave } = await import("../figure/you.ts");
const { atOnce } = await import("../steps.ts");
const { showStills } = await import("./drawn.ts");
const { depotOf } = await import("../art/spark.ts");
afterAll(() => {
  showStills([]);
  away();
});

test("the running yard and a still drawn in one frame keep their own memories; the still's read once, at its moment", () => {
  const unwindow = aWindow();
  // The page as this test found it, given back after: its view, camera, yard, hand and clock; and nobody of yours standing about.
  const was = { view: S.view, cam: S.cam, world: S.world, hand: S.hand, t: S.t };
  leave();
  try {
    // The picture's canvas is made as its module loads, perhaps by another file's stand-in: this card's own.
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
    const own = create({ seed: 4, tier: 4 });
    const them = create({ seed: 5, tier: 4 });
    for (const y of [own, them]) {
      const [dx, dy] = y.land.depot;
      expect(build(y, kind("crate"), dx + 3, dy + 3, 0, Number.POSITIVE_INFINITY).ok).toBe(true);
    }
    S.world = own;
    const art = makeArt(own.land);
    // The still's land lies just east of the running yard's, and the view takes in both.
    const at = { x: own.land.w * 16, y: 0 };
    showStills([
      { yard: them, at, t: 7, art: atOnce(landArt(them.land)), tag: "1.000000000005", lead: 0, runs: false },
    ]);
    S.view = { w: own.land.w * 16 * 2, h: own.land.h * 16, z: 1, dpr: 1 };
    S.cam = { x: 0, y: 0 };
    sizeBuffers(S.view.w, S.view.h, 1);
    S.t = 100;
    drawYard(art, { lead: 0, pace: 1 });
    const mine = rememberedOf(own);
    const theirs = rememberedOf(them);
    if (!mine || !theirs) throw new Error("a yard drawn remembers nothing");
    expect(mine).not.toBe(theirs);
    // Each read its pieces: the running yard at the screen's moment, the still at the moment it was taken.
    expect(mine.readAt.some((t) => t === 100)).toBe(true);
    expect(theirs.readAt.some((t) => t === 7)).toBe(true);
    expect(theirs.readAt.some((t) => t === 100)).toBe(false);
    // Frames on, the running yard is read again and keeps its memory; the still reads nothing more.
    const kept = Float32Array.from(theirs.readAt);
    S.t = 101;
    drawYard(art, { lead: 0, pace: 1 });
    expect(rememberedOf(own)).toBe(mine);
    expect(mine.readAt.some((t) => t === 101)).toBe(true);
    expect(rememberedOf(them)?.readAt).toEqual(kept);
  } finally {
    Object.assign(S, was);
    unwindow();
  }
});

test("a free site's land beside the running yard: its redwoods and undergrowth, the plot a new yard would own left clear, no depot or gate", () => {
  const unwindow = aWindow();
  const was = { view: S.view, cam: S.cam, world: S.world, hand: S.hand, t: S.t };
  leave();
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
    const own = create({ seed: 4, tier: 4 });
    S.world = own;
    const art = makeArt(own.land);
    const { land } = create({ seed: 5 });
    const at = { x: own.land.w * 16, y: 0 };
    const its = atOnce(landArt(land));
    showStills([], [{ land, at, art: its, tag: "free-5" }]);
    S.view = { w: own.land.w * 16 + land.w * 16, h: Math.max(own.land.h, land.h) * 16, z: 1, dpr: 1 };
    S.cam = { x: 0, y: 0 };
    sizeBuffers(S.view.w, S.view.h, 1);
    S.t = 100;
    card.clear();
    drawYard(art, { lead: 0, pace: 1 });
    /** Where the frame drew any of `pics` on the free land, each box's corner in the land's pixels. */
    const drawn = (pics: readonly unknown[]): { x: number; y: number }[] => {
      const spots = card.copied.filter((c) => pics.includes(c.pic));
      return card.batches.flatMap((b) =>
        b.boxes
          .filter(
            (q) =>
              q.x >= at.x &&
              spots.some(
                (c) => c.onto === b.from && q.sx >= c.x && q.sx < c.x + c.w && q.sy >= c.y && q.sy < c.y + c.h,
              ),
          )
          .map((q) => ({ x: q.x - at.x, y: q.y })),
      );
    };
    const trees = its.trunks.map((t) => t.s.c);
    const growth = drawn(art.growth.map((g) => g.c));
    expect([drawn(trees).length > 0, growth.length > 0]).toEqual([true, true]);
    // No undergrowth inside the plot a new yard would own there, a tile in from its edge.
    const yard = land.plots[ownedFirst(land)[0] ?? -1];
    if (!yard) throw new Error("no yard plot");
    const inside = (q: { x: number; y: number }): boolean =>
      q.x > (yard.x + 1) * 16 &&
      q.x < (yard.x + yard.w - 2) * 16 &&
      q.y > (yard.y + 1) * 16 &&
      q.y < (yard.y + yard.h - 2) * 16;
    expect(growth.filter(inside)).toEqual([]);
    // Nothing of a yard's: no depot, no gate.
    expect([drawn([depotOf(art.m, own).depot.c]), drawn([art.m.gate.c])]).toEqual([[], []]);
  } finally {
    showStills([]);
    Object.assign(S, was);
    unwindow();
  }
});
