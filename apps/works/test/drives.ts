/**
 * Drives in the pony trap over the country, from places of every kind to places of every kind, each
 * arriving or saying why it stopped (the owner's B1 to B3: a far drive stopped short in silence;
 * stranded with no way; Home from a field). Run on the baked parts by `review/random-drives.ts`, and as a
 * pin on the real plan by `test/drives.pins.ts`.
 *
 * Each drive is the page's own (`Abroad`): you stand at the start, call the trap, get up, and tap the
 * place; it is stepped at 60 frames a second until the trap stands with nothing left to do. It arrives
 * (within a few tiles of the place, or of the clear ground nearest it), or it has said why it stopped
 * (`Trap.why`, which the bar says), or it failed: stopped short in silence, or still going when its time
 * ran out (half as long again as its way at a lane's pace, and three minutes).
 *
 * Starts: on a road between towns, in a lane, in the open, in the middle of a home site, beside water.
 * Ends: a town's square, a site's gate, Home's gate near the capital. Picked by a seeded random, so a
 * batch, or one drive of it (`skip`), can be had again.
 *
 * `starve`: the page's clock goes on that many milliseconds at every read, so each frame's share of the
 * searches (`asking.ts`, `SEARCH_MS`) is spent after a few reads, the same on any machine: a page starved
 * of time, as a slow phone's is. At 2 or more it is spent before any search's turn, and each search
 * waited on takes one step a frame (`Wanted.step`). A search then takes many more frames, and comes to
 * the same way; a drive waits for it (setting off, or standing at the end of the way it has), and still
 * arrives. The time a drive is given counts only its frames not spent waiting so (four times as many at
 * most). Starved, a batch comes out the same on every machine, whatever else it is doing.
 *
 * `jumps`: a seed for a clock that jumps as a busy machine's does: every read goes on `starve` (a
 * thousandth of a millisecond where none is given), and one read in `JUMP_EVERY`, picked by the seed,
 * 30 ms more; the same on every machine too. A slice then ends early now and then, and a search's
 * answer comes a frame or more later than it would.
 *
 * `delay`: every search's answer is held that many seconds once it is found (`asking.ts`, `answering`),
 * so it lands mid-drive: the trap braking toward the end of the way it has, or in a bend, as on a slow
 * machine. On the batch's own clock, as `starve` and `jumps` are (a thousandth of a millisecond a read
 * where none is given), so how much of a search a frame takes, and the frame its answer lands on, are the
 * same on any machine, however loaded.
 *
 * What a rider sees is held on every drive, not only where it ends (`Rider`): it never drives away from
 * its way (off it, or against it); it never stands mid-drive but for a search it waits on, which the bar
 * says (`Trap.waiting`); it is never faster than the bends of its way allow (`Trap.onWay`); and how hard
 * it brakes, and how often it bumps something.
 */
import { placeWay } from "@sequoia-leaf/country";
import { freed, type Place } from "@sequoia-leaf/factory";
import { type Region, roadsOf, WATER } from "@sequoia-leaf/land";

import { Abroad, groundOf } from "../src/figure/abroad.ts";
import { answering } from "../src/figure/asking.ts";
import { DRIVE } from "../src/figure/feel.ts";
import { type Lines, regionLines } from "../src/figure/lines.ts";
import { CountrySolid } from "../src/figure/solid.ts";
import { type OnWay, TRAP_ROOM } from "../src/figure/trap-way.ts";
import { freedFor } from "../src/figure/way.ts";
import { runAt } from "../src/origin.ts";

/** How a drive ended. */
export type End = "arrived" | "said" | "silent" | "time";

/** One drive of a batch, and how it ended. */
export interface Drove {
  /** Its number in the batch, from 1. */
  readonly n: number;
  readonly start: string;
  readonly end: string;
  readonly from: Place;
  readonly to: Place;
  readonly ended: End;
  readonly words: string | null;
  /** Tiles short of the place at the end. */
  readonly short: number;
  readonly seconds: number;
  /** Of them, the seconds it waited for its way. */
  readonly waited: number;
  /** Where the trap stood at the end, in tiles, and the ground there. */
  readonly at: string;
  readonly rider: Rider;
}

/** What a rider saw on a drive, from setting off to its end. */
export interface Rider {
  /** The furthest it stood off its course, in pixels; and the frames it moved against its course's way (more than a third of a turn off it). */
  readonly off: number;
  readonly against: number;
  /** Frames it stood mid-drive with no search to wait on, and not turning round where it stands. */
  readonly stood: number;
  /** Times it turned round where it stood (where its way turns back on itself, or after a scrape). */
  readonly turns: number;
  /** Times it stood mid-drive waiting for its way on (the bar saying so), and the longest, in seconds. */
  readonly waits: number;
  readonly longest: number;
  /** The most it went faster than the bends of its way allowed, in pixels a second. */
  readonly fast: number;
  /** The hardest it slowed but against something, in pixels a second each second; and how often it came up against something solid (`Trap.knocks`). */
  readonly brake: number;
  readonly bumps: number;
  /** How hard it slowed in its last frames, coming to stand at its end, in pixels a second each second. */
  readonly stop: number;
  /**
   * Frames it was off every lane and road once it had come onto those of its way (its way by lanes and
   * roads, `placeWay`: within `ON_WAY` of its line, on their ground), but near its end; the longest such
   * run, in seconds; and how long it took to come onto them, in seconds (from off them, or from a lane or
   * road its way does not take).
   */
  readonly offRoad: number;
  readonly offLongest: number;
  readonly toRoad: number;
  /** How often the count of its way left (`Trap.wayLeft`, the bar's) went up by more than `RISE` with no way joined on. */
  readonly rises: number;
}

/** A bend of a drive's way, and the fastest a trap may pass it (`allowedFor`). */
interface Bend {
  readonly at: Place;
  readonly allowed: number;
}

/** Within this of its end, a drive may leave the lanes and roads for its place; and how far beyond a line's breadth it is off it (a corner rounded on its arc goes a little past). */
const NEAR_END = 8 * 16;
const OFF_ROAD = 16;
/** Within this of its way's line (`placeWay`), in pixels, a lane or road is its way's: three tiles, a road's breadth and the wander of its edge. */
const ON_WAY = 48;
/** How much the count of its way left may go up at once, in pixels, for a step's flicker: a tile. */
const RISE = 16;

/** How far a place is from a way's line (points), in pixels. */
function fromWay(way: readonly Place[], p: Place): number {
  let near = Number.POSITIVE_INFINITY;
  for (let k = 1; k < way.length; k++) {
    const [a, b] = [way[k - 1], way[k]];
    if (a === undefined || b === undefined) continue;
    const [dx, dy] = [b.x - a.x, b.y - a.y];
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / Math.max(1e-9, dx * dx + dy * dy)));
    near = Math.min(near, Math.hypot(p.x - (a.x + dx * t), p.y - (a.y + dy * t)));
  }
  return near;
}

/** How far a place is from the ground of a lane, road or square (`roadsOf`, the land as it is laid): 0 on it, `OFF_ROAD` and more where none is within that. */
function beyondRoads(paved: (x: number, y: number) => boolean, p: Place): number {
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

/**
 * The bends of a way of points (pixels), each with the fastest a trap may pass it, worked out here from
 * the way's own line, not the trap's: its line sampled every `BEND_STEP` pixels, the turn from the
 * `BEND_OVER` pixels before each sample to the `BEND_OVER` after taken as an arc of that length, at the
 * pace a trap keeps within a few pixels of it (`allowedFor`); of each run of samples that bend, the slowest. A line that steps
 * from tile to tile is not a run of sharp corners: the steps cancel over the length.
 */
export function bendsOf(points: readonly Place[]): Bend[] {
  const samples: Place[] = [];
  for (let i = 0; i + 1 < points.length; i++) {
    const [a, b] = [points[i], points[i + 1]];
    if (a === undefined || b === undefined) continue;
    const n = Math.max(1, Math.round(Math.hypot(b.x - a.x, b.y - a.y) / BEND_STEP));
    for (let k = 0; k < n; k++) samples.push({ x: a.x + ((b.x - a.x) * k) / n, y: a.y + ((b.y - a.y) * k) / n });
  }
  const span = BEND_OVER / BEND_STEP;
  const dir = (i: number): number => {
    const [a, b] = [samples[i], samples[i + span]];
    return a === undefined || b === undefined ? Number.NaN : Math.atan2(b.y - a.y, b.x - a.x);
  };
  const out: Bend[] = [];
  let run: Bend | null = null;
  for (let i = span; i + span < samples.length; i++) {
    const t = dir(i) - dir(i - span);
    const turn = Math.abs(Math.atan2(Math.sin(t), Math.cos(t)));
    const allowed = turn < 0.05 ? Number.POSITIVE_INFINITY : allowedFor(BEND_OVER / turn);
    const at = samples[i];
    if (Number.isFinite(allowed) && at !== undefined) {
      if (run === null || allowed < run.allowed) run = { at, allowed };
    } else if (run !== null) {
      out.push(run);
      run = null;
    }
  }
  if (run !== null) out.push(run);
  return out;
}

/** Pixels a second under which it is standing or creeping, its way across the ground not judged. */
const MOVING = 30;

/** What a batch is: how many drives, picked by which seed, from which on (`skip`), on a clock starved by how much, and jumping by which seed. */
export interface Batch {
  readonly drives: number;
  readonly seed: number;
  readonly starve?: number;
  readonly jumps?: number;
  /** Seconds each search's answer is held once found. */
  readonly delay?: number;
  readonly skip?: number;
}

/** How often a jumping clock jumps, in reads, and by how much. */
const [JUMP_EVERY, JUMP_MS] = [500, 30];

/** The page's clock for a batch: each read goes on `starve` ms, and now and then (`jumps`, a seed) 30 ms more. */
function batchClock(starve: number, jumps: number): () => number {
  const at = { ms: 0, state: jumps >>> 0 || 1 };
  const step = starve > 0 ? starve : 0.001;
  return () => {
    at.state = (Math.imul(at.state, 1_103_515_245) + 12_345) >>> 0;
    at.ms += step + ((at.state >>> 16) % JUMP_EVERY === 0 ? JUMP_MS : 0);
    return at.ms;
  };
}

const px = (t: { x: number; y: number }): Place => ({ x: t.x * 16 + 8, y: t.y * 16 + 8 });
const xy = (p: Place): [number, number] => [p.x, p.y];
const far = (a: Place, b: Place): number => Math.hypot(a.x - b.x, a.y - b.y) / 16;
/** The tile a place is on, as words. */
const tileAt = (p: Place): string => `${Math.floor(p.x / 16)},${Math.floor(p.y / 16)}`;

/** How long a line of points is, in tiles. */
const long = (points: readonly { readonly x: number; readonly y: number }[]): number =>
  points.reduce((sum, p, i) => {
    const was = points[i - 1];
    return was === undefined ? sum : sum + Math.hypot(p.x - was.x, p.y - was.y);
  }, 0);

/** A batch of drives over a region, every part of it there as it is read; each told to `say` as it ends. */
export function randomDrives(region: Region, batch: Batch, say: (d: Drove) => void = () => {}): Drove[] {
  const real = Object.getOwnPropertyDescriptor(performance, "now");
  const [starve, jumps, delay] = [batch.starve ?? 0, batch.jumps ?? 0, batch.delay ?? 0];
  // A clock of its own wherever the frames' shares or the answers' lateness are what is tried: the same on any machine.
  const own = starve > 0 || jumps > 0 || delay > 0;
  if (own) Object.defineProperty(performance, "now", { value: batchClock(starve, jumps), configurable: true });
  answering.after = Math.round((batch.delay ?? 0) * 60);
  try {
    return new Batcher(region, batch.seed).run(batch, say);
  } finally {
    answering.after = 0;
    // Put back exactly as it was: the page's own, or none of its own (the prototype's).
    if (own && real !== undefined) Object.defineProperty(performance, "now", real);
    else if (own) Reflect.deleteProperty(performance, "now");
  }
}

/** A batch's places, picked by a seeded random, and its drives. */
class Batcher {
  readonly #region: Region;
  readonly #solid: CountrySolid;
  /** The region's roads and lanes, laid out once for the batch: what ground a place is on (`groundOf`). */
  readonly #lines: Lines;
  /** Where the land is laid as a lane, a road or a square (`roadsOf`). */
  readonly #paved: (x: number, y: number) => boolean;
  readonly #capital: { x: number; y: number };
  #state: number;

  constructor(region: Region, seed: number) {
    runAt({ x: 0, y: 0 });
    this.#region = region;
    this.#solid = new CountrySolid(region);
    this.#lines = regionLines(region);
    this.#paved = roadsOf(region);
    const towns = region.layout.towns;
    const capital = towns.find((t) => t.kind === "metropolis") ?? towns[0];
    if (capital === undefined) throw new Error("No towns");
    this.#capital = capital;
    this.#state = seed >>> 0 || 1;
  }

  run(batch: Batch, say: (d: Drove) => void): Drove[] {
    const out: Drove[] = [];
    for (let i = 0; i < batch.drives; i++) {
      const [s, e] = [this.#pick(Object.keys(this.#starts)), this.#pick(Object.keys(this.#ends))];
      const from = this.#starts[s]?.() ?? null;
      const to = this.#ends[e]?.() ?? null;
      if (from === null || to === null) {
        i--;
        continue;
      }
      // Only from drive `skip` on: its places picked as ever, so a drive is had again alone.
      if (i + 1 < (batch.skip ?? 0)) continue;
      const d = { n: i + 1, start: s, end: e, from, to, ...this.#drive(from, to) };
      out.push(d);
      say(d);
    }
    return out;
  }

  /** A small seeded random. */
  #random(): number {
    this.#state ^= this.#state << 13;
    this.#state ^= this.#state >>> 17;
    this.#state ^= this.#state << 5;
    return (this.#state >>> 0) / 4_294_967_296;
  }

  #pick<T>(xs: readonly T[]): T {
    const x = xs[Math.floor(this.#random() * xs.length)];
    if (x === undefined) throw new Error("Nothing to pick from.");
    return x;
  }

  /** A place round a town, `r` tiles off its square at most, standing room clear, whose ground `want` says; null where none was found. */
  #near(r: number, want: (p: Place) => boolean): Place | null {
    const town = this.#pick(this.#region.layout.towns);
    for (let k = 0; k < 400; k++) {
      const a = this.#random() * 2 * Math.PI;
      const d = this.#random() * r;
      const p = px({ x: Math.round(town.x + Math.cos(a) * d), y: Math.round(town.y + Math.sin(a) * d) });
      if (this.#solid.at(p.x, p.y) === null && want(p)) return p;
    }
    return null;
  }

  /** The ground a place is on, as the trap's reins see it (`Abroad.groundUnder`, for one standing there). */
  #ground(p: Place): string {
    return groundOf(this.#lines, p);
  }

  /** The kinds of start, each how a place of it is found. */
  readonly #starts: Record<string, () => Place | null> = {
    road: () => this.#near(600, (p) => this.#ground(p) === "road"),
    lane: () => this.#near(200, (p) => this.#ground(p) === "lane"),
    open: () => this.#near(500, (p) => this.#ground(p) === "off"),
    site: () => {
      const t = this.#pick(this.#region.layout.towns);
      const sites = this.#region.layout
        .sitesIn(t.x - 600, t.y - 600, t.x + 600, t.y + 600)
        .filter((s) => s.kind === "home");
      if (sites.length === 0) return null;
      const s = this.#pick(sites);
      const mid = px({ x: s.x + Math.floor(s.w / 2), y: s.y + Math.floor(s.h / 2) });
      return this.#solid.at(mid.x, mid.y) === null ? mid : null;
    },
    water: () =>
      this.#near(500, (p) =>
        [1, 0, -1].some((dx) => [1, 0, -1].some((dy) => this.#solid.at(p.x + dx * 24, p.y + dy * 24) === WATER)),
      ),
  };

  /** The kinds of end. */
  readonly #ends: Record<string, () => Place | null> = {
    square: () => px(this.#pick(this.#region.layout.towns)),
    gate: () => {
      const t = this.#pick(this.#region.layout.towns);
      const s = this.#region.layout.sitesIn(t.x - 900, t.y - 900, t.x + 900, t.y + 900).filter((x) => x.gate !== null);
      const g = s.length === 0 ? null : this.#pick(s).gate;
      return g === null ? null : px(g);
    },
    home: () => {
      const c = this.#capital;
      const s = this.#region.layout
        .sitesIn(c.x - 800, c.y - 800, c.x + 800, c.y + 800)
        .filter((x) => x.kind === "home" && x.gate !== null);
      const g = s.length === 0 ? null : this.#pick(s).gate;
      return g === null ? null : px(g);
    },
  };

  /** One drive: from `from` to `to`, as a player's page does it; how it ended. */
  #drive(from: Place, to: Place): Omit<Drove, "n" | "start" | "end" | "from" | "to"> {
    const solid = this.#solid;
    const me = new Abroad(this.#region, solid, from);
    const said: string[] = [];
    me.said = (text: string) => void said.push(text);
    const none = { short: far(from, to), waited: 0, at: tileAt(from), rider: new Watch().seen };
    if (!me.call()) return { ended: "silent", words: "no trap came", seconds: 0, ...none };
    let k = 0;
    for (; k < 60 * 20 && me.phase !== "riding"; k++) me.step(1 / 60);
    if (me.phase !== "riding") return { ended: "silent", words: "never up in the trap", seconds: k / 60, ...none };
    me.tap(to);
    // Where the trap itself ends there: its own room freed (`freedFor`), from the place, or from the clear ground a walker's way ends on.
    const goals = [
      to,
      freedFor(solid, to.x, to.y, TRAP_ROOM),
      freedFor(solid, ...xy(freed(solid, to.x, to.y)), TRAP_ROOM),
    ];
    // Half as long again as its way by the lanes and roads (`placeWay`) at a lane's pace, and three minutes more.
    const way = placeWay(this.#region.layout, { x: from.x / 16, y: from.y / 16 }, { x: to.x / 16, y: to.y / 16 });
    const tiles = way === null ? [] : [...way.out, ...way.roads, ...(way.in ?? [])];
    const length = long(tiles);
    const most = 60 * (180 + (1.5 * Math.max(length, far(from, to)) * 16) / 448);
    let [still, waited, driven] = [0, 0, 0];
    const watch = new Watch(
      to,
      tiles.map((p) => ({ x: p.x * 16 + 8, y: p.y * 16 + 8 })),
    );
    for (k = 0; driven < most && k < 4 * most; k++) {
      me.step(1 / 60);
      const t = me.trap;
      if (t === null) break;
      watch.frame(t, beyondRoads(this.#paved, t));
      // Standing with nothing to do for a second (not setting off, no way being driven): it is done.
      still = t.speed === 0 && !t.settingOff && t.bound === null ? still + 1 : 0;
      if (still > 60) break;
      // Waiting for its way (setting off, or standing at the end of the way it has): not counted against its time.
      if (t.settingOff || (t.speed === 0 && t.bound !== null)) waited++;
      else driven++;
    }
    const t = me.trap;
    const short = t === null ? far(from, to) : Math.min(...goals.map((g) => far(t, g)));
    const words = t?.why ?? said.at(-1) ?? null;
    const timeUp = driven >= most || k >= 4 * most;
    const ended = short <= 3 ? "arrived" : timeUp ? "time" : words !== null ? "said" : "silent";
    return {
      ended,
      words,
      short: Math.round(short),
      seconds: Math.round(k / 60),
      waited: Math.round(waited / 60),
      at: t === null ? tileAt(from) : `${tileAt(t)} on ${me.groundUnder()}`,
      rider: watch.seen,
    };
  }
}

/** A drive watched frame by frame as its rider sees it (`Rider`), from the moment it first moves. */
class Watch {
  #seen = {
    off: 0,
    against: 0,
    stood: 0,
    turns: 0,
    waits: 0,
    longest: 0,
    fast: 0,
    brake: 0,
    bumps: 0,
    stop: 0,
    offRoad: 0,
    offLongest: 0,
    toRoad: 0,
    rises: 0,
  };
  /** The count of its way left at the last frame, and the length of its course's line then (a way joined on, longer). */
  #left: { readonly at: number; readonly points: number } | null = null;
  /** Its last slowing from going to a creep: braking on its way once it goes on, else its coming to stand at its end. */
  #drop = 0;
  #sinceTurning = Number.POSITIVE_INFINITY;
  #knocks: number | null = null;
  #was: { x: number; y: number; speed: number } | null = null;
  #moved = false;
  #waiting = 0;
  /** Frames since it set off, whether it has come onto a lane or road, and the run of frames it has been off them since. */
  #frames = 0;
  #onRoads = false;
  #offRun = 0;
  /** The bend it comes to next (`bends`), and how near it has come to it, at what speed. */
  #bend = 0;
  #nearest = { far: Number.POSITIVE_INFINITY, speed: 0 };
  readonly #to: Place;
  /** Its way by lanes and roads (`placeWay`), the page's pixels: its lanes and roads are those within `ON_WAY` of it. */
  readonly #way: readonly Place[];
  /** The bends of its course's line, worked out here (`bendsOf`), and the line they were worked out from, as it was. */
  #bends: readonly Bend[] = [];
  #line: { readonly of: readonly Place[] | null; readonly length: number; readonly first: Place | undefined } = {
    of: null,
    length: 0,
    first: undefined,
  };

  constructor(to: Place = { x: 0, y: 0 }, way: readonly Place[] = []) {
    [this.#to, this.#way] = [to, way];
  }

  get seen(): Rider {
    return { ...this.#seen, stop: this.#drop };
  }

  frame(
    t: {
      x: number;
      y: number;
      speed: number;
      waiting: boolean;
      turningRound: boolean;
      turning: boolean;
      knocks: number;
      onWay: OnWay | null;
      wayLeft: number | null;
    },
    beyond: number,
  ): void {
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
    // Its braking, and its stop at its end: every frame once it has moved, the one it arrives in too.
    const slowed = was.speed > 3 * MOVING ? (was.speed - t.speed) * 60 : 0;
    if (!knocked && was.speed > 3 * MOVING && t.speed <= MOVING)
      [s.brake, this.#drop] = [Math.max(s.brake, this.#drop), slowed];
    else if (!knocked) s.brake = Math.max(s.brake, slowed);
    if (t.speed > MOVING) [s.brake, this.#drop] = [Math.max(s.brake, this.#drop), 0];
    this.#road(t, beyond);
    this.#rise(t.wayLeft, way?.line.length ?? 0, t.waiting);
    if (way !== null) this.#lineOf(way.line);
    this.#bendPassed(t);
    if (way === null) return;
    s.off = Math.max(s.off, way.off);
    const going = Math.atan2(t.y - was.y, t.x - was.x);
    const off = Math.abs(Math.atan2(Math.sin(going - way.runs), Math.cos(going - way.runs)));
    // A turn round where it stands: once, however often its latch lets go and takes hold again within half a second.
    if (t.turningRound && this.#sinceTurning > 30) s.turns++;
    this.#sinceTurning = t.turningRound ? 0 : this.#sinceTurning + 1;
    // Against its way: moving the other way along it, not turning where it stands.
    if (t.speed > MOVING && off > (2 * Math.PI) / 3 && !t.turning) s.against++;
    // Standing: waiting for its way on (the bar says so), or a fault.
    if (t.speed > 0 || t.turning) this.#waiting = 0;
    else if (t.waiting) {
      if (this.#waiting++ === 0) s.waits++;
      s.longest = Math.max(s.longest, this.#waiting / 60);
    } else s.stood++;
  }

  /** The count of its way left going up, its course's line no longer (no way joined on), not waiting for one. */
  #rise(left: number | null, points: number, waiting: boolean): void {
    const was = this.#left;
    if (left !== null && was !== null && points === was.points && !waiting && left > was.at + RISE) this.#seen.rises++;
    this.#left = left === null ? null : { at: left, points };
  }

  /** On its way's lanes and roads, or off every lane and road once it had come onto those (not near its end). */
  #road(t: Place, beyond: number): void {
    const s = this.#seen;
    if (!this.#onRoads && beyond <= 0 && (this.#way.length === 0 || fromWay(this.#way, t) <= ON_WAY))
      [this.#onRoads, s.toRoad] = [true, this.#frames / 60];
    const off = this.#onRoads && beyond > OFF_ROAD && Math.hypot(t.x - this.#to.x, t.y - this.#to.y) > NEAR_END;
    this.#offRun = off ? this.#offRun + 1 : 0;
    if (off) [s.offRoad, s.offLongest] = [s.offRoad + 1, Math.max(s.offLongest, this.#offRun / 60)];
  }

  /** Its course's bends, worked out again whenever its line changes (a way joined on, or planned again). */
  #lineOf(line: readonly Place[]): void {
    const was = this.#line;
    if (was.of === line && was.length === line.length && was.first === line[0]) return;
    this.#line = { of: line, length: line.length, first: line[0] };
    [this.#bends, this.#bend, this.#nearest] = [bendsOf(line), 0, { far: Number.POSITIVE_INFINITY, speed: 0 }];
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
      if (past) this.#seen.fast = Math.max(this.#seen.fast, this.#nearest.speed - b.allowed);
      [this.#bend, this.#nearest] = [this.#bend + 1, { far: Number.POSITIVE_INFINITY, speed: 0 }];
    }
  }
}

/** A drive as a line of words: how it ended, and what its rider saw. */
export function droveWords(d: Drove, starved: boolean): string {
  const how = d.ended === "arrived" ? "" : `, ${d.short} tiles short at ${d.at}`;
  const wait = starved ? ` (${d.waited} s waiting)` : "";
  const words = d.words === null ? "" : ` ("${d.words}")`;
  const r = d.rider;
  const saw = `off road ${r.offRoad} (${r.offLongest.toFixed(1)} s), to road ${r.toRoad.toFixed(1)} s, off course ${Math.round(r.off)} px, against ${r.against}, stood ${r.stood}, turns ${r.turns}, waits ${r.waits} (${r.longest.toFixed(1)} s), fast ${Math.round(r.fast)}, brake ${Math.round(r.brake)}, stop ${Math.round(r.stop)}, bumps ${r.bumps}, rises ${r.rises}`;
  return `${String(d.n).padStart(3)} ${d.start.padEnd(5)} ${tileAt(d.from)} → ${d.end.padEnd(6)} ${tileAt(d.to)} ${String(Math.round(far(d.from, d.to))).padStart(6)} tiles: ${d.ended}${how} in ${d.seconds} s${wait}${words}; ${saw}`;
}

/** What the riders of a batch saw, at worst and in all. */
export function ridersSaw(ended: readonly Drove[]): Rider {
  const all = ended.map((d) => d.rider);
  const most = (f: (r: Rider) => number): number => Math.max(0, ...all.map(f));
  const sum = (f: (r: Rider) => number): number => all.reduce((n, r) => n + f(r), 0);
  return {
    off: most((r) => r.off),
    against: sum((r) => r.against),
    stood: sum((r) => r.stood),
    turns: sum((r) => r.turns),
    waits: sum((r) => r.waits),
    longest: most((r) => r.longest),
    fast: most((r) => r.fast),
    brake: most((r) => r.brake),
    bumps: sum((r) => r.bumps),
    stop: most((r) => r.stop),
    offRoad: sum((r) => r.offRoad),
    offLongest: most((r) => r.offLongest),
    toRoad: most((r) => r.toRoad),
    rises: sum((r) => r.rises),
  };
}
