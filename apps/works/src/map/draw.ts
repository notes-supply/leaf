/**
 * A town on a map, in the Works' hand (the chooser's map, and the country's): pixel art at whole steps
 * (`zoom.ts`). Far out, the town's far map (`townmap.ts`) at 1, 2, 4 or 8 pixels a texel, its edges
 * dithered where it is shown larger, with the lanes as pixel lines over it and each site a picture of
 * its own tiles, fenced (`fences.ts`). Near in, the land's own tiles (`tiles.ts`: woods, water with its
 * bank, roads and lanes as the earth they are, the square as setts), the sites as fenced land over
 * them, and the town's hall on its square. Names are on plates in the kit's pixel font, at the game's
 * own size: a site's where there is room on it, with its holder's under it, and the town's on its square.
 *
 * It draws when something changed (a pan, a step, a mark, the site pressed, a picture made), never on
 * its own; what is not made yet for a step is shown from the step below, never stretched by a fraction.
 */
import { EARTH, GREEN } from "@sequoia-leaf/kit/palette.ts";
import type { Ctx } from "@sequoia-leaf/kit/util.ts";
import type { Land, Outline, Parcel } from "@sequoia-leaf/land";

import { writePlate } from "../figure/plate.ts";
import type { Mark, SiteFacts } from "../home/sites.ts";
import { Fences, type Look } from "./fences.ts";
import { cssOf, dusk } from "./looks.ts";
import { drawSprite, pixelLine } from "./pixels.ts";
import { LandTiles } from "./tiles.ts";
import { MAP_BLOCK, type TownMap, TownPicture } from "./townmap.ts";
import { type Bounds, corner, levelOf, type MapView, perTile, pixelOf, shown } from "./zoom.ts";

/** What of a town the map draws: its sites and their outlines, its lanes and roads (drawn far out), its square (half its width and height), its far map, and the land. */
export interface TownPlan {
  readonly sites: readonly Parcel[];
  readonly outline: (p: Parcel) => Outline;
  readonly lanes: readonly { readonly points: readonly { readonly x: number; readonly y: number }[] }[];
  readonly square: { readonly x: number; readonly y: number; readonly w: number; readonly h: number };
  readonly map: TownMap | null;
  readonly land: Land;
}

/** What a frame of the map is drawn with besides the view: each site's mark, the site pressed and the sites suggested. */
export interface Marking {
  readonly marks: ReadonlyMap<number, Mark>;
  readonly facts: ReadonlyMap<number, SiteFacts>;
  readonly picked: number | null;
  readonly lit: ReadonlySet<number>;
}

/** The colour of a lane far out: the road's earth at dusk. */
const ROAD = cssOf(dusk(EARTH[1]));
/** Screen pixels (at a font pixel each) a site is across before its name's plate is put on it. */
const LABEL_ROOM = 64;
/** Tiles of room round the sites and the square that the map keeps to. */
const ROOM = 64;
/** The land past the town's far map: the country's dark grass at dusk. */
const BEYOND = cssOf(dusk(GREEN[0]));

type Box = Bounds;
/** Whether a pixel is on the canvas. */
const onCanvas = (g: Ctx, at: { readonly x: number; readonly y: number }): boolean =>
  at.x >= 0 && at.y >= 0 && at.x < g.canvas.width && at.y < g.canvas.height;
const meets = (a: Box, b: Box): boolean => !(a.x1 < b.x0 || a.x0 > b.x1 || a.y1 < b.y0 || a.y0 > b.y1);

/** The box round some sites and the square, with a little room. */
function boundsOf(sites: readonly Parcel[], square: TownPlan["square"]): Bounds {
  return {
    x0: Math.min(square.x, ...sites.map((p) => p.x)) - ROOM,
    y0: Math.min(square.y, ...sites.map((p) => p.y)) - ROOM,
    x1: Math.max(square.x, ...sites.map((p) => p.x + p.w)) + ROOM,
    y1: Math.max(square.y, ...sites.map((p) => p.y + p.h)) + ROOM,
  };
}

/** The map of one town: made once, drawn whenever its view or marks change. */
export class TownDrawing {
  readonly plan: TownPlan;
  #sites: Parcel[];
  #bounds: Bounds;
  readonly #picture: TownPicture | null;
  readonly #tiles: LandTiles;
  readonly #fences: Fences;

  constructor(plan: TownPlan) {
    this.plan = plan;
    this.#sites = [...plan.sites];
    this.#bounds = boundsOf(plan.sites, plan.square);
    this.#picture = plan.map === null ? null : new TownPicture(plan.map);
    const { square: q } = plan;
    this.#tiles = new LandTiles(plan.land, [{ x0: q.x - q.w, y0: q.y - q.h, x1: q.x + q.w + 1, y1: q.y + q.h + 1 }]);
    this.#fences = new Fences(plan.outline);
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
    const l = levelOf(v);
    return l.grain === 1 ? !this.#tiles.making(l.k, shown(v)) : true;
  }

  /** Makes the pictures a view wants for about `ms` milliseconds; says whether any was finished, to draw again. */
  prepare(v: MapView, ms: number, now: () => number): boolean {
    const l = levelOf(v);
    if (l.grain === 1) return this.#tiles.work(l.k, shown(v), ms, now);
    const pic = this.#picture;
    if (pic === null || l.k < 4) return false;
    // A step shown larger has its blocks made one at a time, dithered; each is shown as soon as it is.
    const until = now() + ms;
    const box = shown(v);
    let drew = false;
    for (const { i, j } of this.#mapBlocks(box)) {
      if (now() >= until) break;
      if (!pic.has(l.k, i, j)) {
        pic.block(l.k, i, j);
        drew = true;
      }
    }
    return drew;
  }

  /** The far map's blocks a box touches. */
  #mapBlocks(box: Box): { i: number; j: number }[] {
    const pic = this.#picture;
    if (pic === null) return [];
    const { x0, y0, tiles, side } = pic.shape;
    const span = MAP_BLOCK * tiles;
    const last = Math.ceil(side / MAP_BLOCK) - 1;
    const out: { i: number; j: number }[] = [];
    for (
      let j = Math.max(0, Math.floor((box.y0 - y0) / span));
      j <= Math.min(last, Math.floor((box.y1 - y0) / span));
      j++
    )
      for (
        let i = Math.max(0, Math.floor((box.x0 - x0) / span));
        i <= Math.min(last, Math.floor((box.x1 - x0) / span));
        i++
      )
        out.push({ i, j });
    return out;
  }

  /** Draws the map as the view shows it; `px` canvas pixels to a pixel of the kit's font. */
  draw(g: Ctx, v: MapView, m: Marking, px: number): void {
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.imageSmoothingEnabled = false;
    g.fillStyle = BEYOND;
    g.fillRect(0, 0, g.canvas.width, g.canvas.height);
    const box = shown(v);
    this.#ground(g, v, box);
    const l = levelOf(v);
    if (l.grain === 16) this.#lanes(g, v, box);
    const visible = this.#sites.filter((p) => meets(box, { x0: p.x, y0: p.y, x1: p.x + p.w, y1: p.y + p.h }));
    const [c, s] = [corner(v), perTile(v)];
    // The site pressed last, over the others.
    const order = visible.toSorted((a, b) => (a.n === m.picked ? 1 : 0) - (b.n === m.picked ? 1 : 0));
    for (const p of order) {
      const look = this.#look(m, p.n);
      if (l.grain === 1) this.#fences.near(g, p, l.k, look, c.x, c.y);
      else this.#fences.far(g, p, s, look === "free" ? "afar" : look, c.x, c.y);
    }
    this.#square(g, v, px);
    this.#plates(g, v, visible, m, px);
  }

  /** How a site is marked: pressed, suggested, or its mark. */
  #look(m: Marking, n: number): Look {
    if (n === m.picked) return "picked";
    const mark = m.marks.get(n)?.is ?? "coming";
    return mark === "free" && m.lit.has(n) ? "lit" : mark;
  }

  /** The ground: the far map at its step (a block made larger once made, else the picture at a smaller whole scale), and near in the land's own tiles over it. */
  #ground(g: Ctx, v: MapView, box: Box): void {
    const pic = this.#picture;
    const l = levelOf(v);
    const [c, s] = [corner(v), perTile(v)];
    if (pic !== null) {
      const { x0, y0, tiles, side } = pic.shape;
      const f = tiles * s;
      const [ox, oy] = [Math.round(x0 * s) - c.x, Math.round(y0 * s) - c.y];
      g.drawImage(pic.picture, 0, 0, side, side, ox, oy, side * f, side * f);
      if (l.grain === 16 && l.k >= 4)
        for (const { i, j } of this.#mapBlocks(box))
          if (pic.has(l.k, i, j)) g.drawImage(pic.block(l.k, i, j), ox + i * MAP_BLOCK * f, oy + j * MAP_BLOCK * f);
    }
    if (l.grain === 1)
      for (const b of this.#tiles.blocks(l.k, box)) g.drawImage(b.canvas, b.x0 * l.k - c.x, b.y0 * l.k - c.y);
  }

  /** The town's lanes and roads far out, as pixel lines of the earth they are, as far as its far map reaches. */
  #lanes(g: Ctx, v: MapView, seen: Box): void {
    const w = Math.max(1, Math.round(3 * perTile(v)));
    const margin = 4 / perTile(v);
    const map = this.#picture?.shape;
    const reach =
      map === undefined
        ? null
        : { x0: map.x0, y0: map.y0, x1: map.x0 + map.side * map.tiles, y1: map.y0 + map.side * map.tiles };
    const box =
      reach === null
        ? seen
        : {
            x0: Math.max(seen.x0, reach.x0),
            y0: Math.max(seen.y0, reach.y0),
            x1: Math.min(seen.x1, reach.x1),
            y1: Math.min(seen.y1, reach.y1),
          };
    g.fillStyle = ROAD;
    for (const lane of this.plan.lanes)
      lane.points.forEach((b, k) => {
        const a = lane.points[k - 1];
        if (a === undefined) return;
        const near = meets(
          { x0: box.x0 - margin, y0: box.y0 - margin, x1: box.x1 + margin, y1: box.y1 + margin },
          {
            x0: Math.min(a.x, b.x),
            y0: Math.min(a.y, b.y),
            x1: Math.max(a.x, b.x),
            y1: Math.max(a.y, b.y),
          },
        );
        if (near) pixelLine(g, pixelOf(v, a.x, a.y), pixelOf(v, b.x, b.y), w);
      });
  }

  /** The town's hall on its square near in (as large as the square holds it), its mark far out, and the town's name on a plate. */
  #square(g: Ctx, v: MapView, px: number): void {
    const { square } = this.plan;
    const at = pixelOf(v, square.x, square.y);
    const l = levelOf(v);
    if (l.grain === 1) drawSprite(g, "hall", l.k, at);
    else drawSprite(g, "capital", px, at);
    const below = l.grain === 1 ? Math.round(square.h * l.k) : 4 * px;
    // A plate keeps itself inside the canvas: put up only where its place is on it.
    if (onCanvas(g, at)) writePlate(g, "Guild Town", at.x, at.y + below + 14 * px, 1, px, true);
  }

  /** A plate with each site's name where there is room on it, and its holder's under it. */
  #plates(g: Ctx, v: MapView, visible: readonly Parcel[], m: Marking, px: number): void {
    const s = perTile(v);
    for (const p of visible) {
      const f = m.facts.get(p.n);
      if (f === undefined || Math.min(p.w, p.h) * s < LABEL_ROOM * px) continue;
      const mid = pixelOf(v, p.cut.x, p.cut.y);
      if (!onCanvas(g, mid)) continue;
      writePlate(g, f.name, mid.x, mid.y, 1, px);
      const mark = m.marks.get(p.n);
      const whose = mark?.is === "yours" ? "Your home" : mark?.is === "taken" ? mark.name : null;
      if (whose !== null) writePlate(g, whose, mid.x, mid.y + 14 * px, 1, px, true);
    }
  }

  /** The site at a tile, or the nearest whose box is within `reach` tiles of it: a finger is wider than a site far out. */
  siteAt(x: number, y: number, reach: number): number | null {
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
