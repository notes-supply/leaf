import { VIEW } from "@sequoia-leaf/country/figure/feel.ts";
/**
 * The view going with the player's figure, as the town's does: eased, and the same at any frame rate.
 * Dragging the view looks round without moving the figure, and a view that was dragged stays where it
 * was put: a figure sent somewhere by a tap walks through it. Walking with the keys takes hold of the
 * figure again from where the view is, so nothing moves at that moment; what lies between the two
 * then closes gently while the figure walks, or at once and all the way when the player asks for the
 * view back (`home`). A figure that is off the screen is brought onto it by a glide. The view never
 * jumps. The view follows in world coordinates. Only the drawn picture snaps to screen pixels.
 *
 * Carried over from Outworks (`apps/page/src/camera.ts`); the Works' camera (`camera.ts`) asks it
 * where the middle of the view goes. Places are in the yard's pixels.
 */
import type { Place } from "@sequoia-leaf/factory";

/**
 * One rounding, for everything moved by the new model: the view's corner on the screen's grid (`grid`
 * of its pixels to an art pixel), worked out from the mover it goes with, so that the mover drawn at
 * `round(mover × grid)` and the ground drawn from the corner step together. `view` is where the corner
 * would be, unrounded; the corner is the mover's own pixel less the view's lag behind it, rounded once.
 * A view that keeps a steady lag keeps the mover still on the screen; one that closes moves it by whole
 * pixels, one way.
 */
export function onGrid(mover: number, view: number, grid: number): number {
  return (Math.round(mover * grid) - Math.round((mover - view) * grid)) / grid;
}

/** The part of the view the interface leaves clear, in the yard's pixels. */
export interface Clear {
  readonly w: number;
  readonly h: number;
}

/** A place made of none. */
const NOWHERE: Place = { x: 0, y: 0 };
const isNothing = (p: Place): boolean => p.x === 0 && p.y === 0;

export class Follow {
  /** Whether the view goes with the figure. Dragging the view, or sending it elsewhere, lets go; `hold` and `home` take hold again. */
  following = true;
  #at: Place | null = null;
  #lag: Place = NOWHERE;
  /** What is left to close between the view and where it goes with the figure. */
  #gather: Place = NOWHERE;
  /** Whether what is left closes while the figure stands too: the player asked for the view back. */
  #homing = false;

  #goes(): Place | null {
    const at = this.#at;
    return at === null ? null : { x: at.x - this.#lag.x, y: at.y - this.#lag.y };
  }

  /** The middle of the view: where it goes with the mover and what is left to gather; null before the first frame. */
  #middle(): Place | null {
    const goes = this.#goes();
    return goes === null ? null : { x: goes.x + this.#gather.x, y: goes.y + this.#gather.y };
  }

  /** Whether anything is left to gather between the view and where it goes with the figure. */
  get gathering(): boolean {
    return !isNothing(this.#gather);
  }

  /** Another figure is the one the view goes with (a new yard, a new figure): it takes hold of it afresh, not as a move of the last. */
  forget(): void {
    this.following = true;
    this.#at = null;
    [this.#lag, this.#gather] = [NOWHERE, NOWHERE];
    this.#homing = false;
  }

  /** The view is dragged, or sent somewhere: it lets go of the figure. */
  letGo(): void {
    this.following = false;
    this.#homing = false;
  }

  /**
   * Takes hold of the figure again from where the view is (its middle at `mid`): nothing moves now,
   * and what lies between the two closes as the figure walks (`track`). The view's lag starts again
   * from the figure. A view that has hold keeps it.
   */
  hold(mid: Place): void {
    if (this.following) return;
    this.following = true;
    this.#lag = NOWHERE;
    this.#gatherTo(mid);
  }

  /** What is left to gather, so that the middle is `mid`: the view's other parts as they are. */
  #gatherTo(mid: Place): void {
    const goes = this.#goes();
    if (goes !== null) this.#gather = { x: mid.x - goes.x, y: mid.y - goes.y };
  }

  /** A zoom around the walker keeps its lag and gathers from the new centre. */
  rebase(mid: Place): void {
    if (this.following) this.#gatherTo(mid);
  }

  /**
   * The interface's edges moved the middle of the view by so many whole pixels (a line over the dock
   * grew, a card came up): the view stays exactly where it is, left that much aside of the figure, to
   * close as the figure next walks.
   */
  shift(dx: number, dy: number): void {
    if (!this.following) return;
    this.#gather = { x: this.#gather.x + dx, y: this.#gather.y + dy };
  }

  /** The player asks for the view back: it takes hold, and closes on the figure whether or not the figure walks. */
  home(mid: Place): void {
    this.hold(mid);
    this.#homing = this.gathering;
  }

  track(x: number, y: number, dt: number, walking: boolean, clear: Clear): Place | null {
    const was = this.#at;
    this.#at = { x, y };
    if (!this.following) return null;
    if (was === null) [this.#lag, this.#gather] = [NOWHERE, NOWHERE];
    else if (dt > 0) {
      const [vx, vy] = [(x - was.x) / dt, (y - was.y) / dt];
      // A stopped foot can settle by one art pixel on each axis. A relocation still needs the faster follow.
      const distance = Math.hypot(x - was.x, y - was.y);
      const speed = walking || distance > Math.SQRT2 ? distance / dt : 0;
      const rate = Math.max(VIEW.catchUp, speed / VIEW.behindMost);
      const k = Math.exp(-rate * dt);
      // Behind a point that moves evenly, the view settles at its speed over the rate; near enough is there.
      const lag = (v: number, had: number): number => {
        const next = v / rate + (had - v / rate) * k;
        return Math.abs(next) < 0.01 ? 0 : next;
      };
      this.#lag = { x: lag(vx, this.#lag.x), y: lag(vy, this.#lag.y) };
      this.#close(walking, dt, clear);
    }
    return this.#middle();
  }

  /**
   * Closes what is left to gather: gently while the figure walks, quicker when the player asked for
   * the view back, quicker still while the figure is off the screen, and not at all while it stands in
   * sight unasked. It ends exactly on the figure once less than half a pixel is left.
   */
  #close(walking: boolean, dt: number, clear: Clear): void {
    const g = this.#gather;
    if (isNothing(g)) return;
    // How far the middle is from the point the view goes with: what is left, less the lag.
    const [dx, dy] = [g.x - this.#lag.x, g.y - this.#lag.y];
    const unseen = Math.abs(dx) > clear.w / 2 - VIEW.inSight || Math.abs(dy) > clear.h / 2 - VIEW.inSight;
    if (!walking && !this.#homing && !unseen) return;
    const k = Math.exp(-(unseen ? VIEW.bringIn : this.#homing ? VIEW.home : VIEW.gather) * dt);
    this.#gather = { x: g.x * k, y: g.y * k };
    if (Math.hypot(this.#gather.x, this.#gather.y) >= 0.5) return;
    this.#gather = NOWHERE;
    this.#homing = false;
  }
}
