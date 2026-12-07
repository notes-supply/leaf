/**
 * The people of the country near you: everybody the country's room says you hear (`joinCountry` in
 * the kit, given `crowd.ears`), each drawn on foot or driving a trap, as their moves say, appearing
 * as they are met and fading as they part. Places come in the room's units (sixteenths of a pixel
 * from the country's corner) and are drawn in the page's, through `origin.ts`.
 *
 * A crowd costs the frame little. Figures are kept by least recent use (`skins.ts`), a few baked a
 * frame, the nearest first; past the most kept, the furthest are drawn plain. Only who is in view is
 * drawn. Name plates are written for the nearest few to you
 * (`PLATES`) and whoever is pointed at, not for everybody: the plates' canvas is written again only
 * when one of those moves, and six plates are six writes, where sixty-four were sixty-four.
 */
import { PIXEL_UNITS } from "@sequoia-leaf/core";
import type { CountryEars, CountryLive, Mode } from "@sequoia-leaf/kit/country.ts";
import type { LiveMember } from "@sequoia-leaf/kit/realtime.ts";
import { type Dir, POSE } from "@sequoia-leaf/kit/skin.ts";

import type { Light } from "../lamplight.ts";
import { fromCountry } from "../origin.ts";
import { drawBody, drawTrap, trapLights } from "./drawn.ts";
import { SKINS } from "./skins.ts";
import { angleOf, type Face, faceFrom } from "./trap-face.ts";
import type { Put } from "./you.ts";

/** How many of the nearest wear a plate, and how near the pointer must be to somebody's feet for theirs, in pixels. */
export const PLATES = 6;
const POINTED = 14;
/** Seconds of fading in and out, as a yard's visitors fade. */
const FADE = 0.25;
/** The bit of a motion's flags that says somebody is off the ground in a hop. */
const FLAG_HOP = 2;
/** How far past the view somebody may stand and still show, in pixels: a trap's length. */
const MARGIN = 40;

/** Somebody heard, as the page draws them. */
interface Person {
  readonly member: LiveMember;
  x: number;
  y: number;
  /** The way they face: of four on foot, of eight in a trap (`Face`). */
  way: Face;
  pose: number;
  mode: Mode;
  up: boolean;
  alpha: number;
  seen: boolean;
  leaving: boolean;
  /** How far from you, in pixels. */
  far: number;
}

/** A plate to write: whose, and their feet in the page's pixels. */
export interface Plate {
  readonly name: string;
  readonly x: number;
  readonly y: number;
  readonly alpha: number;
  readonly mode: Mode;
}

/** A box of the page, in its pixels. */
export interface View {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

const dirOf = (n: number): Dir => (n === 1 || n === 2 || n === 3 ? n : 0);
const inView = (v: View, x: number, y: number): boolean =>
  x >= v.x - MARGIN && x < v.x + v.w + MARGIN && y >= v.y - MARGIN && y < v.y + v.h + MARGIN * 2;

export class Crowd {
  readonly #people = new Map<number, Person>();
  #me: number | null = null;
  /** The room, once the page has joined it. */
  room: CountryLive | null = null;
  /** How many were drawn in the last frame, and how many plates written. */
  drawn = 0;
  plated = 0;

  /** What the room tells the page, for `joinCountry`. */
  readonly ears: CountryEars = {
    welcome: (you, roster) => {
      this.#me = you;
      const here = new Set(roster.map((m) => m.id));
      for (const [id, p] of this.#people) if (!here.has(id)) p.leaving = true;
      this.#meet(roster);
    },
    met: (people) => this.#meet(people),
    parted: (ids) => {
      for (const id of ids) {
        const p = this.#people.get(id);
        if (p) p.leaving = true;
      }
    },
    status: (s) => {
      if (s === "replaced" || s === "signedout") for (const p of this.#people.values()) p.leaving = true;
    },
  };

  #meet(people: readonly LiveMember[]): void {
    for (const member of people) {
      if (member.id === this.#me) continue;
      const had = this.#people.get(member.id);
      if (had !== undefined && had.member.player === member.player) {
        had.leaving = false;
        continue;
      }
      this.#people.set(member.id, {
        member,
        x: 0,
        y: 0,
        way: 0,
        pose: POSE.stand,
        mode: "foot",
        up: false,
        alpha: 0,
        seen: false,
        leaving: false,
        far: Number.POSITIVE_INFINITY,
      });
    }
  }

  /** Everybody seen now: their name, how they go, where (the page's pixels), the way they face (radians from east) and how much of them shows. */
  seen(): {
    readonly player: string;
    readonly name: string;
    readonly mode: Mode;
    readonly x: number;
    readonly y: number;
    readonly head: number;
    readonly alpha: number;
  }[] {
    return [...this.#people.values()]
      .filter((p) => p.seen && p.alpha > 0)
      .map((p) => ({
        player: p.member.player,
        name: p.member.name,
        mode: p.mode,
        x: p.x,
        y: p.y,
        head: angleOf(p.way),
        alpha: p.alpha,
      }));
  }

  /** How many are heard, fading in or out among them. */
  get size(): number {
    return this.#people.size;
  }

  /** A frame of `dt` seconds: where each is now, as the room plays them out, and how far from you (`me`, the page's pixels). */
  step(dt: number, me: { readonly x: number; readonly y: number }): void {
    SKINS.frame();
    const room = this.room;
    for (const [id, p] of this.#people) {
      const m = p.leaving || room === null ? null : room.sample(id);
      if (m !== null) {
        const at = fromCountry(m.x / PIXEL_UNITS, m.y / PIXEL_UNITS);
        [p.x, p.y, p.way, p.pose, p.mode] = [
          at.x,
          at.y,
          m.mode === "trap" ? faceFrom(m.facing) : dirOf(m.facing),
          m.pose,
          m.mode,
        ];
        p.up = (m.flags & FLAG_HOP) !== 0;
        p.seen = true;
      }
      p.alpha = Math.max(0, Math.min(1, p.alpha + (p.leaving ? -dt : p.seen ? dt : 0) / FADE));
      if (p.leaving && p.alpha <= 0) {
        this.#people.delete(id);
        continue;
      }
      p.far = Math.hypot(p.x - me.x, p.y - me.y);
    }
  }

  /** Draws everybody in view among what stands (`put`, the frame's corner at `cx`, `cy`; `seen` puts a place on the screen's grid). */
  draw(put: Put, view: View, seen: (v: number) => number): void {
    this.drawn = 0;
    // The nearest are asked for their figures first: past the most kept, the furthest wait, drawn plain meanwhile.
    const shown = [...this.#people.values()].filter((p) => p.seen && p.alpha > 0 && inView(view, p.x, p.y));
    for (const p of shown.toSorted((a, b) => a.far - b.far)) {
      const body = SKINS.of(p.member.player, p.member.name) ?? SKINS.plain();
      if (body === null) continue;
      const at = { x: seen(p.x) - view.x, foot: seen(p.y) - view.y, z: p.y };
      if (p.mode === "trap") drawTrap(put, { face: p.way, moment: p.pose % 3 }, at, p.alpha, body);
      else drawBody(put, body, at, dirOf(p.way), p.pose, p.up, p.alpha);
      this.drawn++;
    }
  }

  /** The lanterns of everybody driving in view, from the frame's corner. */
  lights(view: View): Light[] {
    const out: Light[] = [];
    for (const p of this.#people.values())
      if (p.seen && p.mode === "trap" && p.alpha > 0 && inView(view, p.x, p.y))
        out.push(...trapLights({ face: p.way, moment: 0 }, p.x - view.x, p.y - view.y, p.alpha));
    return out;
  }

  /** The plates to write: the `PLATES` nearest you in view, and whoever stands nearest the pointer (`pointer`, the page's pixels), within a few pixels of their feet. */
  plates(view: View, pointer: { readonly x: number; readonly y: number } | null): Plate[] {
    const shown = [...this.#people.values()].filter((p) => p.seen && p.alpha > 0 && inView(view, p.x, p.y));
    const near = shown.toSorted((a, b) => a.far - b.far).slice(0, PLATES);
    if (pointer !== null) {
      let best: Person | null = null;
      let far: number = POINTED;
      for (const p of shown) {
        const d = Math.hypot(p.x - pointer.x, p.y - 10 - pointer.y);
        if (d < far) [best, far] = [p, d];
      }
      if (best !== null && !near.includes(best)) near.push(best);
    }
    this.plated = near.length;
    return near.map((p) => ({ name: p.member.name, x: p.x, y: p.y, alpha: p.alpha, mode: p.mode }));
  }
}
