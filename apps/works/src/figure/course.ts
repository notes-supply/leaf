/**
 * A way being followed as a smooth line (`walker.ts`, `trap.ts`): the points of a way found round
 * whatever is solid (`way.ts`, already pulled straight wherever nothing is in the line), followed by
 * heading each moment for a point a little further along it than the mover has come. So each corner is
 * rounded by about that much, and nothing stops at a point of it.
 *
 * How far along the way the mover has come only grows: each moment it is the nearest point of the way
 * to the mover within a short reach ahead of where it was. So a hairpin (a way that comes to a point
 * and leaves it back the way it came) is gone round, never circled. Where the line to the point ahead
 * is not clear from where the mover is, it heads for the first point of the way far enough off that
 * can be seen.
 */
import type { Place } from "@sequoia-leaf/factory";

/** How far ahead of where it has come the mover's nearest point of the way is looked for, in pixels. */
const REACH = 24;

const far = (a: Place, b: Place): number => Math.hypot(b.x - a.x, b.y - a.y);
/** The nearest point along the way ahead the aim comes down to (`aim`), in pixels, where none further can be seen. */
const AIM_LEAST = 8;
/** Pixels of the way a bend is judged over (`bendPace`): its radius is this over how far it turns. */
const BEND = 96;

/** A way as a line to follow: its points from where it set off. */
export class Course {
  readonly #points: Place[];
  /** How far along the way each point is, in pixels. */
  readonly #at: number[];
  /** How far along the way the mover has come. */
  #gone = 0;

  constructor(from: Place, points: readonly Place[]) {
    this.#points = [{ x: from.x, y: from.y }];
    this.#at = [0];
    this.add(points);
  }

  /** The way's last point, and its length. */
  get end(): Place {
    return this.#points.at(-1) ?? { x: 0, y: 0 };
  }
  get #long(): number {
    return this.#at.at(-1) ?? 0;
  }

  /** More of the way, after its end. */
  add(points: readonly Place[]): void {
    for (const p of points) {
      this.#at.push(this.#long + far(this.end, p));
      this.#points.push(p);
    }
  }

  /**
   * The way on, joined after its end (`next`, a way that sets off from its end): one line, how far the
   * mover has come along it kept. What it has gone past is let go.
   */
  join(next: Course): void {
    const k = this.#stretchOf(this.#gone);
    this.#points.splice(0, k);
    this.#at.splice(0, k);
    this.add(next.#points.slice(1));
  }

  /** The point `s` pixels along the way. */
  #pointAt(s: number): Place {
    const k = this.#stretchOf(s);
    const [a, b] = [this.#points[k], this.#points[k + 1]];
    if (a === undefined) return this.end;
    if (b === undefined) return a;
    const [s0, s1] = [this.#at[k] ?? 0, this.#at[k + 1] ?? 0];
    const t = s1 > s0 ? (s - s0) / (s1 - s0) : 0;
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
  }

  /** The stretch `s` pixels along the way lies on. */
  #stretchOf(s: number): number {
    let k = 0;
    while (k + 2 < this.#points.length && (this.#at[k + 1] ?? 0) <= s) k++;
    return k;
  }

  /** How far along the way a place has come: the nearest point to it within `REACH` ahead of where it had come. */
  #pass(p: Place): void {
    const [from, to] = [this.#gone, Math.min(this.#long, this.#gone + REACH)];
    let [best, near] = [from, far(p, this.#pointAt(from))];
    for (let k = this.#stretchOf(from); k + 1 < this.#points.length && (this.#at[k] ?? 0) <= to; k++) {
      const [a, b] = [this.#points[k], this.#points[k + 1]];
      if (a === undefined || b === undefined) break;
      const [s0, s1] = [this.#at[k] ?? 0, this.#at[k + 1] ?? 0];
      const [dx, dy] = [b.x - a.x, b.y - a.y];
      const long = dx * dx + dy * dy;
      const t = long < 1e-9 ? 0 : ((p.x - a.x) * dx + (p.y - a.y) * dy) / long;
      const s = Math.max(from, Math.min(to, s0 + Math.max(0, Math.min(1, t)) * (s1 - s0)));
      const d = far(p, this.#pointAt(s));
      if (d < near) [best, near] = [s, d];
    }
    this.#gone = best;
  }

  /** How far it is from a place to the way's end, along the way. */
  left(p: Place): number {
    this.#pass(p);
    return this.#long - this.#gone + (this.#gone >= this.#long ? far(p, this.end) : 0);
  }

  /**
   * The fastest a mover at `p` may go to make every bend of the way that begins within `reach` pixels
   * ahead of it, braking at `brake` pixels a second squared: each bend's own pace (`arc` of its radius,
   * judged over `BEND` pixels of the way either side of where it begins, or what is left of the way), and
   * as much faster as braking to it from here allows. Judged from where the mover is to its braking
   * distance, at any pace and up to the way's end: a junction's hairpin is slowed for before it comes,
   * not overshot.
   */
  bendPace(p: Place, reach: number, arc: (radius: number) => number, brake: number): number {
    this.#pass(p);
    let most = Number.POSITIVE_INFINITY;
    const left = this.#long - this.#gone;
    const at = (s: number): Place => this.#pointAt(this.#gone + Math.min(s, left));
    for (let s = 0; s < Math.min(reach, left); s += BEND / 4) {
      const [a, b, c] = [at(s), at(s + BEND), at(s + 2 * BEND)];
      // Too little of the way left past it to judge a bend by.
      if (far(a, b) < 8 || far(b, c) < 8) continue;
      const turn = Math.atan2(c.y - b.y, c.x - b.x) - Math.atan2(b.y - a.y, b.x - a.x);
      const bend = Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn)));
      if (bend < 0.05) continue;
      const pace = arc((far(a, b) + far(b, c)) / 2 / bend);
      most = Math.min(most, Math.sqrt(pace * pace + 2 * brake * s));
    }
    return most;
  }

  /**
   * The point to head for from a place: `ahead` pixels along the way past how far it has come, or as near
   * as half that again and again, the first whose straight line is `clear` (a corner by water: never a
   * point behind it, which would turn it back and forth); else the first point of the way at least `ahead`
   * off that can be seen from the place; else the next point of the way.
   */
  aim(p: Place, ahead: number, clear: (from: Place, to: Place) => boolean): Place {
    this.#pass(p);
    // As far ahead along the way as can be seen from here, halving to a near point of it: never one behind.
    for (let d = ahead; d >= AIM_LEAST; d /= 2) {
      const there = this.#pointAt(Math.min(this.#long, this.#gone + d));
      if (clear(p, there)) return there;
    }
    const next = this.#stretchOf(this.#gone) + 1;
    for (let k = next; k < this.#points.length; k++) {
      const q = this.#points[k];
      if (q !== undefined && far(p, q) >= ahead && clear(p, q)) return q;
    }
    return this.#points[next] ?? this.end;
  }
}
