/**
 * The country on a map, in the Works' hand: the chooser's map of a town, and the far rungs of the
 * page's own zoom (`far.ts`), one drawing. Pixel art at whole scales: a scale is screen pixels a tile,
 * whole (2 to 8) or a whole fraction (a half down to a 64th), and the picture's corner is a whole
 * pixel of the country's grid at that scale (`Scale`).
 *
 * Far out, the country's own far map (`map-region`, 64 tiles a texel) and the capital's (`map-town`,
 * 16), each at a whole number of pixels a texel, larger ones dithered at their edges (`townmap.ts`),
 * with roads and lanes as pixel lines over them and each site a picture of its own tiles, fenced
 * (`fences.ts`). Near in, the land's own tiles (`tiles.ts`) with the sites as fenced land over them and
 * each town's hall on its square. Names are not drawn here: `plates` says which names go where and how
 * much each matters, for whoever writes them at their own scale and thins them out when crowded.
 *
 * What is not made yet for a scale is shown from a coarser picture under it, at a whole scale: never
 * a blank, never stretched by a fraction.
 */
import { EARTH, GREEN } from "@sequoia-leaf/kit/palette.ts";
import type { Ctx } from "@sequoia-leaf/kit/util.ts";
import {
  type Land,
  lightsOf,
  type Outline,
  type Parcel,
  type PlanBase,
  type Prop,
  REGION,
  type TownKind,
} from "@sequoia-leaf/land";

import type { MapLand, Stands } from "./blockpaint.ts";
import { type FarSite, Fences, holderTint, type Look } from "./fences.ts";
import { type Line, LineIndex } from "./lines.ts";
import { cssOf, dusk } from "./looks.ts";
import { drawSprite, glow, lit, pixelLine, type Sprite, spriteHeight, spriteWidth } from "./pixels.ts";
import type { FarSites } from "./sites.ts";
import { LandTiles, type Makers, Needed } from "./tiles.ts";
import { type TownMap, TownPicture } from "./townmap.ts";
import type { Bounds } from "./zoom.ts";

/** A picture of the country at a scale: screen pixels a tile, the country's grid's pixel at its corner (whole), and its size in pixels. */
export interface Scale {
  readonly s: number;
  readonly c: { readonly x: number; readonly y: number };
  readonly w: number;
  readonly h: number;
}

/** The pixel of a picture at a scale that a tile is on. */
export const pixelAt = (sc: Scale, x: number, y: number): { x: number; y: number } => ({
  x: Math.floor(x * sc.s) - sc.c.x,
  y: Math.floor(y * sc.s) - sc.c.y,
});

/** The box of tiles a picture at a scale shows. */
export const tilesOf = (sc: Scale): Bounds => ({
  x0: sc.c.x / sc.s,
  y0: sc.c.y / sc.s,
  x1: (sc.c.x + sc.w) / sc.s,
  y1: (sc.c.y + sc.h) / sc.s,
});

/** A town's square on the map: its town (none on the chooser's own), its middle, half its width and height, in tiles, the town's name, and its kind (its mark far out, `markOf`; open country where not said). */
export interface Square {
  readonly id?: number;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly name: string;
  readonly capital: boolean;
  readonly kind?: TownKind;
}

/** Each kind of town's mark far out: the capital's hall, and a town's houses with what its ground is known by. */
const MARKS: Readonly<Record<TownKind, Sprite>> = {
  metropolis: "capital",
  crossing: "townCrossing",
  harbour: "townHarbour",
  "wood-edge": "townWood",
  hills: "townHills",
  open: "townOpen",
};

/** A town's mark far out, by its kind. */
export const markOf = (q: Square): Sprite => (q.capital ? "capital" : MARKS[q.kind ?? "open"]);

/** What the map is drawn from: the land, the sites (by the box asked for) and their outlines, the roads and lanes, the towns' squares, and the far maps Leaf keeps. */
export interface MapPlan {
  readonly land: MapLand;
  readonly outline: (p: Parcel) => Outline;
  /** The furthest out, in screen pixels a tile, the sites are drawn and pressed (`SITES_FROM` unless said). */
  readonly sitesFrom?: number;
  readonly sitesIn: (box: Bounds) => readonly Parcel[];
  readonly lines: () => readonly Line[];
  readonly squares: () => readonly Square[];
  /** What stands on the land's tiles as the near view has it (`stands.ts`); nothing where not told. */
  readonly stands?: Stands;
  /** What stands round the towns (`Prop`, in tiles of the country). */
  readonly props: () => readonly Prop[];
  readonly townMap: TownMap | null;
  readonly regionMap: TownMap | null;
  /** The whole land and its plan's base, to sketch the country between a town's land and its far map; none where not given. */
  readonly country?: { readonly land: Land; readonly base: PlanBase; readonly sites?: FarSites } | null;
  /** What makes the land's pictures off the page (`pool.ts`), when there is something. */
  readonly makers?: () => Makers | null;
  /**
   * Whether each site far out is a picture of its own, kept: for whoever draws its whole picture again in
   * each frame of a pan (the chooser). Else the sites far out are drawn straight on each picture, as the
   * far map keeps its tiles (`ahead.ts`), nothing of them kept (`Fences.farOn`).
   */
  readonly sitePictures?: boolean;
}

/** How each site is marked, who holds it (null for nobody, or not known), and which is pressed (drawn last). */
export interface Marking {
  readonly look: (p: Parcel) => Look;
  readonly holder: (p: Parcel) => string | null;
  readonly picked: number | null;
}

/** What a name on the map names: a town, or a site. */
export type Named = { readonly town: number } | { readonly site: number };

/**
 * A name to write on the map: where (the picture's pixels), what, in gold or cream, how much it matters
 * (0 the most; under 0 before all), what it names, and the mark of the place it names (the picture's
 * pixels), which it stands touching (`plates.ts`); with none, at its own place (a site's, on the site).
 */
export interface Plate {
  readonly x: number;
  readonly y: number;
  readonly text: string;
  readonly gold: boolean;
  readonly rank: number;
  readonly of?: Named;
  readonly mark?: Bounds;
}

/** The line under a held site's holder on the map while the page is bringing its yard (`stills/awaited.ts`), as its gate's sign says. */
export const YARD_COMING = "Yard coming";

/** The colour of a road or lane far out: the road's earth at dusk. */
const ROAD = cssOf(dusk(EARTH[1]));
/** The land not drawn yet: the country's dark grass at dusk; past the country, the sea round it (its far map's corner). */
export const BEYOND = cssOf(dusk(GREEN[0]));

/** The furthest out the country's map draws sites, in screen pixels a tile: a town's rungs; further out the country is its towns and roads. */
export const SITES_FROM = 1 / 4;

/** A house's picture by its roof: clay, slate, thatch. */
const HOUSES = ["house0", "house1", "house2"] as const;
/** Each thing that stands round a town as the map draws it: its small picture, and how many tiles wide it is. */
const STANDS: Partial<Record<Prop["is"], { readonly sprite: Sprite; readonly wide: number }>> = {
  hall: { sprite: "hall", wide: 7 },
  house: { sprite: "house0", wide: 4 },
  shed: { sprite: "shed", wide: 3 },
  lamp: { sprite: "lamp", wide: 0.6 },
  well: { sprite: "well", wide: 1.5 },
  sign: { sprite: "sign", wide: 1.2 },
  crates: { sprite: "crates", wide: 1.2 },
};

const meets = (a: Bounds, b: Bounds): boolean => !(a.x1 < b.x0 || a.x0 > b.x1 || a.y1 < b.y0 || a.y0 > b.y1);

/** A site holder's tint, as its fence is drawn: none (-1) for nobody's. */
const holderOf = (m: Marking, p: Parcel): number => {
  const who = m.holder(p);
  return who === null ? -1 : holderTint(who);
};

/** The map: made once for its plan, drawn at whatever scale it is asked for. */
export class MapDrawing {
  readonly plan: MapPlan;
  /** The screen pixels a line far out is at least: the words' pixel, set by whoever draws, so a line shows on a large screen. */
  lineWidth = 1;
  readonly #town: TownPicture | null;
  readonly #region: TownPicture | null;
  readonly #tiles: LandTiles;
  readonly #fences: Fences;
  /** The roads and lanes by the squares they pass through: a picture draws those near it. */
  readonly #ways: LineIndex;
  readonly #beyond: string;

  constructor(plan: MapPlan) {
    this.plan = plan;
    this.#town = plan.townMap === null ? null : new TownPicture(plan.townMap);
    this.#region = plan.regionMap === null ? null : new TownPicture(plan.regionMap);
    const squares = plan.squares().map((q) => ({ x0: q.x - q.w, y0: q.y - q.h, x1: q.x + q.w + 1, y1: q.y + q.h + 1 }));
    const ways = new LineIndex(plan.lines);
    this.#ways = ways;
    this.#tiles = new LandTiles(
      plan.land,
      squares,
      plan.stands,
      (box) => ways.near(box),
      plan.country ?? null,
      plan.makers,
    );
    this.#fences = new Fences(plan.outline);
    this.#beyond = this.#region === null ? BEYOND : cssOf(this.#region.beyond);
  }

  /** Whether the land's own tiles are drawn at a scale: 2 screen pixels a tile and nearer. */
  static near(s: number): boolean {
    return s >= 2;
  }

  /** Whether sites are drawn at a scale, and so whether a press there finds one: the one rule for both. */
  showsSites(s: number): boolean {
    return s >= (this.plan.sitesFrom ?? SITES_FROM);
  }

  /** The far maps' pictures made a strip at a time until `until` (`townmap.ts`); says whether both are whole. */
  picturesAhead(until: number, clock: () => number = () => performance.now()): boolean {
    return [this.#region, this.#town].every((pic) => pic === null || pic.step(until, clock));
  }

  /** The country's far map at the town's grain came (`map-country`): the furthest rungs are drawn from it. */
  countryCame(map: TownMap): void {
    this.#tiles.far = map;
  }

  /** The land changed in a box of tiles (a town's lanes came): what was made of it is made again. Gives all a picture drawn of it shows anew: the box and the land's blocks made again (`LandTiles.changed`). */
  changed(box: Bounds): Bounds {
    return this.#tiles.changed(box);
  }

  /** Whether a scale's pictures are all made: the land's where it has its own, else the far maps', which are whole once they came. */
  made(sc: Scale): boolean {
    return !this.#tiles.making(sc.s, tilesOf(sc));
  }

  /** How many of the land's pictures a scale draws with are made where it shows (`layersOf`): more since, and it is drawn again. */
  got(sc: Scale): number {
    const box = tilesOf(sc);
    return layersOf(sc.s).reduce((n, [s]) => n + this.#tiles.got(s, box), 0);
  }

  /** Whether the view's land is made at a scale's own pixels or at the next rung out's, shown at twice: for a review page. */
  covered(sc: Scale): boolean {
    const view = tilesOf(sc);
    const [out] = layersOf(sc.s)[0] ?? [sc.s];
    return !this.#tiles.making(sc.s, view) || (out !== sc.s && this.#tiles.has(out) && !this.#tiles.making(out, view));
  }

  /**
   * Makes the pictures a scale wants (those `first` shows first: the view, where a sheet is a margin
   * larger) for about `ms` milliseconds on the page; says whether any was finished, to draw again.
   * From a pixel a tile out, until the view's own are made, the next rung out's for the view first, at
   * a quarter of the work or less: shown at twice their size (`layersOf`) while the rung's own come in
   * from the middle outward, so a rung slow to fill is never a blank where the player looks; not over
   * land Leaf keeps a pixel a tile (`kept.ts`), whose own blocks come as fast.
   */
  prepare(sc: Scale, ms: number, now: () => number, first: Scale = sc): boolean {
    const view = tilesOf(first);
    const [out, times] = layersOf(sc.s)[0] ?? [sc.s, 1];
    const own = { s: sc.s, box: tilesOf(sc) };
    // Not where Leaf keeps the land a pixel a tile: the rung's own come as soon as the next rung out's would.
    const sooner = sc.s <= 1 && times > 1 && !(sc.s === 1 && this.#tiles.keeps(view)) && this.#tiles.making(sc.s, view);
    // Every layer a frame draws the view with is kept while it is wanted, made or not: the next rung out's under the scale's own until they come.
    const keeps = layersOf(sc.s).map(([s]) => ({ s, box: view }));
    return this.#tiles.work(new Needed(view, sooner ? [{ s: out, box: view }, own] : [own], keeps), ms, now);
  }

  /** Draws the map at a scale on a canvas the picture's size. */
  draw(g: Ctx, sc: Scale, m: Marking): void {
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.imageSmoothingEnabled = false;
    g.fillStyle = this.#beyond;
    g.fillRect(0, 0, sc.w, sc.h);
    // Within the country, land not drawn yet is plain ground: never the sea round it.
    g.fillStyle = BEYOND;
    g.fillRect(-sc.c.x, -sc.c.y, REGION * sc.s, REGION * sc.s);
    const box = tilesOf(sc);
    this.#ground(g, sc, box);
    if (!MapDrawing.near(sc.s)) this.#lines(g, sc, box);
    if (this.showsSites(sc.s)) this.#sites(g, sc, box, m);
    this.#standing(g, sc);
  }

  /**
   * The ground, never a texel larger than the scale's own pixel but for a moment: the far maps where a
   * texel is a pixel or less; then the land's pictures, under to over (`layersOf`): the next rung out's
   * at twice (or the whole times) its size until the scale's own come, the next rung in's at half
   * (where the view came out from), and the scale's own.
   */
  #ground(g: Ctx, sc: Scale, box: Bounds): void {
    for (const pic of [this.#region, this.#town]) if (pic !== null) drawFar(g, pic, sc, box);
    for (const [s, times] of layersOf(sc.s))
      for (const b of this.#tiles.blocks(s, box))
        g.drawImage(b.canvas, b.x0 * sc.s - sc.c.x, b.y0 * sc.s - sc.c.y, b.px * times, b.px * times);
  }

  /** Roads and lanes far out, as pixel lines of the earth they are, at least as wide as the words' pixels: those near the picture, never every one in the country. */
  #lines(g: Ctx, sc: Scale, box: Bounds): void {
    const w = Math.max(this.lineWidth, Math.round(3 * sc.s));
    const margin = 4 / sc.s;
    const near = { x0: box.x0 - margin, y0: box.y0 - margin, x1: box.x1 + margin, y1: box.y1 + margin };
    g.fillStyle = ROAD;
    for (const line of this.#ways.near(near))
      line.points.forEach((b, k) => {
        const a = line.points[k - 1];
        if (a === undefined) return;
        const seg = { x0: Math.min(a.x, b.x), y0: Math.min(a.y, b.y), x1: Math.max(a.x, b.x), y1: Math.max(a.y, b.y) };
        if (meets(near, seg)) pixelLine(g, pixelAt(sc, a.x, a.y), pixelAt(sc, b.x, b.y), w);
      });
  }

  /** The sites in view, the one pressed last: fenced land near in; far out, all of them in one picture of the tile's (`Fences.farOn`), or each a picture of its own (`sitePictures`). */
  #sites(g: Ctx, sc: Scale, box: Bounds, m: Marking): void {
    const sites = this.plan.sitesIn(box).toSorted((a, b) => (a.n === m.picked ? 1 : 0) - (b.n === m.picked ? 1 : 0));
    const near = MapDrawing.near(sc.s);
    if (!near && this.plan.sitePictures !== true) {
      this.#fences.farOn(
        g,
        sites.map((p) => this.#farSite(p, m)),
        sc,
      );
      return;
    }
    for (const p of sites) {
      if (near) this.#fences.near(g, p, m.look(p), sc, holderOf(m, p));
      else {
        const f = this.#farSite(p, m);
        this.#fences.far(g, p, sc.s, f.look, sc.c.x, sc.c.y, f.rim, f.holder);
      }
    }
  }

  /** How a site is drawn far out: a free one's land a little lighter and its fence thin, so the sites do not read as roads; the rest fenced as wide as the words' pixels. */
  #farSite(p: Parcel, m: Marking): FarSite {
    const look = m.look(p);
    const free = look === "free";
    const rim = free ? Math.max(1, Math.floor(this.lineWidth / 2)) : this.lineWidth;
    return { p, look: free ? "afar" : look, rim, holder: holderOf(m, p) };
  }

  /** Near in, what stands round each town where the town has it, as small pictures, its foot where its foot is; far out, each town's mark. */
  #standing(g: Ctx, sc: Scale): void {
    const on = (at: { x: number; y: number }): boolean =>
      at.x > -200 && at.y > -200 && at.x < sc.w + 200 && at.y < sc.h + 200;
    if (!MapDrawing.near(sc.s)) {
      for (const q of this.plan.squares()) {
        const at = pixelAt(sc, q.x, q.y);
        if (on(at)) drawSprite(g, markOf(q), this.lineWidth, at);
      }
      return;
    }
    this.#lamplight(g, sc);
    for (const p of this.plan.props()) {
      const look = STANDS[p.is];
      const at = pixelAt(sc, p.x, p.y);
      if (look === undefined || !on(at)) continue;
      const name: Sprite = p.is === "house" ? (HOUSES[(p.look ?? 0) % HOUSES.length] ?? "house0") : look.sprite;
      const px = Math.max(1, Math.round((look.wide * sc.s) / spriteWidth(name)));
      drawSprite(g, name, px, { x: at.x, y: at.y - spriteHeight(name, px) / 2 });
    }
  }

  /** Lamplight, under what stands: each light a thing round a town gives, as far as it reaches. */
  #lamplight(g: Ctx, sc: Scale): void {
    for (const p of this.plan.props())
      for (const l of lightsOf(p)) {
        const at = pixelAt(sc, p.x + l.x / 16, p.y + l.y / 16);
        const r = (l.reach / 16) * sc.s;
        if (lit(at, r, sc.w, sc.h)) glow(g, at, r);
      }
  }

  /**
   * The names a scale shows, where they go and how much each matters: each town's (`townRank`: the
   * capital 0, the rest under 1 unless said); a site's, with
   * `room` pixels on it for its plate, and its holder's (1 where somebody holds it or it is pressed, 3
   * where it is free); and under a holder's, where its yard is coming (`coming`), `YARD_COMING` (2: of
   * a held site's, the first to give way where plates crowd, never its name or its holder's).
   */
  plates(
    sc: Scale,
    room: number,
    name: (p: Parcel) => string | undefined,
    whose: (p: Parcel) => string | null,
    picked: number | null,
    coming: (p: Parcel) => boolean = () => false,
    townRank: (q: Square) => number = (q) => (q.capital ? 0 : 0.75),
  ): Plate[] {
    const out: Plate[] = [];
    for (const q of this.plan.squares()) out.push(this.#townPlate(sc, q, townRank(q)));
    if (!this.showsSites(sc.s)) return out;
    for (const p of this.plan.sitesIn(tilesOf(sc))) {
      const text = name(p);
      if (text === undefined || Math.min(p.w, p.h) * sc.s < room) continue;
      const mid = pixelAt(sc, p.cut.x, p.cut.y);
      const holder = whose(p);
      const rank = holder !== null || p.n === picked ? 1 : 3;
      out.push({ x: mid.x, y: mid.y, text, gold: false, rank, of: { site: p.n } });
      if (holder === null) continue;
      out.push({ x: mid.x, y: mid.y + room / 4, text: holder, gold: true, rank, of: { site: p.n } });
      if (coming(p))
        out.push({ x: mid.x, y: mid.y + room / 2, text: YARD_COMING, gold: false, rank: 2, of: { site: p.n } });
    }
    return out;
  }

  /** A town's name, touching its mark (`markBox`): under it, over it or beside it (`placePlates`). */
  #townPlate(sc: Scale, q: Square, rank: number): Plate {
    const mark = this.markBox(sc, q);
    return {
      x: (mark.x0 + mark.x1) / 2,
      y: (mark.y0 + mark.y1) / 2,
      text: q.name,
      gold: true,
      rank,
      mark,
      ...(q.id === undefined ? {} : { of: { town: q.id } }),
    };
  }

  /** Where a town's mark is on a picture: far out, its picture by its kind (`markOf`) as large as the words' pixels; near in, its square. */
  markBox(sc: Scale, q: Square): Bounds {
    if (MapDrawing.near(sc.s)) {
      const [a, b] = [pixelAt(sc, q.x - q.w, q.y - q.h), pixelAt(sc, q.x + q.w + 1, q.y + q.h + 1)];
      return { x0: a.x, y0: a.y, x1: b.x, y1: b.y };
    }
    const at = pixelAt(sc, q.x, q.y);
    const name = markOf(q);
    const [w, h] = [spriteWidth(name) * this.lineWidth, spriteHeight(name, this.lineWidth)];
    // As `drawSprite` lays it: its middle on the town's.
    const [x0, y0] = [Math.round(at.x - w / 2), Math.round(at.y - h / 2)];
    return { x0, y0, x1: x0 + w, y1: y0 + h };
  }
}

/**
 * A far map at a scale, where a texel is a pixel or less (whole fractions, each pixel a texel's), or twice
 * a pixel: the next rung out's picture, for a moment, at the rung its own grain is one under. Never
 * larger.
 */
function drawFar(g: Ctx, pic: TownPicture, sc: Scale, box: Bounds): void {
  const { x0, y0, tiles, side } = pic.shape;
  const f = tiles * sc.s;
  if (f > 2 || !(Number.isInteger(f) || Number.isInteger(1 / f))) return;
  // Whole groups of texels, so every pixel lands whole.
  const step = Math.max(1, Math.round(1 / f));
  const [ox, oy] = [Math.round(x0 * sc.s) - sc.c.x, Math.round(y0 * sc.s) - sc.c.y];
  const first = (v: number): number => Math.max(0, Math.floor(v / tiles / step) * step);
  const [i0, j0] = [first(box.x0 - x0), first(box.y0 - y0)];
  const i1 = Math.min(side, Math.ceil((box.x1 - x0) / tiles) + step);
  const j1 = Math.min(side, Math.ceil((box.y1 - y0) / tiles) + step);
  if (i1 > i0 && j1 > j0)
    g.drawImage(pic.picture, i0, j0, i1 - i0, j1 - j0, ox + i0 * f, oy + j0 * f, (i1 - i0) * f, (j1 - j0) * f);
}

/**
 * The land's pictures a scale is drawn with, under to over, each with how many times its own size it is
 * drawn: the next rung out's (the 2 px rung's for the driving rung where the ratio is whole, else the
 * 1 px rung's), the next rung in's at half, and the scale's own.
 */
export function layersOf(s: number): (readonly [number, number])[] {
  const out = (s > 2 ? [2, 1] : [s / 2]).find((c) => Number.isInteger(s / c));
  const layers: (readonly [number, number])[] = out === undefined ? [] : [[out, s / out]];
  if (s <= 1) layers.push([2 * s, 1 / 2]);
  layers.push([s, 1]);
  return layers;
}
