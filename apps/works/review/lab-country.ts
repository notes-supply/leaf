/**
 * The movement lab's rig on the country (`lab.ts`): you in the country (`Abroad`), stepped by the
 * review page's own frame (`country-step.ts`) on a screen of a size, and seen as the page draws you:
 * your feet or the trap at whole art pixels, from the view's corner at a whole art pixel, each art
 * pixel `z` screen pixels. The ground's point is where the scene starts.
 */
import type { Solid } from "@sequoia-leaf/factory";
import { type Region, roadsOf } from "@sequoia-leaf/land";

import { Abroad } from "../src/figure/abroad.ts";
import { Follow } from "../src/figure/follow.ts";
import { COUNTRY_MOST } from "../src/figure/route.ts";
import { fromCountry, toCountry } from "../src/origin.ts";
import { type Screen, type Stage, stepFrame, viewOf } from "./country-step.ts";
import type { Pt, Rig } from "./lab.ts";

/** The longest a call is waited on before a scene starts, in seconds. */
const CALL_MOST = 3;

/** A rig on the country's region: a fresh you for each scene, on `solid`, on a screen, at `z` screen pixels to an art pixel. */
export function countryRig(region: Region, solid: Solid, screen: Screen, z: number): Rig {
  const road = roadsOf(region);
  const make = (at: Pt): Stage => {
    const me = new Abroad(region, solid, fromCountry(at.x, at.y));
    const p = me.place;
    return { me, crowd: null, follow: new Follow(), cam: { x: p.x, y: p.y, z } };
  };
  const state = { stage: make({ x: 0, y: 0 }), ground: { x: 0, y: 0 } };
  return {
    start(at, trap, head) {
      const s = make(at);
      state.stage = s;
      const p = s.me.place;
      state.ground = { x: Math.round(p.x), y: Math.round(p.y) };
      stepFrame(s, 1 / 60, screen);
      if (!trap) return;
      s.me.call();
      for (let t = 0; t < CALL_MOST && s.me.phase !== "riding"; t += 1 / 60) stepFrame(s, 1 / 60, screen);
      // The trap stands where the scene starts, not a stride ahead of where you called it.
      const spot = fromCountry(at.x, at.y);
      const t = s.me.trap;
      t?.put(spot.x, spot.y);
      if (t) t.head = head;
      stepFrame(s, 1 / 60, screen);
    },
    steer(dx, dy) {
      state.stage.me.steer(dx, dy);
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
    frame(dt) {
      stepFrame(state.stage, dt, screen);
    },
    seen() {
      const { me, cam } = state.stage;
      const v = viewOf(cam, screen);
      const t = me.trap;
      const riding = me.phase === "riding" && t !== null;
      const drawn = riding
        ? { x: Math.round(t.x), y: Math.round(t.y) }
        : { x: Math.round(me.figure.drawX), y: Math.round(me.figure.drawY) };
      const c = toCountry(me.place.x, me.place.y);
      const g = state.ground;
      return {
        x: c.x,
        y: c.y,
        sx: (drawn.x - v.x) * z,
        sy: (drawn.y - v.y) * z,
        gx: (g.x - v.x) * z,
        gy: (g.y - v.y) * z,
        z,
        speed: riding ? t.speed : me.figure.speed,
        face: riding ? t.face : me.figure.way,
        phase: me.phase,
        road: road(c.x, c.y),
      };
    },
  };
}
