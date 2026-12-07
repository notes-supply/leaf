/**
 * The carts on the roads (`docs/COUNTRY.md` 10), drawn for everybody who can see the road: each where
 * the rules say it is at Leaf's clock (`cartAtTime`), loaded going out and empty coming back, facing
 * the way it goes (of eight, as the trap, keeping its face through a little wandering), and trotting.
 * Nothing steers them and nothing stops against them.
 *
 * - **Which routes.** Every route the page knows (`heard.ts`: Leaf's list joined with your own), each
 *   looked at only where a box holding its whole way meets the view (`#reach`: its towns' reach and the
 *   roads between them), so 2,400 routes cost a frame the
 *   few that pass there. Yours made this frame have no legs from Leaf yet: they are worked out from
 *   the plan the page holds (`legsOf`), as Leaf works them out.
 * - **Its place.** How far along its route a cart is, in tiles, falls in one of the route's three legs
 *   by the lengths Leaf says (out, the roads, in: `KnownRoute.legs`), and the cart is that share of
 *   the way along that leg (`pointOn`, the legs kept by `kept.ts`). A leg toward a town the page does
 *   not hold yet has no carts drawn on it until that town's part comes: where its town's reach is in
 *   view, the part is asked for (`wantTown`), and the legs it has are drawn meanwhile.
 *
 * - **Its side.** A cart keeps `KEEP_RIGHT` pixels to the right of the road's line, going its own way:
 *   two passing end on are a cart's width apart and do not overlap, and a trap, driven on the line,
 *   reads apart from both.
 * - **The clock.** The carts keep a clock of their own, Leaf's, run on by each frame's own length, so a
 *   cart steps as evenly as the frames do; it is set to Leaf's again where it has slipped from it by
 *   more than `SLIP_MS` (a page come back from sleep).
 * - **What a frame costs.** At most `WAYS_A_FRAME` routes' ways are worked out a frame. Only the
 *   routes whose way's box meets the view are looked at, and at most `LOOKED_MOST` carts a frame; at most `CARTS_DRAWN` are drawn as pictures and `CARTS_MARKED` as
 *   markers further out, the nearest you first, the furthest dropped.
 */
import { legsOf, pointOn, roadsWay } from "@sequoia-leaf/country";
import { CART_PACE, cartAtTime, type Place } from "@sequoia-leaf/factory";
import type { Region } from "@sequoia-leaf/land";

import { cartLook } from "../art/cart.ts";
import { ROLL, TURNS_A_SECOND } from "../art/trap.ts";
import { trapShade } from "../figure/drawn.ts";
import { type Face, faceOf } from "../figure/trap-face.ts";
import type { Put } from "../figure/you.ts";
import { fromCountry, toCountry } from "../origin.ts";
import { type KnownRoute, routeId } from "./heard.ts";
import { type Box, type CartWay, giveWay, routeKey, takeWay, wayOf } from "./kept.ts";

/** A route whose carts can be drawn: Leaf has sent its legs and towns. */
type Drawable = KnownRoute & {
  readonly legs: readonly [number, number, number];
  readonly towns: readonly [number, number];
};
const drawable = (r: KnownRoute): r is Drawable => r.legs !== null && r.towns !== null;

/** How far right of the road's line a cart keeps, going its way, in pixels: two passing end on are a cart's width (24) apart, two passing across as far as a cart is tall. */
export const KEEP_RIGHT = 12;
/** The most carts drawn a frame as pictures, at the near steps, and as markers, at the driving rung and further out. */
export const CARTS_DRAWN = 48;
export const CARTS_MARKED = 120;
/** The most carts looked at a frame, of the routes whose ways meet the view. */
export const LOOKED_MOST = 4_000;
/** The most routes' ways worked out a frame (`kept.ts`): a few frames for many routes heard at once, not one long one. */
export const WAYS_A_FRAME = 2;
/** How far past a town's home sites a route's end leg may reach, in tiles: its lanes out to the roads. */
const TOWN_REACH = 200;
/** How far past the view a cart may be and still be placed, in pixels: a cart's length. */
const MARGIN = 48;
/** How far round a cart's spot a press is on it, in pixels: its picture (42 by 28) and a little more, for a thing that moves. */
const PRESS = { across: 26, up: 30, down: 8 } as const;
/** How far the carts' clock may slip from Leaf's before it is set to it again, in milliseconds. */
export const SLIP_MS = 250;
/** Pixels of the art to a tile. */
const PX = 16;
/** How fast a cart's wheels go round, in turns a second: as fast as the trap's at a cart's pace, no faster than the trap's most. */
const TURNS = Math.min((CART_PACE * PX) / ROLL, TURNS_A_SECOND);

/** A box of the page, in its pixels. */
export interface View {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/** A cart placed: where it is (the page's pixels), the way it heads (radians from east), faces and trots, whether loaded, how far from you, and which cart of which route it is. */
export interface Cart {
  readonly x: number;
  readonly y: number;
  readonly head: number;
  readonly face: Face;
  readonly moment: number;
  readonly loaded: boolean;
  readonly far: number;
  readonly route: KnownRoute;
  readonly c: number;
}

/** A cart's own key: its route's sites and start, and which of its carts. */
/** A route's carts as one key, each cart its number in it, for keeping their faces from one frame to the next: the route's identity (`routeId`); for one Leaf did not number, its sites and start. */
const cartsKey = (r: KnownRoute): string => routeId(r) ?? `${r.from}>${r.to}@${r.since}`;

/** Which leg a cart is on, `d` tiles along its route of legs `legs` (out, the roads, in), and how far along that leg, 0 to 1. */
function legAt(
  legs: readonly [number, number, number],
  d: number,
): { readonly leg: 0 | 1 | 2; readonly share: number } {
  const [o, m, i] = [legs[0], legs[1], legs[2]];
  if (d < o) return { leg: 0, share: d / o };
  if (d <= o + m) return { leg: 1, share: m > 0 ? (d - o) / m : 0 };
  return { leg: 2, share: i > 0 ? (d - o - m) / i : 1 };
}

/** Whether two boxes of tiles meet. */
const meets = (a: Box, b: Box): boolean => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

export class Carts {
  readonly #region: Region;
  /** Leaf's clock as the carts keep it, in milliseconds: none until the first frame. */
  #clock: number | null = null;
  /** How many plan parts have come: a way none so far is worked out again when this moves. */
  #parts = 0;
  /** The routes known now (as given), those whose carts can be drawn, and how many of them hold each way (by `routeKey`). */
  #known: readonly KnownRoute[] | null = null;
  #routes: readonly Drawable[] = [];
  readonly #holding = new Map<string, { from: number; to: number; n: number }>();
  /** A town's part is asked for where a route's leg toward it is in view (`out.ts` gives the country's): none here by itself. */
  wantTown: (town: number) => void = () => undefined;
  /** Each route's reach (its towns' boxes), by `routeKey`; and the legs of yours worked out from the plan, by key and as of how many parts. */
  readonly #reaches = new Map<string, Box>();
  readonly #worked = new Map<string, { parts: number; got: Pick<Drawable, "legs" | "towns"> | null }>();
  /** Each cart's face last frame, by its route's carts (`cartsKey`) and its number, for keeping it through a little wandering. */
  #faces = new Map<string, Face[]>();
  /** The carts placed this frame, the nearest you first. */
  #shown: Cart[] = [];
  /** How many carts were looked at in the last frame. */
  looked = 0;

  constructor(region: Region) {
    this.#region = region;
  }

  /** Parts of the plan came: a route with no way yet is worked out again. */
  came(): void {
    this.#parts++;
  }

  /** The carts' clock, in milliseconds of Leaf's (none before the first frame). */
  get clock(): number | null {
    return this.#clock;
  }

  /**
   * A frame of `dt` seconds: the carts' clock run on (`leafNow`, Leaf's clock now, milliseconds), the
   * routes known now held, and each of their carts near the view (the page's pixels) placed, how far
   * from you (`me`) worked out.
   */
  step(dt: number, routes: readonly KnownRoute[], view: View, me: Place, leafNow: number, drawn = true): void {
    const run = this.#clock === null ? leafNow : this.#clock + dt * 1000;
    this.#clock = Math.abs(run - leafNow) > SLIP_MS ? leafNow : run;
    this.#hold(routes);
    // Where no cart is drawn (the Country rung), none is placed.
    if (drawn) this.#place(view, me, this.#clock);
    else [this.#shown, this.looked] = [[], 0];
  }

  /** Holds the ways of the routes known now, and gives back those no longer known. */
  #hold(routes: readonly KnownRoute[]): void {
    const unworked = this.#routes.length < routes.length && this.#workedAt !== this.#parts;
    if (routes === this.#known && !unworked) return;
    this.#known = routes;
    this.#workedAt = this.#parts;
    this.#routes = routes.flatMap((r) => {
      if (drawable(r)) return [r];
      const got = this.#legsOf(r);
      return got === null ? [] : [{ ...r, ...got }];
    });
    const now = new Map<string, { from: number; to: number; n: number }>();
    for (const r of this.#routes) {
      const key = routeKey(r.from, r.to);
      const had = now.get(key);
      if (had === undefined) now.set(key, { from: r.from, to: r.to, n: 1 });
      else had.n++;
    }
    for (const [key, h] of now) for (let n = this.#holding.get(key)?.n ?? 0; n < h.n; n++) takeWay(h.from, h.to);
    for (const [key, h] of this.#holding) for (let n = now.get(key)?.n ?? 0; n < h.n; n++) giveWay(h.from, h.to);
    this.#holding.clear();
    for (const [key, h] of now) this.#holding.set(key, h);
  }

  /** As of how many parts the routes with no legs were last worked out. */
  #workedAt = -1;

  /** A route's legs and towns worked out from the plan the page holds, as Leaf works them out (`legsOf`): once a key and parts; none where the plan cannot give them, or they do not add up to its length. */
  #legsOf(r: KnownRoute): Pick<Drawable, "legs" | "towns"> | null {
    const key = routeKey(r.from, r.to);
    const had = this.#worked.get(key);
    if (had !== undefined && had.parts === this.#parts) return had.got;
    const found = legsOf(this.#region.layout, r.from, r.to);
    const got = found !== null && found.legs[0] + found.legs[1] + found.legs[2] === r.length ? found : null;
    this.#worked.set(key, { parts: this.#parts, got });
    return got;
  }

  /**
   * Where a route between two towns may lie, in tiles: a box holding its whole way, both towns' reach
   * (their home sites and lanes out) and every point of the roads between them as the way goes, however
   * far the chain goes round; once a pair of sites.
   */
  #reach(r: Drawable): Box {
    const key = routeKey(r.from, r.to);
    const had = this.#reaches.get(key);
    if (had !== undefined) return had;
    const plan = this.#region.layout;
    const [a, b] = [plan.towns[r.towns[0]], plan.towns[r.towns[1]]];
    // The roads between the two towns as the way goes (`roadsWay`: the shortest chain, by other towns, round water), from the plan's base alone.
    const roads = roadsWay(plan, r.towns[0], r.towns[1]);
    const box =
      a === undefined || b === undefined || roads === null
        ? { x0: -Infinity, y0: -Infinity, x1: Infinity, y1: Infinity }
        : roads.reduce(
            (m, p) => ({
              x0: Math.min(m.x0, p.x),
              y0: Math.min(m.y0, p.y),
              x1: Math.max(m.x1, p.x),
              y1: Math.max(m.y1, p.y),
            }),
            {
              x0: Math.min(a.x - a.home, b.x - b.home) - TOWN_REACH,
              y0: Math.min(a.y - a.home, b.y - b.home) - TOWN_REACH,
              x1: Math.max(a.x + a.home, b.x + b.home) + TOWN_REACH,
              y1: Math.max(a.y + a.home, b.y + b.home) + TOWN_REACH,
            },
          );
    this.#reaches.set(key, box);
    return box;
  }

  /** Where a route's way has no leg toward one of its towns yet and that town's reach is in view (`tiles`), its part is asked for. */
  #askTowns(r: Drawable, way: CartWay | null, tiles: Box): void {
    const towns = this.#region.layout.towns;
    for (const [leg, town] of [
      [0, r.towns[0]],
      [2, r.towns[1]],
    ] as const) {
      if (way?.legs[leg] !== null && way !== null) continue;
      const t = towns[town];
      if (t === undefined) continue;
      const reach = t.home + TOWN_REACH;
      if (meets({ x0: t.x - reach, y0: t.y - reach, x1: t.x + reach, y1: t.y + reach }, tiles)) this.wantTown(town);
    }
  }

  /** Places the carts of the routes whose ways meet the view, at Leaf's moment `t`. */
  #place(view: View, me: Place, t: number): void {
    const [a, b] = [
      toCountry(view.x - MARGIN, view.y - MARGIN),
      toCountry(view.x + view.w + MARGIN, view.y + view.h + MARGIN),
    ];
    const tiles = { x0: a.x / PX - 1, y0: a.y / PX - 1, x1: b.x / PX + 1, y1: b.y / PX + 1 };
    // The country's pixels to the page's, and the box a cart is placed in: past the view by a cart's length, more below.
    const off = fromCountry(0, 0);
    const box = {
      x0: view.x - MARGIN,
      y0: view.y - MARGIN,
      x1: view.x + view.w + MARGIN,
      y1: view.y + view.h + MARGIN * 2,
    };
    const shown: Cart[] = [];
    const faces = new Map<string, Face[]>();
    this.looked = 0;
    const budget = { left: WAYS_A_FRAME };
    for (const r of this.#routes) {
      // Only a route whose towns' reach meets the view is looked at: its way is worked out, and a town it needs asked for.
      if (!meets(this.#reach(r), tiles)) continue;
      const way = wayOf(this.#region, r.from, r.to, r.towns, this.#parts, budget);
      this.#askTowns(r, way, tiles);
      if (way === null || !meets(way.box, tiles)) continue;
      const key = cartsKey(r);
      const was = this.#faces.get(key);
      const now: Face[] = [];
      for (let c = 0; c < r.carts && this.looked < LOOKED_MOST; c++, this.looked++) {
        const cart = this.#cartAt(way, r, c, t, { off, box, me, was: was?.[c] ?? null });
        if (cart === null) continue;
        shown.push(cart);
        now[c] = cart.face;
      }
      if (now.length > 0) faces.set(key, now);
    }
    this.#faces = faces;
    this.#shown = shown.toSorted((p, q) => p.far - q.far);
  }

  /**
   * Cart `c` of a route at Leaf's moment `t`: on its leg, to the right of its line going its way; none
   * on a leg the page does not have, or outside the box it is placed in (`at.box`, the page's pixels;
   * `at.off`, the country's pixels to the page's). What is worked out of a cart out of it is no more
   * than where it is.
   */
  #cartAt(
    way: CartWay,
    r: Drawable,
    c: number,
    t: number,
    at: { readonly off: Place; readonly box: Box; readonly me: Place; readonly was: Face | null },
  ): Cart | null {
    const { along, back } = cartAtTime(r, c, t);
    const { leg, share } = legAt(r.legs, along * r.length);
    const measured = way.legs[leg];
    if (measured === null || measured === undefined) return null;
    const p = pointOn(measured, share);
    const from = measured.way[p.k - 1] ?? p;
    const to = measured.way[p.k] ?? p;
    const step = Math.hypot(to.x - from.x, to.y - from.y) || 1;
    const sign = back ? -1 : 1;
    const hx = ((to.x - from.x) / step) * sign;
    const hy = ((to.y - from.y) / step) * sign;
    // Right of the way it goes is (-hy, hx) on the page, where y grows down.
    const x = p.x * PX + PX / 2 - hy * KEEP_RIGHT + at.off.x;
    const y = p.y * PX + PX / 2 + hx * KEEP_RIGHT + at.off.y;
    if (x < at.box.x0 || x > at.box.x1 || y < at.box.y0 || y > at.box.y1) return null;
    const head = Math.atan2(hy, hx);
    const turned = ((t - r.since) / 1000) * TURNS + c * 0.5;
    return {
      x,
      y,
      head,
      face: faceOf(head, at.was),
      moment: 1 + (Math.floor(turned) % 2),
      loaded: !back,
      far: Math.hypot(x - at.me.x, y - at.me.y),
      route: r,
      c,
    };
  }

  /** The carts placed this frame, the nearest you first. */
  get shown(): readonly Cart[] {
    return this.#shown;
  }

  /** The carts marked at the driving rung and further out: the `CARTS_MARKED` nearest you. */
  marked(): readonly Cart[] {
    return this.#shown.slice(0, CARTS_MARKED);
  }

  /** The carts drawn as pictures at the near steps: the `CARTS_DRAWN` nearest you. */
  drawnNow(): readonly Cart[] {
    return this.#shown.slice(0, CARTS_DRAWN);
  }

  /** Draws the carts drawn now (`drawnNow`) among what stands (`put`, the frame's corner at the view's; `seen` puts a place on the screen's grid). */
  draw(put: Put, view: View, seen: (v: number) => number): void {
    const look = cartLook();
    for (const k of this.drawnNow()) {
      const s = look.frames[k.face]?.[k.moment]?.[k.loaded ? 1 : 0];
      if (s === undefined) continue;
      const [x, foot] = [seen(k.x) - view.x, seen(k.y) - view.y];
      const shade = trapShade(k.face !== 0 && k.face !== 3);
      put(shade, x - (shade.width >> 1), foot - 3, k.y - 3);
      put(s.c, x - s.ax, foot - s.ay, k.y);
    }
  }

  /** The cart drawn at a place of the page (its pixels), the nearest its middle first; none where none is. A moving thing forgives a finger: a little round its picture counts. */
  at(p: Place): Cart | null {
    let best: Cart | null = null;
    let near = Number.POSITIVE_INFINITY;
    for (const k of this.drawnNow()) {
      const [dx, dy] = [p.x - k.x, p.y - k.y];
      if (Math.abs(dx) > PRESS.across || dy < -PRESS.up || dy > PRESS.down) continue;
      const d = Math.hypot(dx, dy + 10);
      if (d < near) [best, near] = [k, d];
    }
    return best;
  }

  /** Gives back every way held: the carts are let go. */
  letGo(): void {
    this.#hold([]);
    this.#shown = [];
  }
}
