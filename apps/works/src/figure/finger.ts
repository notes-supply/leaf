/**
 * A finger as the walking keys (`FINGER` in `feel.ts`): put down anywhere on the ground and drawn
 * away, it holds a way for as long as it stays down, as a key held; you walk it, or the trap is driven
 * it and helped along a road, by the same steering as the keys (`Abroad.steer`). The way is from a
 * point that trails the finger, never more than `reach` behind it, so a turn back is a short move of
 * the thumb wherever the finger has gone. A finger lifted before it went `tap` is a tap, which goes
 * where it was (`input.ts`); two fingers are the view's (zoom, and move it).
 *
 * Keys and a finger are one model: a way held, as `dx`, `dy` of any length, which the walker and the
 * trap read only as an angle. A drag due east is the key east, number for number (the movement lab
 * holds this, `lab-scenes.ts`).
 */
import { FINGER } from "./feel.ts";

/** A way asked: none (0, 0), or any way, of any length. */
export interface Held {
  readonly dx: number;
  readonly dy: number;
}

const NONE: Held = { dx: 0, dy: 0 };

/** The angle between two ways, 0 to pi. */
const apart = (a: number, b: number): number => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

/** One finger down on the ground, in CSS pixels. */
export class Finger {
  #from: { x: number; y: number };
  #at: { x: number; y: number };
  #moved = false;
  #held: Held = NONE;

  constructor(x: number, y: number) {
    this.#from = { x, y };
    this.#at = { x, y };
  }

  /** Whether it has gone far enough from where it went down to be a drag, not a tap. */
  get moved(): boolean {
    return this.#moved;
  }

  /** The way it holds: none until it is a drag, and none while it is back within a tap of the point it trails. */
  get held(): Held {
    return this.#held;
  }

  /** The finger is now at `x`, `y`. */
  move(x: number, y: number): void {
    this.#at = { x, y };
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
