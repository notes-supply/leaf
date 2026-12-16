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

/** A place made of none. */
const NOWHERE: Place = { x: 0, y: 0 };
const isNothing = (p: Place): boolean => p.x === 0 && p.y === 0;

/**
 * The view going with a figure. Its middle is one quantity made of parts, each kept once and nothing
 * else kept: `at`, where the mover is drawn; `lead`, how far its look ahead goes from there; `lag`, how
 * far the view trails that point, as the town's view trails a walker; and `gather`, what is left to
 * close between the view and that, from a hold taken elsewhere, a step of zoom about the figure, or
 * the interface's edges moving. The middle is `at + lead - lag + gather`, worked out when asked, never
 * kept. `track` moves `at`, `lead` and `lag` and closes `gather`; `hold`, `rebase`, `shift` and `home`
 * each set `gather` alone, so none of them can count another's part twice.
 */
export class Follow {
  /** Whether the view goes with the figure. Dragging the view, or sending it elsewhere, lets go; `hold` and `home` take hold again. */
  following = true;
  /** Where the mover is drawn, and how far its look ahead goes from there (`track`); null before the first frame. */
  #at: Place | null = null;
  #lead: Place = NOWHERE;
  /** How far the view's point trails the mover's look ahead: what the walk leaves it behind. */
  #lag: Place = NOWHERE;
  /** What is left to close between the view and where it goes with the figure. */
  #gather: Place = NOWHERE;
  readonly #x = new FollowAxis();
  readonly #y = new FollowAxis();
  /** Whether what is left closes while the figure stands too: the player asked for the view back. */
  #homing = false;

  /** Where the view goes with the mover, but for what is left to gather: its look ahead less its lag. */
  #goes(): Place | null {
    const at = this.#at;
    return at === null ? null : { x: at.x + this.#lead.x - this.#lag.x, y: at.y + this.#lead.y - this.#lag.y };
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
    [this.#lead, this.#lag, this.#gather] = [NOWHERE, NOWHERE, NOWHERE];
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

  /**
   * The view was moved under the figure it goes with, about the figure (a step of zoom): it goes on
   * with the figure from its middle now (`mid`), nothing moving at the next frame. With `keep` (the new
   * model) only what is left to gather is set, so a figure on its way keeps its lag and is not jolted,
   * and a middle the view already has changes nothing. Without it (today's walk), it takes hold afresh.
   */
  rebase(mid: Place, keep = false): void {
    if (!this.following) return;
    this.#x.grid = this.#y.grid = 0;
    if (keep) {
      this.#gatherTo(mid);
      return;
    }
    this.following = false;
    this.hold(mid);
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

  /** The page's places moved by (`dx`, `dy`) (`origin.ts`): the view and the figure where they were in the country, each part as it was. */
  moved(dx: number, dy: number): void {
    const at = this.#at;
    if (at !== null) this.#at = { x: at.x + dx, y: at.y + dy };
    this.#x.grid = this.#y.grid = 0;
  }

  /** The player asks for the view back: it takes hold, and closes on the figure whether or not the figure walks. */
  home(mid: Place): void {
    this.hold(mid);
    this.#homing = this.gathering;
  }

  /**
   * Each frame, with where the figure stands (`x`, `y`: the point the view goes with, the mover and its
   * look ahead) and `dt` seconds since the last: where the middle of the view goes, or null while it has
   * let go. The lag is worked out for the whole of the time passed with the figure moving evenly through
   * it, so the view is as far behind at any frame rate; and it closes faster when the figure runs, so as
   * never to be left further behind than a walk leaves it. Only the first frame puts the view on the
   * figure at once; a frame in which no time has passed changes nothing. `walking` says whether the
   * figure is on its way somewhere. With `mover` (a trap driven, where it is drawn), and nothing left to
   * gather, the view is kept within the share of the clear part a look ahead may take (`within`) of the
   * mover: its lag gives way.
   */
  track(x: number, y: number, dt: number, walking: boolean, clear: Clear, mover?: Place): Place | null {
    const was = this.#at === null ? null : { x: this.#at.x + this.#lead.x, y: this.#at.y + this.#lead.y };
    const at = mover ?? { x, y };
    [this.#at, this.#lead] = [at, { x: x - at.x, y: y - at.y }];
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
    if (mover !== undefined && !this.gathering) {
      const goes = this.#goes() ?? at;
      const near = within({ x: goes.x - at.x, y: goes.y - at.y }, { w: clear.w / 2, h: clear.h / 2 });
      this.#lag = { x: x - at.x - near.x, y: y - at.y - near.y };
    }
    return this.#middle();
  }

  /** Snap the figure first, then put the origin a whole number of screen pixels from that pixel. */
  origin(x: number, y: number, mid: Place, centre: Place, z: number, steering: boolean): Place {
    return {
      x: this.#x.origin(x, mid.x - centre.x, z, steering),
      y: this.#y.origin(y, mid.y - centre.y, z, steering),
    };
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
