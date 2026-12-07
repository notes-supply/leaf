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
 */
import { placeWay } from "@sequoia-leaf/country";
import { freed, type Place } from "@sequoia-leaf/factory";
import { type Region, WATER } from "@sequoia-leaf/land";

import { Abroad } from "../src/figure/abroad.ts";
import { CountrySolid } from "../src/figure/solid.ts";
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
}

/** What a batch is: how many drives, picked by which seed, from which on (`skip`), on a clock starved by how much, and jumping by which seed. */
export interface Batch {
  readonly drives: number;
  readonly seed: number;
  readonly starve?: number;
  readonly jumps?: number;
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
  const [starve, jumps] = [batch.starve ?? 0, batch.jumps ?? 0];
  const own = starve > 0 || jumps > 0;
  if (own) Object.defineProperty(performance, "now", { value: batchClock(starve, jumps), configurable: true });
  try {
    return new Batcher(region, batch.seed).run(batch, say);
  } finally {
    if (own) Object.defineProperty(performance, "now", real ?? { value: () => Date.now() });
  }
}

/** A batch's places, picked by a seeded random, and its drives. */
class Batcher {
  readonly #region: Region;
  readonly #solid: CountrySolid;
  readonly #capital: { x: number; y: number };
  #state: number;

  constructor(region: Region, seed: number) {
    runAt({ x: 0, y: 0 });
    this.#region = region;
    this.#solid = new CountrySolid(region);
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
    return new Abroad(this.#region, this.#solid, p).groundUnder();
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
    const none = { short: far(from, to), waited: 0, at: tileAt(from) };
    if (!me.call()) return { ended: "silent", words: "no trap came", seconds: 0, ...none };
    let k = 0;
    for (; k < 60 * 20 && me.phase !== "riding"; k++) me.step(1 / 60);
    if (me.phase !== "riding") return { ended: "silent", words: "never up in the trap", seconds: k / 60, ...none };
    me.tap(to);
    const goal = freed(solid, to.x, to.y);
    // Half as long again as its way by the lanes and roads (`placeWay`) at a lane's pace, and three minutes more.
    const way = placeWay(this.#region.layout, { x: from.x / 16, y: from.y / 16 }, { x: to.x / 16, y: to.y / 16 });
    const length = way === null ? 0 : long([...way.out, ...way.roads, ...(way.in ?? [])]);
    const most = 60 * (180 + (1.5 * Math.max(length, far(from, to)) * 16) / 448);
    let [still, waited, driven] = [0, 0, 0];
    for (k = 0; driven < most && k < 4 * most; k++) {
      me.step(1 / 60);
      const t = me.trap;
      if (t === null) break;
      // Standing with nothing to do for a second (not setting off, no way being driven): it is done.
      still = t.speed === 0 && !t.settingOff && t.bound === null ? still + 1 : 0;
      if (still > 60) break;
      // Waiting for its way (setting off, or standing at the end of the way it has): not counted against its time.
      if (t.settingOff || (t.speed === 0 && t.bound !== null)) waited++;
      else driven++;
    }
    const t = me.trap;
    const short = t === null ? far(from, to) : Math.min(far(t, to), far(t, goal));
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
    };
  }
}

/** A drive as a line of words. */
export function droveWords(d: Drove, starved: boolean): string {
  const how = d.ended === "arrived" ? "" : `, ${d.short} tiles short at ${d.at}`;
  const wait = starved ? ` (${d.waited} s waiting)` : "";
  const words = d.words === null ? "" : ` ("${d.words}")`;
  return `${String(d.n).padStart(3)} ${d.start.padEnd(5)} ${tileAt(d.from)} → ${d.end.padEnd(6)} ${tileAt(d.to)} ${String(Math.round(far(d.from, d.to))).padStart(6)} tiles: ${d.ended}${how} in ${d.seconds} s${wait}${words}`;
}
