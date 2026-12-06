/**
 * The pony trap as it is driven: where it is, the way it heads, how fast it goes. It is steered
 * freely by its driver, by the keys or along a way found for a tap, never on rails, over the same
 * ground and by the same rule as a figure walks (`footing.ts`): it never takes a stretch that rule
 * would not let stand from where it was last told, so it never passes into what is solid.
 *
 * Its pace is the land's vehicles rule for the town's trap (`VEHICLE_KINDS` in `packages/land`):
 * it gathers speed toward its pace on the ground under it (a road or a lane, 832 pixels a second;
 * anywhere else 256), coasts down to that off the road, and draws up by its brake when its driver
 * wants less (`paceAfter`). A pony and not a car: it turns along an arc, tighter the slower it goes
 * (a pony leans only so far: `TURN.grip`), and slows into a sharp turn, so a corner is taken at a
 * trot and the way it came is turned round by a loop, never on the spot. With nothing asked of it,
 * it draws up by its brake and stands.
 */
import { blocked, kept, type Place, type Solid, SQUARE } from "@sequoia-leaf/factory";
import type { Dir } from "@sequoia-leaf/kit/skin.ts";
import { headOf, HEADS, paceAfter, ROLL_FROM, TOWN_KIND, type VehicleKind, vehicleKind } from "@sequoia-leaf/land";

import { ROLL, TURNS_A_SECOND } from "../art/trap.ts";
import { findWay } from "./way.ts";

/** The town's trap, as the land's table has it. */
export const TRAP_KIND: VehicleKind = vehicleKind(TOWN_KIND) ?? {
  id: "trap",
  name: "pony trap",
  price: 0,
  seats: 2,
  road: 832,
  off: 256,
  gain: 1024,
  brake: 1760,
  coast: 544,
  look: "trap",
  sound: "hooves",
};

/** How a pony turns. */
export const TURN = {
  /** The fastest it turns, at a walk, in radians a second: a right angle in about a fifth of a second. */
  most: 7,
  /** How hard it leans into a turn, in pixels a second each second: at full pace on a road it turns at 3.1 radians a second, an arc of 17 tiles across. */
  grip: 2600,
  /** How far off the way asked for it may head and keep its pace, in radians; further, it slows to the share of its pace the turn leaves it. */
  keeps: 0.45,
  /** The least share of its pace it slows to for a turn, so it never stops to turn. */
  least: 0.3,
} as const;

/** How often where it is, is told while it goes, in seconds; and how many frames of getting nowhere before a way is looked for again, and given up. */
const TELL_EVERY = 0.05;
const LOST_AGAIN = 2;
const LOST_MOST = 12;
/** A speed under this, in pixels a second, is standing. */
const STANDS = 2;

/** What is asked of a trap in a frame: the way to head, how far the point it heads for is, and how far is left to go. */
interface Asked {
  readonly angle: number;
  readonly near: number;
  readonly left: number;
}

/** The way a trap is driven by itself: the points of the stretch it is on, where that leads, and the stops after it. */
interface Route {
  readonly points: Place[];
  readonly to: Place;
  readonly whole: boolean;
  readonly beyond: readonly Place[];
}

/** By heading (eight, clockwise from east); nothing for one between two. */
const STRAIGHT: Readonly<Record<number, Dir>> = { 0: 2, 2: 0, 4: 1, 6: 3 };

/** The way a trap is drawn for a heading: its own for the four straight ones; between two, whichever it was drawn as, else from its side, so a wandering road does not turn it back and forth (Outworks' `faceFor`). */
export function faceFor(head: number, was: Dir): Dir {
  const straight = STRAIGHT[head];
  if (straight !== undefined) return straight;
  const [a = was, b = was] = [STRAIGHT[(head + 1) % HEADS], STRAIGHT[(head + HEADS - 1) % HEADS]];
  if (was === a || was === b) return was;
  return a === 1 || a === 2 ? a : b;
}

/** An angle brought to between minus a half turn and a half turn. */
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

const lengthOf = (from: Place, points: readonly Place[]): number => {
  let [far, at] = [0, from];
  for (const p of points) [far, at] = [far + Math.hypot(p.x - at.x, p.y - at.y), p];
  return far;
};

/** A trap being driven. Places are its spot, the ground under its middle, in the page's pixels. */
export class Trap {
  x: number;
  y: number;
  /** The way it heads, in radians from east, and how fast it goes, in pixels a second. */
  head: number;
  speed = 0;
  /** The way it is drawn (the kit's figure's ways), and how far through the moments of its going it is. */
  face: Dir;
  turned = 0;
  #steer = { dx: 0, dy: 0 };
  #route: Route | null = null;
  #most = 0;
  #lost = 0;
  /** The way is looked for again at the start of the next frame: never in the frame that found it wanting. */
  #retry = false;
  /** Whether it is up against something, so that a bump is told once. */
  #stopped = false;
  #told: Place;
  #since = 0;
  #restX = 0;
  #restY = 0;
  readonly #tell: (x: number, y: number) => void;
  readonly #bump: () => void;

  /** `tell` hears where it is, a straight stretch at a time; `bump` that it ran into something. */
  constructor(x: number, y: number, head: number, tell: (x: number, y: number) => void, bump: () => void = () => {}) {
    this.x = kept(x);
    this.y = kept(y);
    this.head = head;
    this.face = faceFor(headOf(Math.cos(head), Math.sin(head), 0), 2);
    this.#told = { x: this.x, y: this.y };
    this.#tell = tell;
    this.#bump = bump;
  }

  /** `TURNS`: 0 at rest, else one of the two of its going. */
  get moment(): number {
    return this.speed > 8 ? 1 + (Math.floor(this.turned) % 2) : 0;
  }

  /** Whether the way it is driven by itself leads all the way (not as near as a search came). */
  get whole(): boolean {
    return this.#route?.whole ?? false;
  }

  /** Whether it is being driven somewhere by itself, and the place that ends at. */
  get bound(): Place | null {
    const r = this.#route;
    return r === null ? null : (r.beyond.at(-1) ?? r.to);
  }

  /** The keys held say which way to go (0, 0 for none). Steering lets go of any way being driven. */
  steer(dx: number, dy: number): void {
    this.#steer = { dx, dy };
    if (dx !== 0 || dy !== 0) this.#route = null;
  }

  /** Whether the keys are steering it. */
  get steered(): boolean {
    return this.#steer.dx !== 0 || this.#steer.dy !== 0;
  }

  /** It draws up where it is: nothing is asked of it. */
  halt(): void {
    this.#steer = { dx: 0, dy: 0 };
    this.#route = null;
  }

  /**
   * Drives along stops, each in turn, by a way found round whatever is solid as each is reached (no
   * more than `most` squares a search), drawing up at the last. Gives back whether there is anywhere to go.
   */
  driveAlong(solid: Solid, stops: readonly Place[], most: number): boolean {
    this.#most = most;
    this.#lost = 0;
    this.#route = this.#onward(solid, stops);
    return this.#route !== null;
  }

  #onward(solid: Solid, stops: readonly Place[]): Route | null {
    for (let k = 0; k < stops.length; k++) {
      const to = stops[k];
      if (to === undefined) continue;
      const way = findWay(solid, this, to, this.#most);
      if (way.points.length > 0) return { points: way.points, to, whole: way.whole, beyond: stops.slice(k + 1) };
    }
    return null;
  }

  /** It is put somewhere, standing, heading as it was. */
  put(x: number, y: number): void {
    this.x = kept(x);
    this.y = kept(y);
    this.#told = { x: this.x, y: this.y };
    this.speed = 0;
    this.#route = null;
    [this.#restX, this.#restY] = [0, 0];
  }

  /** Tells where it is, if that is not where it was last told. */
  #say(): void {
    this.#since = 0;
    if (this.x === this.#told.x && this.y === this.#told.y) return;
    this.#told = { x: this.x, y: this.y };
    this.#tell(this.x, this.y);
  }

  /** Goes straight to a place if the walking rule would let it, from where it was last told (`Character`'s rule). */
  #to(solid: Solid, x: number, y: number): boolean {
    const [wx, wy] = [x + this.#restX, y + this.#restY];
    const [tx, ty] = [kept(wx), kept(wy)];
    if (blocked(solid, this.#told.x, this.#told.y, tx, ty) !== null) {
      if (blocked(solid, this.x, this.y, tx, ty) !== null) return false;
      this.#say();
    }
    [this.x, this.y] = [tx, ty];
    [this.#restX, this.#restY] = [wx - tx, wy - ty];
    return true;
  }

  /** The way asked of it this frame: an angle, how far it is to the point it heads for, and how far is left to go (none for the keys); null for nothing asked. */
  #asked(solid: Solid): Asked | null {
    const { dx, dy } = this.#steer;
    if (dx !== 0 || dy !== 0)
      return { angle: Math.atan2(dy, dx), near: Number.POSITIVE_INFINITY, left: Number.POSITIVE_INFINITY };
    const r = this.#route;
    if (r === null) return null;
    // Points within a stride are passed, as a pony rounds a corner: all but a stretch's last where no
    // stop follows it, or where the stretch led only part of the way: there it draws up.
    const reach = Math.max(10, this.speed * 0.12);
    const last = r.beyond.length === 0 || !r.whole ? 1 : 0;
    const far = (q: Place | undefined): number => (q === undefined ? 0 : Math.hypot(q.x - this.x, q.y - this.y));
    while (r.points.length > last && far(r.points[0]) < reach) r.points.shift();
    const p = r.points[0];
    if (p === undefined || (r.points.length === 1 && last === 1 && far(p) < 3)) {
      // As near as the search came: the way is looked for again next frame. Else on to the next stop, if any.
      if (!r.whole) {
        this.#retry = true;
        return null;
      }
      this.#route = this.#onward(solid, r.beyond);
      return this.#route === null ? null : this.#asked(solid);
    }
    const left = lengthOf(this, r.points) + lengthOf(r.to, r.beyond);
    return { angle: Math.atan2(p.y - this.y, p.x - this.x), near: far(p), left };
  }

  /**
   * The way is looked for again from here: it led only part of the way, or it got nowhere. It is
   * taken only if it ends a square nearer where it goes than here; else that stop is given up for the
   * next, or, with none, the trap draws up where it is.
   */
  #again(solid: Solid, r: Route): Route | null {
    const next = findWay(solid, this, r.to, this.#most);
    const end = next.points.at(-1);
    const from = Math.hypot(r.to.x - this.x, r.to.y - this.y);
    const nearer = end !== undefined && from - Math.hypot(r.to.x - end.x, r.to.y - end.y) >= SQUARE;
    return nearer ? { ...r, points: next.points, whole: next.whole } : this.#onward(solid, r.beyond);
  }

  /**
   * How fast it goes this frame, and how far. The ground's pace is the vehicles rule's (`paceAfter`):
   * it gathers speed toward it, and coasts down to it off a road. Only what its driver asks for, a
   * stop or a turn (`wish`, pixels a second), is braked to.
   */
  #pace(wish: number, top: number, dt: number): number {
    const k = TRAP_KIND;
    const from = wish <= 0 ? this.speed : Math.max(this.speed, Math.min(wish, k.off * ROLL_FROM));
    const free = paceAfter(k, from, top, dt);
    this.speed = wish >= free ? free : Math.max(wish, from - k.brake * dt);
    if (this.speed < STANDS) this.speed = 0;
    return ((from + this.speed) / 2) * dt;
  }

  /** It turns toward an angle as far as a pony turns in `dt` at its speed; gives back how far off that angle it still heads. */
  #turn(angle: number, dt: number): number {
    const off = wrap(angle - this.head);
    const most = Math.min(TURN.most, TURN.grip / Math.max(1, this.speed)) * dt;
    this.head = wrap(this.head + Math.max(-most, Math.min(most, off)));
    return Math.abs(wrap(angle - this.head));
  }

  /** A frame of `dt` seconds of driving, where `solid` says what is solid and `onRoad` where a road or a lane is. */
  step(dt: number, solid: Solid, onRoad: (x: number, y: number) => boolean): void {
    if (dt <= 0) return;
    if (this.#retry && this.#route !== null) this.#route = this.#again(solid, this.#route);
    this.#retry = false;
    const asked = this.#asked(solid);
    const top = onRoad(this.x, this.y) ? TRAP_KIND.road : TRAP_KIND.off;
    // What its driver asks: a stop (nothing), a turn's share of the ground's pace, no more than a point off its way allows.
    let wish = 0;
    if (asked !== null) {
      const off = this.#turn(asked.angle, dt);
      wish = Math.min(
        off <= TURN.keeps ? Number.POSITIVE_INFINITY : top * Math.max(TURN.least, Math.cos(off)),
        // A point it heads for well off its way is reached by slowing until its turn takes it there, not by circling it.
        off <= TURN.keeps
          ? Number.POSITIVE_INFINITY
          : (TURN.most * asked.near) / (2 * Math.sin(Math.min(off, Math.PI / 2))),
        // Near the end of a way it draws up to stand there, by its brake.
        Math.sqrt(2 * TRAP_KIND.brake * 0.8 * asked.left),
      );
    }
    const was = this.speed;
    const far = this.#pace(wish, top, dt);
    const gone = this.#go(solid, far);
    this.turned += Math.min(gone / ROLL, dt * TURNS_A_SECOND);
    this.face = faceFor(headOf(Math.cos(this.head), Math.sin(this.head), 0), this.face);
    this.#lost = asked !== null && this.#route !== null && gone < 0.001 ? this.#lost + 1 : 0;
    if (this.#lost === LOST_AGAIN) this.#retry = true;
    if (this.#lost >= LOST_MOST) this.#route = null;
    this.#since += dt;
    if (this.speed > 0 ? this.#since >= TELL_EVERY : was > 0) this.#say();
  }

  /** Goes `far` the way it heads, sliding along whatever is solid; with nowhere to go it stops, with a bump. Gives back how far it went. */
  #go(solid: Solid, far: number): number {
    if (far <= 0) return 0;
    const [x, y] = [this.x, this.y];
    const [sx, sy] = [Math.cos(this.head) * far, Math.sin(this.head) * far];
    const slides = !this.#to(solid, x + sx, y + sy);
    if (slides) {
      const across = Math.abs(sx) > 0.01 && this.#to(solid, x + sx, y);
      const down = Math.abs(sy) > 0.01 && this.#to(solid, this.x, y + sy);
      if (!across && !down) {
        if (!this.#stopped && this.speed > TRAP_KIND.off * ROLL_FROM) this.#bump();
        this.#stopped = true;
        this.speed = 0;
        [this.#restX, this.#restY] = [0, 0];
        return 0;
      }
    }
    this.#stopped = false;
    const gone = Math.hypot(this.x - x, this.y - y);
    // Sliding along something, it goes only as fast as it slides (a place kept to sixteenths is no slide).
    if (slides && gone < far) this.speed *= gone / far;
    return gone;
  }
}
