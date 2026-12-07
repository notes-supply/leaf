/**
 * The pony trap as it is driven, by the page's model of moving (`ticks.ts`: fixed steps, drawn between
 * the last two). Its numbers are `DRIVE` (`feel.ts`).
 *
 * - **Its pace is steady**: the ground's (`reins.ts`: a road's while on or beside one and for a breath
 *   after, a lane's in a lane, the open ground's elsewhere), each change eased over about a second.
 *   Nothing asked of it, it draws up in `DRIVE.stop` seconds and stands on a whole pixel.
 * - **Steered freely, helped along a road** (`reins.ts`): it heads where the keys say, or where a way
 *   it is driven by itself goes; on a road and asked roughly along it, it is kept on the road's line.
 * - **It turns as a pony does**: at one rate whatever its pace, and a turn of less than a right angle
 *   costs it no speed. Asked to go back the way it came, it slows, turns where it stands, and sets off.
 * - **A touch never stops it dead**: against something it slides along it, and rounds the corner of a
 *   small thing met head on. It goes by the walking rule (`footing.ts`), so it never passes into what
 *   is solid.
 * - **It faces eight ways** (`Face`), the way it heads, kept through a little wandering.
 *
 * Going somewhere by itself (`drive`), it follows a way planned for a trap (`trap-way.ts`); one
 * that gets it no nearer its end for two seconds is planned again from where it is, with what stopped
 * it counted solid, three times at most; then it stops and says so. Every way is looked for off the
 * frame (`asking.ts`), over `land` whose solid has come: meanwhile it draws up (`finding`), and the
 * way being looked for from near the end of one that led part of the way is driven on to the end.
 */
import { blocked, type Place, type Solid, SQUARE, unsound } from "@sequoia-leaf/factory";

import { ROLL, TURNS_A_SECOND } from "../art/trap.ts";
import { ALL_LAND, drain, type LandAsk, type Search, Wanted } from "./asking.ts";
import type { Course } from "./course.ts";
import { DRIVE } from "./feel.ts";
import type { Lines } from "./lines.ts";
import { type Asking, type Ground, Reins } from "./reins.ts";
import { Steering, STEP, Ticks } from "./ticks.ts";
import { type Face, faceOf } from "./trap-face.ts";
import { type Planned, Stuck, trapWayTo } from "./trap-way.ts";

export { type Face, faceOf } from "./trap-face.ts";

/** How stiff its pace's settling is: a critically damped spring settled to within 5% in `DRIVE.settle` (or `DRIVE.stop`) seconds. */
const SETTLE = 4.74 / DRIVE.settle;
const STOPS = 4.74 / DRIVE.stop;
/** Under this speed, in pixels a second, it is all but standing: it creeps onto the pixel it stops on, or turns where it stands. */
const CREEP = 20;
/** A place's whole pixel ahead the way it heads (`d`, a share of a pixel): ahead where it heads that way, else the nearest. */
const snap = (v: number, d: number): number => (d > 0.3 ? Math.ceil(v) : d < -0.3 ? Math.floor(v) : Math.round(v));
/** Pixels from the end of a way it is driven by itself within which it goes straight onto the end. */
const ARRIVE = 6;
/** Pixels aside it looks to round a small thing met head on. */
const ROUND = 8;
/** Seconds of getting no nearer the end of its way before it plans again, and how many times. */
const STUCK_AFTER = 2;
const STUCK_MOST = 3;
/** The most squares a search looks at when it plans again. */
const STUCK_SEARCH = 4000;

const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

/** A way it is driven by itself: the line, where it ends, the stops it was sent along, and how it is getting on. */
interface Route {
  readonly course: Course;
  /** What it plans by, the places it has been stopped on this way, and the most squares a search looks at. */
  readonly solid: Solid;
  readonly stopped: readonly Place[];
  readonly most: number;
  /** Whether a way that leads only part of the way has been found to go no nearer: its end is as near as the trap gets. */
  last: boolean;
  readonly stops: readonly Place[];
  readonly to: Place;
  readonly whole: boolean;
  nearest: number;
  lost: number;
  again: number;
}

/** A way found for it to drive by itself: the way planned, and the stops it was planned along. */
export interface Found {
  readonly plan: Planned;
  readonly stops: readonly Place[];
}

/** What is asked of it in a step: the way to head, and how far it has left to go (none for the keys). */
interface Asked {
  readonly angle: number;
  readonly left: number;
  readonly keys: boolean;
}

export class Trap {
  /** Its spot (the ground under its middle) at the last step, in the page's pixels, and where it is drawn this frame. */
  x: number;
  y: number;
  drawX: number;
  drawY: number;
  /** The way it heads, in radians from east; how fast it goes, in pixels a second; the way it is drawn; how far through its trot it is. */
  head: number;
  speed = 0;
  face: Face;
  turned = 0;
  readonly #ticks = new Ticks();
  readonly #keys = new Steering();
  #asked: { dx: number; dy: number; ago: number; presses: number }[] = [];
  /**
   * The keys and how many times a walking key had gone down, at the last step, and that count now: a key
   * held without change is told from a fresh press, a quick let-go and press between two frames included.
   */
  #keysWere = { dx: 0, dy: 0, presses: 0 };
  #presses = 0;
  /**
   * Whether it is driven at the driving rung, where a road is held more strongly (`reins.ts`): a key
   * held without change keeps the road whatever it does, and a fresh press is judged as a join.
   */
  holdsRoad: () => boolean = () => false;
  readonly #reins: Reins;
  #route: Route | null = null;
  /** The way waited on (`asking.ts`): a drive's, or one planned on or again; its answer is what is done with it. */
  readonly #wanted = new Wanted<() => void>();
  /** The land its ways are looked for over: the country's, whose solid it waits for. */
  land: LandAsk = ALL_LAND;
  /** Its pace as its ground and its driver set it, and how fast that is changing; what it goes may be less, against something. */
  #pace = 0;
  #gather = 0;
  #turning = false;
  #was: Place;
  #told: Place;
  #bumped = false;
  readonly #bump: () => void;
  readonly #said: (text: string) => void;

  /** `lines` are the roads and lanes it is helped along; `bump` hears it run into something; `said` hears what a player should read. */
  constructor(
    x: number,
    y: number,
    head: number,
    lines: Lines,
    bump: () => void = () => {},
    said: (text: string) => void = () => {},
  ) {
    [this.x, this.y, this.drawX, this.drawY, this.head] = [x, y, x, y, head];
    this.face = faceOf(head, null);
    this.#was = { x, y };
    this.#told = { x, y };
    this.#reins = new Reins(lines);
    this.#bump = bump;
    this.#said = said;
  }

  /** The ground whose pace it goes at (`reins.ts`): what the view is driven at goes by it too. */
  get band(): Ground {
    return this.#reins.ground;
  }

  /** `TURNS`: 0 at rest, else one of the two of its trot. */
  get moment(): number {
    return this.speed > 8 ? 1 + (Math.floor(this.turned) % 2) : 0;
  }

  /** Whether the way it is driven by itself leads all the way; and the place it ends, while it is driven by itself. */
  get whole(): boolean {
    return this.#route?.whole ?? false;
  }
  get bound(): Place | null {
    return this.#route?.course.end ?? this.#wanted.to;
  }

  /** Where it was last sent (the end of the stops it is driven along, or being looked for), whatever part of the way is found so far; null for nowhere. */
  get goingTo(): Place | null {
    return this.#route?.to ?? this.#wanted.to;
  }

  /** Whether it is setting off: a way being looked for (`drive`), none driven yet. */
  get settingOff(): boolean {
    return this.#wanted.pending && this.#route === null;
  }

  /**
   * The keys held say which way to go (0, 0 for none), from `ago` seconds before the end of the next
   * frame; `presses`, how many times a walking key has gone down (the input's count). Steering lets go of
   * any way being driven.
   */
  steer(dx: number, dy: number, ago = 0, presses = this.#presses): void {
    this.#asked.push({ dx, dy, ago, presses });
    if (dx !== 0 || dy !== 0) {
      this.#route = null;
      this.#wanted.drop();
    }
  }

  get steered(): boolean {
    const last = this.#asked.at(-1) ?? this.#keys;
    return last.dx !== 0 || last.dy !== 0;
  }

  /** It draws up where it is: nothing is asked of it. */
  halt(): void {
    this.#keys.clear();
    this.#asked = [];
    this.#route = null;
    this.#wanted.drop();
  }

  /**
   * It is driven by itself along stops, by a way planned for a trap (`trap-way.ts`) at once, at most
   * `most` squares a search, over land all there as it is read (a test's). Gives back the way planned,
   * null for none.
   */
  driveAlong(solid: Solid, stops: readonly Place[], most: number): Planned | null {
    const plan = drain(trapWayTo(solid, this.land, this, stops, most));
    this.#route = plan === null ? null : this.#routeOf(solid, stops, plan, most);
    return plan;
  }

  /**
   * It is driven by itself along a way being looked for off the frame (`find`, `asking.ts`: the way and
   * the stops it was planned along, or null for none), at most `most` squares a search: it draws up
   * meanwhile, its ring at `to`. `none` hears that none was found.
   */
  drive(solid: Solid, find: Search<Found | null>, most: number, to: Place, none: () => void = () => {}): void {
    this.#route = null;
    this.#lookFor(
      find,
      (f) => {
        if (f === null) none();
        else this.#route = this.#routeOf(solid, f.stops, f.plan, most);
      },
      to,
    );
  }

  /** A way to drive by itself, as planned along stops. */
  #routeOf(solid: Solid, stops: readonly Place[], plan: Planned, most: number): Route {
    return {
      course: plan.course,
      solid,
      stopped: [],
      most,
      last: false,
      stops,
      to: stops.at(-1) ?? this,
      whole: plan.whole === "whole",
      nearest: Infinity,
      lost: 0,
      again: 0,
    };
  }

  /** A way looked for over frames (any before it superseded), and what is done with what it finds, while it is the one wanted. */
  #lookFor<T>(search: Search<T>, then: (found: T) => void, to: Place | null): void {
    const answered = (function* (): Search<() => void> {
      const found = yield* search;
      return () => then(found);
    })();
    this.#wanted.ask(answered, (apply) => apply(), to);
  }

  /** It is put somewhere, standing, heading as it was. */
  put(x: number, y: number): void {
    [this.x, this.y, this.drawX, this.drawY] = [x, y, x, y];
    this.#was = { x, y };
    this.#told = { x, y };
    [this.speed, this.#pace, this.#gather] = [0, 0, 0];
    this.#route = null;
    this.#wanted.drop();
    this.#turning = false;
    this.#reins.drop();
  }

  /** The way being looked for goes on, between frames, as the land it waits for comes (`Abroad`): as it would at the next frame's start. */
  seek(): void {
    this.#wanted.step();
  }

  /** A frame of `dt` seconds, where `solid` says what is solid and `paved` where there is road ground. */
  step(dt: number, solid: Solid, paved: (x: number, y: number) => boolean): void {
    const end = this.#ticks.endOf(dt);
    for (const a of this.#asked) {
      this.#keys.set(a.dx, a.dy, end - a.ago);
      this.#presses = a.presses;
    }
    this.#asked = [];
    this.#wanted.step();
    const drawn = { x: this.drawX, y: this.drawY };
    const k = this.#ticks.run(dt, (from) => {
      this.#was = { x: this.x, y: this.y };
      this.#tick(solid, paved, this.#keys.at(from), from);
    });
    this.drawX = this.#was.x + (this.x - this.#was.x) * k;
    this.drawY = this.#was.y + (this.y - this.#was.y) * k;
    this.turned += Math.min(Math.hypot(this.drawX - drawn.x, this.drawY - drawn.y) / ROLL, dt * TURNS_A_SECOND);
    this.face = faceOf(this.head, this.face);
  }

  /** One step. */
  #tick(solid: Solid, paved: (x: number, y: number) => boolean, keys: { dx: number; dy: number }, now: number): void {
    const asked = this.#ask(keys);
    const was = this.#keysWere;
    const held = keys.dx === was.dx && keys.dy === was.dy && this.#presses === was.presses;
    this.#keysWere = { dx: keys.dx, dy: keys.dy, presses: this.#presses };
    const asking: Asking = this.holdsRoad() ? (held ? "held" : "fresh") : "near";
    const pace = this.#reins.pace(this.x, this.y, paved(this.x, this.y), now);
    const want = asked === null ? 0 : this.#heading(asked, pace, now, asking);
    this.#settle(want);
    const [x, y] = [this.x, this.y];
    if (this.#arriving(solid)) this.#pace = Math.min(this.#pace, CREEP);
    else if (want === 0 && this.#pace < CREEP) this.#creep(solid);
    else this.#go(solid, Math.cos(this.head) * this.#pace * STEP, Math.sin(this.head) * this.#pace * STEP);
    this.speed = Math.hypot(this.x - x, this.y - y) / STEP;
    if (this.#route !== null) this.#progress(solid);
  }

  /** What is asked this step: the way the keys say, or along its way; null for nothing. */
  #ask(keys: { dx: number; dy: number }): Asked | null {
    if (keys.dx !== 0 || keys.dy !== 0) return { angle: Math.atan2(keys.dy, keys.dx), left: Infinity, keys: true };
    const r = this.#route;
    if (r === null) return null;
    const left = r.course.left(this);
    if (left < 0.05) {
      // A course whose way on is being found is not at its end: it stands there, saying nothing, and goes on.
      if (this.#pace < CREEP && !this.#wanted.pending) this.#atEnd();
      return null;
    }
    const ahead = Math.max(24, this.#pace * 0.3);
    const clear = (a: Place, b: Place): boolean => blocked(r.solid, a.x, a.y, b.x, b.y) === null;
    const aim = r.course.aim(this, ahead, clear);
    return { angle: Math.atan2(aim.y - this.y, aim.x - this.x), left, keys: false };
  }

  /** It turns toward the way asked (helped along a road), or round where it stands for a way behind it; gives back the pace it wants. */
  #heading(asked: Asked, pace: number, now: number, asking: Asking): number {
    const helped = asked.keys
      ? this.#reins.head(asked.angle, this.x, this.y, this.head, this.#pace, now, asking)
      : null;
    const angle = helped?.angle ?? asked.angle;
    const off = wrap(angle - this.head);
    if (!this.#turning && Math.abs(off) >= DRIVE.back) this.#turning = true;
    if (this.#turning) {
      this.#reins.drop();
      // Asked back the way it came, it pulls up by its brake, not by easing.
      if (this.#pace > CREEP) {
        [this.#pace, this.#gather] = [Math.max(0, this.#pace - DRIVE.bend * STEP), 0];
        return 0;
      }
      this.head = wrap(this.head + Math.max(-DRIVE.pivot * STEP, Math.min(DRIVE.pivot * STEP, off)));
      this.#turning = Math.abs(wrap(angle - this.head)) > 0.35;
      return this.#turning ? 0 : pace;
    }
    this.head = wrap(this.head + Math.max(-DRIVE.turn * STEP, Math.min(DRIVE.turn * STEP, off)));
    // Kept on a road, it slows only as much as the road's bend ahead asks, and at once.
    if (asked.keys) {
      const most = Math.max(DRIVE.off / 2, helped?.most ?? Infinity);
      if (this.#pace > most)
        [this.#pace, this.#gather] = [Math.max(most, this.#pace - DRIVE.bend * STEP), Math.min(0, this.#gather)];
      return Math.min(pace, most);
    }
    // Driven by itself: slow enough to make the turn ahead, and to stand at the end of its way.
    const bend =
      Math.abs(off) > 0.3
        ? (DRIVE.turn * Math.max(24, this.#pace * 0.3)) / (2 * Math.sin(Math.min(Math.abs(off), Math.PI / 2)))
        : Infinity;
    return Math.max(CREEP * 1.5, Math.min(pace, bend, Math.sqrt(2 * DRIVE.brake * asked.left)));
  }

  /** Its pace settles toward the pace wanted, eased in and out, quicker to standing. */
  #settle(want: number): void {
    const w = want === 0 ? STOPS : SETTLE;
    this.#gather += (w * w * (want - this.#pace) - 2 * w * this.#gather) * STEP;
    this.#pace += this.#gather * STEP;
    if (this.#pace < 0) [this.#pace, this.#gather] = [0, 0];
    // Driven by itself, it never comes to its way's end faster than it can stand there.
    const r = this.#route;
    if (r !== null && !this.#turning)
      this.#pace = Math.min(this.#pace, Math.max(CREEP, Math.sqrt(2 * DRIVE.brake * r.course.left(this))));
  }

  /** Within its last few pixels of a way it is driven by itself, it goes straight onto the way's end (a whole pixel) and stands there. Gives back whether it did. */
  #arriving(solid: Solid): boolean {
    const r = this.#route;
    if (r === null || r.course.left(this) > ARRIVE) return false;
    const end = r.course.end;
    const d = Math.hypot(end.x - this.x, end.y - this.y);
    const go = Math.min(d, Math.max(this.#pace, CREEP) * STEP);
    if (d > 1e-6 && !this.#to(solid, this.x + ((end.x - this.x) / d) * go, this.y + ((end.y - this.y) / d) * go))
      return false;
    // On its end: there, unless its way on is being found (it waits there for it).
    if (Math.hypot(end.x - this.x, end.y - this.y) < 1e-6 && !this.#wanted.pending) this.#atEnd();
    return true;
  }

  /** At the end of its way it stands: there, where the way led all the way; else as near as it gets, and it says so. */
  #atEnd(): void {
    const r = this.#route;
    [this.#pace, this.#gather, this.#route] = [0, 0, null];
    if (r !== null && !r.whole) this.#said(NEAREST);
  }

  /** All but standing, with nothing asked: onto the whole pixel ahead, and it stands there. */
  #creep(solid: Solid): void {
    const [c, s] = [Math.cos(this.head), Math.sin(this.head)];
    const stop = { x: snap(this.x, c), y: snap(this.y, s) };
    const d = Math.hypot(stop.x - this.x, stop.y - this.y);
    const go = Math.min(d, Math.max(this.#pace, 4) * STEP);
    if (d > 1e-6 && !this.#to(solid, this.x + ((stop.x - this.x) / d) * go, this.y + ((stop.y - this.y) / d) * go))
      this.#pace = 0;
    if (Math.hypot(stop.x - this.x, stop.y - this.y) < 1e-6) [this.#pace, this.#gather] = [0, 0];
  }

  /** Goes by so much, sliding along whatever is solid, rounding a small thing met head on; fully stopped, it stops, with a bump. */
  #go(solid: Solid, sx: number, sy: number): void {
    if (this.#to(solid, this.x + sx, this.y + sy)) {
      this.#bumped = false;
      return;
    }
    const across = Math.abs(sx) > 1e-6 && this.#to(solid, this.x + sx, this.y);
    const down = Math.abs(sy) > 1e-6 && this.#to(solid, this.x, this.y + sy);
    if (across || down || this.#round(solid, sx, sy)) return;
    if (!this.#bumped && this.#pace > DRIVE.off / 2) this.#bump();
    this.#bumped = true;
    [this.#pace, this.#gather] = [0, 0];
  }

  /** A small thing met head on is driven round: a step aside toward whichever side is clear within `ROUND` pixels. */
  #round(solid: Solid, sx: number, sy: number): boolean {
    const n = Math.hypot(sx, sy);
    if (n < 1e-6) return false;
    const [ux, uy] = [sx / n, sy / n];
    for (let k = 1; k <= ROUND; k++)
      for (const side of [1, -1]) {
        const [px, py] = [-uy * side * k, ux * side * k];
        if (unsound(solid, this.x + px + sx, this.y + py + sy) !== null) continue;
        if (blocked(solid, this.x, this.y, this.x + px, this.y + py) !== null) continue;
        return this.#to(solid, this.x + (px / k) * n, this.y + (py / k) * n);
      }
    return false;
  }

  /** Goes straight to a place if the walking rule would let it from where it was last told; where only a turn stands in the way, the turn is told first. */
  #to(solid: Solid, x: number, y: number): boolean {
    if (blocked(solid, this.#told.x, this.#told.y, x, y) !== null) {
      if (blocked(solid, this.x, this.y, x, y) !== null) return false;
      this.#told = { x: this.x, y: this.y };
    }
    [this.x, this.y] = [x, y];
    if (Math.hypot(x - this.#told.x, y - this.#told.y) > 32) this.#told = { x, y };
    return true;
  }

  /** The stops of a way still ahead of it (those nearer the way's end than it is), and the end. */
  #ahead(r: Route): Place[] {
    const toEnd = (p: Place): number => Math.hypot(p.x - r.to.x, p.y - r.to.y);
    return [...r.stops.filter((p) => toEnd(p) < toEnd(this) && p !== r.to), r.to];
  }

  /** Near the end of a way that led only part of the way: planned on from here; where that goes no nearer, this way's end is as near as it gets. */
  #planOn(r: Route): void {
    const toEnd = (p: Place): number => Math.hypot(p.x - r.to.x, p.y - r.to.y);
    // Looked for off the frame while it drives on to this way's end.
    this.#lookFor(
      trapWayTo(r.solid, this.land, { x: this.x, y: this.y }, this.#ahead(r), r.most),
      (plan) => {
        if (this.#route !== r) return;
        if (plan === null || toEnd(plan.course.end) > toEnd(r.course.end) - SQUARE) r.last = true;
        else this.#route = { ...r, course: plan.course, whole: plan.whole === "whole", nearest: Infinity, lost: 0 };
      },
      null,
    );
  }

  /** Along its way: getting no nearer its end for two seconds, it plans again from here with what stopped it counted solid; after three times, it stops and says so. */
  #progress(solid: Solid): void {
    const r = this.#route;
    // A way being looked for (planned on, or again) comes before anything more is judged.
    if (r === null || this.#wanted.pending) return;
    const left = r.course.left(this);
    // A way that leads only part of the way is planned on from near its end, never stopped at in silence.
    if (!r.whole && !r.last && left < PLAN_ON) {
      this.#planOn(r);
      return;
    }
    if (left < r.nearest - 4) [r.nearest, r.lost] = [left, 0];
    else r.lost += STEP;
    if (r.lost < STUCK_AFTER) return;
    if (r.again >= STUCK_MOST) {
      this.#route = null;
      this.#said(STUCK);
      return;
    }
    // Planned again on what it is driven over, and every place it has been stopped on this way.
    const stopped = [...r.stopped, { x: this.x + Math.cos(this.head) * 10, y: this.y + Math.sin(this.head) * 10 }];
    const blocking = stopped.reduce<Solid>((under, at) => new Stuck(under, at), solid);
    this.#lookFor(
      trapWayTo(blocking, this.land, { x: this.x, y: this.y }, this.#ahead(r), STUCK_SEARCH),
      (plan) => {
        if (this.#route !== r) return;
        this.#route =
          plan === null
            ? null
            : {
                ...r,
                course: plan.course,
                solid: blocking,
                stopped,
                whole: plan.whole === "whole",
                nearest: Infinity,
                lost: 0,
                again: r.again + 1,
              };
        if (plan === null) this.#said(STUCK);
      },
      null,
    );
  }
}

/** How far from the end of a way that leads only part of the way it plans on from where it is, in pixels. */
const PLAN_ON = 48;

/** What a player reads when the trap could not get on: plain, and what to do. */
export const STUCK = "The trap is stuck. Get down and walk on.";
/** What a player reads when no way a trap can take goes nearer where it was sent. */
export const NEAREST = "The trap can get no nearer. Get down and walk on.";
