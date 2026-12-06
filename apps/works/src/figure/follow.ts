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

import { VIEW } from "./feel.ts";

/**
 * A look ahead (`look`, from the mover) kept within the clear part of the view, `half` of it across
 * and down: at most `VIEW.ahead.most` of that each way, so the mover is never nearer an edge of the
 * clear part than a third of its length that way, whichever way it goes.
 */
export function within(look: Place, half: { readonly w: number; readonly h: number }): Place {
  return { x: capped(look.x, half.w), y: capped(look.y, half.h) };
}

/** A look ahead one way, kept within `VIEW.ahead.most` of `half` that way, either side. */
const capped = (v: number, half: number): number =>
  Math.max(-half * VIEW.ahead.most, Math.min(half * VIEW.ahead.most, v));

/** Keep the last screen pixel through a half-pixel tie. */
const steady = (had: number, exact: number): number =>
  Math.max(Math.ceil(exact - 0.75), Math.min(had, Math.floor(exact + 0.75)));

/** The snapped figure and the eased view must both travel forward as their separation grows. */
class FollowAxis {
  apart = 0;
  phase = 0;
  grid = 0;
  ideal = 0;
  pixel = 0;

  origin(figure: number, origin: number, grid: number, steering: boolean): number {
    const ideal = origin * grid;
    const foot = Math.round(figure * grid);
    let pixel = Math.round((origin + this.phase) * grid);
    if (steering) {
      pixel = foot - steady(this.apart, figure * grid - ideal);
      if (this.grid === grid) {
        if (ideal >= this.ideal) pixel = Math.max(pixel, this.pixel);
        if (ideal <= this.ideal) pixel = Math.min(pixel, this.pixel);
      }
      this.apart = foot - pixel;
      this.phase = (pixel - ideal) / grid;
    }
    this.ideal = ideal;
    this.pixel = pixel;
    this.grid = grid;
    return steering ? pixel / grid : origin + this.phase;
  }
}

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

/** The view going with a figure. */
export class Follow {
  /** Whether the view goes with the figure. Dragging the view, or sending it elsewhere, lets go; `hold` and `home` take hold again. */
  following = true;
  /** The figure the view goes with, where it was last seen. */
  #with: Place | null = null;
  /** The point that goes after the figure as the town's view does; the view is that point and what is `#left`. */
  readonly #after = { x: 0, y: 0 };
  /** What is left between the view and that point: the interface's edges moved, a step of zoom about the figure (`shift`, `rebase`). */
  readonly #left = { x: 0, y: 0 };
  /**
   * What a hold taken away from the figure left between them (`hold`): closed as `#left` is, and never
   * kept within a mover's bounds (`track`), so taking hold never jumps. Nothing beside it says it is
   * there: it is there while it is not nothing.
   */
  readonly #gather = { x: 0, y: 0 };
  readonly #x = new FollowAxis();
  readonly #y = new FollowAxis();
  /** Whether what is left closes while the figure stands too: the player asked for the view back. */
  #homing = false;

  /** Another figure is the one the view goes with (a new yard, a new figure): it takes hold of it afresh, not as a move of the last. */
  forget(): void {
    this.following = true;
    this.#with = null;
    [this.#left.x, this.#left.y] = [0, 0];
    [this.#gather.x, this.#gather.y] = [0, 0];
    this.#homing = false;
    this.#x.grid = this.#y.grid = 0;
  }

  /** The view is dragged, or sent somewhere: it lets go of the figure. */
  letGo(): void {
    this.following = false;
    this.#x.grid = this.#y.grid = 0;
    this.#homing = false;
  }

  /**
   * Takes hold of the figure again from where the view is (its middle at `mid`): nothing moves now,
   * and what lies between the two closes as the figure walks (`track`). A view that has hold keeps it.
   */
  hold(mid: Place): void {
    if (this.following) return;
    this.following = true;
    const c = this.#with;
    if (c === null) return;
    [this.#after.x, this.#after.y] = [c.x, c.y];
    [this.#left.x, this.#left.y] = [0, 0];
    [this.#gather.x, this.#gather.y] = [mid.x - c.x, mid.y - c.y];
  }

  /**
   * The view was moved under the figure it goes with, about the figure (a step of zoom): it goes on
   * with the figure from where it is now, nothing moving at the next frame, as if it had taken hold here.
   * With `keep` (the new model), the point going after the figure goes on as it was, lag and all, and
   * only what is left between it and the view is moved: a figure on its way is not jolted ahead.
   */
  rebase(mid: Place, keep = false): void {
    if (!this.following) return;
    if (keep && this.#with !== null) {
      [this.#left.x, this.#left.y] = [mid.x - this.#after.x, mid.y - this.#after.y];
      this.#x.grid = this.#y.grid = 0;
      return;
    }
    this.following = false;
    this.#x.grid = this.#y.grid = 0;
    this.hold(mid);
  }

  /**
   * The interface's edges moved the middle of the view by so many whole pixels (a line over the dock
   * grew, a card came up): the view stays exactly where it is, left that much aside of the figure, to
   * close as the figure next walks.
   */
  shift(dx: number, dy: number): void {
    if (!this.following) return;
    this.#left.x += dx;
    this.#left.y += dy;
  }

  /** The player asks for the view back: it takes hold, and closes on the figure whether or not the figure walks. */
  home(mid: Place): void {
    this.hold(mid);
    this.#homing = this.#left.x !== 0 || this.#left.y !== 0 || this.#gather.x !== 0 || this.#gather.y !== 0;
  }

  /**
   * Each frame, with where the figure stands and `dt` seconds since the last: where the middle of the
   * view goes, or null while it has let go. The closing is worked out for the whole of the time passed
   * with the figure moving evenly through it, so the view is as far behind at any frame rate; and it
   * closes faster when the figure runs, so as never to be left further behind than a walk leaves it.
   * Only the first frame puts the view on the figure at once; a frame in which no time has passed
   * changes nothing. `walking` says whether the figure is on its way somewhere. With `mover` (a trap
   * driven), the view is kept within the share of the clear part a look ahead may take (`within`) of
   * where the mover is drawn, whatever its lag or a step of zoom left: what is left gives way.
   */
  track(x: number, y: number, dt: number, walking: boolean, clear: Clear, mover?: Place): Place | null {
    const was = this.#with;
    this.#with = { x, y };
    if (!this.following) return null;
    const after = this.#after;
    if (was === null) {
      [after.x, after.y] = [x, y];
      [this.#left.x, this.#left.y] = [0, 0];
    } else if (dt > 0) {
      const [vx, vy] = [(x - was.x) / dt, (y - was.y) / dt];
      // A stopped foot can settle by one art pixel on each axis. A relocation still needs the faster follow.
      const distance = Math.hypot(x - was.x, y - was.y);
      const speed = walking || distance > Math.SQRT2 ? distance / dt : 0;
      const rate = Math.max(VIEW.catchUp, speed / VIEW.behindMost);
      const k = Math.exp(-rate * dt);
      // Behind a point that moves evenly, the view settles at its speed over the rate.
      after.x = x - vx / rate - (was.x - after.x - vx / rate) * k;
      after.y = y - vy / rate - (was.y - after.y - vy / rate) * k;
      // Near enough is there: the closing never quite ends by itself.
      if (Math.abs(x - after.x) < 0.01) after.x = x;
      if (Math.abs(y - after.y) < 0.01) after.y = y;
      this.#close(x, y, walking, dt, clear);
    }
    if (mover !== undefined) {
      const near = within(
        { x: after.x + this.#left.x - mover.x, y: after.y + this.#left.y - mover.y },
        {
          w: clear.w / 2,
          h: clear.h / 2,
        },
      );
      [this.#left.x, this.#left.y] = [mover.x + near.x - after.x, mover.y + near.y - after.y];
    }
    return { x: after.x + this.#left.x + this.#gather.x, y: after.y + this.#left.y + this.#gather.y };
  }

  /** Snap the figure first, then put the origin a whole number of screen pixels from that pixel. */
  origin(x: number, y: number, mid: Place, centre: Place, z: number, steering: boolean): Place {
    return {
      x: this.#x.origin(x, mid.x - centre.x, z, steering),
      y: this.#y.origin(y, mid.y - centre.y, z, steering),
    };
  }

  /**
   * Closes what is left between a view that took hold away from its figure and the figure: gently
   * while the figure walks, quicker when the player asked for the view back, quicker still while the
   * figure is off the screen, and not at all while it stands in sight unasked. It ends exactly on the
   * figure once less than half a pixel is left.
   */
  #close(x: number, y: number, walking: boolean, dt: number, clear: Clear): void {
    const [left, gather] = [this.#left, this.#gather];
    if (left.x === 0 && left.y === 0 && gather.x === 0 && gather.y === 0) return;
    const [dx, dy] = [this.#after.x + left.x + gather.x - x, this.#after.y + left.y + gather.y - y];
    const unseen = Math.abs(dx) > clear.w / 2 - VIEW.inSight || Math.abs(dy) > clear.h / 2 - VIEW.inSight;
    if (!walking && !this.#homing && !unseen) return;
    const k = Math.exp(-(unseen ? VIEW.bringIn : this.#homing ? VIEW.home : VIEW.gather) * dt);
    for (const o of [left, gather]) [o.x, o.y] = [o.x * k, o.y * k];
    // It ends exactly on the figure once less than half a pixel is left of the two together.
    if (Math.hypot(left.x + gather.x, left.y + gather.y) >= 0.5) return;
    [left.x, left.y, gather.x, gather.y] = [0, 0, 0, 0];
    this.#homing = false;
  }
}
