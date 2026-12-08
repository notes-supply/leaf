/**
 * The zoom the view is driven at, as the trap goes (`camera.ts`, and the review page's
 * `country-step.ts`): the step for the trap's ground (`drivingStep`, `zoom.ts`: open ground, a lane or a
 * road), a change of ground held a breath first (`DRIVE.breath`), so it never flaps at a lane's mouth;
 * the steps between spread over about a second; a player's own zoom while driving kept as an offset
 * from it, never fought; and, once you are down, the step you stood at before you got up.
 *
 * It only says which step the view should be at next, one step at a time; the camera zooms there (about
 * you, so nothing moves), and tells it the step it stands at after.
 */
import { DRIVE } from "./feel.ts";
import type { Ground } from "./reins.ts";

/** Seconds a change of zoom is spread over, all its steps, and the least and most between two steps. */
const SPREAD = { over: 1, least: 0.06, most: 0.25 } as const;

/** The steps the view may stand at, and the step each ground is driven at. */
export interface Steps {
  readonly least: number;
  readonly most: number;
  readonly of: (ground: Ground) => number;
}

export class DriveZoom {
  /** The step you stood at before you got up; null on foot. */
  #from: number | null = null;
  /** The player's own steps over or under the ground's while driving. */
  #offset = 0;
  /** The ground the view is driven at, and a ground the trap has come onto waiting its breath. */
  #ground: Ground | null = null;
  #coming: { ground: Ground; since: number } | null = null;
  /** The step this last stood the view at, to tell a player's own zoom from its own. */
  #stood: number | null = null;
  #wait = 0;
  #now = 0;
  /** The step the view is going to, as last worked out; null when it stands where it should. */
  #goal: number | null = null;

  /** The step the view is going to: a move that can go there at once (out to a far step) need not take each step between. */
  get goal(): number | null {
    return this.#goal;
  }

  /** Whether the view is being driven at, or brought back from, a ground's step. */
  get on(): boolean {
    return this.#from !== null;
  }

  /**
   * A frame of `dt` seconds, the trap on `ground` (null on foot), the view at step `at`: the step the view
   * goes to now, one from `at` at most, or `at` where it stays.
   */
  next(dt: number, ground: Ground | null, at: number, steps: Steps): number {
    this.#now += dt;
    this.#wait -= dt;
    // A step taken since that was not this one's is the player's: kept, as an offset, while driving.
    if (this.#stood !== null && at !== this.#stood && ground !== null && this.#from !== null)
      this.#offset += at - this.#stood;
    if (ground !== null) this.#drive(ground, at);
    const want = this.#want(ground, steps);
    this.#goal = want === at ? null : want;
    if (want === null || want === at) {
      if (ground === null) this.#from = null;
      this.#stood = this.#from === null ? null : at;
      return at;
    }
    if (this.#wait > 0) return at;
    this.#wait = Math.min(SPREAD.most, Math.max(SPREAD.least, SPREAD.over / Math.abs(want - at)));
    const to = at + Math.sign(want - at);
    this.#stood = to;
    return to;
  }

  /**
   * The step `next` gave is not taken this frame (the view waits for the near floor before it comes
   * back in): the view stands where it was, by this one, and the step is asked for again next frame.
   */
  notYet(at: number): void {
    if (this.#from !== null) this.#stood = at;
    this.#wait = 0;
  }

  /** The step the view stands at after it zoomed as asked (a zoom may land past the step asked for). */
  stood(at: number): void {
    if (this.#from !== null) this.#stood = at;
  }

  /** The player's own steps over or under the ground's let go: the view goes to its ground's step (a drive set off, or its last stretch begun). */
  forget(): void {
    this.#offset = 0;
  }

  /** The ground the view is driven at, once the trap's has held a breath; on getting up, at once. */
  #drive(ground: Ground, at: number): void {
    if (this.#from === null) {
      [this.#from, this.#offset, this.#ground, this.#coming] = [at, 0, ground, null];
      return;
    }
    if (ground === this.#ground) this.#coming = null;
    else if (this.#coming?.ground !== ground) this.#coming = { ground, since: this.#now };
    else if (this.#now - this.#coming.since >= DRIVE.breath) [this.#ground, this.#coming] = [ground, null];
  }

  /** The step the view should be at: its ground's and the player's offset while driving, kept to the steps there are; the step stood at before getting up once down. */
  #want(ground: Ground | null, steps: Steps): number | null {
    if (ground === null || this.#ground === null) return this.#from;
    return Math.max(steps.least, Math.min(steps.most, steps.of(this.#ground) + this.#offset));
  }
}
