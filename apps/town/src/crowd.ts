/**
 * Everybody in a place on top of one another, members and the town's own, standing, sitting or
 * walking the same way, is drawn apart (`apart.ts`), stepping aside and back as they meet and part.
 * A page spreads what it shows: two walking in line may be apart on one page and not on another,
 * and on neither inside each other. The town and a camp each step their own (`makeApart`), and say
 * who is on their ground (`peopleOn`), so that a walk there ends beside them, never on their seat.
 */

import type { Pt } from "@sequoia-leaf/kit/util.ts";
import type { Ground } from "@sequoia-leaf/town/map/grid.ts";

import { headOf, peopleOn } from "./actors.ts";
import { apart, ease } from "./apart.ts";
import type { Actor } from "./game.ts";

/** Faster than anybody walks, in pixels a second: put somewhere else, not walking there. */
const JUMP = 300;
const HOME: Pt = { x: 0, y: 0 };

/** Who a figure is, for `apart`: a member's account, or which of the town's own. */
const whoIs = (a: Actor): string => (a.folk ? `folk:${a.folk.t.id}` : a.id);

/** Draws everybody in a place (`people`, on its `ground`) apart, a moment of `dt` seconds at a time. */
export function makeApart(ground: Ground, people: () => readonly Actor[]): (dt: number) => void {
  peopleOn(ground, people);
  const pace = new WeakMap<Actor, { x: number; y: number; vx: number; vy: number }>();
  const drawn: { id: string; x: number; y: number; tall: number; seated: boolean; vx: number; vy: number }[] = [];
  const pool: typeof drawn = [];
  return (dt) => {
    if (dt <= 0) return;
    const everybody = people();
    const k = Math.min(1, dt / 0.1);
    drawn.length = 0;
    for (const a of everybody) {
      if (a.away || a.alpha <= 0.02) {
        pace.delete(a);
        continue;
      }
      const at = a.seat ?? a;
      const x = at.x;
      const y = at.y;
      let was = pace.get(a);
      let vx = 0;
      let vy = 0;
      if (was) {
        const rx = (x - was.x) / dt;
        const ry = (y - was.y) / dt;
        if (a.moving && Math.hypot(rx, ry) < JUMP) {
          vx = was.vx + (rx - was.vx) * k;
          vy = was.vy + (ry - was.vy) * k;
        }
        was.x = x;
        was.y = y;
        was.vx = vx;
        was.vy = vy;
      } else {
        was = { x, y, vx: 0, vy: 0 };
        pace.set(a, was);
      }
      const seated = a.seat !== null || (a.folk !== null && !a.moving);
      const i = drawn.length;
      let entry = pool[i];
      if (!entry) {
        entry = { id: "", x: 0, y: 0, tall: 0, seated: false, vx: 0, vy: 0 };
        pool.push(entry);
      }
      entry.id = whoIs(a);
      entry.x = x;
      entry.y = y;
      entry.tall = headOf(a);
      entry.seated = seated;
      entry.vx = vx;
      entry.vy = vy;
      drawn.push(entry);
    }
    const to = apart(drawn);
    for (const a of everybody) ease(a.aside, to.get(whoIs(a)) ?? HOME, dt);
  };
}
