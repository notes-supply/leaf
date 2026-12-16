/** A single-seat buggy. Distances are country pixels, steering and heading are in radians. */
import { clamp } from "@sequoia-leaf/core";
import type { Point } from "@sequoia-leaf/world";
import { WEST_GATE } from "@sequoia-leaf/world/city";

import { STEP, Ticks } from "../figure/ticks.ts";

export const FINISHES = ["Marigold", "Juniper", "Cherry"] as const;
export type Finish = (typeof FINISHES)[number];
export type Parking = { x: number; y: number; angle: number; paint: Finish };
export type Wheels = { paint: Finish; angle: number; speed: number };
export type Motor = Parking & { driving: boolean; speed: number; turn: number };
export const BAY = { x: (WEST_GATE.x + 10) * 16, y: (WEST_GATE.y + 10) * 16 };
export const apron = (paint: Finish): Parking => ({ x: BAY.x + 16, y: BAY.y + 42, angle: 0, paint });
export const mechanic = "Winnie";
export const garage = "West Gate Garage";
export const finish = (v: unknown): v is Finish => FINISHES.some((name) => name === v);
export const motor = (at: Parking): Motor => ({ ...at, driving: false, speed: 0, turn: 0 });

export interface Track {
  tyre(x: number, y: number): boolean;
  surface(x: number, y: number): number;
}
/** Use a wheelbase and a rear axle. Keep the two outside tyres on land even on the narrow bridges. */
const motion = {
  road: 416,
  field: 244,
  rough: 150,
  reverse: 105,
  acceleration: 420,
  roll: 610,
  brake: 920,
  wheelbase: 18,
  width: 12,
  steering: 0.72,
  yaw: 4.2,
};
const approach = (a: number, b: number, by: number) => a + clamp(b - a, -by, by);
export const arc = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
export const facing = (angle: number) =>
  Math.abs(Math.cos(angle)) > Math.abs(Math.sin(angle)) ? (Math.cos(angle) > 0 ? 2 : 1) : Math.sin(angle) > 0 ? 0 : 3;

export function fits(track: Track, x: number, y: number, angle: number): boolean {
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
  #wheel = 0;
  #gas = 0;
  #bearing: number | null = null;
  goal: Point | null = null;
  parking = false;
  bumps = 0;
  clear(): void {
    this.#bearing = null;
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
    this.goal = p;
  }
  park(): void {
    this.clear();
    this.parking = true;
  }
  step(car: Motor, track: Track, seconds: number): void {
    this.#ticks.run(seconds, () => {
      const { x, y, angle } = car;
      const surface = track.surface(x, y);
      const top = surface === 2 ? motion.road : surface === 1 ? motion.field : motion.rough;
      let wheel = this.#wheel,
        target = this.#gas * (this.#gas < 0 ? motion.reverse : top);
      const to = this.goal;
      const bearing = to ? Math.atan2(to.y - y, to.x - x) : this.#bearing;
      if (bearing !== null) {
        const error = arc(bearing - angle);
        const reverse = Math.abs(error) > 2.35;
        const offset = reverse ? arc(error + Math.PI) : error;
        const limit = reverse ? motion.reverse : top;
        const bend = Math.max(0.18, Math.cos(offset));
        const range = to ? Math.hypot(to.x - x, to.y - y) : Infinity;
        wheel = clamp(offset * 2.5, -1, 1) * (reverse ? -1 : 1);
        target = (reverse ? -1 : 1) * Math.min(limit * bend, Math.sqrt(2 * motion.roll * Math.max(0, range - 4)));
        if (range < 6) {
          this.goal = null;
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
      if (fits(track, u, v, next)) {
        car.x = u;
        car.y = v;
        car.angle = next;
      } else {
        if (Math.abs(car.speed) > 25) this.bumps++;
        car.speed = 0;
        this.goal = null;
      }
    });
  }
}
