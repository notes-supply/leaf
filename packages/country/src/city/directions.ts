import type { Solid } from "@sequoia-leaf/factory";
import { patterns } from "@sequoia-leaf/factory/field.ts";
import type { Point } from "@sequoia-leaf/world";

import { ALL_LAND, type Search, Wanted } from "../figure/asking.ts";
import { Course } from "../figure/course.ts";
import { wayTo } from "../figure/way.ts";
import type { Motor } from "./buggy.ts";
import { safeWay } from "./trails.ts";
import type { Streets } from "./walk.ts";

export class Directions {
  readonly #course: Course;
  readonly #search = new Wanted<void>();
  readonly #stops: Point[];
  readonly #solid: Solid;
  readonly #bends: { at: number; speed: number }[] = [];
  #bend = 0;
  #mapped = 0;
  #length = 0;
  #next = 0;
  #turning = 0;
  #backing = false;
  #lost = 0;
  #distance = 0;
  #done = false;
  constructor(streets: Streets, car: Motor, to: Point, margin: number) {
    this.#course = new Course(car, [], 72);
    this.#stops = streets.trails?.way(car, to) ?? [to];
    const clearance = Math.ceil(margin) + 3;
    this.#solid = safeWay(
      {
        version: () => streets.revision,
        at: (x, y) => (streets.room(x, y, clearance) ? null : "wall"),
      },
      streets.places,
      car,
      to,
    );
  }
  *#extend(): Search<void> {
    const target = this.#stops[this.#next++];
    if (!target) return;
    const from = this.#course.end;
    const way = yield* wayTo(this.#solid, ALL_LAND, from, target, 12000, 0);
    if (way.points.length) this.#course.add(way.points);
    if (!way.whole && this.#next === this.#stops.length) {
      const after = this.#course.end;
      const left = (p: Point) => Math.hypot(p.x - target.x, p.y - target.y);
      if (left(after) + 36 < left(from)) this.#next--;
    }
  }
  traceAhead(visit: (p: Point) => void) {
    if (!this.#course.length) return;
    this.#course.traceAhead(visit);
    const first = this.#search.pending ? this.#next - 1 : this.#next;
    for (let i = first; i < this.#stops.length; i++) {
      const stop = this.#stops[i];
      if (stop) visit(stop);
    }
  }
  plan() {
    if (!this.#search.pending && this.#next < this.#stops.length && this.#course.length - this.#distance < 1300)
      this.#search.ask(this.#extend(), () => {});
    this.#search.step();
    this.#done = !this.#search.pending && this.#next === this.#stops.length;
  }
  follow(car: Motor, top: number, dt: number) {
    const c = this.#course;
    const m = patterns[car.model].vehicle.motion;
    c.tick();
    const left = c.left(car);
    const along = c.progress;
    if ((left < 5 && this.#done) || this.#lost > 2.5) return;
    if (left < 5) return { turn: 0, speed: 0 };
    this.#lost = along > this.#distance + 0.03 ? 0 : this.#lost + dt;
    this.#distance = along;
    const radius = m.wheelbase / Math.tan(m.steering);
    const q = c.at(along + Math.max(radius * 1.35, Math.abs(car.speed) * 0.135));
    const dx = q.x - car.x,
      dy = q.y - car.y,
      range = Math.hypot(dx, dy);
    const target = Math.atan2(dy, dx) - car.angle;
    const sin = Math.sin(target);
    const error = Math.atan2(sin, Math.cos(target));
    const turn = Math.atan2(2 * m.wheelbase * sin, range) / m.steering;
    if (Math.abs(error) < 1.12) this.#turning = 0;
    if (!this.#turning && Math.abs(error) > (car.speed === 0 && !this.#backing ? 1.5 : 1.9)) {
      const size = radius * 1.9;
      const ux = Math.cos(car.angle),
        uy = Math.sin(car.angle);
      const free = (back: number, side: number) =>
        !this.#solid.at(car.x - size * (ux * back + uy * side), car.y - size * (uy * back - ux * side));
      const clear = (hand: number) =>
        free(0.35, hand) &&
        free(0.85, hand) &&
        free(1.2, hand * 0.45) &&
        free(0.85, hand * 0.42) &&
        free(0.08, hand * 0.7) &&
        free(1, -hand * 0.45);
      const reverse = -Math.sign(error);
      if (Math.abs(error) < 1.9) {
        if (!free(-0.55, -reverse) && free(0.55, 0) && free(0.35, reverse * 0.25)) this.#turning = reverse;
      } else if (clear(reverse)) this.#turning = reverse;
      else if (Math.abs(error) > 2.55 && clear(-reverse)) this.#turning = -reverse;
      if (!this.#turning && Math.abs(error) > 1.9)
        return { turn, speed: -Math.min(70, m.reverse, Math.sqrt(2 * m.roll * Math.max(0, left - 4))) };
    }
    if (this.#turning) {
      this.#backing = true;
      return { turn: this.#turning, speed: -Math.min(54, m.reverse) };
    }
    if (this.#backing) {
      if (car.speed < 0 || Math.abs(car.turn - Math.min(1, Math.max(-1, turn)) * m.steering) > 0.08)
        return { turn, speed: 0 };
      this.#backing = false;
    }
    const speed = Math.min(
      top,
      Math.sqrt(2 * m.roll * Math.max(0, left - 4)),
      Math.max(60, (m.yaw * range * 0.37) / (Math.abs(sin) + 0.005)),
      this.#bendSpeed(along, top, m.roll),
    );
    return { turn, speed };
  }
  #bendSpeed(along: number, top: number, roll: number) {
    const points = this.#course.line;
    while (this.#mapped + 2 < points.length) {
      const i = this.#mapped++;
      const a = points[i],
        b = points[i + 1],
        e = points[i + 2];
      if (!a || !b || !e) break;
      this.#length += Math.hypot(b.x - a.x, b.y - a.y);
      const change = Math.atan2(e.y - b.y, e.x - b.x) - Math.atan2(b.y - a.y, b.x - a.x);
      const deflection = 1 - Math.abs(Math.cos(change / 2));
      if (deflection < 0.003) continue;
      this.#bends.push({ at: this.#length, speed: Math.max(58, Math.sqrt(1050 / deflection)) });
    }
    let bend = top;
    for (let i = this.#bend; i < this.#bends.length; i++) {
      const b = this.#bends[i];
      if (!b) break;
      const d = b.at - along;
      if (d < -18) {
        this.#bend = i + 1;
        continue;
      }
      if (d > (top * top) / (2 * roll) + 40) break;
      bend = Math.min(bend, Math.sqrt(b.speed * b.speed + 2 * roll * Math.max(0, d - 40)));
    }
    return bend;
  }
}
