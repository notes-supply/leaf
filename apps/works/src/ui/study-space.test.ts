import { expect, test } from "bun:test";

import { ALL_GOALS, goal, GOALS, isNode, TIERS } from "@sequoia-leaf/factory";

import { roadTo } from "./branches.ts";
import {
  elbows,
  fitPaper,
  frameDrawing,
  lensFor,
  look,
  paperAt,
  paperFor,
  type Point,
  screenAt,
} from "./study-space.ts";

const studies = ALL_GOALS.filter((g) => !isNode(g));
const all = roadTo(TIERS.length - 1, studies);

test("the full road fits each screen, from the lessons to the lock or the last study", () => {
  for (const [width, height] of [
    [304, 280],
    [356, 400],
    [953, 560],
    [1200, 710],
    [1920, 550],
  ] as const) {
    for (const last of TIERS.keys()) {
      const more = last < TIERS.length - 1;
      const paper = paperFor(roadTo(last, studies), more, width < 400);
      const lens = lensFor(paper, { width, height }, width === 1200 ? 3 : 2, paper.vertical);
      const c = fitPaper(lens);
      expect(!!paper.lock).toBe(more);
      for (const p of [...paper.places.values(), ...(paper.lock ? [paper.lock] : [])]) {
        const at = screenAt(c, p);
        expect(at.x).toBeGreaterThan(c.pitch.width * 0.49);
        expect(at.y).toBeGreaterThan(c.pitch.height * 0.49);
        expect(at.x).toBeLessThan(width - c.pitch.width * 0.49);
        expect(at.y).toBeLessThan(height - c.pitch.height * 0.49);
      }
    }
  }
});

test("zoom keeps the road under a stationary cursor or the moving middle of two fingers", () => {
  for (const vertical of [false, true]) {
    const paper = paperFor(all, false, vertical);
    const lens = lensFor(paper, vertical ? { width: 304, height: 280 } : { width: 1200, height: 710 }, 2, vertical);
    let c = fitPaper(lens);
    let at = { x: lens.window.width * 0.65, y: lens.window.height * 0.32 };
    const anchor = paperAt(c, at);
    for (const z of [1.01, 1.55, 2.5, 5, 10, 15, 20, 240, 2, 1]) {
      const next = { x: at.x + 1, y: at.y + 2 };
      c = look(lens, lens.fit * z, paperAt(c, at), next);
      const p = screenAt(c, anchor);
      expect(p.x).toBeCloseTo(next.x);
      expect(p.y).toBeCloseTo(next.y);
      at = next;
    }
  }
});

test("a drawing opened from a card stays whole and shows its branch back to the middle when both fit", () => {
  for (const vertical of [false, true]) {
    const paper = paperFor(all, false, vertical);
    const room = vertical ? { width: 286, height: 228 } : { width: 955, height: 590 };
    const lens = lensFor(paper, room, 2, vertical);
    const scale = vertical ? 50 / lens.near.height : 1;
    const axis = vertical ? "x" : "y";
    const side = vertical ? "width" : "height";
    for (const [g, p] of paper.places) {
      if (!GOALS[g]?.equipment) continue;
      const camera = frameDrawing(lens, scale, p, vertical);
      const here = screenAt(camera, p);
      const middle = screenAt(camera, { ...p, [axis]: paper[side] / 2 });
      const half = camera.pitch[side] / 2;
      if (!vertical) {
        const label = Math.min(camera.pitch.width / 76, camera.pitch.height / 50);
        expect(label).toBeGreaterThanOrEqual(1.35 - 0.001);
        if (label > 1.35 + 0.001) {
          expect(middle.y).toBeGreaterThanOrEqual(half - 0.01);
          expect(middle.y).toBeLessThanOrEqual(room.height - half + 0.01);
        }
      }
      expect(here[axis]).toBeGreaterThanOrEqual(half - 0.01);
      expect(here[axis]).toBeLessThanOrEqual(room[side] - half + 0.01);
      if (Math.abs(middle[axis] - here[axis]) <= room[side] - 2 * half) {
        expect(middle[axis]).toBeGreaterThanOrEqual(half - 0.01);
        expect(middle[axis]).toBeLessThanOrEqual(room[side] - half + 0.01);
      } else {
        expect(Math.abs(middle[axis] - room[side] / 2)).toBeLessThan(Math.abs(middle[axis] - here[axis]));
      }
    }
  }
});

const intersects = (p: Point, a: Point, b: Point) =>
  p.x > Math.min(a.x, b.x) - 0.49 &&
  p.x < Math.max(a.x, b.x) + 0.49 &&
  p.y > Math.min(a.y, b.y) - 0.49 &&
  p.y < Math.max(a.y, b.y) + 0.49;

test("no branch crosses a different step on its way to the launch or beyond", () => {
  for (const vertical of [true, false]) {
    const paper = paperFor(all, false, vertical);
    const at = (g: (typeof studies)[number]) => {
      const p = paper.places.get(g);
      if (!p) throw new Error("Missing step");
      return p;
    };
    for (const s of all)
      for (const b of s.steps) {
        for (const parent of b.parents) {
          const path = elbows(paper, at(parent), at(b.goal));
          const crossed = [...paper.places].filter(
            ([g, p]) => g !== parent && g !== b.goal && path.some((v, i) => intersects(p, v, path[i + 1] ?? v)),
          );
          expect(crossed).toEqual([]);
        }
      }
    const a = at(goal("launchpad"));
    const b = at(goal("testfiring"));
    expect(vertical ? b.y > a.y : b.x > a.x).toBe(true);
  }
});
