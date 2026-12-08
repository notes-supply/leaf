/**
 * The bar's words on a drive in the pony trap to a place you chose (`test/drives.ts`), as the page says
 * them: each press as Home's (`Out.home`: `Trip.start` with the road distance, `drivingOn` with Leaf's
 * way), the trip stepped every frame with the trap's own way left (`Out.step`), and the words read from the
 * bar's own function (`ui/abroad.ts`, `ridingWords`). Then judged against the drive as it went: whether
 * the number it says went up, how far its count of tiles was from the tiles the trap really drove on from
 * there, and whether after a press it said the new place from the first frame.
 */
import type { Place } from "@sequoia-leaf/factory";
import type { Region } from "@sequoia-leaf/land";

import type { Abroad } from "../src/figure/abroad.ts";
import { Trip } from "../src/figure/trip.ts";
import { drivingOn, roadWayTo, tilesOf } from "../src/places.ts";
import { ridingWords } from "../src/ui/abroad.ts";

/** What the bar said on a drive, judged. */
export interface BarSaw {
  /** Times the number it said went up but at a press: more tiles, more minutes, or minutes after tiles. */
  readonly rises: number;
  /**
   * Frames, after the last press, of a drive that arrived, it said a count of tiles under half or over twice
   * the tiles the trap really drove on from there, and more than `NEAR` apart; and the longest run of
   * them, in seconds. Minutes are not judged: Leaf's drives say them (`drive-told-in-time`).
   */
  readonly wrong: number;
  readonly wrongLongest: number;
  /** Frames after a press, while it drove there, that it did not say the new place. */
  readonly stale: number;
  /** Its words at the frame after each press, and a second later; and at its first rises, before and after. */
  readonly pressed: readonly string[];
  readonly rose: readonly string[];
}

/** Tiles within which a count is not judged wrong: the last few tiles, the place's own room. */
const NEAR = 3;
/** The number the bar says, and whether of tiles or minutes. */
const COUNT = /(\d[\d,]*) (tile|minute)s?\b/;

/** One frame of the bar: what it said, the count in it, and how far the trap had gone. */
interface Frame {
  readonly words: string;
  readonly n: number | null;
  readonly minutes: boolean;
  readonly gone: number;
  /** Whether the trap was driving to where it was sent (`Trap.goingTo`) while you rode. */
  readonly going: boolean;
}

/** The bar of one drive, read every frame. */
export class Bar {
  readonly trip = new Trip();
  readonly #frames: Frame[] = [];
  /** The frame of each press, and the place each named. */
  readonly #presses: { readonly frame: number; readonly name: string }[] = [];
  #gone = 0;
  #was: Place | null = null;

  /** A press for `to`, called `name`, from `at`, as Home's: the road distance as how far is left, and Leaf's way for its words. */
  press(region: Region, at: Place, to: Place, name: string): void {
    const parts = roadWayTo(region, at, to);
    this.trip.start(tilesOf(parts), at, name);
    drivingOn(this.trip, { parts });
    this.#presses.push({ frame: this.#frames.length, name });
  }

  /** A frame of the page: the trip stepped with the trap's own way left while you ride, and the bar's words read. */
  frame(me: Abroad): void {
    const driving = me.phase === "riding" ? me.trap : null;
    const at = me.place;
    this.trip.step(at, driving?.wayLeft ?? null);
    if (this.#was !== null) this.#gone += Math.hypot(at.x - this.#was.x, at.y - this.#was.y);
    this.#was = { x: at.x, y: at.y };
    const words = ridingWords({ abroad: me, trip: this.trip });
    const m = COUNT.exec(words);
    const n = m?.[1] === undefined ? null : Number(m[1].replaceAll(",", ""));
    const going = driving?.goingTo != null;
    this.#frames.push({ words, n, minutes: m?.[2] === "minute", gone: this.#gone, going });
  }

  /** What it said, judged; `arrived`, whether the drive came to its place (else no count of tiles is judged). */
  saw(arrived: boolean): BarSaw {
    const f = this.#frames;
    const last = this.#presses.at(-1);
    const pressed = new Set(this.#presses.map((p) => p.frame));
    let [rises, wrong, run, longest, stale] = [0, 0, 0, 0, 0];
    const rose: string[] = [];
    // How far the trap had gone by its last frame: the tiles it really drove on from any frame.
    const end = f.at(-1)?.gone ?? 0;
    for (const [k, now] of f.entries()) {
      const was = f[k - 1];
      if (was !== undefined && !pressed.has(k) && was.n !== null && now.n !== null) {
        const up = now.minutes === was.minutes ? now.n > was.n : now.minutes;
        if (up && rises++ < 3) rose.push(`${was.words} → ${now.words}`);
      }
      const after = last !== undefined && k >= last.frame;
      if (after && now.going && !now.words.startsWith(`To ${last.name}:`)) stale++;
      const left = (end - now.gone) / 16;
      const off =
        arrived && after && now.n !== null && !now.minutes && Math.abs(now.n - left) > NEAR
          ? now.n < left / 2 || now.n > left * 2
          : false;
      run = off ? run + 1 : 0;
      if (off) [wrong, longest] = [wrong + 1, Math.max(longest, run / 60)];
    }
    const at = (k: number): string => f[Math.min(k, f.length - 1)]?.words ?? "";
    return {
      rises,
      wrong,
      wrongLongest: longest,
      stale,
      pressed: this.#presses.flatMap((p) => [at(p.frame), at(p.frame + 60)]),
      rose,
    };
  }
}
