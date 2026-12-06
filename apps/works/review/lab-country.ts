/**
 * The movement lab's rig on the country (`lab.ts`): you in the country (`Abroad`), stepped by the
 * review page's own frame (`country-step.ts`) on a screen of a size, and seen as the page draws you:
 * through one rounding, at whole pixels of the screen (`z` of them to an art pixel) from the view's
 * corner on that grid. The ground's point is where the scene starts.
 */
import type { Solid } from "@sequoia-leaf/factory";
import { type Region, roadsOf } from "@sequoia-leaf/land";

import { Abroad } from "../src/figure/abroad.ts";
import { Follow } from "../src/figure/follow.ts";
import { COUNTRY_MOST } from "../src/figure/route.ts";
import { windowSize } from "../src/floor.ts";
import { fromCountry, toCountry } from "../src/origin.ts";
import { gridOf, type Screen, type Stage, stageOf, stepFrame } from "./country-step.ts";
import type { Pt, Rig } from "./lab.ts";

/** The longest a call is waited on before a scene starts, in seconds. */
const CALL_MOST = 3;

/** A rig on the country's region: a fresh you for each scene, on `solid`, on a screen, at `z` screen pixels to an art pixel; a road driven at `roadAt` (the driving rung, or null for the furthest near step). */
export function countryRig(
  region: Region,
  solid: Solid,
  screen: Screen,
  z: number,
  roadAt: number | null = null,
): Rig & { stage(): Stage } {
  const road = roadsOf(region);
  const make = (at: Pt): Stage => {
    const me = new Abroad(region, solid, fromCountry(at.x, at.y));
    const p = me.place;
    return stageOf(me, null, new Follow(), { x: p.x, y: p.y, z }, true, windowSize(2048), roadAt);
  };
  const state = { stage: make({ x: 0, y: 0 }), ground: { x: 0, y: 0 } };
  const frame = (dt: number): void => stepFrame(state.stage, dt, screen);
  return {
    stage: () => state.stage,
    start(at, trap, head) {
      const s = make(at);
      state.stage = s;
      const p = s.me.place;
      state.ground = { x: Math.round(p.x), y: Math.round(p.y) };
      frame(1 / 60);
      if (!trap) return;
      s.me.call();
      for (let t = 0; t < CALL_MOST && s.me.phase !== "riding"; t += 1 / 60) frame(1 / 60);
      // The trap stands where the scene starts, heading the way of its first keys, not a stride ahead of where you called it.
      const spot = fromCountry(at.x, at.y);
      const t = s.me.trap;
      t?.put(spot.x, spot.y);
      if (t) t.head = head;
      for (let k = 0; k < 120; k++) frame(1 / 60);
    },
    steer(dx, dy, ago) {
      state.stage.me.steer(dx, dy, ago);
    },
    tap(to) {
      state.stage.me.tap(fromCountry(to.x, to.y));
    },
    call() {
      state.stage.me.call();
    },
    along(stops) {
      state.stage.me.trap?.driveAlong(
        solid,
        stops.map((q) => fromCountry(q.x, q.y)),
        COUNTRY_MOST,
      );
    },
    frame,
    seen() {
      const s = state.stage;
      const { me, corner } = s;
      const grid = gridOf(s);
      const d = me.drawn;
      const t = me.trap;
      const riding = me.phase === "riding" && t !== null;
      // The mover is where it is drawn: between its last two steps, before the one rounding.
      const c = toCountry(d.x, d.y);
      const g = state.ground;
      const zoom = s.cam.z;
      return {
        x: c.x,
        y: c.y,
        // Whole pixels of the screen by the one rounding: rounded again only to drop what floating point adds.
        sx: Math.round((Math.round(d.x * grid) / grid - corner.x) * zoom),
        sy: Math.round((Math.round(d.y * grid) / grid - corner.y) * zoom),
        // The ground goes exactly with the corner, which is on the screen's grid: rounded apart, a point on
        // a half pixel of a far step's scale does not flip with floating point's last digit.
        gx: Math.round(g.x * zoom) - Math.round(corner.x * zoom),
        gy: Math.round(g.y * zoom) - Math.round(corner.y * zoom),
        z: zoom,
        speed: riding ? t.speed : me.figure.speed,
        face: riding ? t.face : me.figure.way,
        phase: me.phase,
        road: road(c.x, c.y),
      };
    },
  };
}
