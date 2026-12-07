/**
 * The carts on the roads (`docs/COUNTRY.md` 10), drawn for everybody who can see the road: each where
 * the rules say it is at Leaf's clock (`cartAtTime`), loaded going out and empty coming back, facing
 * the way it goes (of eight, as the trap, keeping its face through a little wandering), and trotting.
 * Nothing steers them and nothing stops against them.
 *
 * - **Which routes.** Every route the page knows (`heard.ts`: Leaf's list joined with your own), each
 *   looked at only where its way meets the view: the box of every point of the way itself once the
 *   page has it whole (`kept.ts`), so nothing of it can be left out; before then, where the way may lie
 *   (`wayMayLie`: only ever more than it), to work it out and ask for a town it needs. So 2,400 routes
 *   cost a frame the few that pass there. Yours made this frame have no legs from Leaf yet: they are
 *   worked out from the plan the page holds (`legsOf`), as Leaf works them out.
 * - **Its place.** How far along its route a cart is, in tiles, falls in one of the route's three legs
 *   by the lengths Leaf says (out, the roads, in: `KnownRoute.legs`), and the cart is that share of
 *   the way along that leg (`pointOn`, the legs kept by `kept.ts`). A leg toward a town the page does
 *   not hold yet has no carts drawn on it until that town's part comes: where that leg may lie is in
 *   view (its town's square grown by the furthest a site's way lies from its town, `SITE_REACH`), the
 *   part is asked for (`wantTown`), and the legs it has are drawn meanwhile.
 *
 * - **Its side.** A cart keeps `KEEP_RIGHT` pixels to the right of the road's line, going its own way:
 *   two passing end on are a cart's width apart and do not overlap, and a trap, driven on the line,
 *   reads apart from both.
 * - **At a gate** (`landing.ts`). Where a route ends there is a landing by the gate; a cart standing
 *   there (the rules' 5 s) has its crates hop between its tail and the landing, off at the far gate
 *   and on at the near; on a short route the carts waiting behind it stand in a line along the road.
 * - **The clock.** The carts keep a clock of their own, Leaf's, run on by each frame's own length, so a
 *   cart steps as evenly as the frames do; it is set to Leaf's again where it has slipped from it by
 *   more than `SLIP_MS` (a page come back from sleep).
 * - **What a frame costs.** At most `WAYS_A_FRAME` routes' ways are worked out a frame. Only the
 *   routes whose way's box meets the view are looked at, and at most `LOOKED_MOST` carts a frame; at most `CARTS_DRAWN` are drawn as pictures and `CARTS_MARKED` as
 *   markers further out, the nearest you first, the furthest dropped.
 */
import { legsOf, pointOn, SITE_REACH } from "@sequoia-leaf/country";
import { CART_PACE, cartAtTime, type Place } from "@sequoia-leaf/factory";
import type { Region } from "@sequoia-leaf/land";

import { cartLook, landingSprite } from "../art/cart.ts";
import { crateSprite } from "../art/docks.ts";
import { ROLL, TURNS_A_SECOND } from "../art/trap.ts";
import { trapShade } from "../figure/drawn.ts";
import { type Face, faceOf } from "../figure/trap-face.ts";
import type { Put } from "../figure/you.ts";
import { fromCountry, toCountry } from "../origin.ts";
import { type KnownRoute, routeId } from "./heard.ts";
import { type Box, type CartWay, giveWay, heldWay, routeKey, takeWay, wayMayLie, wayOf, wholeWay } from "./kept.ts";
import { cratesAt, landingBeside, lineAlong, loadedAt, type Spot } from "./landing.ts";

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

/** A cart placed: where it is (the page's pixels), the way it heads (radians from east, and as a step), faces and trots, whether loaded, how far from you, which cart of which route it is, and how far through a stand at a gate (the far one, `end` 1, or the near) it is. */
export interface Cart {
  readonly x: number;
  readonly y: number;
  readonly head: number;
  readonly hx: number;
  readonly hy: number;
  readonly stand: number | null;
  readonly end: 0 | 1 | null;
  /** Standing, whether a load goes off it or on to it (it carries one, or one waits for it). */
  readonly moves: boolean;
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
  /** Where each route's way may lie before the page has it whole (`wayMayLie`), by `routeKey`; and the legs of yours worked out from the plan, by key and as of how many parts. */
  readonly #mayLie = new Map<string, Box>();
  readonly #worked = new Map<string, { parts: number; got: Pick<Drawable, "legs" | "towns"> | null }>();
  /** Each cart's face last frame, by its route's carts (`cartsKey`) and its number, for keeping it through a little wandering. */
  #faces = new Map<string, Face[]>();
  /** Whether each of your carts carried a load the last frame it was on its way out, by its route's carts (`cartsKey`) and its number: what it brings to the far gate. */
  readonly #carried = new Map<string, boolean>();
  /** The carts placed this frame, the nearest you first; and the landings by the gates where routes in view end (the page's pixels). */
  #shown: Cart[] = [];
  #landings: { readonly x: number; readonly y: number }[] = [];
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

  /** Where a route's way may lie before the page has it whole (`wayMayLie`), in tiles: once a pair of sites. */
  #mayLieOf(r: Drawable): Box {
    const key = routeKey(r.from, r.to);
    const had = this.#mayLie.get(key);
    if (had !== undefined) return had;
    const box = wayMayLie(this.#region.layout, r.from, r.to, r.towns);
    this.#mayLie.set(key, box);
    return box;
  }

  /** Where a route's way has no leg toward one of its towns yet and where that leg may lie is in view (`tiles`: the town's square grown by `SITE_REACH`), its part is asked for. */
  #askTowns(r: Drawable, way: CartWay | null, tiles: Box): void {
    const towns = this.#region.layout.towns;
    for (const [leg, town] of [
      [0, r.towns[0]],
      [2, r.towns[1]],
    ] as const) {
      if (way?.legs[leg] !== null && way !== null) continue;
      const t = towns[town];
      if (t === undefined) continue;
      const box = { x0: t.x - SITE_REACH, y0: t.y - SITE_REACH, x1: t.x + SITE_REACH, y1: t.y + SITE_REACH };
      if (meets(box, tiles)) this.wantTown(town);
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
    const landings = new Map<string, { x: number; y: number }>();
    this.looked = 0;
    const budget = { left: WAYS_A_FRAME };
    for (const r of this.#routes) {
      // Only a route whose way meets the view is looked at: by the way's own box once the page has it whole; before, where it may lie, to work it out and ask for a town it needs.
      const held = heldWay(r.from, r.to);
      if (!meets(wholeWay(held) ? held.box : this.#mayLieOf(r), tiles)) continue;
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
      // A landing by each gate it ends at: beside where its carts stand, at the near end coming back to it and at the far end come to it.
      for (const [along, back] of [
        [0, true],
        [1, false],
      ] as const) {
        const spot = this.#spotAt(way, r, along, back, off);
        if (spot !== null) landings.set(`${Math.round(spot.x)},${Math.round(spot.y)}`, landingBeside(spot));
      }
    }
    this.#faces = faces;
    this.#landings = [...landings.values()].filter(
      (l) => l.x >= box.x0 && l.x <= box.x1 && l.y >= box.y0 && l.y <= box.y1,
    );
    this.#shown = shown.toSorted((p, q) => p.far - q.far);
  }

  /**
   * Cart `c` of a route at Leaf's moment `t`: on its leg, to the right of its line going its way; none
   * on a leg the page does not have, or outside the box it is placed in (`at.box`, the page's pixels;
   * `at.off`, the country's pixels to the page's). What is worked out of a cart out of it is no more
   * than where it is: where the rules put it (`cartAtTime`), before its route's carts begin and while
   * it stands too. Its wheels go round as far as it has gone, so they are still wherever it is.
   */
  #cartAt(
    way: CartWay,
    r: Drawable,
    c: number,
    t: number,
    at: { readonly off: Place; readonly box: Box; readonly me: Place; readonly was: Face | null },
  ): Cart | null {
    const placed = cartAtTime(r, c, t);
    const { back, stand } = placed;
    // In line behind the cart standing at the near gate: set back along the road, facing the gate.
    const along = placed.behind > 0 ? lineAlong(placed.behind, r.length) : placed.along;
    const spot = this.#spotAt(way, r, along, back, at.off);
    if (spot === null) return null;
    const { x, y, hx, hy } = spot;
    if (x < at.box.x0 || x > at.box.x1 || y < at.box.y0 || y > at.box.y1) return null;
    const head = Math.atan2(hy, hx);
    // How far it has gone of its round, in tiles, its wheels' turns by it.
    const rolled = (back ? 2 - along : along) * r.length;
    const turned = (rolled / CART_PACE) * TURNS + c * 0.5;
    const end = stand === null ? null : placed.along === 1 ? 1 : 0;
    const carries = this.#carries(r, c, back, stand, end);
    return {
      x,
      y,
      head,
      hx,
      hy,
      stand,
      end,
      face: faceOf(head, at.was),
      moment: 1 + (Math.floor(turned) % 2),
      loaded: stand === null ? carries : carries && loadedAt(stand, end === 1),
      moves: stand !== null && carries,
      far: Math.hypot(x - at.me.x, y - at.me.y),
      route: r,
      c,
    };
  }

  /**
   * Whether cart `c` of a route carries a load now (or, standing, has one going off or on): your own as
   * your state holds it (on its way out its load; at the far gate what it came with, given on as it
   * arrived; at the near gate whether anything waits for it); another's out loaded and back empty, as
   * the road shows every cart.
   */
  #carries(r: Drawable, c: number, back: boolean, stand: number | null, end: 0 | 1 | null): boolean {
    const own = r.loads;
    if (own === undefined) return stand === null ? !back : true;
    const key = `${cartsKey(r)}#${c}`;
    if (stand === null && !back) this.#carried.set(key, own.cart(c) > 0);
    if (stand === null) return !back && own.cart(c) > 0;
    return end === 1 ? (this.#carried.get(key) ?? own.cart(c) > 0) : own.waiting() > 0;
  }

  /** Where on its way a cart `along` its route (0 to 1, going `back` or out) stands, to the right of the road's line going its way, and the way it heads: the page's pixels; none on a leg the page does not have. */
  #spotAt(way: CartWay, r: Drawable, along: number, back: boolean, off: Place): Spot | null {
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
    return { x: p.x * PX + PX / 2 - hy * KEEP_RIGHT + off.x, y: p.y * PX + PX / 2 + hx * KEEP_RIGHT + off.y, hx, hy };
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

  /** Draws the landings by the gates, and the carts drawn now (`drawnNow`) among what stands, with what of a standing cart's load is between it and its landing (`put`, the frame's corner at the view's; `seen` puts a place on the screen's grid). */
  draw(put: Put, view: View, seen: (v: number) => number): void {
    const look = cartLook();
    const landing = landingSprite();
    for (const l of this.#landings)
      put(landing.c, seen(l.x) - view.x - landing.ax, seen(l.y) - view.y - landing.ay, l.y - 1);
    const crate = crateSprite();
    for (const k of this.drawnNow()) {
      const s = look.frames[k.face]?.[k.moment]?.[k.loaded ? 1 : 0];
      if (s === undefined) continue;
      const [x, foot] = [seen(k.x) - view.x, seen(k.y) - view.y];
      const shade = trapShade(k.face !== 0 && k.face !== 3);
      put(shade, x - (shade.width >> 1), foot - 3, k.y - 3);
      put(s.c, x - s.ax, foot - s.ay, k.y);
      if (k.stand === null || !k.moves) continue;
      for (const b of cratesAt(k, k.stand, k.end === 1))
        put(crate, seen(b.x) - view.x - (crate.width >> 1), seen(b.y) - view.y - crate.height, b.z);
    }
  }

  /** The landings by the gates where routes in view end (the page's pixels). */
  get landings(): readonly { readonly x: number; readonly y: number }[] {
    return this.#landings;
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
    this.#landings = [];
  }
}
