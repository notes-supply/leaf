import { type Beast, fighting, type Outfit, type Shape, type Weapon } from "@sequoia-leaf/factory/field.ts";
import type { Point } from "@sequoia-leaf/world";

/** Public combat animation. No inventories or conversations travel with it. */
export type Motion = { at: number; angle: number } & (
  { kind: "swing"; chain: number } | { kind: "roll"; dx: number; dy: number }
);
/** On the server the feet have already landed. Ease the picture and the
 * following camera from the same takeoff point on the server clock. */
export function rolling(t: Extract<Motion, { kind: "roll" }>, now: number) {
  const u = Math.min(1, Math.max(0, (now - t.at) / fighting.roll));
  const left = (1 - u) ** 2;
  return { u, dx: -t.dx * left, dy: -t.dy * left };
}
export interface Hit {
  at: number;
  loss: number;
}
export interface Guard {
  tag: number;
  life: number;
  motion?: Motion;
  hit?: Hit;
  evaded?: number;
  pvp?: number;
}
export interface Notice {
  kind: "find" | "rank" | "lesson" | "rest" | "win" | "lose" | "note";
  text: string;
  at: number;
}
export interface Challenge {
  tag: number;
  kind: "ask" | "sent" | "answer" | "spar";
  at: number;
}
/** For a charge the danger is the swept width along a segment. For a pool the
 * centre stays where the prey was when it began to glow. */
export interface Tell extends Point {
  shape: Shape;
  from: Point;
  radius: number;
  inner: number;
  start: number;
  impact: number;
  end: number;
}
export interface Creature {
  x: number;
  y: number;
  id: number;
  beast: Beast;
  life: number;
  angle: number;
  moving: boolean;
  hit?: Hit;
  tell?: Tell;
  dazed?: number;
  back?: number;
}
/** A point on a flight, stamped by the country clock. Stopped rounds
 * persist for a few frames so a close hit is visible even between packets. */
export interface Projectile {
  id: number;
  weapon: Weapon;
  x: number;
  y: number;
  angle: number;
  born: number;
  at: number;
  end?: "hit" | "wall" | "spent";
}
export interface FieldState {
  shots?: Projectile[];
  self: Guard;
  stamina: number;
  step: number;
  strike: number;
  creatures: Creature[];
  notice?: Notice;
  challenge?: Challenge;
  place?: number;
}
export interface Dressed {
  outfit: Outfit;
  guard: Guard;
}
export const apart = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
export const aim = (from: Point, to: Point) => Math.atan2(to.y - from.y, to.x - from.x);
export const towards = (p: Point, angle: number, n: number) => ({
  x: p.x + Math.cos(angle) * n,
  y: p.y + Math.sin(angle) * n,
});
export const position = (p: Point) => ({ x: p.x, y: p.y });
export function swept(t: Tell) {
  return t.shape === "lane" || t.shape === "shot";
}
export function flight(t: Tell, now: number) {
  const part = t.end > t.impact ? Math.max(0, Math.min(1, (now - t.impact) / (t.end - t.impact))) : 1;
  return { x: t.from.x + (t.x - t.from.x) * part, y: t.from.y + (t.y - t.from.y) * part };
}
export function reaches(t: Tell, p: Point): boolean {
  if (!swept(t)) {
    const d = apart(t, p);
    return d <= t.radius && d >= t.inner;
  }
  const dx = t.x - t.from.x,
    dy = t.y - t.from.y;
  const u = Math.max(0, Math.min(1, ((p.x - t.from.x) * dx + (p.y - t.from.y) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(p.x - t.from.x - u * dx, p.y - t.from.y - u * dy) <= t.radius;
}
