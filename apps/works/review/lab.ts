/**
 * The movement lab: how moving looks, measured. A scene is a script of what a player does (keys
 * held, a tap, the trap called) at moments of its own clock; it is played on a rig (the country's
 * review page's own frame step, `lab-country.ts`, in Bun or in the page) at a series of frame times
 * (60 or 144 a second, or frames that jitter between 8 and 33 ms), and every frame is recorded: the
 * mover's place, where it is drawn on the screen, where a fixed point of the ground is drawn, how fast
 * it goes and the way it faces. From the frames come the numbers the model is held to (`measures`).
 *
 * Nothing here draws or reads the page: it runs in Bun (`lab-run.ts`, the tests) and in the page alike.
 */
import { FINGER } from "@sequoia-leaf/country/figure/feel.ts";

import { Finger, type Held } from "../src/figure/finger.ts";

/** A place, in the country's pixels or on the screen. */
export interface Pt {
  readonly x: number;
  readonly y: number;
}

/**
 * What the player does at a moment (seconds from the scene's start): holds keys (0, 0 lets go), puts a
 * finger down on the ground or moves it (CSS pixels from where it first went down; null lifts it),
 * taps a place of the country, calls the trap, or sends the trap along stops by itself (the review
 * page's `drive`).
 */
export interface Act {
  readonly at: number;
  readonly steer?: readonly [number, number];
  readonly finger?: Pt | null;
  readonly tap?: Pt;
  readonly call?: true;
  readonly along?: readonly Pt[];
}

/** A scene: where you start (the country's pixels), up in the trap or not (and the way it heads, in radians from east: the first keys' way), what you do, and how long it lasts. */
export interface Scene {
  readonly name: string;
  readonly start: Pt;
  readonly trap: boolean;
  readonly acts: readonly Act[];
  readonly seconds: number;
}

/** One frame as the lab saw it, after the frame was stepped. */
export interface Seen {
  /** The scene's clock at the end of the frame, and the frame's length, in seconds. */
  readonly t: number;
  readonly dt: number;
  /** Where the mover is drawn (the country's pixels, before rounding), and where it and a fixed point of the ground land on the screen (screen pixels). */
  readonly x: number;
  readonly y: number;
  readonly sx: number;
  readonly sy: number;
  readonly gx: number;
  readonly gy: number;
  /** Screen pixels to an art pixel, how fast the mover says it goes (pixels a second), the way it faces, and how you go. */
  readonly z: number;
  readonly speed: number;
  readonly face: number;
  readonly phase: string;
  /** Whether the mover's place is on a road or a lane. */
  readonly road: boolean;
}

/** What the lab drives: a page's step, with the player's hands on it. */
export interface Rig {
  /** You are put at a place of the country, on foot, the trap gone; then up in the trap, if asked, standing there heading `head` (radians from east). */
  start(at: Pt, trap: boolean, head: number): void;
  /** The keys held change `ago` seconds before the end of the frame about to be stepped. */
  steer(dx: number, dy: number, ago: number): void;
  tap(to: Pt): void;
  call(): void;
  along(stops: readonly Pt[]): void;
  /** A frame of `dt` seconds, ending at the scene's `t`. */
  frame(dt: number, t: number): void;
  /** The frame as it was drawn. */
  seen(): Omit<Seen, "t" | "dt">;
}

/** How long a frame lasts: steadily at 60 or 144 a second, or jittering between 8 and 33 ms. */
export type Rate = "60" | "144" | "jitter";
export const RATES: readonly Rate[] = ["60", "144", "jitter"];

/** A seeded stream of numbers between 0 and 1 (mulberry32), so a jittering run is the same every time. */
function stream(seed: number): () => number {
  const s = { a: seed >>> 0 };
  return () => {
    s.a = (s.a + 0x6d2b79f5) >>> 0;
    let k = s.a;
    k = Math.imul(k ^ (k >>> 15), k | 1);
    k ^= k + Math.imul(k ^ (k >>> 7), k | 61);
    return ((k ^ (k >>> 14)) >>> 0) / 4294967296;
  };
}

/** The frames' lengths, in seconds, for a scene of so many seconds at a rate. */
export function frameTimes(rate: Rate, seconds: number, seed = 7): number[] {
  const next = stream(seed);
  const out: number[] = [];
  for (let t = 0; t < seconds - 1e-9;) {
    const dt = rate === "60" ? 1 / 60 : rate === "144" ? 1 / 144 : (8 + next() * 25) / 1000;
    out.push(dt);
    t += dt;
  }
  return out;
}

/** The way the first keys held point, or the first finger drawn a drag's length, in radians from east (none: south). */
export function headOf(acts: readonly Act[]): number {
  for (const a of acts) {
    if (a.steer !== undefined && (a.steer[0] !== 0 || a.steer[1] !== 0)) return Math.atan2(a.steer[1], a.steer[0]);
    const f = a.finger;
    if (f && Math.hypot(f.x, f.y) > FINGER.tap) return Math.atan2(f.y, f.x);
  }
  return Math.PI / 2;
}

/** A finger as the player's hand has it in a scene: put down, moved and lifted, steering the rig as the page's own finger steers you (`finger.ts`). */
class Hand {
  #finger: Finger | null = null;
  #held: Held = { dx: 0, dy: 0 };

  /** The finger put down, moved to `at` or lifted (null) at the scene's moment `t` (seconds): the rig is steered `ago` seconds before the frame's end if the way it holds changed. */
  touch(rig: Rig, at: Pt | null, ago: number, t: number): void {
    if (at === null) this.#finger = null;
    else if (this.#finger === null) this.#finger = new Finger(at.x, at.y, t * 1000);
    else this.#finger.move(at.x, at.y, t * 1000);
    const held = this.#finger?.held ?? { dx: 0, dy: 0 };
    if (held.dx === this.#held.dx && held.dy === this.#held.dy) return;
    this.#held = held;
    rig.steer(held.dx, held.dy, ago);
  }
}

/** Plays a scene on a rig at a series of frame lengths, giving back every frame seen. */
export function play(rig: Rig, scene: Scene, frames: readonly number[]): Seen[] {
  const acts = scene.acts.toSorted((a, b) => a.at - b.at);
  rig.start(scene.start, scene.trap, headOf(acts));
  const hand = new Hand();
  const out: Seen[] = [];
  let [t, next] = [0, 0];
  for (const dt of frames) {
    // What happened before this frame ends is told to the rig before it is stepped, with its moment.
    for (let a = acts[next]; a !== undefined && a.at <= t + dt + 1e-9; a = acts[++next]) {
      if (a.steer) rig.steer(a.steer[0], a.steer[1], t + dt - a.at);
      if (a.finger !== undefined) hand.touch(rig, a.finger, t + dt - a.at, a.at);
      if (a.tap) rig.tap(a.tap);
      if (a.call) rig.call();
      if (a.along) rig.along(a.along);
    }
    t += dt;
    rig.frame(dt, t);
    out.push({ t, dt, ...rig.seen() });
  }
  return out;
}
