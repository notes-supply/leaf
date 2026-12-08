/**
 * A drive in the pony trap watched frame by frame as its rider sees it (`test/drives.ts`), from the moment it
 * first moves: where it goes against its way's lanes and roads as the land lays them (not against the trap's
 * own line), every frame it stands, turns where it stands or crawls, each with its reason, every slowing,
 * every bump, and the count of its way left.
 */
import type { Place } from "@sequoia-leaf/factory";

import { DRIVE } from "../src/figure/feel.ts";
import type { OnWay } from "../src/figure/trap-way.ts";

/** What a rider saw on a drive, from setting off to its end. */
export interface Rider {
  /**
   * The furthest it went off its way's lanes and roads, in pixels: off the line the land lays them on
   * (`placeWay`, its needles taken out: `withoutNeedles`), once it has come onto them; apart, the furthest
   * crossing a square (within `SQUARE` of a square's middle on that line, where its roads end by the well,
   * which it crosses from the road in to the road out). And the frames it moved against that line (more
   * than a third of a turn off the way it runs), not turning where it stands.
   */
  readonly off: number;
  readonly offSquare: number;
  readonly against: number;
  /** Frames it stood mid-drive with no search to wait on, not turning where it stands: a fault. */
  readonly stood: number;
  /** Frames it stood turning where it stands: onto its way on at a corner it cannot round (`pivots`), and round where its way turns back (`rounds`). */
  readonly pivots: number;
  readonly rounds: number;
  /**
   * Frames it crawled (under `CRAWL`, not speeding up), by what it crawled onto: a point it turns at where
   * it stands (`creeps`), its end or the end of the way it has, to wait there (`creepsEnd`), or neither, a
   * fault (`creepsElse`).
   */
  readonly creeps: number;
  readonly creepsEnd: number;
  readonly creepsElse: number;
  /** Times it slowed to nothing and turned where it stood, whatever the angle; of them, round where its way turns back on itself; and where each was (a tile, "back" for round). */
  readonly turns: number;
  readonly turnsBack: number;
  readonly turnsAt: readonly string[];
  /** Times it stood mid-drive waiting for its way on (the bar saying so), and the longest, in seconds. */
  readonly waits: number;
  readonly longest: number;
  /** The most it went faster than the bends of its way allowed, in pixels a second. */
  readonly fast: number;
  /**
   * The hardest it slowed on its way, in pixels a second each second, every frame but those it came up
   * against something; how often it came up against something solid (`Trap.knocks`); and the hardest it
   * slowed in its last slowing, from the last frame it went faster than `MOVING` to standing at its end:
   * a frame from 59 px/s to standing is a stop of 3,540.
   */
  readonly brake: number;
  readonly bumps: number;
  readonly stop: number;
  /**
   * Frames it was more than `OFF_ROAD` off every lane and road (`beyondRoads`) once it had come onto those
   * of its way (within `ON_WAY` of its line, on their ground), but within `NEAR_END` of its end, where it
   * may leave them for its place; the longest such run, in seconds; and how long it took to come onto them,
   * in seconds. A frame within `OFF_ROAD` of a lane's or road's ground is not counted off it: a corner
   * rounded on its arc goes a little past the edge.
   */
  readonly offRoad: number;
  readonly offLongest: number;
  readonly toRoad: number;
  /**
   * Sent elsewhere mid-drive (a press), the longest it took to come onto its new way (within `ON_WAY` of its
   * line, going along it), in seconds: braking from its pace, and turning round where the new place is behind
   * it. Off and against its way are judged again from then.
   */
  readonly toWay: number;
  /** How often the count of its way left (`Trap.wayLeft`, the bar's) went up by more than `RISE` with no way joined on (`OnWay.joins`) and no new course. */
  readonly rises: number;
  /** Where each worst was (the tile, and its speeds there), and the first frame against its way: for its reason to be found. */
  readonly at: Readonly<Record<Worst, string>>;
}

/** The worsts whose place is kept (`Rider.at`). */
type Worst = "off" | "against" | "fast" | "brake" | "stop";

/** A bend of a drive's way, and the fastest a trap may pass it (`allowedFor`). */
interface Bend {
  readonly at: Place;
  readonly allowed: number;
}

/** Within this of its end, a drive may leave the lanes and roads for its place; and how far beyond a line's breadth it is off it (a corner rounded on its arc goes a little past). */
export const NEAR_END = 8 * 16;
export const OFF_ROAD = 16;
/** Within this of its way's line, in pixels, a lane or road is its way's: three tiles, a road's breadth and the wander of its edge. */
const ON_WAY = 48;
/** How much the count of its way left may go up at once, in pixels, for a step's flicker: a tile. */
const RISE = 16;
/** Within this of a square's middle on its way's line, in pixels, it is crossing the square: four tiles. */
const SQUARE = 64;
/** Pixels a second under which it is creeping or standing, its way across the ground not judged; and under which it crawls. */
const MOVING = 30;
const CRAWL = 8;
/**
 * Where it is along its way's line is looked for from a little behind the furthest it has come (`BACK`) to
 * some way ahead (`LOOK`), in pixels; of the points of the line within `TIE` of the nearest, one whose
 * stretch runs the way it moves, and of those the one as far along as it moved: a way that runs out and back
 * along one road is told by where it has come, not by which arm is nearer by a hair; and just past a sharp
 * corner it rounds inside the road's own point, the arm it goes along is not taken for the arm it came
 * along, which is nearer.
 */
const [BACK, LOOK, TIE] = [8, 256, 24];

/** The tile a place is on, as words. */
const tileOf = (p: Place): string => `${Math.floor(p.x / 16)},${Math.floor(p.y / 16)}`;

/** How far a place is from a way's line (points), in pixels. */
function fromWay(way: readonly Place[], p: Place): number {
  let near = Number.POSITIVE_INFINITY;
  for (let k = 1; k < way.length; k++) {
    const [a, b] = [way[k - 1], way[k]];
    if (a === undefined || b === undefined) continue;
    near = Math.min(near, footOn(a, b, p).far);
  }
  return near;
}

/** The foot of a place on a stretch: how far along the stretch it is (a share), and how far from it, in pixels. */
function footOn(a: Place, b: Place, p: Place): { readonly t: number; readonly far: number } {
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / Math.max(1e-9, dx * dx + dy * dy)));
  return { t, far: Math.hypot(p.x - (a.x + dx * t), p.y - (a.y + dy * t)) };
}

/** How far a place is from the ground of a lane, road or square (`roadsOf`, the land as it is laid): 0 on it, `OFF_ROAD` and more where none is within that. */
export function beyondRoads(paved: (x: number, y: number) => boolean, p: Place): number {
  if (paved(p.x, p.y)) return 0;
  const near = [-OFF_ROAD, 0, OFF_ROAD].some((dx) => [-OFF_ROAD, 0, OFF_ROAD].some((dy) => paved(p.x + dx, p.y + dy)));
  return near ? OFF_ROAD : OFF_ROAD + 1;
}

/** The length a bend of a way is judged over either side of it, the step its line is sampled at, and how far off its line through a bend a trap may be, in pixels. */
const [BEND_OVER, BEND_STEP, BEND_TOLERANCE] = [96, 24, 8];

/**
 * The fastest a trap takes an arc of radius `r` staying within `BEND_TOLERANCE` of it over the bend's
 * length (both sides of it): its own tightest arc at a pace is `DRIVE.turn` radians a second, and never
 * tighter than `DRIVE.circle`; the arc it cannot make is missed by the difference of the two sagittas.
 * Any pace where even its circle stays within that.
 */
function allowedFor(r: number): number {
  const slack = (BEND_TOLERANCE * 8) / (2 * BEND_OVER) ** 2;
  return 1 / r - 1 / DRIVE.circle <= slack ? Number.POSITIVE_INFINITY : DRIVE.turn / (1 / r - slack);
}

/** A line of points sampled every `step` pixels along its whole length, from its first point: the same spacing across its points as between them. */
function sampled(points: readonly Place[], step: number): Place[] {
  const out: Place[] = [];
  let next = 0;
  for (let i = 0; i + 1 < points.length; i++) {
    const [a, b] = [points[i], points[i + 1]];
    if (a === undefined || b === undefined) continue;
    const d = Math.hypot(b.x - a.x, b.y - a.y);
    for (; next <= d; next += step) {
      const k = d > 0 ? next / d : 0;
      out.push({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k });
    }
    next -= d;
  }
  return out;
}

/**
 * The bends of a way of points (pixels), each with the fastest a trap may pass it, worked out here from
 * the way's own line, not the trap's: its line sampled every `BEND_STEP` pixels along its whole length,
 * the turn from the `BEND_OVER` pixels before each sample to the `BEND_OVER` after taken as an arc of that
 * length, at the pace a trap keeps within a few pixels of it (`allowedFor`); of each run of samples that
 * bend, the slowest, judged at the line's own sharpest corner within half a bend's length of it (a hairpin's
 * tip, where a trap stands and turns), not a sample some pixels short of it. A line that steps from tile to
 * tile is not a run of sharp corners: the steps cancel over the length.
 */
export function bendsOf(points: readonly Place[]): Bend[] {
  const samples = sampled(points, BEND_STEP);
  const span = BEND_OVER / BEND_STEP;
  // Over a hairpin, the samples a span apart either side of the tip lie on each other: no way at all, not a turn.
  const dir = (i: number): number => {
    const [a, b] = [samples[i], samples[i + span]];
    return a === undefined || b === undefined || Math.hypot(b.x - a.x, b.y - a.y) < BEND_STEP
      ? Number.NaN
      : Math.atan2(b.y - a.y, b.x - a.x);
  };
  const out: Bend[] = [];
  let run: Bend | null = null;
  for (let i = span; i + span < samples.length; i++) {
    const t = dir(i) - dir(i - span);
    const turn = Math.abs(Math.atan2(Math.sin(t), Math.cos(t)));
    const allowed = Number.isNaN(turn) || turn < 0.05 ? Number.POSITIVE_INFINITY : allowedFor(BEND_OVER / turn);
    const at = samples[i];
    if (Number.isFinite(allowed) && at !== undefined) {
      if (run === null || allowed < run.allowed) run = { at, allowed };
    } else if (run !== null) {
      out.push(run);
      run = null;
    }
  }
  if (run !== null) out.push(run);
  return out.map((b) => ({ at: cornerNear(points, b.at), allowed: b.allowed }));
}

/** The line's sharpest corner within half a bend's length (`BEND_OVER`) of a place, where one turns by more than half a radian; else the place. */
function cornerNear(points: readonly Place[], at: Place): Place {
  let [best, near] = [0.5, at];
  for (let k = 1; k + 1 < points.length; k++) {
    const [a, p, b] = [points[k - 1], points[k], points[k + 1]];
    if (a === undefined || p === undefined || b === undefined || Math.hypot(p.x - at.x, p.y - at.y) > BEND_OVER / 2)
      continue;
    const t = Math.atan2(b.y - p.y, b.x - p.x) - Math.atan2(p.y - a.y, p.x - a.x);
    const turn = Math.abs(Math.atan2(Math.sin(t), Math.cos(t)));
    if (turn > best) [best, near] = [turn, p];
  }
  return near;
}

/** A trap as the watch reads it, each frame. */
export interface Seen {
  readonly x: number;
  readonly y: number;
  readonly speed: number;
  readonly waiting: boolean;
  readonly turningRound: boolean;
  readonly turning: boolean;
  readonly knocks: number;
  readonly onWay: OnWay | null;
  readonly wayLeft: number | null;
}

/** Where a trap is along its way's lanes and roads: how far along their line, on which stretch of it, how far from it, and which way it runs there. */
interface Match {
  readonly along: number;
  readonly stretch: number;
  readonly far: number;
  readonly runs: number;
}

/** Its way's lanes and roads as the land lays them: the line (pixels), how far along it each point is, and the squares' middles on it. */
interface LandWay {
  readonly line: readonly Place[];
  readonly at: readonly number[];
  readonly squares: readonly Place[];
}

/** A way's line of points (pixels), with how far along it each point is, and which of `middles` (squares' middles) are points of it. */
function landWay(line: readonly Place[], middles: readonly Place[]): LandWay {
  const at = line.map(() => 0);
  for (let k = 1; k < line.length; k++) {
    const [a, b] = [line[k - 1], line[k]];
    at[k] = (at[k - 1] ?? 0) + (a === undefined || b === undefined ? 0 : Math.hypot(b.x - a.x, b.y - a.y));
  }
  const squares = middles.filter((m) => line.some((p) => p.x === m.x && p.y === m.y));
  return { line, at, squares };
}

/** A drive watched frame by frame as its rider sees it (`Rider`), from the moment it first moves. */
export class Watch {
  readonly #seen = {
    off: 0,
    offSquare: 0,
    against: 0,
    stood: 0,
    pivots: 0,
    rounds: 0,
    creeps: 0,
    creepsEnd: 0,
    creepsElse: 0,
    turns: 0,
    turnsBack: 0,
    waits: 0,
    longest: 0,
    fast: 0,
    brake: 0,
    bumps: 0,
    stop: 0,
    offRoad: 0,
    offLongest: 0,
    toRoad: 0,
    toWay: 0,
    rises: 0,
  };
  readonly #at: Record<Worst, string> = { off: "", against: "", fast: "", brake: "", stop: "" };
  /** The count of its way left at the last frame, on which course, after how many ways joined on. */
  #left: { readonly at: number; readonly course: number; readonly joins: number } | null = null;
  /** The hardest frame of its slowing since it last went faster than `MOVING`: braking on its way once it goes on, else its stop at its end. */
  #drop = 0;
  /** In a turn where it stands (since it stood turning, until it goes faster than `MOVING`), and whether it turned round in it; and where each turn was. */
  #turn: { back: boolean } | null = null;
  readonly #turnsAt: string[] = [];
  /** The frames of the crawl it is in. */
  #crawl = 0;
  #knocks: number | null = null;
  #was: { x: number; y: number; speed: number } | null = null;
  #moved = false;
  #waiting = 0;
  /** Frames since it set off, whether it has come onto a lane or road of its way, and the run of frames it has been off them since. */
  #frames = 0;
  #onRoads = false;
  #offRun = 0;
  /** The furthest it has come along its way's lanes and roads (`LandWay`), in pixels, and on which stretch of their line; null until it has come onto them. */
  #along: number | null = null;
  #stretch = 1;
  /** The frame it was sent elsewhere, until it has come onto its new way. */
  #pressed: number | null = null;
  /** The bend it comes to next (`bends`), and how near it has come to it, at what speed. */
  #bend = 0;
  #nearest = { far: Number.POSITIVE_INFINITY, speed: 0 };
  #to: Place;
  #way: LandWay;
  readonly #middles: readonly Place[];
  /** The bends of its course's line, worked out here (`bendsOf`), and which course and join they were worked out for. */
  #bends: readonly Bend[] = [];
  #line: { readonly course: number; readonly joins: number } | null = null;

  /** A drive to `to` by `way`, its lanes and roads as the land lays them (pixels); `middles`, the squares' middles (pixels). */
  constructor(to: Place = { x: 0, y: 0 }, way: readonly Place[] = [], middles: readonly Place[] = []) {
    [this.#to, this.#middles] = [to, middles];
    this.#way = landWay(way, middles);
  }

  /** Sent elsewhere mid-drive (a press): judged by the new place's way once it has come onto it. */
  sentTo(to: Place, way: readonly Place[]): void {
    [this.#to, this.#way, this.#along, this.#stretch] = [to, landWay(way, this.#middles), null, 1];
    this.#pressed = this.#frames;
  }

  get seen(): Rider {
    // A crawl still going at the end, onto nothing that came.
    return {
      ...this.#seen,
      stop: this.#drop,
      creepsElse: this.#seen.creepsElse + this.#crawl,
      turnsAt: [...this.#turnsAt],
      at: { ...this.#at },
    };
  }

  frame(t: Seen, beyond: number): void {
    const was = this.#was ?? t;
    this.#was = { x: t.x, y: t.y, speed: t.speed };
    const s = this.#seen;
    const way = t.onWay;
    // Knocks from the first frame, setting off too.
    const knocked = this.#knocks !== null && t.knocks > this.#knocks;
    if (knocked) s.bumps += t.knocks - (this.#knocks ?? 0);
    this.#knocks = t.knocks;
    this.#moved ||= t.speed > 0 && way !== null;
    if (!this.#moved) return;
    this.#frames++;
    this.#slowing(was.speed, t, knocked);
    this.#road(t, beyond);
    this.#rise(t.wayLeft, way, t.waiting);
    if (way !== null) this.#lineOf(way);
    this.#bendPassed(t);
    this.#onLine(t, was);
    this.#crawled(t, was.speed);
    this.#standing(t);
  }

  /** Every frame's slowing (but against something): braking on its way where it goes on faster than `MOVING`, else its stop at its end. */
  #slowing(was: number, t: Seen, knocked: boolean): void {
    const s = this.#seen;
    const slowed = knocked ? 0 : Math.max(0, was - t.speed) * 60;
    const here = `${tileOf(t)} ${Math.round(was)}→${Math.round(t.speed)}`;
    if (slowed > this.#drop) [this.#drop, this.#at.stop] = [slowed, here];
    if (t.speed <= MOVING) return;
    if (this.#drop > s.brake) [s.brake, this.#at.brake] = [this.#drop, this.#at.stop];
    [this.#drop, this.#at.stop] = [0, ""];
  }

  /** Standing: turning where it stands (a corner, or round), waiting for its way on (the bar says so), or a fault. */
  #standing(t: Seen): void {
    const s = this.#seen;
    if (t.speed > MOVING) this.#turn = null;
    if (t.speed === 0 && t.turning) {
      if (t.turningRound) s.rounds++;
      else s.pivots++;
      if (this.#turn === null) [this.#turn, s.turns] = [{ back: false }, this.#turnsAt.push(tileOf(t))];
      if (t.turningRound && !this.#turn.back) {
        [this.#turn.back, s.turnsBack] = [true, s.turnsBack + 1];
        this.#turnsAt[this.#turnsAt.length - 1] += " back";
      }
    }
    if (t.speed > 0 || t.turning || t.onWay === null) this.#waiting = 0;
    else if (t.waiting) {
      if (this.#waiting++ === 0) s.waits++;
      s.longest = Math.max(s.longest, this.#waiting / 60);
    } else s.stood++;
  }

  /** A crawl (under `CRAWL`, not speeding up), told by what it ends in: standing turning, standing at its end or to wait there, or neither. */
  #crawled(t: Seen, was: number): void {
    if (t.speed > 0 && t.speed < CRAWL && t.speed <= was) {
      this.#crawl++;
      return;
    }
    if (this.#crawl === 0) return;
    const s = this.#seen;
    const atEnd = t.waiting || t.wayLeft === null || t.wayLeft <= 16;
    if (t.speed === 0 && t.turning) s.creeps += this.#crawl;
    else if (t.speed === 0 && atEnd) s.creepsEnd += this.#crawl;
    else s.creepsElse += this.#crawl;
    this.#crawl = 0;
  }

  /** The count of its way left going up, with no way joined on and on the same course, not waiting for one. */
  #rise(left: number | null, way: OnWay | null, waiting: boolean): void {
    const was = this.#left;
    const same = was !== null && way !== null && way.course === was.course && way.joins === was.joins;
    if (left !== null && was !== null && same && !waiting && left > was.at + RISE) this.#seen.rises++;
    this.#left = left === null || way === null ? null : { at: left, course: way.course, joins: way.joins };
  }

  /** On its way's lanes and roads, or off every lane and road once it had come onto those (not near its end). */
  #road(t: Place, beyond: number): void {
    const s = this.#seen;
    const line = this.#way.line;
    if (!this.#onRoads && beyond <= 0 && (line.length === 0 || fromWay(line, t) <= ON_WAY))
      [this.#onRoads, s.toRoad] = [true, this.#frames / 60];
    const off = this.#onRoads && beyond > OFF_ROAD && Math.hypot(t.x - this.#to.x, t.y - this.#to.y) > NEAR_END;
    this.#offRun = off ? this.#offRun + 1 : 0;
    if (off) [s.offRoad, s.offLongest] = [s.offRoad + 1, Math.max(s.offLongest, this.#offRun / 60)];
  }

  /**
   * How far off its way's lanes and roads it is, and whether against them, once it has come onto them and but
   * within `NEAR_END` of its end, where it leaves them for its place: where it is along them looked for ahead
   * of where it has come.
   */
  #onLine(t: Seen, was: Place): void {
    if (!this.#onRoads || this.#way.line.length < 2) return;
    const moved = Math.hypot(t.x - was.x, t.y - was.y);
    const going = Math.atan2(t.y - was.y, t.x - was.x);
    const m = this.#match(t, going, moved);
    if (m === null) return;
    // Sent elsewhere: on its new way once within `ON_WAY` of its line and going along it.
    if (this.#pressed !== null) {
      if (m.nearest > ON_WAY || t.speed <= MOVING || Math.cos(m.runs - going) <= 0) return void (this.#along = null);
      this.#seen.toWay = Math.max(this.#seen.toWay, (this.#frames - this.#pressed) / 60);
      this.#pressed = null;
    }
    this.#along = Math.max(this.#along ?? 0, m.along);
    if (Math.hypot(t.x - this.#to.x, t.y - this.#to.y) <= NEAR_END) return;
    const s = this.#seen;
    const square = this.#way.squares.some((q) => Math.hypot(t.x - q.x, t.y - q.y) < SQUARE);
    // Off them: how far from the nearest point of their line.
    if (square) s.offSquare = Math.max(s.offSquare, m.nearest);
    else if (m.nearest > s.off) [s.off, this.#at.off] = [m.nearest, tileOf(t)];
    if (t.speed <= MOVING || t.turning || moved === 0) return;
    const off = Math.abs(Math.atan2(Math.sin(going - m.runs), Math.cos(going - m.runs)));
    if (off <= (2 * Math.PI) / 3) return;
    if (s.against++ === 0) this.#at.against = `${tileOf(t)} ${Math.round(t.speed)}`;
  }

  /**
   * Where it is along its way's lanes and roads: of the points of the line from `BACK` behind the furthest it
   * has come to `LOOK` ahead (the whole line, the first time), the nearest; of those within `TIE` of that, one
   * whose stretch runs the way it moves (`going`), and of those the one as far along as it moved. How far it
   * is from there, and which way the line runs there; and how far from the nearest.
   */
  #match(p: Place, going: number, moved: number): (Match & { readonly nearest: number }) | null {
    const { line, at } = this.#way;
    const first = this.#along === null;
    const [from, to] = first
      ? [0, Number.POSITIVE_INFINITY]
      : [(this.#along ?? 0) - BACK, (this.#along ?? 0) + LOOK + moved];
    // From the stretch it was on, back to the first that reaches `from`, and on until past `to`.
    let k = first ? 1 : this.#stretch;
    while (k > 1 && (at[k - 1] ?? 0) > from) k--;
    const seen: Match[] = [];
    for (; k < line.length && (at[k - 1] ?? 0) <= to; k++) {
      const [a, b, sa, sb] = [line[k - 1], line[k], at[k - 1] ?? 0, at[k] ?? 0];
      if (a === undefined || b === undefined || sb < from) continue;
      // Its foot on the stretch, kept within what is looked at.
      const along = Math.max(from, Math.min(to, sa + (sb - sa) * footOn(a, b, p).t));
      const share = sb > sa ? (along - sa) / (sb - sa) : 0;
      const far = Math.hypot(p.x - (a.x + (b.x - a.x) * share), p.y - (a.y + (b.y - a.y) * share));
      seen.push({ along, stretch: k, far, runs: Math.atan2(b.y - a.y, b.x - a.x) });
    }
    const nearest = Math.min(...seen.map((c) => c.far));
    const wanted = (this.#along ?? 0) + moved;
    const tied = seen.filter((c) => c.far <= nearest + TIE);
    const ahead = moved > 0 ? tied.filter((c) => Math.cos(c.runs - going) > 0) : [];
    const near = ahead.length > 0 ? ahead : tied;
    const m = near.reduce<Match | null>(
      (best, c) => (best === null || Math.abs(c.along - wanted) < Math.abs(best.along - wanted) ? c : best),
      null,
    );
    if (m === null) return null;
    this.#stretch = m.stretch;
    return { ...m, nearest };
  }

  /** Its course's bends, worked out again whenever its course changes or a way is joined on. */
  #lineOf(way: OnWay): void {
    const was = this.#line;
    if (was !== null && was.course === way.course && was.joins === way.joins) return;
    this.#line = { course: way.course, joins: way.joins };
    [this.#bends, this.#bend, this.#nearest] = [bendsOf(way.line), 0, { far: Number.POSITIVE_INFINITY, speed: 0 }];
  }

  /** Each bend of its way as it passes it: its speed at its nearest against the bend's own pace; one it never comes near is passed for the next. */
  #bendPassed(t: { x: number; y: number; speed: number }): void {
    for (;;) {
      const [b, next] = [this.#bends[this.#bend], this.#bends[this.#bend + 1]];
      if (b === undefined) return;
      const d = Math.hypot(t.x - b.at.x, t.y - b.at.y);
      if (d < this.#nearest.far) this.#nearest = { far: d, speed: t.speed };
      const past = this.#nearest.far < 64 && d > this.#nearest.far + 8;
      const skipped = next !== undefined && Math.hypot(t.x - next.at.x, t.y - next.at.y) < d && this.#nearest.far >= 64;
      if (!past && !skipped) return;
      if (past && this.#nearest.speed - b.allowed > this.#seen.fast)
        [this.#seen.fast, this.#at.fast] = [
          this.#nearest.speed - b.allowed,
          `${tileOf(b.at)} ${Math.round(this.#nearest.speed)}`,
        ];
      [this.#bend, this.#nearest] = [this.#bend + 1, { far: Number.POSITIVE_INFINITY, speed: 0 }];
    }
  }
}

/** What the riders of a batch saw, at worst and in all. */
export function ridersSaw(all: readonly Rider[]): Rider {
  const most = (f: (r: Rider) => number): number => Math.max(0, ...all.map(f));
  const sum = (f: (r: Rider) => number): number => all.reduce((n, r) => n + f(r), 0);
  // Where the worst of all was: the rider's whose worst it is.
  const worst = (k: Worst, f: (r: Rider) => number): string =>
    all.reduce<Rider | null>((w, r) => (w === null || f(r) > f(w) ? r : w), null)?.at[k] ?? "";
  return {
    at: {
      off: worst("off", (r) => r.off),
      against: worst("against", (r) => r.against),
      fast: worst("fast", (r) => r.fast),
      brake: worst("brake", (r) => r.brake),
      stop: worst("stop", (r) => r.stop),
    },
    off: most((r) => r.off),
    offSquare: most((r) => r.offSquare),
    against: sum((r) => r.against),
    stood: sum((r) => r.stood),
    pivots: sum((r) => r.pivots),
    rounds: sum((r) => r.rounds),
    creeps: sum((r) => r.creeps),
    creepsEnd: sum((r) => r.creepsEnd),
    creepsElse: sum((r) => r.creepsElse),
    turns: sum((r) => r.turns),
    turnsBack: sum((r) => r.turnsBack),
    turnsAt: all.flatMap((r) => r.turnsAt),
    waits: sum((r) => r.waits),
    longest: most((r) => r.longest),
    fast: most((r) => r.fast),
    brake: most((r) => r.brake),
    bumps: sum((r) => r.bumps),
    stop: most((r) => r.stop),
    offRoad: sum((r) => r.offRoad),
    offLongest: most((r) => r.offLongest),
    toRoad: most((r) => r.toRoad),
    toWay: most((r) => r.toWay),
    rises: sum((r) => r.rises),
  };
}
