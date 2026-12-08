/**
 * An outpost's first lessons (`lessons.ts`), said by `teach.ts`'s `nudge`, walked in order on a home of
 * tier 7 with an outpost, each piece built where the lesson pointed, as a member would: a gatherer on a
 * heap, a loading dock where it points, at home a cart dock beside the depot, then Send to… home; and
 * none for an outpost that sends home already. The gatherer's card at an outpost says what to put where
 * it points.
 */
import { describe, expect, test } from "bun:test";

import {
  addOutpost,
  build,
  CARTDOCK,
  create,
  DEPOT,
  type Dir,
  FIRST_WANTED,
  GATHERER,
  joinDocks,
  LAND,
  litOf,
  LOADING,
  nextOf,
  NONE,
  status,
  stepTo,
  type Yard,
} from "@sequoia-leaf/factory";

import { nudge } from "../teach.ts";
import { DOCK_THERE, outpostLine } from "./lessons.ts";

/** A home of tier 7, every early lesson behind it, with an outpost on a land of its own. */
function withOutpost(): { home: Yard; outpost: Yard } {
  const home = create({ seed: 6, tier: 7, land: LAND });
  const outpost = addOutpost(home, create({ seed: 7 }).land, 7);
  return { home, outpost };
}
const none = new Set<string>();
const lesson = (w: Yard) => nudge(w, none, false);
const at = (w: Yard, x: number, y: number): number => y * w.land.w + x;
/** Builds what a lesson asks for where it points, facing `dir`. */
function doAsked(w: Yard, dir: Dir = 0): number {
  const n = lesson(w);
  if (n === null || typeof n.tool !== "number") throw new Error(`no lesson with a tool: ${n?.id ?? "none"}`);
  const done = build(w, n.tool, n.x, n.y, dir, Number.POSITIVE_INFINITY);
  if (!done.ok) throw new Error(done.why);
  return at(w, n.x, n.y);
}

describe("an outpost's first lessons", () => {
  test("go gatherer, loading dock where it points, a cart dock at home, then Send to… home; each the one next thing", () => {
    const { home, outpost } = withOutpost();
    // 1. A gatherer on the nearest heap, of a thing wanted by now, naming what the land holds.
    const first = lesson(outpost);
    expect([first?.id, first?.tool, first?.lasting]).toEqual(["outpost-gatherer", GATHERER, true]);
    const heap = outpost.land.deposit[at(outpost, first?.x ?? 0, first?.y ?? 0)] ?? NONE;
    expect(heap).not.toBe(NONE);
    expect(FIRST_WANTED[heap] ?? 99).toBeLessThanOrEqual(home.open.tier);
    expect(first?.text).toMatch(/^Put a Gatherer on this [a-z ]+\./);
    const gatherer = doAsked(outpost);
    // 2. A loading dock on the tile the gatherer points at.
    const second = lesson(outpost);
    expect([second?.id, second?.tool]).toEqual(["outpost-loading", LOADING]);
    expect(at(outpost, second?.x ?? 0, second?.y ?? 0)).toBe(nextOf(outpost, gatherer));
    const dock = doAsked(outpost);
    // 3. Your home has no cart dock: that first, said at the loading dock; at home, where to build one.
    const third = lesson(outpost);
    expect([third?.id, at(outpost, third?.x ?? 0, third?.y ?? 0)]).toEqual(["outpost-cartdock-first", dock]);
    const atHome = lesson(home);
    expect([atHome?.id, atHome?.tool]).toEqual(["outpost-cartdock", CARTDOCK]);
    // With its place out of view, it says over you which way and how far the depot is.
    expect(atHome?.away?.("9 tiles to the north")).toBe(
      "Your depot is 9 tiles to the north: build a Cart dock beside it, for the carts from your outpost.",
    );
    const [cx, cy] = home.land.depot;
    expect(Math.max(Math.abs((atHome?.x ?? 0) - cx), Math.abs((atHome?.y ?? 0) - cy))).toBe(2);
    const drop = doAsked(home);
    // Built as the page first faces a piece (east), it hands into the depot.
    expect(home.kind[nextOf(home, drop)]).toBe(DEPOT);
    expect(lesson(home)?.id).not.toBe("outpost-cartdock");
    // 4. Now Send to… home, said at the loading dock.
    const fourth = lesson(outpost);
    expect([fourth?.id, fourth?.text]).toEqual([
      "outpost-send",
      "Press this Loading dock, then Send to… and choose your home.",
    ]);
    // Joined: the outpost sends home, and none of its lessons is said again.
    expect(joinDocks(home, { from: outpost.site, load: dock, to: null, drop }, 200)).toBeNull();
    expect(lesson(outpost)?.id ?? "").not.toMatch(/^outpost-/);
    expect(lesson(home)?.id ?? "").not.toMatch(/^outpost-/);
  });

  test("an outpost that sends home already is taught none of it, though it has no gatherer", () => {
    const { home, outpost } = withOutpost();
    const g = doAsked(outpost);
    const dock = doAsked(outpost);
    const drop = doAsked(home);
    expect(joinDocks(home, { from: outpost.site, load: dock, to: null, drop }, 200)).toBeNull();
    // Taken up again: the route stays, and with it, no lesson.
    outpost.kind[g] = NONE;
    expect(lesson(outpost)?.id ?? "").not.toMatch(/^outpost-/);
  });

  test("a gatherer's card at an outpost with nothing where it points says to put a loading dock there; at home, the rules' words", () => {
    const { home, outpost } = withOutpost();
    const g = doAsked(outpost);
    // A minute of the yards' clock: the gatherer holds what it gathered, with nowhere to send it.
    stepTo(home, home.tick + 600);
    const said = status(outpost, g)?.line ?? null;
    expect(said).toMatch(/nothing is on the tile it points at\.$/);
    expect(outpostLine(outpost, g, said)).toBe(`${said} ${DOCK_THERE}`);
    // At home the same words stay as they are.
    const lit = litOf(home);
    const found = Array.from({ length: home.kind.length }, (_, i) => i).find(
      (i) =>
        (home.land.deposit[i] ?? NONE) !== NONE &&
        lit[i] === 1 &&
        build(home, GATHERER, i % home.land.w, Math.floor(i / home.land.w), 0, Infinity).ok,
    );
    if (found === undefined) throw new Error("no lit heap at home");
    stepTo(home, home.tick + 600);
    const line = status(home, found)?.line ?? null;
    expect(line).toMatch(/^Nowhere to send/);
    expect(outpostLine(home, found, line)).toBe(line);
  });
});
