/**
 * You on foot, by the new model: in the country always, and in a yard alone once `WALKS.yards` is on
 * (`feel.ts`); until then a yard alone walks as it always has (`character.ts`).
 *
 * - **Fixed steps** (`ticks.ts`): moving is worked out a 120th of a second at a time, and what is drawn
 *   (`drawX`, `drawY`) lies between the last two steps. Places are kept as they are, not rounded.
 * - **One pace, yours** (`STRIDE`): the pace the moment a key goes down, reached in a few hundredths
 *   of a second and held as long as the key; let go, you stop as softly, on the next whole pixel ahead,
 *   so a figure at rest stands on the art's grid. No run comes by a timer.
 * - **A tapped way is a smooth line** (`course.ts`), walked at the same pace from start to end, easing
 *   only into its last half tile.
 * - **Up against something**, you slide along it at the pace's share along it, and round the corner of
 *   something small you walk into head on; a touch never stops you.
 *
 * It keeps the walking rule (`footing.ts`) as `Character` does: it never takes a step the rule would
 * not let stand from where it was last told.
 */
import { blocked, freed, type Place, type Solid, TILE_PX, unsound } from "@sequoia-leaf/factory";

import { Course } from "./course.ts";
import { STRIDE } from "./feel.ts";
import { FACING, Figure, type Footing } from "./figure.ts";
import { Steering, STEP, Ticks } from "./ticks.ts";
import { findWay, WAY_MOST } from "./way.ts";

/** Seconds of getting no nearer the end of a way after which it is looked for again, and after which it is given up. */
const LOST_AGAIN = 0.25;
const LOST_MOST = 1.5;
/** How often where it is, is told while it goes, in seconds. */
const TELL_EVERY = 0.05;
/** How fast it gathers and sheds pace, in pixels a second each second. */
const GATHER = STRIDE.pace / STRIDE.up;
const SHED = STRIDE.pace / STRIDE.down;
/** How hard it plans to slow onto the pixel it stops on: less than it can, so a step's lag never carries it past. */
const STOPS = SHED * 0.7;
/** How fast it turns while it goes, in radians a second: a right angle in a tenth of a second. */
const TURNS = (Math.PI / 2) * 10;
/** How fast it slows into the end of a way: from the pace to standing over `STRIDE.ease` pixels. */
const ARRIVE = (STRIDE.pace * STRIDE.pace) / (2 * STRIDE.ease);

/** A way being walked: the line, where it ends, whether it leads all the way, and the stops after it. */
interface Going {
  readonly course: Course;
  readonly to: Place;
  readonly whole: boolean;
  readonly beyond: readonly Place[];
}

/** Keys changed and not yet stepped: the way they say, and how long before the end of the next frame they changed. */
interface Asked {
  readonly dx: number;
  readonly dy: number;
  readonly ago: number;
}

export class Walker extends Figure {
  /** How fast it goes, in pixels a second; and where it is drawn this frame. */
  speed = 0;
  drawX: number;
  drawY: number;
  readonly #ticks = new Ticks();
  readonly #keys = new Steering();
  #asked: Asked[] = [];
  #vx = 0;
  #vy = 0;
  /** Where it was at the step before the last, for drawing between. */
  #was: Place;
  #told: Place;
  #since = 0;
  #going: Going | null = null;
  #most = WAY_MOST;
  #lost = 0;
  /** How near the end of its way it has come, for `#lost`. */
  #nearest = Number.POSITIVE_INFINITY;
  /** The whole pixel it is stopping on, once the keys are let go. */
  #stop: Place | null = null;
  #bumped = false;
  /** Whether this step it is near the place it stops on, and goes straight onto it. */
  #near = false;
  #shut: { readonly solid: Solid; readonly version: number } | null = null;
  readonly #feet: Footing;

  constructor(x: number, y: number, feet: Footing) {
    super(x, y);
    [this.drawX, this.drawY] = [x, y];
    this.#was = { x, y };
    this.#told = { x, y };
    this.#feet = feet;
  }

  /** The keys held say which way to go (0, 0 for none), from `ago` seconds before the end of the next frame. Steering lets go of any way being walked. */
  steer(dx: number, dy: number, ago = 0): void {
    this.#asked.push({ dx, dy, ago });
    if (dx !== 0 || dy !== 0) this.#going = null;
  }

  /** Whether the keys are steering it. */
  get steered(): boolean {
    const last = this.#asked.at(-1) ?? this.#keys;
    return last.dx !== 0 || last.dy !== 0;
  }

  get going(): boolean {
    return this.#going !== null;
  }
  get whole(): boolean {
    return this.#going?.whole ?? false;
  }
  /** The place its way ends at (the last of its stops). */
  get bound(): Place | null {
    const g = this.#going;
    return g === null ? null : (g.beyond.at(-1) ?? g.course.end);
  }
  /** Where it will be in so many seconds, going on as it goes now. */
  ahead(seconds: number): Place {
    return { x: this.x + this.#vx * seconds, y: this.y + this.#vy * seconds };
  }

  get tile(): { readonly x: number; readonly y: number } {
    return { x: Math.floor(this.x / TILE_PX), y: Math.floor(this.y / TILE_PX) };
  }

  /** Sets off for a place, round whatever is solid (at most `most` squares a search); as near as it can get where there is no way. */
  goTo(solid: Solid, x: number, y: number, most = this.#most): boolean {
    return this.goAlong(solid, [{ x, y }], most);
  }

  /** Sets off along stops, each walked to in turn, the way on to the next found before it is reached, so it never pauses at one. */
  goAlong(solid: Solid, stops: readonly Place[], most: number): boolean {
    this.#most = most;
    this.#going = this.#onward(solid, this, stops);
    this.#lost = 0;
    this.#nearest = Number.POSITIVE_INFINITY;
    this.#stop = null;
    return this.#going !== null;
  }

  /** The way from `from` to the first of the stops there is a way to, the rest after it. */
  #onward(solid: Solid, from: Place, stops: readonly Place[]): Going | null {
    const way = this.#wayTo(solid, from, stops);
    return way === null ? null : { ...way, course: new Course(from, way.points) };
  }

  /** The points of the way from `from` to the first of the stops there is a way to, ending on a whole pixel, and the stops after it. */
  #wayTo(
    solid: Solid,
    from: Place,
    stops: readonly Place[],
  ): { points: Place[]; to: Place; whole: boolean; beyond: readonly Place[] } | null {
    for (let k = 0; k < stops.length; k++) {
      const to = stops[k];
      if (to === undefined) continue;
      const way = findWay(solid, from, to, this.#most);
      const end = way.points.at(-1);
      if (end === undefined) continue;
      // A way ends on a whole pixel, as anything at rest stands.
      way.points[way.points.length - 1] = { x: Math.round(end.x), y: Math.round(end.y) };
      return { points: way.points, to, whole: way.whole, beyond: stops.slice(k + 1) };
    }
    return null;
  }

  /** It stops where it is going, by the keys or along a way. */
  halt(): void {
    this.#keys.clear();
    this.#asked = [];
    this.#going = null;
  }

  /** It is put somewhere: it stands there. */
  put(x: number, y: number): void {
    [this.x, this.y, this.drawX, this.drawY] = [x, y, x, y];
    this.#was = { x, y };
    this.#told = { x, y };
    this.#going = null;
    this.#stop = null;
    [this.#vx, this.#vy, this.speed] = [0, 0, 0];
  }

  /** Puts it aside to a clear place, with a hop. */
  aside(x: number, y: number): void {
    this.#shut = null;
    this.put(x, y);
    this.hop();
    this.#feet.aside();
  }

  /** A frame's moving, `dt` seconds of it, on ground where `solid` says what is solid. */
  step(dt: number, solid: Solid): void {
    this.passing(dt);
    const end = this.#ticks.endOf(dt);
    for (const a of this.#asked) this.#keys.set(a.dx, a.dy, end - a.ago);
    this.#asked = [];
    this.#freeIfShut(solid);
    const drawn = { x: this.drawX, y: this.drawY };
    const k = this.#ticks.run(dt, (from) => {
      this.#was = { x: this.x, y: this.y };
      this.#tick(solid, this.#keys.at(from));
    });
    this.drawX = this.#was.x + (this.x - this.#was.x) * k;
    this.drawY = this.#was.y + (this.y - this.#was.y) * k;
    const was = this.moving;
    // The legs go as far as it is drawn going, frame by frame, whether or not a step fell in the frame.
    if (this.legs(Math.hypot(this.drawX - drawn.x, this.drawY - drawn.y), false, dt, STRIDE.pose))
      this.#feet.step(false);
    this.#since += dt;
    if (this.moving ? this.#since >= TELL_EVERY : was) this.#say();
  }

  /** Something was built where it stands: it is put on the clear ground nearest, or with none, stays. */
  #freeIfShut(solid: Solid): void {
    if (unsound(solid, this.x, this.y) === null) return;
    const shut = this.#shut;
    if (shut !== null && shut.solid === solid && shut.version === solid.version()) return;
    const out = freed(solid, this.x, this.y);
    if (out.x !== this.x || out.y !== this.y) this.aside(out.x, out.y);
    else this.#shut = { solid, version: solid.version() };
  }

  /** One step: the speed it wants, gathered toward, and gone. */
  #tick(solid: Solid, keys: { readonly dx: number; readonly dy: number }): void {
    const want = this.#want(solid, keys);
    this.#toward(want, this.#near);
    const [x, y] = [this.x, this.y];
    this.#go(solid, this.#vx * STEP, this.#vy * STEP);
    const gone = Math.hypot(this.x - x, this.y - y);
    // What it could not go, it is not going: up against something, only the slide is kept.
    [this.#vx, this.#vy] = [(this.x - x) / STEP, (this.y - y) / STEP];
    this.speed = gone / STEP;
    this.#arriveAt();
    if (this.#going !== null) this.#keepGoing(solid, gone);
  }

  /**
   * Its speed is brought toward the speed it wants: going, it turns to the way wanted at a turn of
   * `TURNS` a second, its pace kept; its pace is gathered or shed at `GATHER` and `SHED`; from
   * standing, to standing, and onto a place it is near (`straight`), the two are one, so it never
   * circles the place it stops on.
   */
  #toward(want: Place, straight: boolean): void {
    const [v, w] = [Math.hypot(this.#vx, this.#vy), Math.hypot(want.x, want.y)];
    if (straight || v < 1 || w < 1) {
      const [dx, dy] = [want.x - this.#vx, want.y - this.#vy];
      const off = Math.hypot(dx, dy);
      const rate = (w >= v ? GATHER : SHED) * STEP;
      const k = off <= rate ? 1 : rate / off;
      [this.#vx, this.#vy] = [this.#vx + dx * k, this.#vy + dy * k];
      return;
    }
    const [from, to] = [Math.atan2(this.#vy, this.#vx), Math.atan2(want.y, want.x)];
    const off = Math.atan2(Math.sin(to - from), Math.cos(to - from));
    const turn = from + Math.max(-TURNS * STEP, Math.min(TURNS * STEP, off));
    const pace = w > v ? Math.min(w, v + GATHER * STEP) : Math.max(w, v - SHED * STEP);
    [this.#vx, this.#vy] = [Math.cos(turn) * pace, Math.sin(turn) * pace];
  }

  /** The speed it wants this step, as a way and pixels a second: by the keys, along its way, onto its stop, or none. */
  #want(solid: Solid, keys: { readonly dx: number; readonly dy: number }): Place {
    this.#near = false;
    if (keys.dx !== 0 || keys.dy !== 0) {
      this.#stop = null;
      // As the town has it: on a diagonal a figure faces across.
      const [ax, ay] = [Math.abs(keys.dx), Math.abs(keys.dy)];
      this.way = ax >= ay ? (keys.dx < 0 ? FACING.left : FACING.right) : keys.dy < 0 ? FACING.up : FACING.down;
      const n = Math.hypot(keys.dx, keys.dy);
      return { x: (keys.dx / n) * STRIDE.pace, y: (keys.dy / n) * STRIDE.pace };
    }
    const going = this.#going;
    if (going !== null) return this.#along(solid, going);
    if (this.speed > 0.01 && this.#stop === null) this.#stop = this.#stopAhead();
    return this.#stop === null ? { x: 0, y: 0 } : this.#onto(this.#stop, 0);
  }

  /** The whole pixel ahead it stops on, past where it would come to rest by shedding its pace. */
  #stopAhead(): Place {
    const reach = (this.speed * this.speed) / (2 * STOPS);
    const n = Math.max(this.speed, 1e-9);
    const [x, y] = [this.x + (this.#vx / n) * reach, this.y + (this.#vy / n) * reach];
    return {
      x: this.#vx > 0 ? Math.ceil(x) : this.#vx < 0 ? Math.floor(x) : Math.round(x),
      y: this.#vy > 0 ? Math.ceil(y) : this.#vy < 0 ? Math.floor(y) : Math.round(y),
    };
  }

  /** The speed that takes it onto a place, `left` pixels short of the end of its way: the pace until it is within half a tile of the end, easing to stand there. */
  #onto(p: Place, left: number): Place {
    const [dx, dy] = [p.x - this.x, p.y - this.y];
    const d = Math.hypot(dx, dy);
    this.#near = this.#stop !== null || d + left < STRIDE.ease * 2;
    if (d < 1e-6) return { x: 0, y: 0 };
    const v = Math.min(STRIDE.pace, Math.sqrt(2 * (this.#stop === null ? ARRIVE : STOPS) * (d + left)), d / STEP);
    if (this.#stop === null) this.turn(dx, dy);
    return { x: (dx / d) * v, y: (dy / d) * v };
  }

  /** Along its way: toward a point a little ahead on it, at the pace, easing into its end. */
  #along(solid: Solid, going: Going): Place {
    const clear = (a: Place, b: Place): boolean => blocked(solid, a.x, a.y, b.x, b.y) === null;
    const aim = going.course.aim(this, STRIDE.ahead, clear);
    const left = going.course.left(this);
    const more = going.whole && going.beyond.length > 0;
    return this.#onto(aim, more ? STRIDE.pace : Math.max(0, left - Math.hypot(aim.x - this.x, aim.y - this.y)));
  }

  /** Once it stands on the place it was stopping on, or at the end of its last way, it is there, exactly. */
  #arriveAt(): void {
    const g = this.#going;
    const p = this.#stop ?? (g !== null && g.beyond.length === 0 && g.whole ? g.course.end : null);
    if (p === null || Math.hypot(p.x - this.x, p.y - this.y) > 0.05 || this.speed > SHED * STEP * 2) return;
    [this.x, this.y, this.#vx, this.#vy, this.speed] = [p.x, p.y, 0, 0, 0];
    this.#stop = null;
    if (g !== null) this.#going = null;
  }

  /** Along a way: on to the next stop before this one is reached; and looking again, or giving up, while it gets no nearer. */
  #keepGoing(solid: Solid, gone: number): void {
    const g = this.#going;
    if (g === null) return;
    const left = g.course.left(this);
    if (g.whole && left < STRIDE.ahead * 2 && g.beyond.length > 0) {
      const next = this.#wayTo(solid, g.course.end, g.beyond);
      if (next !== null) g.course.add(next.points);
      this.#going = next === null ? { ...g, beyond: [] } : { ...next, course: g.course };
      return;
    }
    if (!g.whole && left < 0.5) {
      this.#again(solid, g);
      return;
    }
    if (left < this.#nearest - 0.25 || gone > STEP * STRIDE.pace * 0.5)
      [this.#nearest, this.#lost] = [Math.min(left, this.#nearest), 0];
    else this.#lost += STEP;
    if (this.#lost >= LOST_MOST) this.#going = null;
    else if (Math.abs(this.#lost - LOST_AGAIN) < STEP / 2) this.#again(solid, g);
  }

  /** The way is looked for again from here, toward where it goes; one that gets no nearer gives this stop up for the next. */
  #again(solid: Solid, g: Going): void {
    const next = this.#onward(solid, this, [g.to]);
    const end = next?.course.end;
    const nearer = end !== undefined && Math.hypot(end.x - this.x, end.y - this.y) > 4;
    this.#going = nearer && next !== null ? { ...next, beyond: g.beyond } : this.#onward(solid, this, g.beyond);
    this.#nearest = Number.POSITIVE_INFINITY;
  }

  /** Tells where it is (it hears itself only: the rule's stretches start here). */
  #say(): void {
    this.#since = 0;
    this.#told = { x: this.x, y: this.y };
  }

  /** Goes by so much, sliding along whatever is solid, and round a small corner met head on. */
  #go(solid: Solid, sx: number, sy: number): void {
    if (this.#to(solid, this.x + sx, this.y + sy)) {
      this.#bumped = false;
      return;
    }
    const across = Math.abs(sx) > 1e-6 && this.#to(solid, this.x + sx, this.y);
    const down = Math.abs(sy) > 1e-6 && this.#to(solid, this.x, this.y + sy);
    if (across || down || this.#round(solid, sx, sy)) return;
    if (!this.#bumped) this.#feet.bump();
    this.#bumped = true;
  }

  /** Met head on, a small thing is walked round: a step aside toward whichever side is clear within `STRIDE.round` pixels. */
  #round(solid: Solid, sx: number, sy: number): boolean {
    const n = Math.hypot(sx, sy);
    if (n < 1e-6) return false;
    const [ux, uy] = [sx / n, sy / n];
    for (let k = 1; k <= STRIDE.round; k++)
      for (const side of [1, -1]) {
        const [px, py] = [-uy * side * k, ux * side * k];
        if (unsound(solid, this.x + px + sx, this.y + py + sy) !== null) continue;
        if (blocked(solid, this.x, this.y, this.x + px, this.y + py) !== null) continue;
        return this.#to(solid, this.x + (px / k) * n, this.y + (py / k) * n);
      }
    return false;
  }

  /** Goes straight to a place if the rule would let it from where it was last told; where only a turn stands in the way, the turn is told first. */
  #to(solid: Solid, x: number, y: number): boolean {
    if (blocked(solid, this.#told.x, this.#told.y, x, y) !== null) {
      if (blocked(solid, this.x, this.y, x, y) !== null) return false;
      this.#say();
    }
    [this.x, this.y] = [x, y];
    return true;
  }
}
