/**
 * You on foot, from the depot to the street and through each door.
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
 *
 * Its way is looked for off the frame (`asking.ts`): a slice of each frame, over `land` whose solid has
 * come. Meanwhile it stands (or walks on along the way it has, looking for the next stop's), and counts
 * as going, its ring where it is going.
 */
import { blocked, freed, type Place, type Solid, TILE_PX, unsound } from "@sequoia-leaf/factory";

import { ALL_LAND, type LandAsk, NOT_YET, type Search, Wanted } from "./asking.ts";
import { Course } from "./course.ts";
import { STRIDE } from "./feel.ts";
import { FACING, Figure, type Footing } from "./figure.ts";
import { Steering, STEP, Ticks } from "./ticks.ts";
import { WAY_MOST, wayTo } from "./way.ts";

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

/** A way to the first of some stops there is a way to: where it starts, its points, that stop, whether it leads all the way, and the stops after it. */
interface Found {
  readonly from: Place;
  readonly points: Place[];
  readonly to: Place;
  readonly whole: boolean;
  readonly beyond: readonly Place[];
}

/** Gives back what it is given: stops already known, as a search that finds them at once. */
// oxlint-disable-next-line require-yield -- a search that has nothing to look for
export function* known<T>(v: T): Search<T> {
  return v;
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
  #crossing = false;
  get crossing() {
    return this.#crossing;
  }
  crossFrom(at: Place) {
    const dx = this.x - at.x,
      dy = this.y - at.y;
    if (Math.hypot(dx, dy) > 2 * STRIDE.pace) return;
    this.drawX = at.x;
    this.drawY = at.y;
    this.turn(dx, dy);
    this.#crossing = true;
  }
  /** The way waited on (`asking.ts`): the way from here, or the next stop's, added to the way being walked. */
  readonly #wanted = new Wanted<Found | null>();
  /** The land its ways are looked for over: the country's, whose solid it waits for; all there in a yard. */
  land: LandAsk = ALL_LAND;
  #most = WAY_MOST;
  // A planned route may avoid more land than is blocked to a freely steered walker.
  #path: Solid | null = null;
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
    if (dx !== 0 || dy !== 0) {
      this.#going = null;
      this.#wanted.drop();
    }
  }

  /** Whether the keys are steering it. */
  get steered(): boolean {
    const last = this.#asked.at(-1) ?? this.#keys;
    return last.dx !== 0 || last.dy !== 0;
  }

  /** Whether it is going somewhere: along a way, or one being looked for. */
  get going(): boolean {
    return this.#going !== null || this.#wanted.pending;
  }

  /** Whether it stands: going nowhere, no keys steering it, and stopped where they let it go. */
  get standing(): boolean {
    return !this.going && !this.steered && !this.moving;
  }
  traceAhead(visit: (p: Place) => void) {
    const path = this.#going;
    if (!path) return;
    path.course.traceAhead(visit);
    if (!path.whole) visit(path.to);
    for (const stop of path.beyond) visit(stop);
  }
  get whole(): boolean {
    return this.#going?.whole ?? false;
  }
  /** The place its way ends at (the last of its stops). */
  get bound(): Place | null {
    const g = this.#going;
    return g === null ? this.#wanted.to : (g.beyond.at(-1) ?? g.course.end);
  }
  /** Where it will be in so many seconds, going on as it goes now. */
  ahead(seconds: number): Place {
    return { x: this.x + this.#vx * seconds, y: this.y + this.#vy * seconds };
  }

  /** Where it was last sent (the last of its stops, or of those being looked for), whatever part of the way is found so far; null for nowhere. */
  get goingTo(): Place | null {
    const g = this.#going;
    return g === null ? this.#wanted.to : (g.beyond.at(-1) ?? g.to);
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
    return this.goFind(solid, known(stops), most, stops.at(-1) ?? null);
  }

  /**
   * Sets off along stops being looked for (`stops`, a search: by the lanes and roads, say), ending at
   * `to`: it stands until the way to the first is found, off the frame, its ring at `to` meanwhile.
   * Gives back whether it looks (there is something to look for).
   */
  goFind(solid: Solid, stops: Search<readonly Place[]>, most: number, to: Place | null): boolean {
    this.#most = most;
    this.#path = solid;
    [this.#going, this.#stop, this.#lost, this.#nearest] = [null, null, 0, Number.POSITIVE_INFINITY];
    const search = (function* (w: Walker): Search<Found | null> {
      const found = yield* stops;
      return yield* w.#wayTo(solid, { x: w.x, y: w.y }, found);
    })(this);
    this.#wanted.ask(search, (found) => this.#set(found), to);
    return true;
  }

  /** The way from `from` to the first of the stops there is a way to, ending on a whole pixel, and the stops after it. */
  *#wayTo(solid: Solid, from: Place, stops: readonly Place[]): Search<Found | null> {
    for (let k = 0; k < stops.length; k++) {
      const to = stops[k];
      if (to === undefined) continue;
      const way = yield* wayTo(solid, this.land, from, to, this.#most);
      const end = way.points.at(-1);
      if (end === undefined) continue;
      // A way ends on a whole pixel, as anything at rest stands.
      way.points[way.points.length - 1] = { x: Math.round(end.x), y: Math.round(end.y) };
      return { from, points: way.points, to, whole: way.whole, beyond: stops.slice(k + 1) };
    }
    return null;
  }

  /**
   * The way from here found: walked, whole, in place of whatever it did while it waited (stopping on a
   * pixel ahead, or standing at the end of a way that led only part of the way).
   */
  #set(found: Found | null): void {
    this.#going = found === null ? null : { ...found, course: new Course(found.from, found.points) };
    [this.#stop, this.#near, this.#lost, this.#nearest] = [null, false, 0, Number.POSITIVE_INFINITY];
  }

  /** The next stop's way found: added to the way being walked (that one still), or the stops after it given up. */
  #add(g: Going, found: Found | null): void {
    if (this.#going !== g) return;
    if (found !== null) g.course.add(found.points);
    this.#going = found === null ? { ...g, beyond: [] } : { ...found, course: g.course };
  }

  /** It stops where it is going, by the keys or along a way. */
  halt(): void {
    this.#keys.clear();
    this.#asked = [];
    this.#going = null;
    this.#wanted.drop();
  }

  /** It is put somewhere: it stands there. */
  put(x: number, y: number): void {
    if (!this.#crossing || this.x !== x || this.y !== y) {
      this.#crossing = false;
      this.drawX = x;
      this.drawY = y;
    }
    this.x = x;
    this.y = y;
    this.#was = { x, y };
    this.#told = { x, y };
    this.#going = null;
    this.#wanted.drop();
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

  /** The way being looked for goes on, between frames, as the land it waits for comes (`Abroad`): as it would at the next frame's start. */
  seek(): void {
    this.#wanted.step();
  }

  /** A frame's moving, `dt` seconds of it, on ground where `solid` says what is solid. */
  step(dt: number, solid: Solid): void {
    this.passing(dt);
    const end = this.#ticks.endOf(dt);
    for (const a of this.#asked) this.#keys.set(a.dx, a.dy, end - a.ago);
    this.#asked = [];
    this.#wanted.step();
    this.#freeIfShut(solid);
    const drawn = { x: this.drawX, y: this.drawY };
    const k = this.#ticks.run(dt, (from) => {
      this.#was = { x: this.x, y: this.y };
      this.#tick(solid, this.#keys.at(from));
    });
    this.drawX = this.#was.x + (this.x - this.#was.x) * k;
    this.drawY = this.#was.y + (this.y - this.#was.y) * k;
    if (this.#crossing) {
      const dx = this.drawX - drawn.x,
        dy = this.drawY - drawn.y;
      const distance = Math.hypot(dx, dy);
      const step = dt * (STRIDE.pace + this.speed * 0.7);
      this.turn(dx, dy);
      if (distance <= step) this.#crossing = false;
      else {
        this.drawX = drawn.x + (dx * step) / distance;
        this.drawY = drawn.y + (dy * step) / distance;
      }
    }
    const was = this.moving;
    // The legs go as far as it is drawn going, frame by frame, whether or not a step fell in the frame.
    if (this.legs(Math.hypot(this.drawX - drawn.x, this.drawY - drawn.y), false, dt, STRIDE.pose))
      this.#feet.step(false);
    this.#since += dt;
    if (this.moving ? this.#since >= TELL_EVERY : was) this.#say();
  }

  /**
   * Something was built where it stands: it is put on the clear ground nearest, or with none, stays.
   * Land whose solid has not come is not something built: it stands until it comes.
   */
  #freeIfShut(solid: Solid): void {
    const why = unsound(solid, this.x, this.y);
    if (why === null || why === NOT_YET) return;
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
    this.#arriveAt(solid);
    if (this.#going !== null) this.#keepGoing(this.#path ?? solid, gone);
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
    if (this.speed > 0.01 && this.#stop === null) this.#stop = this.#standable(solid, this.#stopAhead());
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

  /**
   * A whole pixel to stand on: `p` where its feet stand there and it gets there straight from where it is;
   * else the nearest whole pixel round where it is that they do (up against a wall, the one short of it);
   * else where it is. Never one inside something, to be set aside from next frame, its way asked then lost.
   */
  #standable(solid: Solid, p: Place): Place {
    const reach = (q: Place): boolean => blocked(solid, this.x, this.y, q.x, q.y) === null;
    if (reach(p)) return p;
    const [x0, y0] = [Math.floor(this.x), Math.floor(this.y)];
    const near = [
      { x: x0, y: y0 },
      { x: x0 + 1, y: y0 },
      { x: x0, y: y0 + 1 },
      { x: x0 + 1, y: y0 + 1 },
    ].toSorted((a, b) => Math.hypot(a.x - this.x, a.y - this.y) - Math.hypot(b.x - this.x, b.y - this.y));
    return near.find(reach) ?? { x: this.x, y: this.y };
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
  #arriveAt(solid: Solid): void {
    const g = this.#going;
    const end = this.#stop ?? (g !== null && g.beyond.length === 0 && g.whole ? g.course.end : null);
    if (end === null || Math.hypot(end.x - this.x, end.y - this.y) > 0.05 || this.speed > SHED * STEP * 2) return;
    // Onto it only where its feet stand there: held a hair short by a wall, the nearest whole pixel they do.
    const p = this.#standable(solid, end);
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
      // The next stop's way looked for as this one ends: walked on to once found.
      if (!this.#wanted.pending) this.#wanted.ask(this.#wayTo(solid, g.course.end, g.beyond), (f) => this.#add(g, f));
      return;
    }
    // A way being looked for again: it comes before anything more is judged.
    if (this.#wanted.pending) return;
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
    const search = (function* (w: Walker): Search<Found | null> {
      const from = { x: w.x, y: w.y };
      const next = yield* w.#wayTo(solid, from, [g.to]);
      const end = next?.points.at(-1);
      const nearer = end !== undefined && Math.hypot(end.x - from.x, end.y - from.y) > 4;
      return nearer && next !== null ? { ...next, beyond: g.beyond } : yield* w.#wayTo(solid, from, g.beyond);
    })(this);
    this.#wanted.ask(search, (found) => this.#set(found), g.beyond.at(-1) ?? g.to);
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
