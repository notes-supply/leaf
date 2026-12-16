/**
 * A figure, however it is moved (`Figure`): which way it faces, how its legs go, its hop, and how it
 * rests, as the town's figures do; and what its feet did (`Footing`), for whoever makes the sounds and
 * the dust. Today's walk (`character.ts`) and the new one (`walker.ts`) move it.
 */
import { type Dir, POSE, RUN as RUNNING, WALK as WALKING } from "@sequoia-leaf/core/poses.ts";

import { GAIT, HOP, REST } from "./feel.ts";

/** The ways a figure faces, as the kit's frames have them. */
export const FACING = { down: 0, left: 1, right: 2, up: 3 } as const;

/** A figure, however it is moved: which way it faces, how its legs go, its hop, and how it rests. */
export class Figure {
  /** Where its feet are, in pixels of the art. */
  x: number;
  y: number;
  way: Dir = FACING.down;
  moving = false;
  running = false;
  /** How far its legs have gone, in poses of its walk or run. */
  #poses = 0;
  /** Seconds it has stood still. */
  #rested = 0;
  /** Seconds left of the hop it is in. */
  #hop = 0;

  constructor(x: number, y: number) {
    this.x = x;
    this.y = y;
  }

  /**
   * Turns to face the way a move goes. It keeps the way it faces until the other is further by
   * `GAIT.turnBy`, so that a way near the diagonal does not turn it back and forth.
   */
  protected turn(dx: number, dy: number): void {
    const [ax, ay] = [Math.abs(dx), Math.abs(dy)];
    if (ax < 0.001 && ay < 0.001) return;
    const sideways = this.way === FACING.left || this.way === FACING.right;
    const across = sideways ? ax * GAIT.turnBy >= ay : ax > ay * GAIT.turnBy;
    this.way = across ? (dx < 0 ? FACING.left : FACING.right) : dy < 0 ? FACING.up : FACING.down;
  }

  /**
   * Its legs go `gone` pixels in a frame of `dt` seconds, at a walk or a run, a pose to so many pixels
   * (the walk's or the run's, unless said). Gives back whether a foot came down.
   */
  protected legs(
    gone: number,
    running: boolean,
    dt: number,
    pose: number = running ? GAIT.runPose : GAIT.walkPose,
  ): boolean {
    const was = this.moving;
    this.moving = gone > 0.001;
    this.running = this.moving && running;
    if (!this.moving) {
      this.#rested += dt;
      return false;
    }
    this.#rested = 0;
    // Setting off, the first foot comes down almost at once.
    if (!was) this.#poses = 0.7;
    const before = Math.floor(this.#poses);
    this.#poses += gone / pose;
    const now = Math.floor(this.#poses);
    return now !== before && now % 2 === 1;
  }

  /** Whether it is in a hop. */
  get hopping(): boolean {
    return this.#hop > 0;
  }

  /** Hops once; asked again while hopping, it finishes the hop it is in. */
  hop(): void {
    if (this.#hop <= 0) this.#hop = HOP.seconds;
  }

  /** What passes on a figure whatever moves it: its hop. */
  protected passing(dt: number): void {
    if (this.#hop > 0) this.#hop -= dt;
  }

  /** How far off the ground a hop has it, in pixels. */
  get lift(): number {
    return this.#hop > 0 ? Math.abs(Math.sin((1 - this.#hop / HOP.seconds) * Math.PI)) * HOP.high : 0;
  }

  /** The pose it is drawn in (the kit's `POSE`): a step of its walk or its run, or at rest a breath now and then and a blink. */
  get pose(): number {
    if (this.moving) return (this.running ? RUNNING : WALKING)[Math.floor(this.#poses) % 4] ?? POSE.stand;
    const rest = this.#rested - REST.after;
    if (rest < 0) return POSE.stand;
    if (rest % REST.blinkEvery < REST.blinkFor) return POSE.blink;
    return rest % REST.breathEvery < REST.breathFor ? POSE.breath : POSE.stand;
  }
}

/** What the player's feet did, for whoever makes the sounds and the dust. */
export interface Footing {
  /** A foot came down, at a walk or a run. */
  step(run: boolean): void;
  /** It pulled up out of a run. */
  pullUp(): void;
  /** It ran into something solid. */
  bump(): void;
  /** It was put aside from where something was built. */
  aside(): void;
}
