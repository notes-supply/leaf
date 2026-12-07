/**
 * You and the trap driven by a few thousand random orders (taps near and far, halts, calls of the trap,
 * getting up and down), with the land's solid coming from its workers at moments of its own
 * (`solid.ts`, `asking.ts`): every search a press starts is answered later, and anything since (a newer
 * order, a halt) makes its answer nothing; an answer still wanted is applied whole.
 *
 * Checked at every frame: a mover goes where it was last asked (its ring there), or stands where it
 * was last halted; nothing answered late moves it; every journey whose way exists ends at its place; a
 * far place starts. Each of four faults found in review breaks one: a trap called to a gate that set you
 * walking after you had tapped elsewhere or halted; a walker that, sent on while braking, walked back to
 * where it had braked; a trap standing at the end of a part way before the next stretch was found, for
 * good; and a far place whose land, asked for whole, outgrew what the solid keeps and never started.
 */
/* oxlint-disable no-await-in-loop -- frames are stepped one at a time, the land coming between them */
import { afterEach, describe, expect, test } from "bun:test";

import { create, type Place, type Yard } from "@sequoia-leaf/factory";
import { rng } from "@sequoia-leaf/factory/test/random.ts";

import { testCountry } from "../../test/country.ts";
import { runAt } from "../origin.ts";
import type { Packed } from "./feet.ts";
import { FENCE, gateOf, INSIDE } from "./gate.ts";
import { Out } from "./out.ts";
import { CountrySolid } from "./solid.ts";

const realNow = performance.now.bind(performance);
afterEach(() => {
  Object.defineProperty(globalThis.performance, "now", { value: realNow, configurable: true });
  runAt({ x: 0, y: 0 });
});

/** Tiles to a block of the solid, and pixels to a tile. */
const BLOCK = 32;
const PX = 16;
/** Long walls of deep water: a tile wide, every 64 tiles across, broken by a gap of 4 tiles every 24 down. */
const wall = (tx: number, ty: number): boolean => ((tx % 64) + 64) % 64 === 16 && ((ty % 24) + 24) % 24 >= 4;
/** A block of the land as its workers would send it: clear but for the walls. */
function blockOf(bx: number, by: number): Packed {
  const is = new Uint8Array(BLOCK * BLOCK);
  for (let y = 0; y < BLOCK; y++)
    for (let x = 0; x < BLOCK; x++) if (wall(bx * BLOCK + x, by * BLOCK + y)) is[y * BLOCK + x] = 1;
  return { is, boxes: new Int32Array(0), on: new Uint32Array(0) };
}

/** The land's workers, held: each block asked for comes a random number of frames later (none to twenty). */
class Workers {
  readonly #due: { frame: number; done: () => void }[] = [];
  frame = 0;
  readonly #rand: () => number;
  constructor(rand: () => number) {
    this.#rand = rand;
  }
  feet(bx: number, by: number): Promise<Packed | null> {
    return new Promise((done) =>
      this.#due.push({ frame: this.frame + Math.floor(this.#rand() * 21), done: () => done(blockOf(bx, by)) }),
    );
  }
  /** A frame on: the blocks due come. */
  async tick(): Promise<void> {
    this.frame++;
    for (let k = this.#due.length - 1; k >= 0; k--) {
      const d = this.#due[k];
      if (d !== undefined && d.frame <= this.frame) {
        this.#due.splice(k, 1);
        d.done();
      }
    }
    await Promise.resolve();
  }
}

const doorOf = (y: Yard): Place => ({ x: y.land.depot[0] * 16 + 8, y: (y.land.depot[1] + 2) * 16 + 3 });
const far = (a: Place, b: Place): number => Math.hypot(a.x - b.x, a.y - b.y);

/** What the last order asked for, as the test keeps it. */
type Expect =
  | { readonly kind: "free" }
  | { readonly kind: "halted"; at: Place | null; settle: number }
  | { readonly kind: "walk"; readonly to: Place }
  | { readonly kind: "drive"; readonly to: Place }
  | { readonly kind: "far"; readonly frames: number; readonly start: Place }
  | { readonly kind: "home"; readonly to: Place };

describe("you and the trap, driven by random orders while the land comes in its own time", () => {
  test("go where they were last asked, stand where they were halted, end every journey at its place, and start a far one", async () => {
    // The page's clock moves each time it is read: a search's share of a frame (`SEARCH_MS`) is so
    // many looks at it, and a test's frame costs little real time. How far it moves changes frame to
    // frame, as frames are slow and fast: on a slow one a search gets a few looks, and spans frames.
    const clock = { t: 0, step: 0.01 };
    Object.defineProperty(globalThis.performance, "now", { value: () => (clock.t += clock.step), configurable: true });
    const rand = rng(20_261_207);
    const workers = new Workers(rand);
    const region = testCountry();
    const solid = new CountrySolid(region);
    solid.makeWith(workers);
    const y = create({ seed: 4, tier: 4 });
    // The yard's land at the country's corner, and you out of its gate on open land and walls.
    // A neighbour's yard, well south of where the orders are given: Home is pressed from inside its fence.
    const them = create({ seed: 5, tier: 4 });
    const theirs = { x: y.land.w * PX + 2400, y: 9000 };
    const g = gateOf(
      them.land,
      them.land.plots.map((p) => them.plots.includes(p.plot)),
    );
    const theirPorch = { x: theirs.x + g.x, y: theirs.y + g.y + 16 };
    const me = new Out(
      region,
      solid,
      () => y,
      doorOf(y),
      null,
      () => {},
      () => [{ yard: them, at: theirs }],
      solid,
    );
    me.put({ x: y.land.w * PX + 600, y: 900 });
    const clear = (p: Place): boolean => {
      const [tx, ty] = [Math.floor(p.x / PX), Math.floor(p.y / PX)];
      for (let dy = -2; dy <= 1; dy++) for (let dx = -2; dx <= 2; dx++) if (wall(tx + dx, ty + dy)) return false;
      // Out of every fence (yours, and the neighbour's): what the land is there is the walls'.
      const fenced = me.solids.trap.at(p.x, p.y);
      return !me.solids.inside(p) && fenced !== INSIDE && fenced !== FENCE && p.x > y.land.w * PX + 40;
    };
    /** A clear place out in the country: near you on foot (a wall or two away), further up in the trap; from inside the yard, just out of it. */
    const near = (): Place => {
      const east = y.land.w * PX + 600;
      const from = { x: Math.max(me.place.x, east), y: me.place.y };
      const r = me.abroad.phase === "riding" ? 2400 : 900;
      for (;;) {
        const p = { x: Math.round(from.x + (rand() - 0.5) * r), y: Math.round(from.y + (rand() - 0.5) * r * 0.6) };
        if (clear(p) && p.y > 64) return p;
      }
    };
    /** A clear place far east of you, a dozen walls away. */
    const farOff = (): Place => {
      for (;;) {
        const p = {
          x: Math.round(me.place.x + 9000 + rand() * 7000),
          y: Math.round(me.place.y + (rand() - 0.5) * 1600),
        };
        if (clear(p) && p.y > 64) return p;
      }
    };
    let want: Expect = { kind: "free" };
    /** How many of each order were given, and journeys seen to their end. */
    const seen = {
      home: 0,
      homeEnded: 0,
      long: 0,
      far: 0,
      tap: 0,
      drive: 0,
      walkEnded: 0,
      driveEnded: 0,
      halt: 0,
      gate: 0,
      call: 0,
      frames: 0,
    };
    const fault = (what: string, order: number): never => {
      throw new Error(
        `order ${order}: ${what} (${JSON.stringify(want)}; you at ${JSON.stringify(me.place)}, ${me.abroad.phase})`,
      );
    };
    /** A frame, and what it must hold. */
    const frame = async (order: number): Promise<void> => {
      seen.frames++;
      clock.step = rand() < 0.5 ? 0.01 : 0.6;
      await workers.tick();
      me.step(1 / 60);
      const f = me.abroad.figure;
      const t = me.abroad.trap;
      const riding = me.abroad.phase === "riding";
      if (want.kind === "halted") {
        // Stood still once it has stopped: nothing answered late moves it.
        if (want.at === null) {
          if (--want.settle <= 0 && f.speed === 0 && (t === null || t.speed === 0)) want.at = { ...me.place };
        } else if (far(me.place, want.at) > 2) fault("moved after a halt", order);
      } else if (want.kind === "walk" && !riding && f.going && f.goingTo !== null && far(f.goingTo, want.to) > 1)
        fault(`walking to ${JSON.stringify(f.goingTo)}, not where last asked`, order);
      else if (want.kind === "drive" && riding && t !== null && t.goingTo !== null && far(t.goingTo, want.to) > 1)
        fault(`driving to ${JSON.stringify(t.goingTo)}, not where last asked`, order);
      else if (want.kind === "home" && riding && t !== null && t.goingTo !== null && far(t.goingTo, want.to) > 1)
        fault(`driving to ${JSON.stringify(t.goingTo)}, not the place chosen`, order);
    };
    /** Frames until the journey asked for ends, or `most`: and whether it ended at its place. */
    const until = async (order: number, most: number): Promise<void> => {
      for (let k = 0; k < most; k++) {
        await frame(order);
        const f = me.abroad.figure;
        const t = me.abroad.trap;
        if (want.kind === "walk" && !f.going && f.speed === 0) {
          if (far(me.place, want.to) > 4) fault("the walk ended short of its place", order);
          seen.walkEnded++;
          return;
        }
        // Home: up in the trap once it is called and walked to, and then driven to the place chosen.
        if (want.kind === "home" && k > 120 && me.abroad.phase === "foot" && t === null && !f.going && f.speed === 0)
          fault("Home with a place chosen ended on foot, the place forgotten", order);
        if (
          want.kind === "home" &&
          k > 120 &&
          me.abroad.phase === "riding" &&
          t !== null &&
          t.goingTo === null &&
          t.speed === 0
        ) {
          if (far(me.place, want.to) > 8) fault("Home's drive ended short of the place chosen", order);
          seen.homeEnded++;
          return;
        }
        if (want.kind === "drive" && t !== null && t.goingTo === null && t.speed === 0) {
          if (far(me.place, want.to) > 8) fault("the drive ended short of its place", order);
          seen.driveEnded++;
          return;
        }
      }
      if (want.kind === "walk" || want.kind === "drive" || want.kind === "home")
        fault(`the journey had not ended after ${most} frames`, order);
    };

    for (let order = 0; order < 2000; order++) {
      // Time passes between orders, whatever the order (one that does not fit the moment is none).
      const frames = Math.floor(rand() * 40);
      for (let k = 0; k < frames; k++) await frame(order);
      const roll = rand();
      const phase = me.abroad.phase;
      const onFoot = phase === "foot";
      const riding = phase === "riding" && !me.abroad.trap?.settingOff;
      // On foot (the trap waiting for you, or going, too) a tap walks you; up, it drives the trap.
      const walks = onFoot || phase === "waiting" || phase === "going";
      const can = { tap: walks || phase === "riding", far: walks || riding };
      if (roll < 0.03) {
        if (!can.far) continue;
        // Far: across a third of the country. It must start, and is halted once it has.
        const to = { x: me.place.x + 300_000 + Math.round(rand() * 300_000), y: me.place.y };
        if (!me.tap(to)) continue;
        want = { kind: "far", frames: 0, start: { ...me.place } };
        seen.far++;
        let k = 0;
        for (; k < 900 && far(me.place, want.start) < 16; k++) await frame(order);
        if (k >= 900) fault("a far place never started", order);
        me.halt();
        want = { kind: "halted", at: null, settle: 120 };
      } else if (roll < 0.55) {
        if (!can.tap) continue;
        // Up in the trap, now and then a long drive across a dozen walls: by ways found a part at a
        // time (as far as a search reaches), each planned on from near its end. Seen to its end.
        const long = phase === "riding" && rand() < 0.2;
        const to = long ? farOff() : near();
        // Not taken while the trap draws up for you to get down: no order then.
        if (!me.tap(to)) continue;
        want = phase === "riding" ? { kind: "drive", to } : { kind: "walk", to };
        if (phase === "riding") seen.drive++;
        else seen.tap++;
        // Sometimes let it end, and see it end at its place; mostly another order comes first.
        if (long) seen.long++;
        if (long) await until(order, 60 * 150);
        else if (rand() < 0.15) await until(order, 60 * 40);
      } else if (roll < 0.63) {
        me.halt();
        seen.halt++;
        want = { kind: "halted", at: null, settle: 120 };
      } else if (roll < 0.76) {
        if (!onFoot) continue;
        // Into the yard, and the trap called there: to its gate, where it waits, and you walk out to it.
        me.put({ x: doorOf(y).x, y: doorOf(y).y - 40 });
        if (rand() < 0.5) {
          me.call();
          seen.gate++;
          want = { kind: "free" };
        } else {
          // Or Home to a place chosen from your places, far off: the trap waits at the gate, you walk out
          // to it and get up, and it drives you there. Seen to its end.
          me.put({ x: theirPorch.x, y: theirPorch.y - 64 });
          const to = farOff();
          if (me.home(to, Math.round(far(me.place, to) / PX)) !== "drive")
            fault("Home far off did not call the trap", order);
          want = { kind: "home", to };
          seen.home++;
          await until(order, 60 * 200);
        }
      } else if (roll < 0.92) {
        // Called (you get up), up it draws up and you get down, and waiting it is sent away.
        if (!can.tap) continue;
        // Called outside the fence (you get up), or, up, it draws up and you get down.
        me.call();
        seen.call++;
        want = { kind: "free" };
      }
    }
    // Enough of every kind of order, and journeys seen to their end, for the checks to mean something.
    expect(seen.long).toBeGreaterThan(30);
    expect(seen.far).toBeGreaterThan(20);
    expect(seen.walkEnded).toBeGreaterThan(30);
    expect(seen.driveEnded).toBeGreaterThan(60);
    expect(seen.gate).toBeGreaterThan(15);
    expect(seen.homeEnded).toBeGreaterThan(15);
    expect(seen.halt).toBeGreaterThan(80);
    expect(seen.call).toBeGreaterThan(150);
    solid.forget();
  }, 600_000);
});
