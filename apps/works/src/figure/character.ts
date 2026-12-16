import { GAIT } from "@sequoia-leaf/country/figure/feel.ts";
import { FACING, Figure, type Footing } from "@sequoia-leaf/country/figure/figure.ts";
/**
 * A figure as it moves (`Figure`), and the player's own (`Character`). Walking is the town's walking:
 * its pace, the length of its step, a start and a stop that take no time, a hop when it is put aside.
 * To that it adds a run for a figure that keeps going, and a figure at rest that breathes and blinks.
 * The numbers are in `feel.ts`. Carried over from Outworks (`apps/page/src/walker.ts`).
 *
 * The player's character is moved on the page at once, by the keys held or along a way found round
 * whatever is solid (`way.ts`, by the yard's own rule: `footing.ts` in the factory). Where it is, is
 * told a straight stretch at a time (`tell`), and it never takes a step the rule would not let stand
 * from where it was last told: before it moves, the stretch from there to where it would be is
 * checked (`blocked`); where a turn has made that stretch cross something, the turn is told first.
 * Nobody hears it yet; when visitors walk, Leaf will check those stretches by the same rule.
 */
import { blocked, freed, kept, type Place, RUN, type Solid, SUB, TILE_PX, unsound, WALK } from "@sequoia-leaf/factory";

import { findWay, WAY_MOST } from "./way.ts";

export { Figure, type Footing } from "@sequoia-leaf/country/figure/figure.ts";

/** Frames of getting nowhere after which a way is looked for again, and after which it is given up. */
const LOST_AGAIN = 2;
const LOST_MOST = 12;
/**
 * The least a character moves in one go, in pixels: two of the parts a place is kept to. A frame too
 * short to walk that far is saved up for the next, so that on a screen that draws a thousand frames a
 * second the keeping of places to sixteenths does not round its walking away.
 */
const LEAST_STEP = 2 / SUB;
/** How often where it is, is told while it goes, in seconds; a turn is told at once. */
const TELL_EVERY = 0.05;

/** The way a character is walking, found round whatever is solid: the points still to walk to, and where it was sent. */
interface Going {
  readonly points: Place[];
  readonly to: Place;
  /** Whether the points lead all the way; if not, the way is looked for again from their end. */
  readonly whole: boolean;
  /** Whether it is far enough to run. */
  readonly runs: boolean;
  /** The stops after `to`, each walked to in turn once it is reached (`goAlong`): none for a place alone. */
  readonly beyond: readonly Place[];
}

const length = (from: Place, points: readonly Place[]): number => {
  let far = 0;
  let at = from;
  for (const p of points) {
    far += Math.hypot(p.x - at.x, p.y - at.y);
    at = p;
  }
  return far;
};

/** Leave half an art pixel for the last step so settling to the nearest grid point never steps back. */
function footAt(shown: number, at: number, moving: boolean): number {
  return moving ? Math.max(at - 0.5, Math.min(at + 0.5, shown)) : Math.round(at);
}

/** The player's character. */
export class Character extends Figure {
  /** How fast it is going now, in pixels a second. */
  speed = 0;
  #steer = { dx: 0, dy: 0 };
  /** Seconds it has kept going by the keys. */
  #held = 0;
  #going: Going | null = null;
  /** The way it last went, a pixel long: a figure pulling up out of a run goes on that way. */
  #heading = { dx: 0, dy: 0 };
  /** Where it was last told it was, and the seconds since. */
  #told: Place;
  #since = 0;
  /** Whether it is up against something, so that a bump is told once. */
  #stopped = false;
  /** Frames in a row that walking its way has got it nowhere. */
  #lost = 0;
  /** Seconds of frames too short to move in, saved up. */
  #owed = 0;
  /** The most squares a search for its way looks at: as many as the land has, once a way is asked for on one. */
  #most = WAY_MOST;
  /**
   * What was solid when something was built where it stands and no clear ground was found to put it
   * on: it stays where it is, and no clear ground is looked for again until what is solid changes.
   */
  #shut: { readonly solid: Solid; readonly version: number } | null = null;
  /**
   * The part of its going that was too small for the sixteenths places are kept to, carried to its
   * next step: without it every step would be rounded the same way, and the pace would be a little
   * slow or a little fast by how long a frame happens to be.
   */
  #restX = 0;
  #restY = 0;
  drawX: number;
  drawY: number;
  readonly #tell: (x: number, y: number) => void;
  readonly #feet: Footing;

  /** `tell` hears where it is, a stretch at a time; `feet` hears what the feet do. */
  constructor(x: number, y: number, tell: (x: number, y: number) => void, feet: Footing) {
    super(kept(x), kept(y));
    this.drawX = Math.round(this.x);
    this.drawY = Math.round(this.y);
    this.#told = { x: this.x, y: this.y };
    this.#tell = tell;
    this.#feet = feet;
  }

  /** The keys held say which way to go (0, 0 for none). Steering lets go of any place being walked to. */
  steer(dx: number, dy: number): void {
    this.#steer = { dx, dy };
    if (dx !== 0 || dy !== 0) this.#going = null;
  }

  /** Whether the keys are steering it. */
  get steered(): boolean {
    return this.#steer.dx !== 0 || this.#steer.dy !== 0;
  }

  /**
   * Sets off for a place, round whatever is solid, looking at no more than `most` squares for its way
   * (on a land, every square of it); as near as it can get where there is no way. Gives back whether
   * there is anywhere to go.
   */
  goTo(solid: Solid, x: number, y: number, most = this.#most): boolean {
    this.#most = most;
    const way = findWay(solid, this, { x, y }, most);
    const runs = length(this, way.points) > GAIT.runFar;
    this.#lost = 0;
    this.#going =
      way.points.length === 0 ? null : { points: way.points, to: { x, y }, whole: way.whole, runs, beyond: [] };
    return this.#going !== null;
  }

  /**
   * Sets off along stops, each walked to in turn round whatever is solid, the way to each looked for
   * as it is reached (no more than `most` squares a search): the way by lanes and roads. A stop there
   * is no way to is passed over. It runs all but the end of a long way. Gives back whether there is
   * anywhere to go.
   */
  goAlong(solid: Solid, stops: readonly Place[], most: number): boolean {
    this.#most = most;
    this.#lost = 0;
    this.#going = this.#onward(solid, stops, length(this, stops) > GAIT.runFar);
    return this.#going !== null;
  }

  /** The way to the first of the stops there is a way to, the rest after it; null where there is a way to none. */
  #onward(solid: Solid, stops: readonly Place[], runs: boolean): Going | null {
    for (let k = 0; k < stops.length; k++) {
      const to = stops[k];
      if (to === undefined) continue;
      const way = findWay(solid, this, to, this.#most);
      if (way.points.length > 0) return { points: way.points, to, whole: way.whole, runs, beyond: stops.slice(k + 1) };
    }
    return null;
  }

  /** It stops where it is going, by the keys or along a way: the yard is put away behind a menu. A run is pulled up as ever. */
  halt(): void {
    this.#steer = { dx: 0, dy: 0 };
    this.#going = null;
  }

  /** Whether the way it walks leads all the way to where it was sent (not as near as a search came). */
  get whole(): boolean {
    return this.#going?.whole ?? false;
  }

  /** Whether it is walking to a place, and the place its way ends at (the last of its stops). */
  get going(): boolean {
    return this.#going !== null;
  }
  get bound(): Place | null {
    const going = this.#going;
    return going === null ? null : (going.beyond.at(-1) ?? going.points.at(-1) ?? null);
  }

  /** It is put somewhere: it stands there. */
  put(x: number, y: number): void {
    this.x = kept(x);
    this.y = kept(y);
    this.drawX = Math.round(this.x);
    this.drawY = Math.round(this.y);
    this.#told = { x: this.x, y: this.y };
    this.#going = null;
    this.speed = 0;
    this.#restX = 0;
    this.#restY = 0;
  }

  /** Tells where it is, if that is not where it was last told. */
  #say(): void {
    this.#since = 0;
    if (this.x === this.#told.x && this.y === this.#told.y) return;
    this.#told = { x: this.x, y: this.y };
    this.#tell(this.x, this.y);
  }

  /**
   * Goes straight to a place if the rule would let it: the stretch from where it was last told must
   * be clear. Where only a turn stands in the way of that, the turn is told first.
   */
  #to(solid: Solid, x: number, y: number): boolean {
    const [wx, wy] = [x + this.#restX, y + this.#restY];
    const [tx, ty] = [kept(wx), kept(wy)];
    if (blocked(solid, this.#told.x, this.#told.y, tx, ty) !== null) {
      if (blocked(solid, this.x, this.y, tx, ty) !== null) return false;
      this.#say();
    }
    this.x = tx;
    this.y = ty;
    this.#restX = wx - tx;
    this.#restY = wy - ty;
    return true;
  }

  /** How fast it goes this frame, toward the pace wanted: a walk starts at once, a run is come up to and pulled up from. */
  #pace(want: number, dt: number): number {
    if (this.speed < WALK) this.speed = WALK;
    const was = this.speed;
    const rate = (RUN - WALK) / (want > was ? GAIT.runUp : GAIT.pullUp);
    const ramp = Math.min(dt, Math.abs(want - was) / rate);
    this.speed = was + Math.sign(want - was) * rate * ramp;
    return (was + this.speed) * 0.5 * ramp + want * (dt - ramp);
  }

  /** A frame of going where the keys say, sliding along whatever is solid. Gives back how far it went. */
  #byKeys(solid: Solid, dx: number, dy: number, dt: number): number {
    const walking = Math.max(0, Math.min(dt, GAIT.runAfter - this.#held));
    this.#held += dt;
    const far = this.#pace(WALK, walking) + this.#pace(RUN, dt - walking);
    const reach = Math.hypot(dx, dy);
    const [sx, sy] = [(dx / reach) * far, (dy / reach) * far];
    const [x, y] = [this.x, this.y];
    // As the town has it: on a diagonal a figure faces across.
    this.way = Math.abs(dx) >= Math.abs(dy) ? (dx < 0 ? FACING.left : FACING.right) : dy < 0 ? FACING.up : FACING.down;
    if (!this.#to(solid, x + sx, y + sy)) {
      const across = sx !== 0 && this.#to(solid, x + sx, y);
      const down = sy !== 0 && this.#to(solid, this.x, y + sy);
      // Right up against it: as near as half a step, or a quarter.
      if (!across && !down && !this.#to(solid, x + sx / 2, y + sy / 2)) this.#to(solid, x + sx / 4, y + sy / 4);
    }
    return Math.hypot(this.x - x, this.y - y);
  }

  /** The way is looked for again from here: it led only part of the way, or something has come to stand on it. */
  #again(solid: Solid): void {
    const going = this.#going;
    if (going === null) return;
    const [x, y] = [this.x, this.y];
    const next = findWay(solid, this, going.to, this.#most);
    const end = next.points.at(-1);
    // A way that gets no nearer is the end of it: of this stop, where the way goes on to others.
    const nearer = end !== undefined && Math.hypot(end.x - x, end.y - y) > 4;
    this.#going = nearer
      ? { ...going, points: next.points, whole: next.whole }
      : this.#onward(solid, going.beyond, going.runs);
  }

  /**
   * A frame of walking the way found. Gives back how far it went. Where it cannot go straight on to
   * the next point (it is a hair off its line at a corner, or something has come to stand there), it
   * steps aside along whichever of across and down is clear; where that gets it nowhere the way is
   * looked for again, and after a few frames of nowhere it gives the way up, never stands going.
   */
  #byWay(solid: Solid, going: Going, dt: number): number {
    const left = length(this, going.points) + length(going.to, going.beyond);
    let far = this.#pace(going.runs && left > GAIT.arriveWalking ? RUN : WALK, dt);
    const [x, y] = [this.x, this.y];
    while (far > 0) {
      const p = going.points[0];
      if (p === undefined) break;
      const d = Math.hypot(p.x - this.x, p.y - this.y);
      this.turn(p.x - this.x, p.y - this.y);
      const all = d <= Math.max(far, GAIT.there);
      const k = all ? 1 : far / d;
      const [sx, sy] = [(p.x - this.x) * k, (p.y - this.y) * k];
      if (!this.#to(solid, this.x + sx, this.y + sy)) {
        this.#sidle(solid, sx, sy);
        break;
      }
      far -= d;
      if (all) going.points.shift();
    }
    const gone = Math.hypot(this.x - x, this.y - y);
    this.#lost = gone > 0.001 ? 0 : this.#lost + 1;
    if (this.#lost >= LOST_MOST) this.#going = null;
    else if (this.#lost === LOST_AGAIN) this.#again(solid);
    else if (going.points.length === 0) this.#arrived(solid, going);
    return gone;
  }

  /** A step aside toward where it was going, along whichever of across and down is clear. */
  #sidle(solid: Solid, sx: number, sy: number): void {
    const across = Math.abs(sx) > 0.01 && this.#to(solid, this.x + sx, this.y);
    if (!across && Math.abs(sy) > 0.01) this.#to(solid, this.x, this.y + sy);
  }

  /** The last point of a way is reached: it is there, and goes on to the next stop if any; where the way led only part of the way, it looks again from here. */
  #arrived(solid: Solid, going: Going): void {
    if (going.whole) this.#going = this.#onward(solid, going.beyond, going.runs);
    else this.#again(solid);
  }

  /** A frame with nowhere to go: a walk stops at once; a run is pulled up in a step or two, on the way it was going. */
  #pullUp(solid: Solid, dt: number): number {
    this.#held = 0;
    if (this.speed <= WALK) {
      this.speed = 0;
      this.#restX = 0;
      this.#restY = 0;
      return 0;
    }
    if (this.speed >= RUN) this.#feet.pullUp();
    const far = this.#pace(WALK, Math.min(dt, ((this.speed - WALK) * GAIT.pullUp) / (RUN - WALK)));
    const [x, y] = [this.x, this.y];
    if (!this.#to(solid, x + this.#heading.dx * far, y + this.#heading.dy * far)) this.speed = 0;
    return Math.hypot(this.x - x, this.y - y);
  }

  /** A frame of going wherever it is going, by the keys, along its way, or pulling up. Gives back how far it went. */
  #go(solid: Solid, dt: number): number {
    const [x, y] = [this.x, this.y];
    const { dx, dy } = this.#steer;
    const going = this.#going;
    const keyed = dx !== 0 || dy !== 0;
    let gone = 0;
    if (keyed) gone = this.#byKeys(solid, dx, dy, dt);
    else if (going !== null) gone = this.#byWay(solid, going, dt);
    else gone = this.#pullUp(solid, dt);
    if (gone > 0.001) this.#heading = { dx: (this.x - x) / gone, dy: (this.y - y) / gone };
    // Up against something: the run is lost, and a figure that ran into it says so once.
    if (keyed && gone <= 0.001) {
      if (!this.#stopped && this.speed > WALK + 8) this.#feet.bump();
      this.#stopped = true;
      this.#held = 0;
      this.speed = 0;
    } else this.#stopped = false;
    return gone;
  }

  /** A frame's moving, `dt` seconds of it, on ground where `solid` says what is solid. */
  step(dt: number, solid: Solid): void {
    this.passing(dt);
    if (dt <= 0) return;
    this.#owed += dt;
    if (this.#owed * WALK < LEAST_STEP) return;
    this.#moved(this.#owed, solid);
    this.#owed = 0;
  }

  /** So many seconds' moving, never fewer than move it `LEAST_STEP`. */
  #moved(dt: number, solid: Solid): void {
    // Something was built where it stands: it is put on the clear ground nearest, or with none, stays.
    if (unsound(solid, this.x, this.y) !== null && !this.#stillShut(solid)) {
      const out = freed(solid, this.x, this.y);
      if (out.x !== this.x || out.y !== this.y) this.aside(out.x, out.y);
      else this.#shut = { solid, version: solid.version() };
    }
    const gone = this.#go(solid, dt);
    const was = this.moving;
    if (this.legs(gone, this.speed > (WALK + RUN) / 2, dt)) this.#feet.step(this.running);
    this.drawX = footAt(this.drawX, this.x + this.#restX, this.moving);
    this.drawY = footAt(this.drawY, this.y + this.#restY, this.moving);
    this.#since += dt;
    // Where it is, is told every so often while it goes, and at once when it stops.
    if (this.moving ? this.#since >= TELL_EVERY : was) this.#say();
  }

  /** Whether it was shut in where it stands with what is solid as it is now: no clear ground is looked for again. */
  #stillShut(solid: Solid): boolean {
    const shut = this.#shut;
    return shut !== null && shut.solid === solid && shut.version === solid.version();
  }

  /** Puts the character aside to a clear place, with a hop, and tells where. */
  aside(x: number, y: number): void {
    this.#shut = null;
    this.put(x, y);
    this.hop();
    this.#tell(this.x, this.y);
    this.#feet.aside();
  }

  /** The tile it stands on. */
  get tile(): { readonly x: number; readonly y: number } {
    return { x: Math.floor(this.x / TILE_PX), y: Math.floor(this.y / TILE_PX) };
  }
}
