import { CART_PACE, cartAtTime, type CartPlace, type Route, routeSince, type Yard } from "@sequoia-leaf/factory";
import { BARK, INK, PAPER } from "@sequoia-leaf/kit/palette.ts";
import { R } from "@sequoia-leaf/kit/pix.ts";
import { makeCanvas, type Pt } from "@sequoia-leaf/kit/util.ts";
import { along, cartRoads, type Edge, edgeLength, type World } from "@sequoia-leaf/world";

import { TILE } from "../art/belts.ts";
import { cartLook, ROLL, TURNS_A_SECOND } from "../art/cart.ts";
import type { Sprite } from "../art/pal.ts";
import { S } from "../state.ts";


interface Window {
  left: number;
  top: number;
  w: number;
  h: number;
  k: number;
}
interface CartSprite extends Pt {
  art: Sprite;
  marker: number | undefined;
}

export type Traffic = (win: Window) => readonly CartSprite[];

/** A route's carts as the map draws them: from a held site to a town or another site (`to`), its road's length, carts, and when they began on Leaf's clock (ms). */
export interface CartRoute {
  readonly site: number;
  readonly town: number | null;
  readonly to: number | null;
  readonly length: number;
  readonly carts: number;
  readonly since: number;
}

/** The most routes kept, and the most carts drawn a frame, the nearest the middle of the view first. */
const KEPT = 512;
export const DRAWN = 64;
/** Tiles apart the carts waiting in a line by the gate stand, back along the road. */
const LINE = 3;
/** Tiles apart the carts standing at a square as their loads come off, side by side across the way they came in. */
const ABREAST = 2.5;
/** How many stand side by side before the next row. */
const ROW = 5;
/** Seconds a wheel takes to turn once at a cart's pace, as the yard's carts trot. */
const TURNS = Math.min((CART_PACE * TILE) / ROLL, TURNS_A_SECOND);

const whole = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= 0;
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

/** Leaf's list (`{ carts: [...] }`) as routes; one that does not read, or names no site, town or far site of the world, left out. */
export function heardCarts(w: World, body: unknown): CartRoute[] {
  const list = isRecord(body) && Array.isArray(body.carts) ? body.carts : [];
  const isSite = (v: unknown): v is number => whole(v) && w.sites.some((s) => s.id === v);
  const out: CartRoute[] = [];
  for (const r of list) {
    if (out.length >= KEPT) break;
    if (!isRecord(r) || !isSite(r.site) || !whole(r.length) || !whole(r.carts)) continue;
    if (typeof r.since !== "number" || !Number.isFinite(r.since)) continue;
    const town = whole(r.town) && w.towns[r.town] !== undefined ? r.town : null;
    const to = town === null && isSite(r.to) ? r.to : null;
    if (town === null && to === null) continue;
    out.push({ site: r.site, town, to, length: r.length, carts: r.carts, since: r.since });
  }
  return out;
}

/** Your own routes, from your state as it runs: each from its loading dock's site (`home` for the home's) to a town or its cart dock's site. */
export const ownCarts = (y: Yard, home: number): CartRoute[] =>
  y.routes.map((r: Route) => ({
    site: r.from ?? home,
    town: r.town,
    to: r.town === null ? (r.to ?? home) : null,
    length: r.length,
    carts: r.carts,
    since: routeSince(y, r.since),
  }));

/** A road from a site's gate to a town's square or another site's gate: its edges in order, each the way it is driven, where each begins along the road, and the whole length. */
interface Way {
  readonly edges: readonly Edge[];
  readonly flip: readonly boolean[];
  readonly from: Float64Array;
  readonly lengths: Float64Array;
  readonly total: number;
}

/** Each road worked out once, by site and far end (null: no road joins them). */
interface Roads {
  readonly path: ReturnType<typeof cartRoads>;
  readonly ways: Map<string, Way | null>;
}
const roads = new WeakMap<World, Roads>();
export function wayOf(w: World, r: Pick<CartRoute, "site" | "town" | "to">): Way | null {
  const key = r.town === null ? `${r.site}>${r.to}` : `${r.site}:${r.town}`;
  let known = roads.get(w);
  if (!known) {
    known = { path: cartRoads(w), ways: new Map() };
    roads.set(w, known);
  }
  const kept = known.ways.get(key);
  if (kept !== undefined) return kept;
  const s = w.sites.find((x) => x.id === r.site);
  const t = r.town === null ? w.sites.find((x) => x.id === r.to) : w.towns[r.town];
  const path = s === undefined || t === undefined ? null : known.path(s.node, t.node);
  let made: Way | null = null;
  if (path !== null && s !== undefined) {
    const edges: Edge[] = [];
    const flip: boolean[] = [];
    const from = new Float64Array(path.length);
    const lengths = new Float64Array(path.length);
    let node = s.node;
    let total = 0;
    path.forEach((i, k) => {
      const e = w.edges[i];
      if (e === undefined) return;
      edges.push(e);
      flip.push(e.b === node);
      from[k] = total;
      const length = edgeLength(e);
      lengths[k] = length;
      total += length;
      node = e.a === node ? e.b : e.a;
    });
    made = { edges, flip, from, lengths, total };
  }
  known.ways.set(key, made);
  return made;
}

/** Where a road is `s` tiles from the site's gate, and the way it heads toward the town there. */
export function pointOn(way: Way, s: number): { x: number; y: number; heading: number } {
  const at = Math.max(0, Math.min(way.total, s));
  let k = way.edges.length - 1;
  while (k > 0 && (way.from[k] ?? 0) > at) k--;
  const e = way.edges[k];
  if (e === undefined) return { x: 0, y: 0, heading: 0 };
  const len = way.lengths[k] ?? 0;
  const into = at - (way.from[k] ?? 0);
  const p = along(e, way.flip[k] ? len - into : into);
  return { x: p.x, y: p.y, heading: way.flip[k] ? p.heading + Math.PI : p.heading };
}

/** A cart as a frame draws it: where, which of the eight ways it faces, its moment (0 standing, 1 and 2 trotting), whether loaded. */
interface Placed {
  x: number;
  y: number;
  face: number;
  moment: number;
  loaded: boolean;
  near: number;
}

/** Cart `c` of a route at Leaf's moment `nowMs`: on its road, at the square, or in the line by the gate. */
function cartOn(way: Way, r: CartRoute, c: number, nowMs: number): Omit<Placed, "near"> {
  const at: CartPlace = cartAtTime(r, c, nowMs);
  // Waiting in the line by the gate, a cart stands back along the road behind the one loading.
  const p = pointOn(way, at.behind > 0 ? at.behind * LINE : at.along * way.total);
  const moving = at.stand === null && at.behind === 0;
  const heading = at.back ? p.heading + Math.PI : p.heading;
  // At the square, each stands in its own place, abreast of the others and back from the middle in rows.
  if (at.stand !== null && at.along === 1) {
    const across = ((c % ROW) - (ROW - 1) / 2) * ABREAST;
    const back = (1 + (Math.floor(c / ROW) % 3)) * ABREAST;
    p.x += -Math.sin(p.heading) * across - Math.cos(p.heading) * back;
    p.y += Math.cos(p.heading) * across - Math.sin(p.heading) * back;
  }
  const turned = (nowMs / 1000) * TURNS;
  return {
    x: p.x,
    y: p.y,
    face: [2, 5, 0, 4, 1, 6, 3, 7][Math.round((heading * 4) / Math.PI) & 7] ?? 2,
    moment: moving ? 1 + (Math.floor(turned) % 2) : 0,
    loaded: !at.back,
  };
}

const held: { routes: readonly CartRoute[]; world: World | null } = { routes: [], world: null };

/** Leaf's list of everyone's routes to towns, kept for the frames to draw. */
export function heardAll(w: World, body: unknown): void {
  held.routes = heardCarts(w, body);
  held.world = w;
}

const placed: Placed[] = Array.from({ length: DRAWN }, () => ({
  x: 0,
  y: 0,
  face: 0,
  moment: 0,
  loaded: false,
  near: 0,
}));
const frame = { drawn: 0 };
function place(w: World, routes: readonly CartRoute[], cam: Pt, nowMs: number) {
  let n = 0;
  let far = -1;
  for (const r of routes) {
    if (!r.carts) continue;
    const way = wayOf(w, r);
    if (!way) continue;
    for (let c = 0; c < r.carts; c++) {
      const at = cartOn(way, r, c, nowMs);
      const d = (at.x - cam.x) ** 2 + (at.y - cam.y) ** 2;
      let slot = n;
      if (n === DRAWN) {
        if (d >= (placed[far]?.near ?? 0)) continue;
        slot = far;
      } else n++;
      const p = placed[slot];
      if (p === undefined) continue;
      p.x = at.x;
      p.y = at.y;
      p.face = at.face;
      p.moment = at.moment;
      p.loaded = at.loaded;
      p.near = d;
      // The furthest kept, once all are full: the one the next nearer cart takes the place of.
      if (n === DRAWN) {
        far = 0;
        for (let k = 1; k < DRAWN; k++) if ((placed[k]?.near ?? 0) > (placed[far]?.near ?? 0)) far = k;
      }
    }
  }
  return n;
}

const pins = new Map<boolean, Sprite>();

function loadMark(loaded: boolean) {
  const had = pins.get(loaded);
  if (had) return had;
  const { c, g } = makeCanvas(6, 5);
  R(g, 0, 0, 6, 4, INK);
  R(g, 1, 4, 1, 1, INK);
  R(g, 4, 4, 1, 1, INK);
  R(g, 1, 1, 4, 2, loaded ? BARK[4] : BARK[2]);
  if (loaded) R(g, 1, 1, 4, 1, PAPER[1]);
  const icon = { c, ax: 3, ay: 3 };
  pins.set(loaded, icon);
  return icon;
}

export function passingCarts(
  win: Window,
  nowMs: number,
  own: readonly CartRoute[],
  mine: readonly number[],
): CartSprite[] {
  const world = held.world;
  frame.drawn = 0;
  if (!world) return [];
  const routes = mine.length === 0 ? held.routes : [...held.routes.filter((r) => !mine.includes(r.site)), ...own];
  if (!routes.length) return [];
  const { left, top, w, h, k } = win;
  const centre = { x: (left + w / (2 * k)) / TILE, y: (top + h / (2 * k)) / TILE };
  const n = place(world, routes, centre, nowMs);
  const marker = S.view.z / S.view.dpr >= 0.75 ? undefined : S.view.dpr / k;
  const reach = marker ? 4 * marker : 38;
  const traffic: CartSprite[] = [];
  for (let i = 0; i < n; i++) {
    const cart = placed[i];
    if (!cart) continue;
    const x = cart.x * TILE,
      y = cart.y * TILE;
    if (x < left - reach || x > left + w / k + reach || y < top - reach || y > top + h / k + reach) continue;
    if (marker && traffic.some((at) => Math.abs(at.x - x) < 7 * marker && Math.abs(at.y - y) < 6 * marker)) continue;
    const art = marker ? loadMark(cart.loaded) : cartLook().frames[cart.face]?.[cart.moment]?.[cart.loaded ? 1 : 0];
    if (art) traffic.push({ x, y, art, marker });
  }
  frame.drawn = traffic.length;
  return traffic;
}

/** How many routes are kept, and how many carts the last frame drew: for a review page. */
export const cartsShown = (): { routes: number; drawn: number } => ({ routes: held.routes.length, drawn: frame.drawn });
