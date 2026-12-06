/**
 * What a script drives the country's review page by (`window.country`), from inside the page's own
 * frames: put you somewhere, walk or drive you there, call the trap, steer, zoom, wait for the
 * ground, time the frames while you drive a road at full pace, and say how things stand (who is
 * heard, how many are drawn and plated, how many figures are kept).
 */
import type { Painter } from "@sequoia-leaf/kit/painter.ts";
import type { Scope } from "@sequoia-leaf/kit/scope.ts";
import type { Region } from "@sequoia-leaf/land";

import type { Abroad } from "../src/figure/abroad.ts";
import type { Crowd } from "../src/figure/crowd.ts";
import type { Finger } from "../src/figure/finger.ts";
import { COUNTRY_MOST } from "../src/figure/route.ts";
import { SKINS } from "../src/figure/skins.ts";
import type { CountrySolid } from "../src/figure/solid.ts";
import type { Floor } from "../src/floor.ts";
import type { Box } from "../src/ground-source.ts";
import { fromCountry, toCountry } from "../src/origin.ts";
import { furthestNear, natural } from "../src/zoom.ts";
import type { Pt } from "./country-places.ts";
import type { Stage } from "./country-step.ts";
import { labHandles } from "./lab-page.ts";

/** What the keys ask (`dx`, `dy`), where the pointer is (CSS pixels), and a script's own steering, which the keys give way to. */
export interface Input {
  dx: number;
  dy: number;
  pointer: Pt | null;
  scripted: Pt | null;
  /** A finger down on the ground, steering as the keys do (`finger.ts`). */
  finger: Finger | null;
}

/** A frame's times, in milliseconds: since the last, the page's own work, laying the floor, finding what stands; and the tiles laid flat. */
export interface Timed {
  readonly dt: number;
  readonly work: number;
  readonly floor: number;
  readonly stand: number;
  readonly rough: number;
}
/** The frames being timed, while a script times them; and whether the lab holds the page, stepping it itself (`lab-page.ts`). */
export interface Frames {
  now: Timed[] | null;
  held: boolean;
}

/** What the page hands its handles. */
export interface Page {
  readonly me: Abroad;
  readonly crowd: Crowd;
  readonly cam: { x: number; y: number; z: number };
  readonly places: Record<string, Pt>;
  readonly path: readonly Pt[];
  readonly painter: Painter;
  readonly floor: Floor;
  readonly solid: CountrySolid;
  readonly input: Input;
  readonly frames: Frames;
  readonly calm: () => boolean;
  readonly sc: Scope;
  readonly view: () => Box;
  readonly draw: (v: Box, t: number) => number;
  /** Which of the places you were last put at. */
  readonly place: { at: number };
  readonly region: Region;
  /** A frame of `dt` seconds drawn at the moment `t` (milliseconds), as the page steps its own. */
  readonly frameOf: (dt: number, t: number) => void;
  readonly stage: Stage;
  /** The picture, whose pointer events a lab scene's finger is told through. */
  readonly canvas: HTMLCanvasElement;
}

/** The next frame, for a script that waits. */
const nextFrame = (sc: Scope): Promise<void> => new Promise<void>((done) => sc.frame(() => done()));

/** The handles (above). */
export function handlesFor(page: Page) {
  const { me, cam, sc } = page;
  const here = (): Pt => toCountry(me.place.x, me.place.y);
  const frames = async (holds: () => boolean, most: number): Promise<number> => {
    let k = 0;
    // oxlint-disable-next-line no-await-in-loop -- the page moves over successive frames
    for (; k < most && !holds(); k++) await nextFrame(sc);
    return k;
  };
  const handles = {
    places: page.places,
    path: page.path,
    painter: page.painter.webgl ? "webgl" : "2d",
    /** You are put at a place of the country (its pixels), on foot: a jump. */
    look(x: number, y: number): void {
      me.put(fromCountry(x, y));
    },
    jump(name: string): void {
      const at = page.places[name];
      if (at) handles.look(at.x, at.y);
      page.place.at = Math.max(0, Object.keys(page.places).indexOf(name));
    },
    /** Screen pixels to an art pixel: from the screen's natural zoom (the Works' own, `natural`) to the furthest near one the window allows. */
    zoom(z: number): number {
      const nearest = natural(innerWidth * devicePixelRatio, innerHeight * devicePixelRatio);
      cam.z = Math.min(Math.max(z, handles.furthest()), Math.max(nearest, handles.furthest()));
      // A near step is its own scale: the step the view stands at is the same.
      page.stage.step = cam.z;
      return cam.z;
    },
    furthest: (): number =>
      furthestNear(innerWidth * devicePixelRatio, innerHeight * devicePixelRatio, page.floor.window),
    /** Waits until the parts the view wants have come and been taken in, and its ground is all painted and the window round it too. */
    async settled(): Promise<void> {
      await frames(() => false, 10);
      await frames(page.calm, 900);
    },
    /** A tap at a place of the country (its pixels): you walk or drive there. Gives back whether there is anywhere to go. */
    walk: (x: number, y: number): boolean => me.tap(fromCountry(x, y)),
    /** The keys, as a script holds them (0, 0 lets go). */
    steer(dx: number, dy: number): void {
      page.input.scripted = dx === 0 && dy === 0 ? null : { x: dx, y: dy };
    },
    /** Calls the trap, or gets down; and waits until you are up in it, or down and it has gone. */
    async call(): Promise<string> {
      const was = me.phase;
      me.call();
      await frames(() => me.phase === (was === "riding" ? "foot" : "riding"), 300);
      return me.phase;
    },
    /** Times every frame for `ms` milliseconds, whatever happens in them. */
    async time(ms: number): Promise<Timed[]> {
      const out: Timed[] = [];
      page.frames.now = out;
      const until = performance.now() + ms;
      await frames(() => performance.now() >= until, Number.POSITIVE_INFINITY);
      page.frames.now = null;
      return out;
    },
    /** Up in the trap, drives along points of the country (its pixels) for `ms`, timing each frame; and how far it went. */
    async drive(points: readonly Pt[], ms: number): Promise<{ frames: Timed[]; far: number; top: number }> {
      if (me.phase !== "riding") await handles.call();
      const from = here();
      const stops = points.map((q) => fromCountry(q.x, q.y));
      const top = { v: 0 };
      me.trap?.driveAlong(page.solid, stops, COUNTRY_MOST);
      const timing = handles.time(ms);
      await frames(() => {
        top.v = Math.max(top.v, me.trap?.speed ?? 0);
        return page.frames.now === null;
      }, Number.POSITIVE_INFINITY);
      const done = await timing;
      const to = here();
      return { frames: done, far: Math.hypot(to.x - from.x, to.y - from.y), top: top.v };
    },
    /** Everybody seen: their name, how they go, where (the country's pixels), and how much of them shows. */
    people: () =>
      page.crowd.seen().map((p) => {
        const at = toCountry(p.x, p.y);
        return { name: p.name, mode: p.mode, x: at.x, y: at.y, alpha: Math.round(p.alpha * 100) / 100 };
      }),
    /** Why nothing may stand at a place of the country (its pixels), or null where it is clear. */
    solidAt(x: number, y: number): string | null {
      const at = fromCountry(x, y);
      return page.solid.at(at.x, at.y);
    },
    /** How things stand: the zoom, how you go and where (the country's pixels), how fast, and the crowd. */
    state: () => ({
      z: cam.z,
      phase: me.phase,
      mode: me.mode,
      at: here(),
      speed: me.trap?.speed ?? 0,
      heard: page.crowd.size,
      drawn: page.crowd.drawn,
      plates: page.crowd.plated,
      skins: SKINS.size,
      room: page.crowd.room?.state().at ?? "none",
    }),
    /** The picture drawn now with its fires still (the time at 0): its size and its pixels, row by row, four bytes each, in base 64. */
    grab(): { w: number; h: number; rgba: string } {
      const v = page.view();
      page.draw(v, 0);
      const src = page.painter.canvas;
      const copy = document.createElement("canvas");
      [copy.width, copy.height] = [src.width, src.height];
      const g = copy.getContext("2d");
      g?.drawImage(src, 0, 0);
      const data = g?.getImageData(0, 0, copy.width, copy.height).data ?? new Uint8ClampedArray();
      let bin = "";
      for (let k = 0; k < data.length; k += 0x8000) bin += String.fromCharCode(...data.subarray(k, k + 0x8000));
      return { w: copy.width, h: copy.height, rgba: btoa(bin) };
    },
  };
  return { ...handles, lab: labHandles(page, handles) };
}
