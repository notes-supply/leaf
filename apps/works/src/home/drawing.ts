/**
 * The chooser's map: the country's drawing (`map/draw.ts`, the same as the page's far rungs) given the
 * capital's sites and their marks. The chooser keeps its view to the town (`bounds`), presses a site
 * under a finger (`siteAt`), and draws the larger sites further out too once Leaf offers them (`add`).
 * Each site is marked as the chooser says (free, somebody's, unable to hold the yard, still being
 * worked out, pressed, suggested), and its name and holder are on plates at the page's own scale.
 */
import type { Ctx } from "@sequoia-leaf/kit/util.ts";
import type { Land, Outline, Parcel, PlanBase, Prop } from "@sequoia-leaf/land";

import type { MapLand, Stands } from "../map/blockpaint.ts";
import { MapDrawing, type Square } from "../map/draw.ts";
import type { Look } from "../map/fences.ts";
import type { Line } from "../map/lines.ts";
import { LABEL_ROOM, writePlates } from "../map/plates.ts";
import type { Makers } from "../map/tiles.ts";
import type { TownMap } from "../map/townmap.ts";
import { type Bounds, type MapView, scaleOf } from "../map/zoom.ts";
import type { Mark, SiteFacts } from "./sites.ts";

/** What of a town the chooser's map draws: its sites and their outlines, its roads and lanes, its square, its far map and the land. */
export interface TownPlan {
  readonly sites: readonly Parcel[];
  readonly outline: (p: Parcel) => Outline;
  readonly lanes: readonly Line[];
  readonly square: Omit<Square, "name" | "capital">;
  readonly map: TownMap | null;
  readonly land: MapLand;
  readonly props: readonly Prop[];
  /** What stands on the land's tiles as the near view has it (`map/stands.ts`). */
  readonly stands?: Stands;
  /** The whole land and its plan's base, to sketch the country between the town's land and its far map, and what makes the land's pictures off the page. */
  readonly country?: { readonly land: Land; readonly base: PlanBase };
  readonly makers?: () => Makers | null;
}

/** What a frame of the map is drawn with besides the view: each site's mark, the site pressed and the sites suggested. */
export interface Marking {
  readonly marks: ReadonlyMap<number, Mark>;
  readonly facts: ReadonlyMap<number, SiteFacts>;
  readonly picked: number | null;
  readonly lit: ReadonlySet<number>;
}

/** Tiles of room round the sites and the square that the map keeps to. */
const ROOM = 64;

const meets = (a: Bounds, b: Bounds): boolean => !(a.x1 < b.x0 || a.x0 > b.x1 || a.y1 < b.y0 || a.y0 > b.y1);

/** The box round some sites and the square, with a little room. */
function boundsOf(sites: readonly Parcel[], square: TownPlan["square"]): Bounds {
  return {
    x0: Math.min(square.x, ...sites.map((p) => p.x)) - ROOM,
    y0: Math.min(square.y, ...sites.map((p) => p.y)) - ROOM,
    x1: Math.max(square.x, ...sites.map((p) => p.x + p.w)) + ROOM,
    y1: Math.max(square.y, ...sites.map((p) => p.y + p.h)) + ROOM,
  };
}

/** How a site is marked: pressed, suggested, or its mark. */
function lookOf(m: Marking, n: number): Look {
  if (n === m.picked) return "picked";
  const mark = m.marks.get(n)?.is ?? "coming";
  return mark === "free" && m.lit.has(n) ? "lit" : mark;
}

/** The capital on the chooser's map: made once, drawn whenever its view or marks change. */
export class TownDrawing {
  readonly plan: TownPlan;
  readonly map: MapDrawing;
  #sites: Parcel[];
  #bounds: Bounds;

  constructor(plan: TownPlan) {
    this.plan = plan;
    this.#sites = [...plan.sites];
    this.#bounds = boundsOf(plan.sites, plan.square);
    this.map = new MapDrawing({
      land: plan.land,
      outline: plan.outline,
      sitesIn: (box) => this.#sites.filter((p) => meets(box, { x0: p.x, y0: p.y, x1: p.x + p.w, y1: p.y + p.h })),
      lines: () => plan.lanes,
      squares: () => [{ ...plan.square, name: "Guild Town", capital: true }],
      props: () => plan.props,
      ...(plan.stands === undefined ? {} : { stands: plan.stands }),
      ...(plan.country === undefined ? {} : { country: plan.country }),
      ...(plan.makers === undefined ? {} : { makers: plan.makers }),
      townMap: plan.map,
      regionMap: null,
      // The chooser draws its town's sites at every step it has, as far out as it goes.
      sitesFrom: 0,
      // And draws its whole screen again in each frame of a pan: each site far out a picture of its own, kept.
      sitePictures: true,
    });
  }

  /** The box of tiles the map keeps to: every site drawn and the square, with a little room. */
  get bounds(): Bounds {
    return this.#bounds;
  }

  /** Draws these sites too (the larger ones further out, once Leaf offers them); the map's box grows to hold them. */
  add(sites: readonly Parcel[]): void {
    const had = new Set(this.#sites.map((p) => p.n));
    this.#sites.push(...sites.filter((p) => !had.has(p.n)));
    this.#bounds = boundsOf(this.#sites, this.plan.square);
  }

  /** Whether a view's pictures are all made. */
  made(v: MapView): boolean {
    return this.map.made(scaleOf(v));
  }

  /** Makes the pictures a view wants for about `ms` milliseconds; says whether any was finished, to draw again. */
  prepare(v: MapView, ms: number, now: () => number): boolean {
    return this.map.prepare(scaleOf(v), ms, now);
  }

  /** Draws the map as the view shows it, its names on plates `px` screen pixels to a pixel of their letters. */
  draw(g: Ctx, v: MapView, m: Marking, px: number): void {
    const sc = scaleOf(v);
    this.map.lineWidth = px;
    const holder = (p: Parcel): string | null => {
      const mark = m.marks.get(p.n);
      return mark?.is === "taken" ? mark.name : null;
    };
    this.map.draw(g, sc, { look: (p) => lookOf(m, p.n), holder, picked: m.picked });
    const whose = (p: Parcel): string | null => (m.marks.get(p.n)?.is === "yours" ? "Your home" : holder(p));
    writePlates(
      g,
      this.map.plates(sc, LABEL_ROOM * px, (p) => m.facts.get(p.n)?.name, whose, m.picked),
      px,
    );
  }

  /** The site at a tile, or the nearest whose box is within `reach` tiles of it, at `s` pixels a tile: none where sites are not drawn. */
  siteAt(x: number, y: number, reach: number, s: number): number | null {
    if (!this.map.showsSites(s)) return null;
    let best: number | null = null;
    let bestD = reach;
    for (const p of this.#sites) {
      if (
        x >= p.x &&
        y >= p.y &&
        x < p.x + p.w &&
        y < p.y + p.h &&
        this.plan.outline(p).has(Math.floor(x - p.x), Math.floor(y - p.y))
      )
        return p.n;
      const gap = Math.hypot(Math.max(0, p.x - x, x - p.x - p.w), Math.max(0, p.y - y, y - p.y - p.h));
      if (gap < bestD) [best, bestD] = [p.n, gap];
    }
    return best;
  }
}
