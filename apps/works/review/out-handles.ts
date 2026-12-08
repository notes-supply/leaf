import { isKind, kindName, NONE, OWN, type Yard } from "@sequoia-leaf/factory";
/**
 * Handles for a script driving you out of your gate on the tour page (`window.worksOut`), on a yard
 * on its site (`src/figure/out.ts`): where you are and how you go, the people the country's room says
 * you hear, walking or driving to a place as a tap does, calling the trap as its key does, and the
 * yard's tiles as the page's places and the country's.
 */
import { shown } from "@sequoia-leaf/kit/card.ts";
import { member } from "@sequoia-leaf/kit/live.ts";

import { inset, shownAt } from "../src/camera.ts";
import { knownRoutes } from "../src/carts/heard.ts";
import { waysHeld } from "../src/carts/kept.ts";
import { cartsClock, cartsDrawn, ownNow, routeList } from "../src/carts/step.ts";
import { regionLines } from "../src/figure/lines.ts";
import { callTrap, out, outHooks } from "../src/figure/out.ts";
import { townGate } from "../src/figure/square.ts";
import { walkTo } from "../src/figure/you.ts";
import { layout } from "../src/layout.ts";
import { fromCountry, toCountry } from "../src/origin.ts";
import { outpostSigns } from "../src/outposts/offer.ts";
import { placeDoor, yourPlaceAt } from "../src/places.ts";
import { S, toPage } from "../src/state.ts";
import { freesShown, stillsShown } from "../src/stills/drawn.ts";
import { freeSites } from "../src/stills/free.ts";
import { bringAsIfAway, bringingCounts } from "../src/stills/neighbours.ts";
import { running } from "../src/stills/run.ts";
import { walkedIn } from "../src/stills/watched.ts";
import { trapWords } from "../src/ui/abroad.ts";
import { undoSays } from "../src/undo-where.ts";
import { placesNow, standingIn } from "../src/yours.ts";
import { docksBesideBelts } from "./dock-picture.ts";

/** How many pieces of each kind stand in a yard, by name. */
function kindsOf(y: Yard): Record<string, number> {
  const counted: Record<string, number> = {};
  y.kind.forEach((k, i) => {
    const own = (y.part[i] ?? 0) === 0 || y.part[i] === OWN;
    if (isKind(k) && own) counted[kindName(k)] = (counted[kindName(k)] ?? 0) + 1;
  });
  return counted;
}

/** The view's scale, where you are and how you go; null on a yard alone. */
function where(): Record<string, unknown> | null {
  const o = out();
  if (o === null) return null;
  const t = o.abroad.trap;
  const drawn = o.abroad.drawn;
  return {
    z: S.view.z,
    // Where you are shown on the screen (CSS pixels, with the zoom's move if one is under way), and what the interface covers at each edge.
    onScreen: shownAt(toPage(drawn.x, drawn.y)),
    clear: { ...inset },
    phase: o.abroad.phase,
    place: o.place,
    inCountry: toCountry(o.place.x, o.place.y),
    inside: o.solids.inside(o.place),
    gate: o.solids.outside(),
    trap: t && { x: t.x, y: t.y, head: t.head, speed: t.speed, bound: t.bound, whole: t.whole },
    people: o.crowd.seen(),
    room: o.crowd.room?.you() ?? null,
    roomState: o.crowd.room?.state() ?? null,
    member: member()?.name ?? null,
  };
}

export const outHandles = {
  where,
  /** A tap at a place of the page (its pixels): walked to, or driven to in the trap. */
  go: (x: number, y: number): boolean => walkTo(x, y),
  /** The trap's key: called (inside a fence, to its gate, where it waits), got down from, or walked to where it waits. */
  call: (): unknown => {
    callTrap();
    return out()?.abroad.phase ?? null;
  },
  /** What the trap's button says and does where you stand, as the bar shows it (`trapWords`), and where it waits for you. */
  trapWords: (): unknown => {
    const o = out();
    return o && { ...trapWords(o), waits: o.trapWaitsAt, at: o.abroad.waitsAt };
  },
  /** Why your feet may not stand at a place of the page (its pixels), for you and for the trap; nulls where clear. */
  why: (x: number, y: number) => {
    const o = out();
    return o && { you: o.solids.you.at(x, y), trap: o.solids.trap.at(x, y) };
  },
  /** Records the trap each frame you are out, for `frames` frames: where, which way it heads, how fast, and where it is bound. */
  trace: (frames: number): Promise<unknown[]> =>
    new Promise((done) => {
      const rows: unknown[] = [];
      const was = outHooks.stepped;
      outHooks.stepped = () => {
        was();
        const t = out()?.abroad.trap;
        rows.push(
          t && {
            x: Math.round(t.x),
            y: Math.round(t.y),
            head: Number(t.head.toFixed(2)),
            speed: Math.round(t.speed),
            bound: t.bound !== null,
          },
        );
        if (rows.length < frames) return;
        outHooks.stepped = was;
        done(rows);
      };
    }),
  /**
   * Places to press, in the yard's pixels: a spot of land for sale beside the yard (clear to stand on,
   * a few tiles from its sign), that plot's sign (on its board), and the lane at your site's gate.
   */
  spots: () => {
    const o = out();
    const w = S.world;
    const sign = layout(w).signs[0];
    if (o === null || sign === undefined) return null;
    const { land } = w;
    const plot = sign.plot.plot;
    let spot: { x: number; y: number } | null = null;
    for (let r = 3; r < 12 && spot === null; r++)
      for (const [dx, dy] of [
        [0, r],
        [r, 0],
        [-r, 0],
        [0, -r],
      ] as const) {
        const [tx, ty] = [Math.floor(sign.x / 16) + dx, Math.floor(sign.y / 16) + dy];
        const p = { x: tx * 16 + 8, y: ty * 16 + 8 };
        if (land.plot[ty * land.w + tx] === plot && o.solids.you.at(p.x, p.y) === null && spot === null) spot = p;
      }
    const mine = o.claims().find((c) => c.owner === o.who);
    // A tile of the yard's own near its depot with nothing on it, and the one east of it free too: to walk to, and build a belt on.
    let free: { x: number; y: number } | null = null;
    const [dx, dy] = land.depot;
    const clear = (tx: number, ty: number): boolean => {
      const i = ty * land.w + tx;
      return (
        (w.kind[i] ?? NONE) === NONE &&
        land.water[i] !== 1 &&
        o.solids.inside({ x: tx * 16 + 8, y: ty * 16 + 8 }) &&
        o.solids.you.at(tx * 16 + 8, ty * 16 + 8) === null
      );
    };
    for (let r = 2; r < 30 && free === null; r++)
      for (let ty = dy - r; ty <= dy + r && free === null; ty++)
        for (let tx = dx - r; tx <= dx + r && free === null; tx++)
          if (clear(tx, ty) && clear(tx + 1, ty)) free = { x: tx * 16 + 8, y: ty * 16 + 8 };
    return { forSale: spot, sign: { x: sign.x - 10, y: sign.y - 16 }, lane: mine?.gate ?? null, free };
  },
  /** A place of the yard (its pixels) on the screen, in CSS pixels from the window's corner. */
  screen: (x: number, y: number) => toPage(x, y),
  /** The card shown, if any: what it is about. */
  card: () => shown() ?? null,
  /** You are put at a place of the page (its pixels), on foot. */
  put: (x: number, y: number): void => out()?.put({ x, y }),
  /** A place of the country (its pixels) as the page's. */
  page: (x: number, y: number) => fromCountry(x, y),
  /** The nearest road or lane (`kind`) to a place of the page (its pixels; else you) within `r`: the foot on it, and its way there as a step of one pixel. */
  line: (kind: "road" | "lane", x?: number, y?: number, r = 4000) => {
    const o = out();
    if (o === null) return null;
    const at = { x: x ?? o.place.x, y: y ?? o.place.y };
    const n = regionLines(o.region)
      .near(at.x, at.y, r)
      .filter((q) => q.line.kind === kind)
      .toSorted((a, b) => a.far - b.far)[0];
    return n === undefined ? null : { x: n.x, y: n.y, ux: n.ux, uy: n.uy };
  },
  /** The plan's home sites within `r` tiles of where you stand, nearest first: each one's id, box and gate, in tiles of the country. */
  sitesNear: (r: number) => {
    const o = out();
    if (o === null) return [];
    const c = toCountry(o.place.x, o.place.y);
    const [tx, ty] = [Math.floor(c.x / 16), Math.floor(c.y / 16)];
    return o.region.layout
      .sitesIn(tx - r, ty - r, tx + r, ty + r)
      .filter((p) => p.kind === "home")
      .map((p) => ({
        n: p.n,
        x: p.x,
        y: p.y,
        w: p.w,
        h: p.h,
        gate: p.gate,
        far: Math.hypot(p.x + p.w / 2 - tx, p.y + p.h / 2 - ty),
      }))
      .toSorted((a, b) => a.far - b.far);
  },
  /** The free sites within `r` tiles of where you stand, nearest first, as the near view wants them (`freeSites`): each one's id and town. */
  freeNear: (r: number) => {
    const o = out();
    if (o === null) return [];
    const c = toCountry(o.place.x, o.place.y);
    const box = { x: Math.floor(c.x / 16), y: Math.floor(c.y / 16), w: 1, h: 1 };
    return freeSites(o.region, new Set(o.claims().map((k) => k.site)), box, r).map((p) => ({ n: p.n, town: p.town }));
  },
  /** The free sites' lands drawn round you (`stills/free.ts`): each one's corner on the page, its size in tiles, and what its land holds, in bytes. */
  frees: () =>
    freesShown().map((d) => ({
      at: fromCountry(d.at.x, d.at.y),
      w: d.land.w,
      h: d.land.h,
      bytes: Object.values(d.land).reduce((n: number, v) => n + (ArrayBuffer.isView(v) ? v.byteLength : 0), 0),
      trunks: d.art.trunks.length,
      under: d.art.under.reduce((n, u) => n + u.x.length, 0),
    })),
  /** The neighbour's yard you walked into (`stills/watched.ts`): its site, and whether Leaf watches its room; null for none. */
  walkedIn: () =>
    walkedIn.now && {
      site: walkedIn.now.site,
      heard: walkedIn.now.heard,
      state: walkedIn.now.state,
      rev: walkedIn.now.copy?.rev ?? null,
      tick: walkedIn.now.copy?.yard.tick ?? null,
    },
  /** What a frame of the carts costs now, in milliseconds a step (`n` steps of no time, the view and routes as they are): every route the page knows looked at, those whose towns reach the view placed. */
  cartsStepMs: (n = 200): number | null => {
    const o = out();
    if (o === null) return null;
    // The same routes the frame places: Leaf's list joined with your own.
    const routes = knownRoutes(routeList().listed, ownNow({ player: o.who, name: o.whoName }));
    const view = { x: S.cam.x, y: S.cam.y, w: S.view.w, h: S.view.h };
    const t0 = performance.now();
    for (let k = 0; k < n; k++) o.carts.step(0, routes, view, o.abroad.place, cartsClock.now(), cartsDrawn());
    return (performance.now() - t0) / n;
  },
  /** Clips: the carts' clock (Leaf's) goes on with the page's own (`performance.now`), which a held frame steps, from now. */
  cartsOnFrames: (): void => {
    const [leaf, page] = [cartsClock.now(), performance.now()];
    cartsClock.now = () => leaf + performance.now() - page;
  },
  /** The carts on the roads round you (`src/carts/`): those placed near the view (where, how they face, loaded), how many are drawn and were looked at, the ways held, and the carts' clock. */
  carts: () => {
    const o = out();
    const c = o?.carts;
    if (!c) return null;
    return {
      shown: c.shown.map((k) => ({
        x: k.x,
        y: k.y,
        face: k.face,
        loaded: k.loaded,
        stand: k.stand,
        end: k.end,
        far: k.far,
        from: k.route.from,
        to: k.route.to,
        c: k.c,
      })),
      drawn: c.drawnNow().length,
      landings: c.landings,
      marked: c.marked().length,
      looked: c.looked,
      routes: routeList().listed.length,
      // Your own routes as the frame places them (Leaf's list joined with your own): for a clip to wait for a stand by the rules' `cartAtTime`.
      yours: (o?.who ? (ownNow({ player: o.who, name: o.whoName })?.routes ?? []) : []).map((r) => ({
        route: r.route,
        from: r.from,
        to: r.to,
        length: r.length,
        carts: r.carts,
        since: r.since,
        held: Array.from({ length: r.carts }, (_, k) => r.loads?.cart(k) ?? null),
        waiting: r.loads?.waiting() ?? null,
      })),
      asked: { ...routeList().counts },
      ways: waysHeld(),
      clock: c.clock,
    };
  },
  /** How many neighbours' yards run at once (`stills/run.ts`): set, and said. */
  runMost: (n?: number): number => {
    if (n !== undefined) running.most = n;
    return running.most;
  },
  /** The neighbours' yards drawn as stills (`stills/`): each one's corner and depot door on the page, its size in tiles, and whether its land's art has come. */
  /** Leaf's clock as the page last heard it (milliseconds), and what the page brought on to it (`stills/now.ts`). */
  leafNow: (): number => cartsClock.now(),
  brought: () => bringingCounts(),
  /** A copy of a site's held still as if its owner left `hours` ago, brought on by the page's queue: ticks and ms (`bringAsIfAway`). */
  bringAway: (site: number, hours: number) => bringAsIfAway(site, hours),
  /** Just outside the gate of the yard whose inside a place of the page is in (its pixels), and whether it is yours; null outside every fence. */
  gateFor: (x: number, y: number) => out()?.solids.gateFor({ x, y }) ?? null,
  /**
   * For a review page alone: the porch of the yard whose inside a place is in (the page's pixels), and
   * a tile either side of it, made water on this page, its ground laid again (its drawn tag marked);
   * Leaf's yard is as it was. Gives the tiles made water.
   */
  wetPorch: (x: number, y: number): number => {
    const g = out()?.solids.gateFor({ x, y });
    if (!g) return 0;
    for (const d of stillsShown()) {
      const at = fromCountry(d.at.x, d.at.y);
      const { land } = d.yard;
      const [tx, ty] = [Math.floor((g.porch.x - at.x) / 16), Math.floor((g.porch.y - at.y) / 16)];
      if (tx < 1 || ty < 0 || tx + 1 >= land.w || ty >= land.h) continue;
      for (const dx of [-1, 0, 1]) land.water[ty * land.w + tx + dx] = 1;
      Object.assign(d, { tag: `${d.tag}~wet` });
      return 3;
    }
    return 0;
  },
  /** For a review page: the trap called to wait at a place of the page (its pixels), as it waits at a gate; whether it came. */
  trapWaitAt: (x: number, y: number): boolean => out()?.abroad.callTo({ x, y }) ?? false,
  /** Guild Town's door and where you stand in front of it, the page's pixels; null where the page has no town gate. */
  townDoor: () => {
    const o = out();
    const g = o && townGate(o.region);
    return g && { door: g.door, stand: g.stand };
  },
  /** The plan's towns: each one's number, kind, and its square's middle in the page's pixels. */
  towns: () =>
    out()?.region.layout.towns.map((t) => {
      const at = fromCountry(t.x * 16 + 8, t.y * 16 + 8);
      return { id: t.id, kind: t.kind, x: at.x, y: at.y };
    }) ?? [],
  /** The free outpost sites' signs in view (`outposts/offer.ts`): each site and its post's foot, in the page's pixels. */
  outpostSigns: () => outpostSigns(),
  /** The cart docks with a cart drawn up at them, as one picture's data URL (`dock-picture.ts`). */
  docksBesideBelts: (n?: number): string => docksBesideBelts(n),
  /** The site of the yard of yours whose land a place of the page is on: null for the home, undefined for none. */
  yourAt: (x: number, y: number): number | null | undefined => {
    const c = toCountry(x, y);
    const places = placesNow();
    return yourPlaceAt(places, Math.floor(c.x / 16), Math.floor(c.y / 16))?.site;
  },
  /** Which of your yards you build in (its site, none for the home), what the bar calls it and what Undo says; and your yards drawn beside it, live (`yours.ts`). */
  yours: () => ({
    site: S.world.site,
    standing: standingIn(),
    undo: undoSays(),
    beside: stillsShown()
      .filter((d) => d.tag.startsWith("yours:"))
      .map((d) => ({
        site: d.yard.site,
        at: fromCountry(d.at.x, d.at.y),
        tick: d.yard.tick,
        runs: d.runs,
        kinds: kindsOf(d.yard),
        // Its depot's place (an outpost's house), the middle of its tile, in the page's pixels.
        depot: fromCountry(d.at.x + d.yard.land.depot[0] * 16 + 8, d.at.y + d.yard.land.depot[1] * 16 + 8),
      })),
    places: placesNow().map((p) => {
      const door = placeDoor(p);
      const { box } = p.where;
      return {
        site: p.site,
        corner: fromCountry(box.x * 16, box.y * 16),
        w: box.w * 16,
        h: box.h * 16,
        door: fromCountry(door.x, door.y),
      };
    }),
  }),
  stills: () =>
    stillsShown().map((d) => {
      const at = fromCountry(d.at.x, d.at.y);
      const [dx, dy] = d.yard.land.depot;
      return {
        at,
        door: { x: at.x + dx * 16 + 8, y: at.y + (dy + 2) * 16 + 3 },
        w: d.yard.land.w,
        h: d.yard.land.h,
        trunks: d.art?.trunks.length ?? null,
        under: d.art?.under.reduce((n, u) => n + u.x.length, 0) ?? null,
        pieces: d.yard.kind.filter((k) => k !== NONE).length,
        // Whether it runs on the page (`stills/run.ts`), and at which tick of its own; and the moment of Leaf's clock it stood at that tick (`now.ts`).
        runs: d.runs,
        tick: d.yard.tick,
        moment: d.yard.at,
      };
    }),
};

declare global {
  interface Window {
    worksOut?: typeof outHandles;
  }
}

/** Puts the handles on the window. */
export function installOut(): void {
  window.worksOut = outHandles;
}
