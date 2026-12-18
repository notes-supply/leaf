import { FINGER } from "@sequoia-leaf/country/figure/feel.ts";

/** A way asked: none (0, 0), or any way, of any length. */
export interface Held {
  readonly dx: number;
  readonly dy: number;
}

const NONE: Held = { dx: 0, dy: 0 };

/** The angle between two ways, 0 to pi. */
const apart = (a: number, b: number): number => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

/** One finger down on the ground, in CSS pixels, at moments in milliseconds (an event's `timeStamp`). */
export class Finger {
  #from: { x: number; y: number };
  #at: { x: number; y: number };
  #moved = false;
  #held: Held = NONE;
  #t: number;

  constructor(x: number, y: number, t = 0) {
    this.#from = { x, y };
    this.#at = { x, y };
    this.#t = t;
  }

  /** Whether it has gone far enough from where it went down to be a drag, not a tap. */
  get moved(): boolean {
    return this.#moved;
  }

  /** The way it holds: none until it is a drag, and none while it is back within a tap of the point it trails. */
  get held(): Held {
    return this.#held;
  }

  /** The finger is now at `x`, `y`, at the moment `t`. */
  move(x: number, y: number, t = this.#t): void {
    if (!this.#moved) {
      // Not yet a drag: where it went down settles after it, as a resting thumb drifts. Since it was last
      // told, the finger rested where it was then (a rest leaves the point already there); what it moved
      // since is all its own, and is a drag if it is a tap's length.
      const k = 1 - Math.exp(-Math.max(0, t - this.#t) / 1000 / FINGER.settle);
      const was = this.#at;
      this.#from = { x: this.#from.x + (was.x - this.#from.x) * k, y: this.#from.y + (was.y - this.#from.y) * k };
    }
    this.#at = { x, y };
    this.#t = t;
    let [dx, dy] = [x - this.#from.x, y - this.#from.y];
    let d = Math.hypot(dx, dy);
    if (!this.#moved && d <= FINGER.tap) return;
    this.#moved = true;
    if (d > FINGER.reach) {
      // The point it trails comes after it, so it is never more than `reach` behind.
      const k = (d - FINGER.reach) / d;
      this.#from = { x: this.#from.x + dx * k, y: this.#from.y + dy * k };
      [dx, dy, d] = [x - this.#from.x, y - this.#from.y, FINGER.reach];
    }
    if (d <= FINGER.tap) {
      this.#held = NONE;
      return;
    }
    const was = this.#held;
    const heldAt = Math.atan2(was.dy, was.dx);
    if (was !== NONE && apart(Math.atan2(dy, dx), heldAt) < FINGER.steady) return;
    this.#held = { dx: dx / d, dy: dy / d };
  }

  /** Where the finger is, and the point it trails: for a mark of the drag on the screen. */
  get seen(): { at: { x: number; y: number }; from: { x: number; y: number } } {
    return { at: this.#at, from: this.#from };
  }
}
