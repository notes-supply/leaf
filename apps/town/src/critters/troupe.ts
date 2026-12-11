/**
 * Who is on the stage, and every hop they have been asked for. It keeps one promise: a hop always settles.
 * It settles when the hop lands; when its actor is asked for another; and, in that same step, when its actor
 * leaves the stage, whoever replaced or dropped it. So nothing that awaits a hop waits on one that can no
 * longer run, whatever the scene does under it: setting off, a meeting, a change of form and coming home all
 * reach their end.
 */
import { clamp, type Pt } from "@sequoia-leaf/kit/util.ts";

/** A hop under way: from a point to a point in an arc, over a while of the stage's clock. */
export interface Hop {
  readonly from: Pt;
  readonly to: Pt;
  readonly t0: number;
  readonly dur: number;
  readonly arc: number;
  readonly done: () => void;
}

/** What of an actor a hop moves. */
export interface Hopper {
  readonly key: string;
  x: number;
  y: number;
  lift: number;
  left: boolean;
  go: Hop | null;
}

/** Ends whatever hop an actor is in, where it has got to: whoever awaits it goes on. */
function settle(a: Hopper): void {
  const go = a.go;
  if (!go) return;
  a.go = null;
  a.lift = 0;
  go.done();
}

export class Troupe<A extends Hopper> {
  #on: A[] = [];

  get all(): readonly A[] {
    return this.#on;
  }

  /** Whoever is on the stage from now. Those who leave it have every hop they were asked for settled here, before anything else runs. */
  replace(next: readonly A[]): void {
    const leaving = this.#on.filter((a) => !next.includes(a));
    this.#on = [...next];
    for (const a of leaving) settle(a);
  }

  add(a: A): void {
    this.#on.push(a);
  }

  drop(key: string): void {
    this.replace(this.#on.filter((a) => a.key !== key));
  }

  /** Sends an actor to a point in an arc from `now`. Settled when it lands, and at once for one not on the stage. */
  hop(a: A, to: Pt, now: number, dur: number, arc: number): Promise<void> {
    return new Promise((done) => {
      settle(a);
      if (!this.#on.includes(a)) {
        done();
        return;
      }
      if (Math.abs(to.x - a.x) > 0.5) a.left = to.x < a.x;
      a.go = { from: { x: a.x, y: a.y }, to, t0: now, dur, arc, done };
    });
  }

  /** Moves everybody who is hopping to where they are at `now`, and lands those who have arrived. */
  step(now: number): void {
    for (const a of this.#on) {
      const go = a.go;
      if (!go) continue;
      const k = clamp((now - go.t0) / Math.max(go.dur, 1e-9), 0, 1);
      const e = go.arc > 0 ? k : k * k * (3 - 2 * k);
      a.x = go.from.x + (go.to.x - go.from.x) * e;
      a.y = go.from.y + (go.to.y - go.from.y) * e;
      a.lift = Math.sin(k * Math.PI) * go.arc;
      if (k >= 1) settle(a);
    }
  }
}
