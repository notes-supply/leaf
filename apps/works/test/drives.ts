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
 * `press`: every other drive is sent elsewhere mid-drive, as a member presses Home or a place of theirs
 * while the trap drives (`Out.home`): once a third of its way is behind it, a second place, picked by a
 * random of its own so the drives after it are picked as ever.
 *
 * `hold`: the plan's parts held back, as a slow page has them: driven on a plan with no town's part laid
 * but those round the start (the page holds the land round you), every other town's part coming `seconds`
 * after it is first asked for, by the drive (`Abroad.wantTown`: its far town) or by the land round the
 * trap (within a town's reach, as the page's view asks for it), and the trap's solid told (`changed`).
 * The places are picked on the whole plan, so the drives are the same as without.
 *
 * What a rider sees is held on every drive, not only where it ends (`Rider`, `test/drive-watch.ts`): how
 * far it goes off its way's lanes and roads and against them, as the land lays them; every frame it
 * stands, turns where it stands or crawls, each with its reason; every turn where it stands; every
 * slowing; how often it bumps something. And what the bar says (`BarSaw`, `test/drive-bar.ts`), each press
 * made as Home's.
 */
import { placeWay } from "@sequoia-leaf/country";
import { freed, type Place } from "@sequoia-leaf/factory";
import { type Region, roadsOf, WATER, withoutNeedles } from "@sequoia-leaf/land";

import { Abroad, groundOf } from "../src/figure/abroad.ts";
import { answering } from "../src/figure/asking.ts";
import { type Lines, regionLines } from "../src/figure/lines.ts";
import { CountrySolid } from "../src/figure/solid.ts";
import { TRAP_ROOM } from "../src/figure/trap-way.ts";
import { freedFor } from "../src/figure/way.ts";
import { runAt } from "../src/origin.ts";
import { Bar, type BarSaw } from "./drive-bar.ts";
import { beyondRoads, type Rider, ridersSaw as ridersOf, Watch } from "./drive-watch.ts";

export type { Rider } from "./drive-watch.ts";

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
  readonly bar: BarSaw;
  /** Where it was sent mid-drive (`Batch.press`), in tiles, as words; none where it was not. */
  readonly pressed: string | null;
}

/** What a batch is: how many drives, picked by which seed, from which on (`skip`), on a clock starved by how much, and jumping by which seed. */
export interface Batch {
  readonly drives: number;
  readonly seed: number;
  readonly starve?: number;
  readonly jumps?: number;
  /** Seconds each search's answer is held once found. */
  readonly delay?: number;
  readonly skip?: number;
  /** Every other drive sent elsewhere once a third of its way is behind it. */
  readonly press?: boolean;
  /** The plan's parts held back. */
  readonly hold?: Hold;
}

/** The plan's parts held back, as a slow page has them (`Batch.hold`). */
export interface Hold {
  /** The plan driven on: no town's part laid but as `lay` lays it. */
  readonly region: Region;
  /** Lays a town's part on it. */
  readonly lay: (town: number) => void;
  /** Seconds after it is first asked for that a town's part comes. */
  readonly seconds: number;
}

/** How far round a town its part is wanted by the land round you, beyond its home sites, in tiles: the page's (`CountryRegion.wantTowns`). */
const TOWN_MARGIN = 200;

/** A plan's parts held back (`Hold`): asked for, and each laid once its time has come, the trap's solid told. */
class Held {
  readonly #hold: Hold;
  readonly #solid: CountrySolid;
  /** Each town asked for and not come, and the frame it comes. */
  readonly #asked = new Map<number, number>();
  #frame = 0;

  constructor(hold: Hold, solid: CountrySolid) {
    [this.#hold, this.#solid] = [hold, solid];
  }

  /** The towns whose reach a place is within (`TOWN_MARGIN`). */
  #round(at: Place): number[] {
    const [x, y] = [at.x / 16, at.y / 16];
    return this.#hold.region.layout.towns
      .filter((t) => Math.hypot(t.x - x, t.y - y) < t.home + TOWN_MARGIN)
      .map((t) => t.id);
  }

  /** The towns round a drive's start, laid at once: the page holds the land round you. */
  start(at: Place): void {
    for (const t of this.#round(at)) this.#lay(t);
  }

  /** A town's part asked for: it comes `seconds` later. */
  want(town: number): void {
    if (this.#hold.region.layout.townPartKnown(town) === undefined && !this.#asked.has(town))
      this.#asked.set(town, this.#frame + Math.round(this.#hold.seconds * 60));
  }

  /** A frame: the towns round the trap asked for, and each part whose time has come laid. */
  step(at: Place): void {
    this.#frame++;
    for (const t of this.#round(at)) this.want(t);
    for (const [t, when] of this.#asked) if (when <= this.#frame) this.#lay(t);
  }

  #lay(town: number): void {
    this.#asked.delete(town);
    const plan = this.#hold.region.layout;
    const t = plan.towns[town];
    if (t === undefined || plan.townPartKnown(town) !== undefined) return;
    this.#hold.lay(town);
    const r = t.home + TOWN_MARGIN;
    this.#solid.changed({ x0: t.x - r, y0: t.y - r, x1: t.x + r, y1: t.y + r });
  }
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
    return new Batcher(region, batch.seed, batch.hold ?? null).run(batch, say);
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
  /** The squares' middles, in the page's pixels: where a way's roads end in a town (`Watch`). */
  readonly #middles: readonly Place[];
  /** The plan the drives are driven on, and the trap's solid there: the whole plan's, or one with its parts held back (`Batch.hold`). */
  readonly #driven: { readonly region: Region; readonly solid: CountrySolid; readonly held: Held | null };
  readonly #seed: number;
  #state: number;

  constructor(region: Region, seed: number, hold: Hold | null = null) {
    runAt({ x: 0, y: 0 });
    this.#region = region;
    this.#solid = new CountrySolid(region);
    const solid = hold === null ? this.#solid : new CountrySolid(hold.region);
    this.#driven = { region: hold?.region ?? region, solid, held: hold === null ? null : new Held(hold, solid) };
    this.#middles = region.layout.towns.map(px);
    this.#seed = seed;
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
      const pressed = batch.press === true && (i + 1) % 2 === 0;
      const d = { n: i + 1, start: s, end: e, from, to, ...this.#drive(from, to, pressed ? i + 1 : null) };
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

  /** A place of a kind of end picked by a random of its own (`seed`): the drives after it are picked as ever. */
  #aside(seed: number): { kind: string; to: Place } | null {
    const kept = this.#state;
    this.#state = seed >>> 0 || 1;
    try {
      const kind = this.#pick(Object.keys(this.#ends));
      const to = this.#ends[kind]?.() ?? null;
      return to === null ? null : { kind, to };
    } finally {
      this.#state = kept;
    }
  }

  /** A drive's way to a place by lanes and roads as the land lays them (`placeWay`, its needles taken out), in the page's pixels; and how long, in tiles. */
  #landWay(from: Place, to: Place): { line: Place[]; tiles: number } {
    const way = placeWay(this.#region.layout, { x: from.x / 16, y: from.y / 16 }, { x: to.x / 16, y: to.y / 16 });
    const tiles = way === null ? [] : withoutNeedles([...way.out, ...way.roads, ...(way.in ?? [])]);
    return { line: tiles.map(px), tiles: long(tiles) };
  }

  /** Frames a drive is given: half as long again as its way by the lanes and roads at a lane's pace, and three minutes more. */
  static #given(tiles: number, from: Place, to: Place): number {
    return 60 * (180 + (1.5 * Math.max(tiles, far(from, to)) * 16) / 448);
  }

  /**
   * One drive: from `from` to `to`, as a player's page does it, each press as Home's (`Bar`); sent elsewhere
   * once a third of its way is behind it where `press` (its number) is given. How it ended.
   */
  #drive(from: Place, to: Place, press: number | null): Omit<Drove, "n" | "start" | "end" | "from" | "to"> {
    const { region, solid, held } = this.#driven;
    held?.start(from);
    const me = new Abroad(region, solid, from);
    const said: string[] = [];
    me.said = (text: string) => void said.push(text);
    if (held !== null) me.wantTown = (town) => held.want(town);
    const bar = new Bar();
    const none = { short: far(from, to), waited: 0, at: tileAt(from), rider: new Watch().seen, bar: bar.saw(false) };
    if (!me.call()) return { ended: "silent", words: "no trap came", seconds: 0, pressed: null, ...none };
    let k = 0;
    for (; k < 60 * 20 && me.phase !== "riding"; k++) me.step(1 / 60);
    if (me.phase !== "riding")
      return { ended: "silent", words: "never up in the trap", seconds: k / 60, pressed: null, ...none };
    const going = { to, way: this.#landWay(from, to), pressed: null as string | null, most: 0, at: press };
    going.most = Batcher.#given(going.way.tiles, from, to);
    bar.press(this.#region, from, to, tileAt(to));
    me.tap(to);
    const watch = new Watch(to, going.way.line, this.#middles);
    let [still, waited, driven, whole] = [0, 0, 0, 0];
    for (k = 0; driven < going.most && k < 4 * going.most; k++) {
      me.step(1 / 60);
      const t = me.trap;
      if (t === null) break;
      held?.step(t);
      bar.frame(me);
      watch.frame(t, beyondRoads(this.#paved, t));
      // A third of its way behind it, going: sent elsewhere, as a press of Home or a place of yours does.
      const left = t.wayLeft ?? 0;
      whole = Math.max(whole, left);
      if (going.at !== null && t.speed > 30 && left < (2 * whole) / 3) {
        const next = this.#aside(this.#seed * 7919 + going.at);
        going.at = null;
        if (next !== null) {
          bar.press(this.#region, t, next.to, tileAt(next.to));
          me.tap(next.to);
          // Its new way is planned from where it can stand (`Trap.redirect`, its course cut there): the land's lanes and roads from there.
          const stands = me.trap?.onWay?.line.at(-1) ?? t;
          going.way = this.#landWay(stands, next.to);
          [going.to, going.pressed] = [next.to, `${next.kind} ${tileAt(next.to)}`];
          going.most = driven + Batcher.#given(going.way.tiles, stands, next.to);
          watch.sentTo(next.to, going.way.line);
        }
      }
      // Standing with nothing to do for a second (not setting off, no way being driven): it is done.
      still = t.speed === 0 && !t.settingOff && t.bound === null ? still + 1 : 0;
      if (still > 60) break;
      // Waiting for its way (setting off, or standing at the end of the way it has): not counted against its time.
      if (t.settingOff || (t.speed === 0 && t.bound !== null)) waited++;
      else driven++;
    }
    return this.#ended(me, going, said, { k, waited, timeUp: driven >= going.most || k >= 4 * going.most }, watch, bar);
  }

  /** How a drive ended: where the trap stands against where it last went, and what it said. */
  #ended(
    me: Abroad,
    going: { readonly to: Place; readonly pressed: string | null },
    said: readonly string[],
    run: { readonly k: number; readonly waited: number; readonly timeUp: boolean },
    watch: Watch,
    bar: Bar,
  ): Omit<Drove, "n" | "start" | "end" | "from" | "to"> {
    const [solid, to, t] = [this.#driven.solid, going.to, me.trap];
    // Where the trap itself ends there: its own room freed (`freedFor`), from the place, or from the clear ground a walker's way ends on.
    const goals = [
      to,
      freedFor(solid, to.x, to.y, TRAP_ROOM),
      freedFor(solid, ...xy(freed(solid, to.x, to.y)), TRAP_ROOM),
    ];
    const short = t === null ? Number.POSITIVE_INFINITY : Math.min(...goals.map((g) => far(t, g)));
    const words = t?.why ?? said.at(-1) ?? null;
    const ended = short <= 3 ? "arrived" : run.timeUp ? "time" : words !== null ? "said" : "silent";
    return {
      ended,
      words,
      short: Math.round(Number.isFinite(short) ? short : 0),
      seconds: Math.round(run.k / 60),
      waited: Math.round(run.waited / 60),
      at: t === null ? "gone" : `${tileAt(t)} on ${me.groundUnder()}`,
      rider: watch.seen,
      bar: bar.saw(ended === "arrived"),
      pressed: going.pressed,
    };
  }
}

/** A drive as a line of words: how it ended, what its rider saw, and what the bar said. */
export function droveWords(d: Drove, starved: boolean): string {
  const how = d.ended === "arrived" ? "" : `, ${d.short} tiles short at ${d.at}`;
  const wait = starved ? ` (${d.waited} s waiting)` : "";
  const words = d.words === null ? "" : ` ("${d.words}")`;
  const sent = d.pressed === null ? "" : `, sent on to ${d.pressed}`;
  const r = d.rider;
  const b = d.bar;
  const saw = [
    `off road ${r.offRoad} (${r.offLongest.toFixed(1)} s), to road ${r.toRoad.toFixed(1)} s`,
    `off its roads ${Math.round(r.off)} px (squares ${Math.round(r.offSquare)}), against ${r.against}`,
    `stood ${r.stood}, pivots ${r.pivots}, rounds ${r.rounds}, creeps ${r.creeps}/${r.creepsEnd}/${r.creepsElse}`,
    `turns ${r.turns} (${r.turnsBack} back${r.turnsAt.length > 0 ? `: ${r.turnsAt.join("; ")}` : ""}), waits ${r.waits} (${r.longest.toFixed(1)} s)`,
    `fast ${Math.round(r.fast)}, brake ${Math.round(r.brake)}, stop ${Math.round(r.stop)}, bumps ${r.bumps}, rises ${r.rises}`,
    `bar rises ${b.rises}${b.rose.length > 0 ? ` [${b.rose.join(" | ")}]` : ""}, wrong ${b.wrong} (${b.wrongLongest.toFixed(1)} s), stale ${b.stale}${b.pressed.length > 2 ? ` [${b.pressed.slice(2).join(" | ")}]` : ""}`,
    `to its new way ${r.toWay.toFixed(1)} s`,
    `worst at: ${Object.entries(r.at)
      .filter(([, w]) => w !== "")
      .map(([k, w]) => `${k} ${w}`)
      .join("; ")}`,
  ].join(", ");
  return `${String(d.n).padStart(3)} ${d.start.padEnd(5)} ${tileAt(d.from)} → ${d.end.padEnd(6)} ${tileAt(d.to)} ${String(Math.round(far(d.from, d.to))).padStart(6)} tiles${sent}: ${d.ended}${how} in ${d.seconds} s${wait}${words}; ${saw}`;
}

/** What the riders of a batch saw, at worst and in all. */
export function ridersSaw(ended: readonly Drove[]): Rider {
  return ridersOf(ended.map((d) => d.rider));
}

/** What the bars of a batch said, at worst and in all. */
export function barsSaid(ended: readonly Drove[]): Omit<BarSaw, "pressed" | "rose"> {
  const all = ended.map((d) => d.bar);
  return {
    rises: all.reduce((n, b) => n + b.rises, 0),
    wrong: all.reduce((n, b) => n + b.wrong, 0),
    wrongLongest: Math.max(0, ...all.map((b) => b.wrongLongest)),
    stale: all.reduce((n, b) => n + b.stale, 0),
  };
}
