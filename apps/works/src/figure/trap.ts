import { ALL_LAND, drain, type LandAsk, type Search, Wanted } from "@sequoia-leaf/country/figure/asking.ts";
import type { Course, Rounding } from "@sequoia-leaf/country/figure/course.ts";
import { arcPace, DRIVE, turnAt } from "@sequoia-leaf/country/figure/feel.ts";
import { Steering, STEP, Ticks } from "@sequoia-leaf/country/figure/ticks.ts";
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
import type { Lines } from "./lines.ts";
import { type Asking, type Ground, Reins } from "./reins.ts";
import { type Face, faceOf } from "./trap-face.ts";
import { aimAhead, brakedFrom, CUT, headingOf, type Rail, railOn, trapRounding } from "./trap-rail.ts";
import type { Found, Onward, OnWay, Planned, Route } from "./trap-way.ts";
import { passedOf, routeOf, Stuck, trapWayTo, triedAgain, wayLeftOf } from "./trap-way.ts";

export { type Face, faceOf } from "./trap-face.ts";

/** How stiff its pace's settling is: a critically damped spring settled to within 5% in `DRIVE.settle` (or `DRIVE.stop`) seconds. */
const SETTLE = 4.74 / DRIVE.settle;
const STOPS = 4.74 / DRIVE.stop;
/** Under this speed, in pixels a second, it is all but standing: it creeps onto the pixel it stops on, or turns where it stands. */
const CREEP = 20;
/**
 * The least pace it is driven at by itself, in pixels a second: braking at its brake's rate into a corner it
 * stands and turns at, and onto its way's end, it comes down to this and stands, a fifteenth of a pixel a
 * frame: no jolt at the last pixel.
 */
const LEAST = 4;
/** A place's whole pixel ahead the way it heads (`d`, a share of a pixel): ahead where it heads that way, else the nearest. */
const snap = (v: number, d: number): number => (d > 0.3 ? Math.ceil(v) : d < -0.3 ? Math.floor(v) : Math.round(v));
/** Pixels from the end of a way it is driven by itself within which it goes straight onto the end. */
const ARRIVE = 6;
/** Pixels aside it looks to round a small thing met head on. */
const ROUND = 8;
/** Seconds of getting no nearer the end of its way before it plans again, and how many times. */
const STUCK_AFTER = 2;
const STUCK_MOST = 3;
/** How many stops past where it was last planned again it must get before being stopped counts afresh. */
const AGAIN_PAST = 8;
/** The most squares a search looks at when it plans again. */
const STUCK_SEARCH = 4000;

const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
/** Standing, its way on more than this off where it heads (radians), it turns where it stands first. */
const ALIGNED = 0.05;

/** What is asked of it in a step: the way to head, and how far it has left to go (none for the keys). */
interface Asked {
  readonly angle: number;
  readonly left: number;
  readonly keys: boolean;
  /** How far ahead the point it heads for is, driven by itself. */
  readonly aim?: number;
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
  /** The courses it has been driven along, the last seen. */
  /** How many times it has met something solid, and whether it is against something now. */
  readonly #knocked = { times: 0, now: false };
  readonly #courses: { seen: Course | null; n: number } = { seen: null, n: 0 };
  /** The way waited on (`asking.ts`): a drive's, or one planned on or again; its answer is what is done with it. */
  readonly #wanted = new Wanted<() => void>();
  /** The land its ways are looked for over: the country's, whose solid it waits for. */
  land: LandAsk = ALL_LAND;
  /** Its pace as its ground and its driver set it, and how fast that is changing; what it goes may be less, against something. */
  #pace = 0;
  #gather = 0;
  #turning = false;
  /** Whether it stands turning onto its way on (`#rails`); and where it is along its way's line while it is on it. */
  #pivoting = false;
  #rail: Rail | null = null;
  #was: Place;
  #told: Place;
  #bumped = false;
  readonly #bump: () => void;
  readonly #said: (text: string) => void;
  /** Why it stopped short of where it was sent, in a player's words; none while it goes, or where it got there. */
  #why: string | null = null;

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
    return this.#route?.goal ?? this.#wanted.to;
  }

  /** Why it stopped short of where it was sent, in a player's words (`STUCK`, `NEAREST`, or what its driver told it, `stopped`); none while it goes. */
  get why(): string | null {
    return this.#why;
  }

  /** It stopped short, and why, as its driver found (`abroad.ts`: no way at all): said, and kept for the bar. */
  stopped(why: string): void {
    this.#why = why;
    this.#said(why);
  }

  /** How its drive by itself is going (`OnWay`); null while it is not driven by itself. */
  get onWay(): OnWay | null {
    const r = this.#route;
    if (r === null) return null;
    if (r.course !== this.#courses.seen) [this.#courses.seen, this.#courses.n] = [r.course, this.#courses.n + 1];
    const along = this.#rail?.of === r.course ? this.#rail.at : r.course.where(this).along;
    return { course: this.#courses.n, along, joins: r.course.joins, line: r.course.line };
  }

  /** How many times it has come up against something solid (slid along it, gone round it, or stopped at it). */
  get knocks(): number {
    return this.#knocked.times;
  }

  /** Whether it is pulling up to turn round where it stands, or turning there (asked back the way it came, or its way turning back). */
  get turningRound(): boolean {
    return this.#turning;
  }
  /** Whether it stands turning where it stands: round, or onto its way on (setting off, at a corner kept as a point). */
  get turning(): boolean {
    return this.#turning || this.#pivoting;
  }

  /** How far it has to go along its way, in pixels (`wayLeftOf`); null while not driven by itself. What the bar counts down (`Trip`). */
  get wayLeft(): number | null {
    return this.#route === null ? null : wayLeftOf(this.#route, this);
  }

  /** Whether it stands on a drive by itself, its way on being looked for (`asking.ts`): the bar says so. */
  get waiting(): boolean {
    return this.#route !== null && this.#wanted.pending && this.speed === 0;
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
      this.#why = null;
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
    this.#why = null;
  }

  /**
   * It is driven by itself along stops, by a way planned for a trap (`trap-way.ts`) at once, at most
   * `most` squares a search, over land all there as it is read (a test's). Gives back the way planned,
   * null for none.
   */
  driveAlong(solid: Solid, stops: readonly Place[], most: number): Planned | null {
    const plan = drain(trapWayTo(solid, this.land, this, stops, most));
    this.#route = plan === null ? null : routeOf(solid, { plan, stops }, most, stops.at(-1) ?? this, null);
    return plan;
  }

  /**
   * It is driven by itself along a way being looked for off the frame (`find`, `asking.ts`: the way and
   * the stops it was planned along, or null for none), at most `most` squares a search: it draws up
   * meanwhile, its ring at `to`. `none` hears that none was found; `onward` looks for the way on where
   * the stops end short of `to`.
   */
  drive(
    solid: Solid,
    find: Search<Found | null>,
    most: number,
    to: Place,
    none: () => void = () => {},
    onward: Onward | null = null,
  ): void {
    this.#route = null;
    this.#why = null;
    this.#lookFor(
      find,
      (f) => {
        if (f === null) none();
        else this.#route = routeOf(solid, f, most, to, onward);
      },
      to,
    );
  }

  /**
   * Sent somewhere else while it drives itself: it keeps to the way it has until the new way is found, planned
   * from as far ahead on its course as it needs to stand (its course cut there), and joined on there. A place
   * behind it is turned round for once, there. Not driving itself, it is sent off as ever (`drive`).
   */
  redirect(solid: Solid, find: (from: Place) => Search<Found | null>, most: number, to: Place, none: () => void): void {
    const r = this.#route;
    if (r === null) return this.drive(solid, find({ x: this.x, y: this.y }), most, to, none, find);
    r.course.cutAhead((this.#pace * this.#pace) / (2 * DRIVE.brake) + 32);
    const cut: Route = {
      ...r,
      stops: [],
      base: 0,
      next: 0,
      stopsAt: [],
      whole: true,
      short: false,
      last: true,
      goal: to,
    };
    [this.#route, this.#why] = [cut, null];
    this.#lookFor(
      find(r.course.end),
      (f) => {
        if (this.#route !== cut) return;
        if (f === null) [this.#route, this.#why] = [null, null];
        if (f === null) return none();
        const on = routeOf(solid, f, most, to, f.short === true ? find : null);
        this.#route = this.#joined(cut, { ...on, stopsAt: f.plan.stopsAt.map((a) => cut.course.length + a) });
      },
      to,
    );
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
    this.#why = null;
    [this.x, this.y, this.drawX, this.drawY] = [x, y, x, y];
    this.#was = { x, y };
    this.#told = { x, y };
    [this.speed, this.#pace, this.#gather] = [0, 0, 0];
    this.#route = null;
    this.#wanted.drop();
    [this.#turning, this.#pivoting, this.#rail] = [false, false, null];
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
    this.#route?.course.tick();
    const asked = this.#ask(keys);
    const was = this.#keysWere;
    const held = keys.dx === was.dx && keys.dy === was.dy && this.#presses === was.presses;
    this.#keysWere = { dx: keys.dx, dy: keys.dy, presses: this.#presses };
    const asking: Asking = this.holdsRoad() ? (held ? "held" : "fresh") : "near";
    const pace = this.#reins.pace(this.x, this.y, paved(this.x, this.y), now);
    const [x, y, r, rail] = [this.x, this.y, this.#route, asked?.keys === false ? this.#rail : null];
    if (asked !== null && r !== null && rail !== null) this.#rails(solid, r, rail, asked, pace);
    else this.#steered(solid, asked === null ? 0 : this.#heading(asked, pace, now, asking));
    this.speed = Math.hypot(this.x - x, this.y - y) / STEP;
    if (this.#route !== null) this.#progress(solid);
  }

  /** How its way's corners are rounded for it (`trapRounding`), from where it is along its line: a corner it could round only tighter than it turns at a creep, kept as a point. */
  #rounding(r: Route): Rounding {
    return trapRounding(r.solid, (CREEP * 1.5) / DRIVE.turn, this.#rail?.of === r.course ? this.#rail.at : undefined);
  }

  /** Steered (by the keys, or back onto its way's line): its pace settles toward the pace wanted, and it goes as it heads. */
  #steered(solid: Solid, want: number): void {
    this.#settle(want);
    if (this.#arriving(solid)) this.#pace = Math.min(this.#pace, CREEP);
    else if (want === 0 && this.#pace < CREEP) this.#creep(solid);
    else this.#go(solid, Math.cos(this.head) * this.#pace * STEP, Math.sin(this.head) * this.#pace * STEP);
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
    // On its way's line with its corners rounded (`#rails`), the way that line goes on; off it, back onto it.
    this.#rail = railOn(this.#rail, r.course, this);
    const { angle, aim } = headingOf(r.course, this.#rail, this, aimAhead(this.#pace), this.#rounding(r));
    return { angle, left: this.#toEnd(r), keys: false, aim };
  }

  /**
   * Driven by itself on its way's line: along it at its pace, its corners rounded on arcs it can drive and
   * that keep clear of what stands by them (`Course.rounded`), heading as it goes; so it keeps to the ground its
   * way was found over, and never comes up against what that way keeps clear of. Standing with its way on
   * turned from where it heads (setting off, at a corner kept as a point, `sharpAt`), it turns where it stands
   * first: round, for a way back (`turningRound`).
   */
  #rails(solid: Solid, r: Route, rail: Rail, asked: Asked, pace: number): void {
    const off = wrap(asked.angle - this.head);
    // Only standing (set off, or come onto a corner it turns at): crawling onto that corner, it goes on to it first, never turning a hair short and again on it.
    this.#pivoting = this.#pace === 0 && Math.abs(off) > ALIGNED;
    if (this.#pivoting) {
      this.#turning ||= Math.abs(off) >= DRIVE.back;
      [this.#pace, this.#gather] = [0, 0];
      this.head = wrap(this.head + Math.max(-DRIVE.pivot * STEP, Math.min(DRIVE.pivot * STEP, off)));
      return;
    }
    this.#turning = false;
    this.#settle(this.#drivenPace(asked, pace));
    const how = this.#rounding(r);
    // At its least pace, a corner it turns at within a pixel is come to at once: it turns on it, never a hair short.
    const next = r.course.ahead(rail.at, this.#pace * STEP, how);
    const sharp = r.course.sharpAt(rail.at, this.#pace > LEAST ? next : Math.max(next, rail.at + 1), how);
    const at = Math.min(sharp ?? next, r.course.length);
    const [p, x, y] = [r.course.rounded(at, how), this.x, this.y];
    this.#go(solid, p.x - x, p.y - y);
    // Come up against something after all (the land changed under it): off its line, it heads back onto it.
    this.#rail = Math.hypot(this.x - p.x, this.y - p.y) > 1e-6 ? null : Object.assign(rail, { at });
    if (Math.hypot(p.x - x, p.y - y) > 1e-6) this.head = Math.atan2(p.y - y, p.x - x);
    if (sharp !== null) [this.#pace, this.#gather] = [0, 0];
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
    const turn = turnAt(this.#pace);
    this.head = wrap(this.head + Math.max(-turn * STEP, Math.min(turn * STEP, off)));
    // Kept on a road, it slows only as much as the road's bend ahead asks, and at once.
    if (asked.keys) {
      const most = Math.max(DRIVE.off / 2, helped?.most ?? Infinity);
      if (this.#pace > most)
        [this.#pace, this.#gather] = [Math.max(most, this.#pace - DRIVE.bend * STEP), Math.min(0, this.#gather)];
      return Math.min(pace, most);
    }
    return this.#drivenPace(asked, pace);
  }

  /**
   * Driven by itself, the pace it wants: every corner of its way as it is rounded (`bendPace`: a corner kept as
   * a point, at a creep, to stand and turn at), braked for from here, and to stand at the end of its way. Faster
   * than the way ahead allows, it brakes now, at its brake's rate, as the road's help does for the keys: what
   * `bendPace` counts on is braking, not easing toward a slower pace.
   */
  #drivenPace(asked: Asked, pace: number): number {
    const r = this.#route;
    const reach = (this.#pace * this.#pace) / (2 * DRIVE.brake) + 64;
    const how = r === null ? undefined : this.#rounding(r);
    const ahead = r === null ? Infinity : r.course.bendPace(this, reach, arcPace, brakedFrom, CUT, how);
    const most = Math.max(LEAST, ahead);
    if (this.#pace > most)
      [this.#pace, this.#gather] = [Math.max(most, this.#pace - DRIVE.brake * STEP), Math.min(0, this.#gather)];
    return Math.max(LEAST, Math.min(pace, ahead, brakedFrom(0, asked.left)));
  }

  /** Its pace settles toward the pace wanted, eased in and out, quicker to standing. */
  #settle(want: number): void {
    const w = want === 0 ? STOPS : SETTLE;
    this.#gather += (w * w * (want - this.#pace) - 2 * w * this.#gather) * STEP;
    this.#pace += this.#gather * STEP;
    if (this.#pace < 0) [this.#pace, this.#gather] = [0, 0];
    // Driven by itself, it never comes to its way's end faster than it can stand there.
    const r = this.#route;
    if (r !== null && !this.#turning) this.#pace = Math.min(this.#pace, Math.max(LEAST, brakedFrom(0, this.#toEnd(r))));
  }

  /** Within its last few pixels of a way it is driven by itself, it goes straight onto the way's end (a whole pixel) and stands there. Gives back whether it did. */
  #arriving(solid: Solid): boolean {
    const r = this.#route;
    if (r === null || r.course.left(this) > ARRIVE) return false;
    const end = r.course.end;
    const d = Math.hypot(end.x - this.x, end.y - this.y);
    // Braking on to its end, never faster than it can stand there: no jolt at the last pixel.
    this.#pace = Math.max(LEAST, Math.min(this.#pace, brakedFrom(0, d)));
    const go = Math.min(d, this.#pace * STEP);
    if (d > 1e-6 && !this.#to(solid, this.x + ((end.x - this.x) / d) * go, this.y + ((end.y - this.y) / d) * go))
      return false;
    // On its end: there, unless its way on is being found (it waits there for it).
    if (Math.hypot(end.x - this.x, end.y - this.y) < 1e-6 && !this.#wanted.pending) this.#atEnd();
    return true;
  }

  /**
   * How far it has to go to its way's end, what it brakes to stand there by: on its line (`#rails`), the length of
   * that line left, which it drives; off it, along the way, and within a corner's length of the end (`LAST_CORNER`)
   * straight there where that is shorter, as it rounds that corner on its own arc. Not further back: a way that
   * passes by its end and comes round to it is driven round.
   */
  #toEnd(r: Route): number {
    if (this.#rail?.of === r.course) return Math.max(0, r.course.length - this.#rail.at);
    const [end, left] = [r.course.end, r.course.left(this)];
    return left > LAST_CORNER ? left : Math.min(left, Math.hypot(end.x - this.x, end.y - this.y));
  }

  /** At the end of its way it stands: there, where the way led all the way; else as near as it gets, and it says so. */
  #atEnd(): void {
    const r = this.#route;
    [this.#pace, this.#gather, this.#route] = [0, 0, null];
    if (r !== null && (!r.whole || r.short)) this.stopped(NEAREST);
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
      [this.#bumped, this.#knocked.now] = [false, false];
      return;
    }
    // Met something: a knock, once for each time it comes up against it.
    if (!this.#knocked.now) this.#knocked.times++;
    this.#knocked.now = true;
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

  /**
   * How many of a way's stops it has passed: those its course reaches at or behind how far along it it
   * has come (and a few pixels on, where it stands at one). By how far it has come, which only grows on a
   * course and through every join; never by which stop is nearest it (a road doubles back).
   */
  #passed(r: Route): number {
    return r.base + passedOf(r.stopsAt, r.course.where(this).along + AT_STOP);
  }

  /**
   * A way that leads only part of the way, planned on from its end along the stops still ahead, and
   * joined after it; where that gets on no further, this way's end is as near as it gets. A way whose
   * stops all lie behind it but end short of where it was sent: the way on from its end (`onward`), the
   * far town's part come by now. Each is planned from the end of the way it has, never from where it
   * is: when the answer comes changes only whether it waits at that end, never the line it drives.
   */
  #planOn(r: Route): void {
    const end = r.course.end;
    if (r.whole) {
      const onward = r.onward;
      if (onward === null) r.last = true;
      else
        this.#lookFor(
          onward(end),
          (f) => {
            if (this.#route !== r) return;
            if (f === null || f.plan.reached === 0) r.last = true;
            else
              // What it has learned on this drive (where it was stopped, how often) goes on with it.
              this.#route = this.#joined(r, {
                ...routeOf(r.solid, f, r.most, r.goal, f.short === true ? onward : null),
                stopsAt: f.plan.stopsAt.map((a) => r.course.length + a),
                stopped: r.stopped,
                again: r.again,
              });
          },
          null,
        );
      return;
    }
    const next = r.stops[r.next];
    const toNext = (p: Place): number => (next === undefined ? 0 : Math.hypot(p.x - next.x, p.y - next.y));
    // Looked for off the frame while it drives on along this way, over what it has learned on this drive (where it was stopped).
    this.#lookFor(
      trapWayTo(r.solid, this.land, end, r.stops.slice(r.next), Math.max(r.most, STUCK_SEARCH)),
      (plan) => {
        if (this.#route !== r) return;
        // Getting on: past more of its stops, cut for its length (clear on), or nearer the next of them than this way's end is.
        const on = plan !== null && (plan.reached > 0 || plan.cut || toNext(plan.course.end) < toNext(end) - SQUARE);
        if (plan === null || !on) r.last = true;
        // Getting on: how near it has come is judged afresh along the longer way.
        else
          this.#route = this.#joined(r, {
            ...r,
            course: plan.course,
            whole: plan.whole === "whole",
            cut: plan.cut,
            next: r.next + plan.reached,
            stopsAt: [...r.stopsAt, ...plan.stopsAt.map((a) => r.course.length + a)],
            nearest: Infinity,
            lost: 0,
          });
      },
      null,
    );
  }

  /** The way on (`on`, its course setting off from where this way's ends), joined after this way's course: one line, driven on along. */
  #joined(r: Route, on: Route): Route {
    r.course.join(on.course);
    return { ...on, course: r.course };
  }

  /** Along its way: getting no nearer its end for two seconds, it plans again from here with what stopped it counted solid; after three times, it stops and says so. */
  #progress(solid: Solid): void {
    const r = this.#route;
    // A way being looked for (planned on, or again) comes before anything more is judged.
    if (r === null || this.#wanted.pending) return;
    // Well past where it was last stopped, it is getting on: what stops it later is a fresh trouble, not the same.
    if (r.again > 0 && this.#passed(r) >= r.againAt + AGAIN_PAST) r.again = 0;
    const left = r.course.left(this);
    // A way that leads only part of the way is planned on before its end, never stopped at in silence:
    // well before it, where it was cut for its length (a long road), its land asked for as it comes.
    if (!r.last && (!r.whole || r.short) && left < PLAN_AHEAD) {
      this.#planOn(r);
      return;
    }
    if (left < r.nearest - 4) [r.nearest, r.lost] = [left, 0];
    else r.lost += STEP;
    if (r.lost < STUCK_AFTER) return;
    if (r.again >= STUCK_MOST) {
      this.#route = null;
      this.stopped(STUCK);
      return;
    }
    // Planned again on what it is driven over, and every place it has been stopped on this way.
    const stopped = [...r.stopped, { x: this.x + Math.cos(this.head) * 10, y: this.y + Math.sin(this.head) * 10 }];
    const blocking = stopped.reduce<Solid>((under, at) => new Stuck(under, at), solid);
    const [from, here] = [this.#passed(r), { x: this.x, y: this.y }];
    // From where it was last planned again, nothing passed since, it would only find the same way: it says so, and stops.
    const t = r.tried;
    if (t !== null && t.passed === from && Math.hypot(here.x - t.at.x, here.y - t.at.y) < AT_STOP) {
      [this.#route] = [null];
      return this.stopped(STUCK);
    }
    this.#lookFor(
      trapWayTo(blocking, this.land, { x: this.x, y: this.y }, r.stops.slice(from), STUCK_SEARCH),
      (plan) => {
        if (this.#route !== r) return;
        this.#route = plan === null ? null : triedAgain(r, plan, { from, blocking, stopped, here });
        if (plan === null) this.stopped(STUCK);
      },
      null,
    );
  }
}

/**
 * How far from the end of a way that leads only part of the way (cut for its length, `trap-way.ts`,
 * `REACH`; as far as a search reached; or short of a far town whose part had not come) it plans on from
 * that end, in pixels: three seconds at a road's pace (216 tiles at 72), for the next stretch's land to
 * come and its way to be found while it drives on, and the bends past that end to be known before it
 * must brake for them.
 */
const PLAN_AHEAD = DRIVE.road * 3;
/** How far before its way's end a corner is rounded on the way in (`#toEnd`), in pixels: two of its course's reach. */
const LAST_CORNER = 128;
/** Within this many pixels of a stop it stands at it: the stop is behind it. */
const AT_STOP = 24;

/** What a player reads when the trap could not get on: plain, and what to do. */
export const STUCK = "The trap is stuck. Get down and walk on.";
/** What a player reads when no way a trap can take goes nearer where it was sent. */
export const NEAREST = "The trap can get no nearer. Get down and walk on.";
