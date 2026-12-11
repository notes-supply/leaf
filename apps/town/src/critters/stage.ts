/**
 * The stage of Critters: one canvas drawn in whole pixels, `zoom` of the screen's to one of the art's. It shows
 * a place (the hollow, or a habitat going by, or one stood still for a catch or a match) and whoever is in it:
 * critters as actors that breathe, stray, hop and walk. What happens on it over time is in `moments.ts` and `throw.ts`,
 * which move it through `Rig`. Nothing is drawn while nothing changes, and it rests with the kit's pace.
 */
import type { Habitat } from "@sequoia-leaf/critters/shapes.ts";
import { critterFrames, drawCritter } from "@sequoia-leaf/figures/critterpics.ts";
import { beatAt, type Bend, hoverOf, type Pose } from "@sequoia-leaf/figures/sprites.ts";
import { unit } from "@sequoia-leaf/kit/dom.ts";
import { paced } from "@sequoia-leaf/kit/pace.ts";
import { CREAM, GOLD, INK } from "@sequoia-leaf/kit/palette.ts";
import { ell, R } from "@sequoia-leaf/kit/pix.ts";
import type { Scope } from "@sequoia-leaf/kit/scope.ts";
import { widthOf, write } from "@sequoia-leaf/kit/text.ts";
import { clamp, type Ctx, hash, must, type Pt, type Rect } from "@sequoia-leaf/kit/util.ts";

import type { Sprites } from "../sprites.ts";
import { type Hollow, paintHollow, type Spot } from "./hollowart.ts";
import { NEAR_TALL, nightOf, paintHabitat, paintNightSky, paintSky, type Strips, TILE, WAY } from "./scenery.ts";
import { type Hop, Troupe } from "./troupe.ts";

/** A critter as the stage shows it. */
export interface Shown {
  readonly key: string;
  readonly species: string;
  readonly form: number;
  readonly moonlit: boolean;
  readonly name: string;
}

export type Role = "critter" | "starter" | "sighting" | "wild" | "rival";

export interface Actor {
  readonly key: string;
  readonly role: Role;
  species: string;
  form: number;
  moonlit: boolean;
  name: string;
  x: number;
  y: number;
  left: boolean;
  readonly phase: number;
  lift: number;
  pose: Pose;
  flash: boolean;
  dark: boolean;
  alpha: number;
  hidden: boolean;
  bend: Bend | null;
  go: Hop | null;
  /** Steps on the spot, as one walking does while the land goes by. */
  steps: boolean;
  home: Spot | null;
  stirs: number;
  /** Its name is shown until then. */
  named: number;
  /** A word over it in place of its name (the move it is making), until a moment of the stage's clock. */
  says: { readonly text: string; readonly until: number } | null;
  /** How much it has left, 0 to 1, as a bar over it in a colour; null for no bar. */
  bar: { share: number; readonly colour: string } | null;
  /** Where its bar and its words hang while it has a place of its own (in a fight): they stay there while it steps out. */
  post: Pt | null;
}

export type Ask =
  | { readonly at: "start"; readonly starters: readonly Shown[] }
  | { readonly at: "home"; readonly party: readonly Shown[] }
  | { readonly at: "walk"; readonly habitat: Habitat; readonly party: readonly Shown[] }
  | { readonly at: "catch"; readonly habitat: Habitat; readonly sighting: Shown; readonly seed: number }
  /** A match: a habitat stood still, and whoever `stand` puts on it, asked again each time the stage is laid out. */
  | {
      readonly at: "fight";
      readonly habitat: Habitat;
      readonly key: string;
      readonly seed: number;
      readonly stand: () => void;
    };

/** Where things lie in the view now, in the art's pixels. */
export interface Lay {
  readonly vw: number;
  readonly vh: number;
  readonly zoom: number;
  /** The part of the view nothing of the page lies over. */
  readonly free: Rect;
  /** Where feet stand on a way, and where the land meets the sky. */
  readonly feet: number;
  readonly horizon: number;
}

interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  readonly pull: number;
  readonly t0: number;
  readonly life: number;
  readonly colour: string;
  readonly size: number;
  readonly pic: HTMLCanvasElement | null;
}

export interface Rig {
  now(): number;
  lay(): Lay;
  gone(): boolean;
  actors(): readonly Actor[];
  actor(key: string): Actor | undefined;
  add(shown: Shown, role: Role, x: number, y: number): Actor;
  drop(key: string): void;
  /** Sends an actor to a point in an arc; done when it lands. */
  hop(a: Actor, to: Pt, dur: number, arc: number): Promise<void>;
  after(seconds: number): Promise<void>;
  /** Does something once so many seconds of the stage's clock have gone by. */
  later(seconds: number, fn: () => void): void;
  /** Calls `fn` each frame with how far through `seconds` it is, 0 to 1; done at 1, or as soon as `fn` answers false. */
  tween(seconds: number, fn: (k: number) => unknown): Promise<void>;
  /** A press, a drag and a letting go on the stage, in the art's pixels: a moment that takes one answers true. */
  grabs(fn: ((kind: "down" | "move" | "up", at: Pt) => boolean) | null): void;
  spark(s: Omit<Spark, "t0">): void;
  burst(x: number, y: number, n: number, colours: readonly string[], speed: number, life?: number): void;
  /** What a moment draws of its own, over the actors and under the near edge; null when it is over. */
  draws(fn: ((g: Ctx, t: number) => void) | null): void;
  hollow(): Hollow | null;
  /** Holds the actors' own stirring, and a walk's going by, still while a moment has them. */
  hold(on: boolean): void;
  wake(): void;
}

export interface StageHost {
  /** The part of the canvas nothing lies over, in the page's pixels from the canvas's corner. */
  free(): Rect;
  pressed(a: Actor): void;
}

export interface Stage {
  readonly rig: Rig;
  show(ask: Ask): Promise<void>;
  /** Fits the stage to its canvas and its free part again, if either has changed; done once everybody stands anew. */
  resize(): Promise<void>;
  scene(): Ask["at"] | null;
  close(): void;
}

/**
 * What the stage is shown on: the page's window (`onPage`), or the frames of a Discord clip drawn off the page
 * (`apps/town/src/video/fight.ts`), which keeps a clock of its own.
 */
export interface Screen {
  /** The canvas's size in the page's pixels, and how many of the screen's pixels each one is. */
  measure(): { readonly w: number; readonly h: number; readonly dpr: number };
  /** How large words are drawn, in the screen's pixels to one of the font's. */
  word(dpr: number): number;
  /** The stage's clock: `frame` with the seconds gone by, each time a frame is due while it is awake. */
  clock(frame: (dt: number) => void): { wake(): void; stop(): void };
  /** A wait between two pieces of painting. */
  pause(): Promise<void>;
  /** Whether presses on the canvas are heard: on the page only. */
  readonly presses: boolean;
}

/** The page's window: its frames, paced by the kit and none while the page is hidden, and the canvas's box on it. */
export const onPage = (life: Scope, canvas: HTMLCanvasElement): Screen => ({
  measure() {
    const box = canvas.getBoundingClientRect();
    return { w: box.width, h: box.height, dpr: window.devicePixelRatio || 1 };
  },
  word: (dpr) => Math.max(1, Math.round(unit() * dpr * (dpr >= 2 ? 0.75 : 1))),
  clock: (frame) =>
    paced(life, (_now, dt) => {
      if (!document.hidden) frame(dt);
    }),
  pause: () => new Promise((done) => life.frame(() => done())),
  presses: true,
});

const FADE = 0.16;
// How wide an actor's bar is, in pixels of the art.
const BAR = 12;
const SHADE = "#0b0710";
// In pixels of the art, a second.
const PACE = 20;

// The least of the art each scene shows in its free part, across and down: the zoom is the largest that still shows it.
const FRAME: Readonly<Record<Ask["at"], readonly [number, number]>> = {
  home: [150, 96],
  start: [126, 72],
  walk: [150, 104],
  catch: [112, 74],
  fight: [150, 84],
};

export function makeStage(
  life: Scope,
  canvas: HTMLCanvasElement,
  sprites: Sprites,
  host: StageHost,
  screen: Screen = onPage(life, canvas),
): Stage {
  const g = must(canvas.getContext("2d"), "2d context");
  const at = {
    t: 0,
    ask: null as Ask | null,
    wanted: null as Ask | null,
    dark: 1,
    fading: 0 as -1 | 0 | 1,
    onDark: [] as (() => void)[],
    drawn: "",
    sized: "",
    held: false,
    scroll: 0,
    dpr: 1,
    word: 2,
    closed: false,
  };
  let lay: Lay = { vw: 1, vh: 1, zoom: 1, free: { x: 0, y: 0, w: 1, h: 1 }, feet: 0, horizon: 0 };
  let hollow: Hollow | null = null;
  let land: { strips: Strips; sky: HTMLCanvasElement; night: boolean; shift: number } | null = null;
  // Whoever is on the stage is kept by the troupe, which settles every hop of an actor that leaves it (`troupe.ts`).
  const troupe = new Troupe<Actor>();
  let sparks: Spark[] = [];
  let extra: ((g: Ctx, t: number) => void) | null = null;
  const timers: { at: number; fn: () => void }[] = [];
  let tweens: { t0: number; dur: number; fn: (k: number) => unknown; done: () => void }[] = [];
  let grab: ((kind: "down" | "move" | "up", at: Pt) => boolean) | null = null;
  const strips = new Map<string, Promise<Strips>>();
  // The hollow and the skies, kept by the size they were painted for: a scene shown again, or the state read again
  // while it shows, paints nothing.
  const hollows = new Map<string, Promise<Hollow>>();
  const skies = new Map<string, Promise<HTMLCanvasElement>>();
  const readying = { n: 0 };
  const hover = { key: "" };

  // ---------- where things lie ----------

  function measure(scene: Ask["at"]): Lay {
    const free = host.free();
    const [across, down] = FRAME[scene];
    const zoom = Math.max(1, Math.floor(Math.min((free.w * at.dpr) / across, (free.h * at.dpr) / down)));
    const k = at.dpr / zoom;
    const fr = { x: free.x * k, y: free.y * k, w: free.w * k, h: free.h * k };
    const feet = Math.round(fr.y + fr.h * (scene === "catch" ? 0.7 : 0.76));
    return {
      vw: Math.ceil(canvas.width / zoom),
      vh: Math.ceil(canvas.height / zoom),
      zoom,
      free: fr,
      feet,
      horizon: feet - WAY.feet,
    };
  }

  const pause = (): Promise<void> => screen.pause();
  function stripsFor(habitat: Habitat): Promise<Strips> {
    // One painting serves the walk and the catch: its horizon is the walk's, its ground deep enough for both.
    const walk = measure("walk");
    const near = measure("catch");
    const deep = Math.max(walk.vh - walk.horizon, near.vh - near.horizon) + 2;
    const key = `${habitat} ${walk.horizon} ${deep}`;
    let made = strips.get(key);
    if (!made) {
      made = paintHabitat(habitat, sprites, walk.horizon, walk.horizon + deep, pause);
      strips.set(key, made);
    }
    return made;
  }

  function newActor(shown: Shown, role: Role, x: number, y: number): Actor {
    return {
      ...shown,
      role,
      x,
      y,
      left: false,
      phase: hash(shown.key.length, shown.key.charCodeAt(shown.key.length - 1), 9),
      lift: 0,
      pose: "idle",
      flash: false,
      dark: false,
      alpha: 1,
      hidden: false,
      bend: null,
      go: null,
      steps: false,
      home: null,
      stirs: at.t + 1 + hash(x, y, 3) * 3,
      named: 0,
      says: null,
      bar: null,
      post: null,
    };
  }

  /** Whoever a scene has, standing where it has them; those already there stay where they are. */
  function cast(ask: Ask): void {
    const was = new Map(troupe.all.map((a) => [a.key, a]));
    const kept = (shown: Shown, role: Role, x: number, y: number, home: Spot | null): Actor => {
      const had = was.get(shown.key);
      const a = had && had.role === role && ask.at === at.ask?.at ? had : newActor(shown, role, x, y);
      Object.assign(a, { species: shown.species, form: shown.form, moonlit: shown.moonlit, name: shown.name, home });
      return a;
    };
    const { free, feet } = lay;
    if (ask.at === "start" && hollow) {
      const gap = Math.min(46, free.w * 0.3);
      const fore = hollow.fore;
      troupe.replace(
        ask.starters.map((s, i) => {
          const a = kept(s, "starter", fore.x + (i - (ask.starters.length - 1) / 2) * gap, fore.y, null);
          a.left = i > (ask.starters.length - 1) / 2;
          a.named = Infinity;
          return a;
        }),
      );
    } else if (ask.at === "home" && hollow) {
      const spots = hollow.spots;
      troupe.replace(
        ask.party.map((s, i) => {
          const spot = spots[i % spots.length] ?? null;
          const a = kept(s, "critter", spot?.x ?? free.x, spot?.y ?? feet, spot);
          if (spot && a.home !== spot) a.left = hash(i, 4, 7) > 0.5;
          return a;
        }),
      );
    } else if (ask.at === "walk") {
      let x = free.x + free.w * 0.66;
      troupe.replace(
        ask.party.map((s, i) => {
          const wide = critterFrames(s.species, s.form).wide;
          x -= i === 0 ? 0 : wide / 2 + 7;
          const a = kept(s, "critter", x, feet + (i % 2) * 3 - 1, null);
          x -= wide / 2;
          a.steps = true;
          a.left = false;
          return a;
        }),
      );
    } else if (ask.at === "catch") {
      const a = kept(ask.sighting, "sighting", free.x + free.w * 0.64, feet, null);
      a.left = true;
      a.named = Infinity;
      troupe.replace([a]);
    } else if (ask.at === "fight") {
      troupe.replace([]);
      ask.stand();
    }
  }

  function hollowFor(vw: number, vh: number, free: Rect): Promise<Hollow> {
    const f = { x: Math.round(free.x), y: Math.round(free.y), w: Math.round(free.w), h: Math.round(free.h) };
    const key = `${vw} ${vh} ${f.x} ${f.y} ${f.w} ${f.h}`;
    let made = hollows.get(key);
    if (!made) {
      made = paintHollow(sprites, vw, vh, f, pause);
      hollows.set(key, made);
    }
    return made;
  }

  function skyFor(night: boolean, vw: number, horizon: number, sunX: number): Promise<HTMLCanvasElement> {
    const key = `${night} ${vw} ${horizon} ${sunX}`;
    let made = skies.get(key);
    if (!made) {
      // A frame goes by first: the sky is painted a pixel at a time, and the strips before it took this frame.
      made = pause().then(() => (night ? paintNightSky(vw, horizon, sunX) : paintSky(vw, horizon, sunX)));
      skies.set(key, made);
    }
    return made;
  }

  /** Readies a scene: what it is painted from, made or kept. A later readying, begun while this one waited, wins. */
  async function ready(ask: Ask): Promise<void> {
    const mine = ++readying.n;
    lay = measure(ask.at);
    if (ask.at === "start" || ask.at === "home") {
      const made = await hollowFor(lay.vw, lay.vh, lay.free);
      if (mine !== readying.n) return;
      hollow = made;
      land = null;
      return;
    }
    const made = await stripsFor(ask.habitat);
    const night = ask.at === "catch" && ask.sighting.moonlit;
    const sunX = Math.round(lay.free.x + lay.free.w * (night ? 0.3 : 0.72));
    const sky = await skyFor(night, lay.vw, lay.horizon, sunX);
    if (mine !== readying.n) return;
    land = { strips: made, sky, night, shift: lay.horizon - made.horizon };
    if (ask.at !== "walk") at.scroll = Math.floor(hash(ask.seed, 5, 11) * TILE);
  }

  // ---------- the clock ----------

  // A wait on the stage's clock; on a stage that is shut, over at once: nothing awaits a clock that has stopped.
  function after(seconds: number): Promise<void> {
    return new Promise((done) => {
      if (at.closed) done();
      else timers.push({ at: at.t + seconds, fn: done });
    });
  }

  function hop(a: Actor, to: Pt, dur: number, arc: number): Promise<void> {
    const landed = troupe.hop(a, to, at.t, dur, arc);
    loop.wake();
    return landed;
  }

  /** A critter at home strays about its spot: a hop to one side, a turn, a little jump. */
  function stir(a: Actor): void {
    const spot = a.home;
    a.stirs = at.t + 2.5 + hash(Math.floor(at.t * 10), a.key.length, 5) * 5;
    if (!spot || a.go || at.held) return;
    const r = hash(Math.floor(at.t * 7), a.key.charCodeAt(0), 6);
    if (spot.room === 0 || r < 0.25) {
      a.left = !a.left;
      return;
    }
    const flies = critterFrames(a.species, a.form).flies;
    const to = r < 0.45 ? a.x : spot.x + (hash(Math.floor(at.t * 3), 1, 8) * 2 - 1) * spot.room;
    void hop(a, { x: Math.round(to), y: a.y }, flies ? 0.7 : 0.34, flies ? 0 : to === a.x ? 4 : 3);
  }

  function step(dt: number): void {
    at.t += dt;
    for (let i = timers.length - 1; i >= 0; i--) {
      const timer = timers[i];
      if (timer && timer.at <= at.t) {
        timers.splice(i, 1);
        timer.fn();
      }
    }
    for (const tw of tweens) if (tw.fn(clamp((at.t - tw.t0) / tw.dur, 0, 1)) === false) tw.dur = 0;
    const over = tweens.filter((tw) => at.t - tw.t0 >= tw.dur);
    tweens = tweens.filter((tw) => at.t - tw.t0 < tw.dur);
    for (const tw of over) tw.done();
    if (at.fading !== 0) {
      at.dark = clamp(at.dark + (at.fading * dt) / FADE, 0, 1);
      if (at.dark >= 1 && at.fading > 0) {
        at.fading = 0;
        for (const fn of at.onDark.splice(0)) fn();
      } else if (at.dark <= 0) at.fading = 0;
    }
    if (at.ask?.at === "walk" && !at.held) at.scroll += dt * PACE;
    troupe.step(at.t);
    for (const a of troupe.all) if (!a.go && a.home && at.t >= a.stirs) stir(a);
    for (const s of sparks) {
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.vy += s.pull * dt;
    }
    sparks = sparks.filter((s) => at.t - s.t0 < s.life);
  }

  // ---------- drawing ----------

  const dev = (v: number): number => Math.round(v * lay.zoom);
  const toArt = (): void => g.setTransform(lay.zoom, 0, 0, lay.zoom, 0, 0);

  function tiled(pic: HTMLCanvasElement, along: number, y: number): void {
    const z = lay.zoom;
    const off = -(Math.round(along * z) % (TILE * z));
    for (let x = off > 0 ? off - TILE * z : off; x < canvas.width; x += TILE * z)
      g.drawImage(pic, 0, 0, pic.width, pic.height, x, y * z, pic.width * z, pic.height * z);
  }

  function glow(x: number, y: number, r: number, colour: string, strength: number): void {
    for (const [share, alpha] of [
      [1, 0.1],
      [0.66, 0.14],
      [0.36, 0.2],
    ] as const) {
      g.globalAlpha = alpha * strength;
      ell(g, x, y, r * share, r * share * 0.9, colour);
    }
    g.globalAlpha = 1;
  }

  function drawBack(): void {
    g.setTransform(1, 0, 0, 1, 0, 0);
    const z = lay.zoom;
    if (hollow && !land) {
      g.drawImage(hollow.back, 0, 0, lay.vw, lay.vh, 0, 0, lay.vw * z, lay.vh * z);
      toArt();
      const flick = beatAt(at.t * 0.7, 0.3);
      glow(hollow.lamp.x, hollow.lamp.y + 4, 15 + flick, GOLD[1], 1);
      for (const w of hollow.windows) glow(w.x, w.y, 9, GOLD[1], 0.8 + flick * 0.2);
      // Smoke from the pipe, and fireflies: both by the clock alone.
      for (let i = 0; i < 3; i++) {
        const k = (at.t * 0.22 + i / 3) % 1;
        g.globalAlpha = 0.5 * (1 - k);
        const puff = 2 + Math.round(k * 2);
        R(
          g,
          Math.round(hollow.chimney.x - 1 + Math.sin(k * 5 + i) * 2),
          Math.round(hollow.chimney.y - 4 - k * 18),
          puff,
          puff,
          CREAM,
        );
      }
      for (let i = 0; i < 7; i++) {
        const fx = (hash(i, 1, 90) * lay.vw + at.t * (3 + hash(i, 2, 90) * 4) * (i % 2 ? 1 : -1) + lay.vw * 9) % lay.vw;
        const fy =
          hollow.horizon - 6 + hash(i, 3, 90) * (lay.vh - hollow.horizon) * 0.7 + Math.sin(at.t * 0.9 + i * 2) * 4;
        g.globalAlpha = 0.45 + 0.55 * Math.max(0, Math.sin(at.t * 1.3 + i * 1.7));
        R(g, Math.round(fx), Math.round(fy), 1, 1, GOLD[2]);
      }
      g.globalAlpha = 1;
      return;
    }
    if (!land) return;
    const pic = (c: HTMLCanvasElement): HTMLCanvasElement => (land?.night ? nightOf(c) : c);
    const { strips: s, shift } = land;
    g.drawImage(land.sky, 0, 0, land.sky.width, land.sky.height, 0, 0, land.sky.width * z, land.sky.height * z);
    tiled(pic(s.far), at.scroll * 0.2, shift);
    tiled(pic(s.ground), at.scroll, s.horizon + shift);
    tiled(pic(s.mid), at.scroll, shift);
  }

  function drawActor(a: Actor): void {
    if (a.hidden) return;
    const f = critterFrames(a.species, a.form, a.moonlit, a.left);
    const z = lay.zoom;
    const stepping = a.steps && !a.go && !at.held;
    const beat = stepping ? beatAt(at.t * 2.6, a.phase) : beatAt(at.t, a.phase);
    const hovers = hoverOf(f, at.t, a.phase);
    const up = a.lift + hovers + (stepping && !f.flies && beat === 1 ? 1 : 0);
    g.setTransform(z, 0, 0, z, dev(a.x), dev(a.y));
    g.globalAlpha = 0.35 * a.alpha;
    ell(g, 0, 0, f.wide * 0.42 * (1 - Math.min(0.5, up * 0.04)), 1.5, INK);
    g.globalAlpha = 1;
    g.setTransform(z, 0, 0, z, dev(a.x), dev(a.y - up));
    drawCritter(g, a.species, a.form, 0, 0, {
      pose: a.pose,
      beat,
      left: a.left,
      moonlit: a.moonlit,
      flash: a.flash,
      dark: a.dark,
      ...(a.bend ? { bend: a.bend } : {}),
      ...(a.alpha < 1 ? { alpha: a.alpha } : {}),
    });
  }

  function drawSparks(): void {
    toArt();
    for (const s of sparks) {
      const k = (at.t - s.t0) / s.life;
      g.globalAlpha = k > 0.7 ? (1 - k) / 0.3 : 1;
      if (s.pic) g.drawImage(s.pic, Math.round(s.x - s.pic.width / 2), Math.round(s.y - s.pic.height / 2));
      else R(g, Math.round(s.x), Math.round(s.y), s.size, s.size, s.colour);
    }
    g.globalAlpha = 1;
  }

  /**
   * What hangs over the actors: each one's bar, then the words (a name, or the move it is making). None covers
   * another: one that would is hung higher, the farther actors first, so a crowd stays readable.
   */
  function drawOver(): void {
    const z = lay.zoom;
    const taken: Rect[] = [];
    const clear = (r: Rect): boolean =>
      taken.every((t) => r.x + r.w <= t.x || t.x + t.w <= r.x || r.y + r.h <= t.y || t.y + t.h <= r.y);
    /** The first place at or above `r` that covers nothing hung before it, a step at a time. */
    const hung = (r: Rect, up: number): Rect => {
      const at2 = { ...r };
      for (let n = 0; n < 6 && !clear(at2); n++) at2.y -= up;
      taken.push(at2);
      return at2;
    };
    const over = (a: Actor): Pt => a.post ?? { x: a.x, y: a.y - a.lift };
    const shown = troupe.all.filter((a) => !a.hidden).toSorted((p, q) => over(p).y - over(q).y);
    const tops = new Map<Actor, number>();
    toArt();
    for (const a of shown) {
      if (!a.bar) continue;
      const f = critterFrames(a.species, a.form);
      const p = over(a);
      const want = { x: Math.round(p.x - BAR / 2) - 1, y: Math.round(p.y - f.tall - 6), w: BAR + 2, h: 3 };
      const r = hung(want, 4);
      tops.set(a, r.y);
      R(g, r.x, r.y, r.w, r.h, INK);
      R(g, r.x + 1, r.y + 1, BAR, 1, "#4a3340");
      R(g, r.x + 1, r.y + 1, Math.max(1, Math.round(BAR * clamp(a.bar.share, 0, 1))), 1, a.bar.colour);
    }
    g.setTransform(1, 0, 0, 1, 0, 0);
    // The words are in the screen's pixels: what is taken so far is brought to them.
    for (const t of taken) Object.assign(t, { x: t.x * z, y: t.y * z, w: t.w * z, h: t.h * z });
    for (const a of shown) {
      const said = a.says && a.says.until > at.t ? a.says.text : null;
      if (said === null && a.named < at.t && hover.key !== a.key) continue;
      const f = critterFrames(a.species, a.form);
      const p = over(a);
      const head = tops.get(a) ?? p.y - f.tall - (a.post ? 0 : hoverOf(f, at.t, a.phase)) - 3;
      const text = said ?? a.name;
      const w = widthOf(g, text, at.word, true) + at.word * 2;
      const want = { x: dev(p.x) - Math.round(w / 2), y: dev(head) - at.word * 10, w, h: at.word * 9 };
      const r = hung(want, at.word * 10);
      write(g, text, r.x + Math.round(w / 2), r.y, {
        px: at.word,
        align: "center",
        edge: INK,
        bold: true,
        ...(said === null ? {} : { colour: GOLD[2] }),
      });
    }
  }

  function draw(): void {
    drawBack();
    for (const a of troupe.all.toSorted((p, q) => p.y - q.y)) drawActor(a);
    g.setTransform(1, 0, 0, 1, 0, 0);
    const z = lay.zoom;
    if (hollow && !land) g.drawImage(hollow.front, 0, 0, lay.vw, lay.vh, 0, 0, lay.vw * z, lay.vh * z);
    toArt();
    extra?.(g, at.t);
    drawSparks();
    if (land) {
      g.setTransform(1, 0, 0, 1, 0, 0);
      tiled(land.night ? nightOf(land.strips.near) : land.strips.near, at.scroll * 1.5, lay.vh - NEAR_TALL);
    }
    drawOver();
    if (at.dark > 0) {
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.globalAlpha = at.dark;
      g.fillStyle = SHADE;
      g.fillRect(0, 0, canvas.width, canvas.height);
      g.globalAlpha = 1;
    }
  }

  /** What the picture hangs on while nothing moves: drawn again only when this changes. */
  const still = (): string =>
    `${Math.floor(at.t * 3.4)} ${Math.floor(at.t * (hollow && !land ? 12 : 0))} ${hover.key} ${troupe.all.length} ${troupe.all.filter((a) => a.says && a.says.until > at.t).length} ${troupe.all.reduce((sum, a) => sum + (a.bar ? Math.round(a.bar.share * BAR) : 0), 0)}`;
  const moving = (): boolean =>
    at.fading !== 0 ||
    at.ask?.at === "walk" ||
    extra !== null ||
    sparks.length > 0 ||
    tweens.length > 0 ||
    troupe.all.some((a) => a.go !== null);

  const loop = screen.clock((dt) => {
    if (at.closed) return;
    step(dt);
    const key = still();
    if (!moving() && key === at.drawn) return;
    at.drawn = key;
    draw();
  });

  // ---------- the scene ----------

  async function resize(): Promise<void> {
    const box = screen.measure();
    at.dpr = box.dpr;
    const free = host.free();
    const sized = [box.w, box.h, at.dpr, free.x, free.y, free.w, free.h].map(Math.round).join();
    if (sized === at.sized) return;
    at.sized = sized;
    canvas.width = Math.max(1, Math.round(box.w * at.dpr));
    canvas.height = Math.max(1, Math.round(box.h * at.dpr));
    g.imageSmoothingEnabled = false;
    at.word = screen.word(at.dpr);
    const ask = at.ask;
    if (!ask) return;
    await ready(ask);
    if (at.ask !== ask) return;
    // Everybody stands anew where the new view has them.
    at.ask = null;
    cast(ask);
    at.ask = ask;
    at.drawn = "";
    loop.wake();
  }

  async function show(ask: Ask): Promise<void> {
    at.wanted = ask;
    if (at.ask && at.ask.at === ask.at && sameStill(at.ask, ask)) {
      if (ask.at === "walk" || ask.at === "catch" || ask.at === "fight") await ready(ask);
      if (at.wanted !== ask) return;
      cast(ask);
      at.ask = ask;
      at.drawn = "";
      loop.wake();
      return;
    }
    const dark = new Promise<void>((done) => {
      if (at.dark >= 1) done();
      else {
        at.onDark.push(done);
        at.fading = 1;
      }
    });
    loop.wake();
    await dark;
    if (at.wanted !== ask) return;
    extra = null;
    grab = null;
    sparks = [];
    at.held = false;
    await ready(ask);
    if (at.wanted !== ask) return;
    cast(ask);
    at.ask = ask;
    at.fading = -1;
    at.drawn = "";
    loop.wake();
  }

  function artAt(e: PointerEvent): Pt {
    const box = canvas.getBoundingClientRect();
    const k = at.dpr / lay.zoom;
    return { x: (e.clientX - box.left) * k, y: (e.clientY - box.top) * k };
  }
  function under(e: PointerEvent): Actor | null {
    const { x, y } = artAt(e);
    let best: Actor | null = null;
    for (const a of troupe.all) {
      const f = critterFrames(a.species, a.form);
      const top = a.y - a.lift - f.tall - hoverOf(f, at.t, a.phase) - 3;
      if (a.hidden || Math.abs(x - a.x) > f.wide / 2 + 3 || y < top || y > a.y + 3) continue;
      if (!best || a.y > best.y) best = a;
    }
    return best;
  }
  // Presses, and the page coming back into view: only a stage on the page hears them.
  if (screen.presses) {
    const held = { id: -1 };
    life.on(canvas, "pointermove", (e) => {
      if (e.pointerId === held.id) {
        grab?.("move", artAt(e));
        return;
      }
      const key = e.pointerType === "mouse" ? (under(e)?.key ?? "") : "";
      canvas.style.cursor = key ? "pointer" : "default";
      if (key !== hover.key) {
        hover.key = key;
        loop.wake();
      }
    });
    life.on(canvas, "pointerleave", () => {
      hover.key = "";
    });
    life.on(canvas, "pointerdown", (e) => {
      if (grab?.("down", artAt(e))) {
        held.id = e.pointerId;
        try {
          canvas.setPointerCapture(e.pointerId);
        } catch {}
        return;
      }
      const a = under(e);
      if (a) host.pressed(a);
    });
    const up = (e: PointerEvent): void => {
      if (e.pointerId !== held.id) return;
      held.id = -1;
      grab?.("up", artAt(e));
    };
    life.on(canvas, "pointerup", up);
    life.on(canvas, "pointercancel", up);
    life.on(document, "visibilitychange", () => {
      if (!document.hidden) loop.wake();
    });
  }

  const rig: Rig = {
    now: () => at.t,
    lay: () => lay,
    gone: () => at.closed,
    actors: () => troupe.all,
    actor: (key) => troupe.all.find((a) => a.key === key),
    add(shown, role, x, y) {
      const a = newActor(shown, role, x, y);
      troupe.add(a);
      loop.wake();
      return a;
    },
    drop(key) {
      troupe.drop(key);
    },
    hop,
    after,
    later(seconds, fn) {
      if (at.closed) return;
      timers.push({ at: at.t + seconds, fn });
      loop.wake();
    },
    tween(seconds, fn) {
      return new Promise((done) => {
        if (at.closed) {
          done();
          return;
        }
        tweens.push({ t0: at.t, dur: Math.max(0.001, seconds), fn, done });
        loop.wake();
      });
    },
    grabs(fn) {
      grab = fn;
    },
    spark(s) {
      sparks.push({ ...s, t0: at.t });
      loop.wake();
    },
    burst(x, y, n, colours, speed, life2 = 0.6) {
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + hash(i, n, 12) * 0.8;
        const v = speed * (0.5 + hash(i, n, 13) * 0.7);
        sparks.push({
          x,
          y,
          vx: Math.cos(a) * v,
          vy: Math.sin(a) * v - speed * 0.3,
          pull: speed * 1.4,
          t0: at.t,
          life: life2 * (0.6 + hash(i, n, 14) * 0.6),
          colour: colours[i % colours.length] ?? CREAM,
          size: hash(i, n, 15) > 0.7 ? 2 : 1,
          pic: null,
        });
      }
      loop.wake();
    },
    draws(fn) {
      extra = fn;
      at.drawn = "";
      loop.wake();
    },
    hollow: () => (land ? null : hollow),
    hold(on) {
      at.held = on;
    },
    wake: () => loop.wake(),
  };

  return {
    rig,
    show,
    resize,
    scene: () => at.ask?.at ?? null,
    // Shut, the stage ends everything asked of it: every hop, wait and tween settles here, and any asked after settle at once.
    close() {
      at.closed = true;
      loop.stop();
      troupe.replace([]);
      for (const timer of timers.splice(0)) timer.fn();
      for (const tw of tweens.splice(0)) tw.done();
    },
  };
}

/** Does each of a list in turn, the next once the last is done. */
export const inTurn = <T>(list: readonly T[], each: (item: T, i: number) => Promise<void>): Promise<void> =>
  list.reduce<Promise<void>>((done, item, i) => done.then(() => each(item, i)), Promise.resolve());
export const count = (n: number): number[] => Array.from({ length: Math.max(0, n) }, (_, i) => i);

/** Whether a scene that stands still (a catch, a match) is the one already shown: another is faded to. */
function sameStill(was: Ask, now: Ask): boolean {
  if (was.at === "catch" && now.at === "catch")
    return was.sighting.key === now.sighting.key && was.habitat === now.habitat;
  return was.at !== "fight" || now.at !== "fight" || was.key === now.key;
}
