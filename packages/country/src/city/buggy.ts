import { clamp } from "@sequoia-leaf/core";
/** Shared steering and suspension. Distances are country pixels, steering and heading are in radians. */
import { workshop } from "@sequoia-leaf/core/places.ts";
import { patterns, type VehicleId } from "@sequoia-leaf/factory/field.ts";
import type { Point } from "@sequoia-leaf/world";
import { WEST_GATE } from "@sequoia-leaf/world/city";

import { STEP, Ticks } from "../figure/ticks.ts";
import { Directions } from "./directions.ts";
import type { Streets } from "./walk.ts";

export const FINISHES = ["Marigold", "Juniper", "Cherry"] as const;
export type Finish = (typeof FINISHES)[number];
export type Key = { model: VehicleId; paint: Finish };
export type Parking = Key & { x: number; y: number; angle: number };
export type Wheels = Key & { angle: number; speed: number };
export type Motor = Parking & { driving: boolean; speed: number; turn: number };
export const BAY = { x: (WEST_GATE.x + workshop.counter[0]) * 16, y: (WEST_GATE.y + workshop.counter[1]) * 16 };
export const apron = (model: VehicleId, paint: Finish): Parking => ({
  model,
  x: BAY.x + 16,
  y: BAY.y + 42,
  angle: 0,
  paint,
});
export const mechanic = workshop.host;
export const garage = workshop.name;
export const finish = (v: unknown): v is Finish => FINISHES.some((name) => name === v);
export const motor = (at: Parking): Motor => ({ ...at, driving: false, speed: 0, turn: 0 });

export interface Track {
  tyre(x: number, y: number): boolean;
  surface(x: number, y: number): number;
}
/** Use a wheelbase and a rear axle. Keep the two outside tyres on land even on the narrow bridges. */
const approach = (a: number, b: number, by: number) => a + clamp(b - a, -by, by);
export const arc = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
export const facing = (angle: number) =>
  Math.abs(Math.cos(angle)) > Math.abs(Math.sin(angle)) ? (Math.cos(angle) > 0 ? 2 : 1) : Math.sin(angle) > 0 ? 0 : 3;

/** A corner of the tyre rectangle sweeps this radius as the buggy turns. */
export function tyreRadius(model: VehicleId) {
  const m = patterns[model].vehicle.motion;
  return Math.hypot(m.wheelbase, m.width) / 2;
}

export function fits(track: Track, model: VehicleId, x: number, y: number, angle: number): boolean {
  const motion = patterns[model].vehicle.motion;
  const c = Math.cos(angle),
    s = Math.sin(angle);
  const ax = (c * motion.wheelbase) / 2,
    ay = (s * motion.wheelbase) / 2;
  const dx = (-s * motion.width) / 2,
    dy = (c * motion.width) / 2;
  for (let i = -1; i <= 1; i++) {
    const u = x + i * ax,
      v = y + i * ay;
    if (!track.tyre(u, v) || !track.tyre(u + dx, v + dy) || !track.tyre(u - dx, v - dy)) return false;
  }
  return true;
}

/** Keys turn the front wheels. A finger sets a bearing. A tap brakes on reaching that point. */
export class Drive {
  readonly #ticks = new Ticks();
  #directions: Directions | undefined;
  #wheel = 0;
  #gas = 0;
  #shunt = false;
  #bearing: number | null = null;
  goal: Point | null = null;
  parking = false;
  bumps = 0;
  traceAhead(visit: (p: Point) => void) {
    if (this.#directions) this.#directions.traceAhead(visit);
    else if (this.goal) visit(this.goal);
  }
  clear(): void {
    this.#directions = undefined;
    this.#bearing = null;
    this.#shunt = false;
    this.#wheel = this.#gas = 0;
    this.goal = null;
    this.parking = false;
  }
  keys(x: number, y: number): void {
    if (!x && !y && this.parking) return;
    this.clear();
    this.#wheel = clamp(x, -1, 1);
    this.#gas = clamp(-y, -1, 1);
  }
  aim(x: number, y: number): void {
    if (!x && !y && this.parking) return;
    this.clear();
    if (x || y) this.#bearing = Math.atan2(y, x);
  }
  to(p: Point): void {
    this.clear();
    this.goal = { x: p.x, y: p.y };
  }
  follow(streets: Streets, car: Motor, p: Point): void {
    this.to(p);
    this.#directions = new Directions(streets, car, p, tyreRadius(car.model));
  }
  park(): void {
    this.clear();
    this.parking = true;
  }
  step(car: Motor, track: Track, seconds: number): void {
    const motion = patterns[car.model].vehicle.motion;
    const diameter = (2 * motion.wheelbase) / Math.tan(motion.steering);
    this.#directions?.plan();
    this.#ticks.run(seconds, () => {
      const { x, y, angle } = car;
      const surface = track.surface(x, y);
      const top = surface === 2 ? motion.road : surface === 1 ? motion.field : motion.rough;
      let wheel = this.#wheel,
        target = this.#gas * (this.#gas < 0 ? motion.reverse : top);
      const to = this.goal;
      const bearing = to ? Math.atan2(to.y - y, to.x - x) : this.#bearing;
      if (this.#directions) {
        const aim = this.#directions.follow(car, top, STEP);
        if (aim) {
          wheel = clamp(aim.turn, -1, 1);
          target = aim.speed;
        } else this.clear();
      } else if (bearing !== null) {
        const error = arc(bearing - angle);
        const range = to ? Math.hypot(to.x - x, to.y - y) : Infinity;
        const reverse = Math.abs(error) > (range < 70 ? Math.PI / 2 : 2.35);
        const offset = reverse ? arc(error + Math.PI) : error;
        const limit = reverse ? motion.reverse : top;
        const bend = Math.max(0.18, Math.cos(offset));
        // A tap inside the turning circle needs a three-point turn. Back out on opposite lock,
        // then approach with enough room to straighten before coming to a stop.
        this.#shunt = this.#shunt
          ? range < motion.wheelbase || Math.abs(offset) > 0.2
          : Math.abs(offset) > 0.2 && range < diameter * Math.abs(Math.sin(offset)) + 7;
        const gear = reverse !== this.#shunt ? -1 : 1;
        wheel = clamp(offset * 2.5, -1, 1) * gear;
        target =
          gear * (this.#shunt ? 45 : Math.min(limit * bend, Math.sqrt(2 * motion.roll * Math.max(0, range - 3.5))));
        if (range < 5.2) {
          // Let it roll the final pixel. At speed keep aiming so it can recover from an overshoot.
          if (car.speed ** 2 < 2 * motion.roll) this.goal = null;
          this.#shunt = false;
          target = 0;
        }
      }
      const braking = this.parking || car.speed * target < 0;
      const force = braking ? motion.brake : Math.abs(target) < Math.abs(car.speed) ? motion.roll : motion.acceleration;
      car.speed = approach(car.speed, target, force * STEP);
      car.turn = approach(car.turn, wheel * motion.steering, STEP * 5);
      if (!car.speed) return;
      const yaw = clamp((car.speed * Math.tan(car.turn)) / motion.wheelbase, -motion.yaw, motion.yaw) * STEP;
      const next = arc(angle + yaw);
      const distance = car.speed * STEP;
      const u = x + Math.cos(angle + yaw / 2) * distance;
      const v = y + Math.sin(angle + yaw / 2) * distance;
      if (fits(track, car.model, u, v, next)) {
        car.x = u;
        car.y = v;
        car.angle = next;
      } else {
        if (Math.abs(car.speed) > 25) this.bumps++;
        car.speed = 0;
        if (this.#directions) this.clear();
        else this.goal = null;
      }
    });
  }
}
