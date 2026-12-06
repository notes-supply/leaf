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
import { type Land, lightsOf, type Outline, type Parcel, type Prop, REGION } from "@sequoia-leaf/land";

import { Fences, holderTint, type Look } from "./fences.ts";
import { cssOf, dusk } from "./looks.ts";
import { drawSprite, glow, pixelLine, type Sprite, spriteHeight, spriteWidth } from "./pixels.ts";
import { LandTiles, type Stands } from "./tiles.ts";
import { MAP_BLOCK, type TownMap, TownPicture } from "./townmap.ts";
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

/** A line of roads or lanes, in tiles. */
export interface Line {
  readonly points: readonly { readonly x: number; readonly y: number }[];
  /** A road between towns, or a town's lane. */
  readonly kind: "road" | "lane";
}

/** A plan's roads and lanes as lines that say which they are. */
export const linesOf = (roads: readonly Pick<Line, "points">[], lanes: readonly Pick<Line, "points">[]): Line[] => [
  ...roads.map((r) => ({ points: r.points, kind: "road" as const })),
  ...lanes.map((l) => ({ points: l.points, kind: "lane" as const })),
];

/** A town's square on the map: its middle, half its width and height, in tiles, and the town's name. */
export interface Square {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly name: string;
  readonly capital: boolean;
}

/** What the map is drawn from: the land, the sites (by the box asked for) and their outlines, the roads and lanes, the towns' squares, and the far maps Leaf keeps. */
export interface MapPlan {
  readonly land: Pick<Land, "at" | "chunk">;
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
}

/** How each site is marked, who holds it (null for nobody, or not known), and which is pressed (drawn last). */
export interface Marking {
  readonly look: (p: Parcel) => Look;
  readonly holder: (p: Parcel) => string | null;
  readonly picked: number | null;
}

/** A name to write on the map: where (the picture's pixels), what, in gold or cream, and how much it matters (0 the most). */
export interface Plate {
  readonly x: number;
  readonly y: number;
  readonly text: string;
  readonly gold: boolean;
  readonly rank: number;
}

/** The colour of a road or lane far out: the road's earth at dusk. */
const ROAD = cssOf(dusk(EARTH[1]));
/** The land past every far map: the country's dark grass at dusk, or the sea round the country's own. */
const BEYOND = cssOf(dusk(GREEN[0]));
/** The most pixels a texel a far map is drawn at with its edges dithered: past it, it is the land's own tiles that show. */
const DITHERED_MOST = 16;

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

/** Tiles along a side of the squares lines are kept by, and how many such squares cross the country. */
const LINE_CELL = 64;
const CELLS_ACROSS = REGION / LINE_CELL;

/** The squares each line's segments pass through (their boxes, a tile's room round them), each with its lines. */
function cellsOf(lines: readonly Line[]): Map<number, Line[]> {
  const cells = new Map<number, Line[]>();
  for (const l of lines) {
    const seen = new Set<number>();
    for (let k = 1; k < l.points.length; k++) {
      const [a, b] = [l.points[k - 1], l.points[k]];
      if (a === undefined || b === undefined) continue;
      for (
        let cy = Math.floor((Math.min(a.y, b.y) - 2) / LINE_CELL);
        cy <= Math.floor((Math.max(a.y, b.y) + 2) / LINE_CELL);
        cy++
      )
        for (
          let cx = Math.floor((Math.min(a.x, b.x) - 2) / LINE_CELL);
          cx <= Math.floor((Math.max(a.x, b.x) + 2) / LINE_CELL);
          cx++
        ) {
          const key = cy * CELLS_ACROSS + cx;
          if (seen.has(key)) continue;
          seen.add(key);
          const list = cells.get(key);
          if (list === undefined) cells.set(key, [l]);
          else list.push(l);
        }
    }
  }
  return cells;
}

const meets = (a: Bounds, b: Bounds): boolean => !(a.x1 < b.x0 || a.x0 > b.x1 || a.y1 < b.y0 || a.y0 > b.y1);

/** The map: made once for its plan, drawn at whatever scale it is asked for. */
export class MapDrawing {
  readonly plan: MapPlan;
  /** The screen pixels a line far out is at least: the words' pixel, set by whoever draws, so a line shows on a large screen. */
  lineWidth = 1;
  readonly #town: TownPicture | null;
  readonly #region: TownPicture | null;
  readonly #tiles: LandTiles;
  readonly #fences: Fences;
  readonly #beyond: string;

  constructor(plan: MapPlan) {
    this.plan = plan;
    this.#town = plan.townMap === null ? null : new TownPicture(plan.townMap);
    this.#region = plan.regionMap === null ? null : new TownPicture(plan.regionMap);
    const squares = plan.squares().map((q) => ({ x0: q.x - q.w, y0: q.y - q.h, x1: q.x + q.w + 1, y1: q.y + q.h + 1 }));
    this.#tiles = new LandTiles(plan.land, squares, plan.stands, (box) => this.#linesNear(box));
    this.#fences = new Fences(plan.outline);
    this.#beyond = this.#region === null ? BEYOND : cssOf(this.#region.beyond);
  }

  /** The plan's lines by the squares of `LINE_CELL` tiles they pass through, made again when the plan has more of them. */
  #lineCells: { count: number; cells: Map<number, Line[]> } = { count: -1, cells: new Map() };

  /** The lines that pass through the squares a box of tiles touches. */
  #linesNear(box: Bounds): Line[] {
    const all = this.plan.lines();
    if (all.length !== this.#lineCells.count) this.#lineCells = { count: all.length, cells: cellsOf(all) };
    const near = new Set<Line>();
    for (let cy = Math.floor(box.y0 / LINE_CELL); cy <= Math.floor(box.y1 / LINE_CELL); cy++)
      for (let cx = Math.floor(box.x0 / LINE_CELL); cx <= Math.floor(box.x1 / LINE_CELL); cx++)
        for (const l of this.#lineCells.cells.get(cy * CELLS_ACROSS + cx) ?? []) near.add(l);
    return [...near];
  }

  /** Whether the land's own tiles are drawn at a scale: 2 screen pixels a tile and nearer. */
  static near(s: number): boolean {
    return s >= 2;
  }

  /** Whether sites are drawn at a scale, and so whether a press there finds one: the one rule for both. */
  showsSites(s: number): boolean {
    return s >= (this.plan.sitesFrom ?? SITES_FROM);
  }

  /** The land changed in a box of tiles (a town's lanes came): what was made of it is made again. */
  changed(box: Bounds): void {
    this.#tiles.changed(box);
  }

  /** Whether a scale's pictures are all made. */
  made(sc: Scale): boolean {
    return MapDrawing.near(sc.s) ? !this.#tiles.making(sc.s, tilesOf(sc)) : this.#blocksWanted(sc).every((b) => b.made);
  }

  /** Makes the pictures a scale wants for about `ms` milliseconds; says whether any was finished, to draw again. */
  prepare(sc: Scale, ms: number, now: () => number): boolean {
    if (MapDrawing.near(sc.s)) return this.#tiles.work(sc.s, tilesOf(sc), ms, now);
    const until = now() + ms;
    let drew = false;
    const wanted = this.#blocksWanted(sc);
    for (const b of wanted) {
      if (now() >= until) break;
      if (b.made) continue;
      b.pic.block(b.k, b.i, b.j);
      drew = true;
    }
    // What the view needs is kept, whatever the far maps' budget.
    for (const pic of [this.#region, this.#town])
      pic?.trim(new Set(wanted.filter((b) => b.pic === pic).map((b) => `${b.k}:${b.i},${b.j}`)));
    return drew;
  }

  /** The far maps' larger blocks a scale shows: each far map's, at a whole number of pixels a texel of four or more. */
  #blocksWanted(sc: Scale): { pic: TownPicture; k: number; i: number; j: number; made: boolean }[] {
    const box = tilesOf(sc);
    const out: { pic: TownPicture; k: number; i: number; j: number; made: boolean }[] = [];
    for (const pic of [this.#region, this.#town]) {
      if (pic === null) continue;
      const k = pic.shape.tiles * sc.s;
      if (k < 4 || k > DITHERED_MOST || !Number.isInteger(k)) continue;
      for (const { i, j } of blocksOf(pic, box)) out.push({ pic, k, i, j, made: pic.has(k, i, j) });
    }
    return out;
  }

  /** Draws the map at a scale on a canvas the picture's size. */
  draw(g: Ctx, sc: Scale, m: Marking): void {
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.imageSmoothingEnabled = false;
    g.fillStyle = this.#beyond;
    g.fillRect(0, 0, sc.w, sc.h);
    const box = tilesOf(sc);
    this.#ground(g, sc, box);
    if (!MapDrawing.near(sc.s)) this.#lines(g, sc, box);
    if (this.showsSites(sc.s)) this.#sites(g, sc, box, m);
    this.#standing(g, sc);
  }

  /** The far maps (the country's, then the capital's over it) and, near in, the land's own tiles over them. */
  #ground(g: Ctx, sc: Scale, box: Bounds): void {
    for (const pic of [this.#region, this.#town]) {
      if (pic === null) continue;
      const { x0, y0, tiles, side } = pic.shape;
      const f = tiles * sc.s;
      if (f < 1 || !Number.isInteger(f)) continue;
      const [ox, oy] = [Math.round(x0 * sc.s) - sc.c.x, Math.round(y0 * sc.s) - sc.c.y];
      const i0 = Math.max(0, Math.floor((box.x0 - x0) / tiles));
      const j0 = Math.max(0, Math.floor((box.y0 - y0) / tiles));
      const i1 = Math.min(side, Math.ceil((box.x1 - x0) / tiles) + 1);
      const j1 = Math.min(side, Math.ceil((box.y1 - y0) / tiles) + 1);
      if (i1 > i0 && j1 > j0)
        g.drawImage(pic.picture, i0, j0, i1 - i0, j1 - j0, ox + i0 * f, oy + j0 * f, (i1 - i0) * f, (j1 - j0) * f);
      if (f >= 4 && f <= DITHERED_MOST)
        for (const { i, j } of blocksOf(pic, box))
          if (pic.has(f, i, j)) g.drawImage(pic.block(f, i, j), ox + i * MAP_BLOCK * f, oy + j * MAP_BLOCK * f);
    }
    if (MapDrawing.near(sc.s))
      for (const b of this.#tiles.blocks(sc.s, box)) g.drawImage(b.canvas, b.x0 * sc.s - sc.c.x, b.y0 * sc.s - sc.c.y);
  }

  /** Roads and lanes far out, as pixel lines of the earth they are, at least as wide as the words' pixels. */
  #lines(g: Ctx, sc: Scale, box: Bounds): void {
    const w = Math.max(this.lineWidth, Math.round(3 * sc.s));
    const margin = 4 / sc.s;
    const near = { x0: box.x0 - margin, y0: box.y0 - margin, x1: box.x1 + margin, y1: box.y1 + margin };
    g.fillStyle = ROAD;
    for (const line of this.plan.lines())
      line.points.forEach((b, k) => {
        const a = line.points[k - 1];
        if (a === undefined) return;
        const seg = { x0: Math.min(a.x, b.x), y0: Math.min(a.y, b.y), x1: Math.max(a.x, b.x), y1: Math.max(a.y, b.y) };
        if (meets(near, seg)) pixelLine(g, pixelAt(sc, a.x, a.y), pixelAt(sc, b.x, b.y), w);
      });
  }

  /** The sites in view, the one pressed last: fenced land near in, pictures of their own tiles far out. */
  #sites(g: Ctx, sc: Scale, box: Bounds, m: Marking): void {
    const sites = this.plan.sitesIn(box).toSorted((a, b) => (a.n === m.picked ? 1 : 0) - (b.n === m.picked ? 1 : 0));
    for (const p of sites) {
      const who = m.holder(p);
      const holder = who === null ? -1 : holderTint(who);
      if (MapDrawing.near(sc.s)) this.#fences.near(g, p, sc.s, m.look(p), sc.c.x, sc.c.y, holder);
      else this.#far(g, p, sc, m.look(p), holder);
    }
  }

  /** A site far out: a free one's land a little lighter and its fence thin, so the sites do not read as roads; the rest fenced as wide as the words' pixels. */
  #far(g: Ctx, p: Parcel, sc: Scale, look: Look, holder: number): void {
    const free = look === "free";
    const rim = free ? Math.max(1, Math.floor(this.lineWidth / 2)) : this.lineWidth;
    this.#fences.far(g, p, sc.s, free ? "afar" : look, sc.c.x, sc.c.y, rim, holder);
  }

  /** Near in, what stands round each town where the town has it, as small pictures, its foot where its foot is; far out, each town's mark. */
  #standing(g: Ctx, sc: Scale): void {
    const on = (at: { x: number; y: number }): boolean =>
      at.x > -200 && at.y > -200 && at.x < sc.w + 200 && at.y < sc.h + 200;
    if (!MapDrawing.near(sc.s)) {
      for (const q of this.plan.squares()) {
        const at = pixelAt(sc, q.x, q.y);
        if (on(at)) drawSprite(g, q.capital ? "capital" : "town", this.lineWidth, at);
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
        if (at.x > -r && at.y > -r && at.x < sc.w + r && at.y < sc.h + r) glow(g, at, r);
      }
  }

  /**
   * The names a scale shows, where they go and how much each matters: each town's (0); a site's, with
   * `room` pixels on it for its plate, and its holder's (1 where somebody holds it or it is pressed, 2
   * where it is free).
   */
  plates(
    sc: Scale,
    room: number,
    name: (p: Parcel) => string | undefined,
    whose: (p: Parcel) => string | null,
    picked: number | null,
  ): Plate[] {
    const out: Plate[] = [];
    for (const q of this.plan.squares()) {
      const at = pixelAt(sc, q.x, q.y);
      const below = MapDrawing.near(sc.s) ? Math.round(q.h * sc.s) + 6 * sc.s : 4 * this.lineWidth;
      out.push({ x: at.x, y: at.y + below + room / 2, text: q.name, gold: true, rank: 0 });
    }
    if (!this.showsSites(sc.s)) return out;
    for (const p of this.plan.sitesIn(tilesOf(sc))) {
      const text = name(p);
      if (text === undefined || Math.min(p.w, p.h) * sc.s < room) continue;
      const mid = pixelAt(sc, p.cut.x, p.cut.y);
      const holder = whose(p);
      const rank = holder !== null || p.n === picked ? 1 : 2;
      out.push({ x: mid.x, y: mid.y, text, gold: false, rank });
      if (holder !== null) out.push({ x: mid.x, y: mid.y + room / 4, text: holder, gold: true, rank });
    }
    return out;
  }
}

/** A far map's blocks a box of tiles touches. */
function blocksOf(pic: TownPicture, box: Bounds): { i: number; j: number }[] {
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
