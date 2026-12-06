/**
 * The country round a yard on its site at the far rungs of the page's own zoom (`zoom.ts`'s
 * `countryFar`, `far.ts`): the same drawing as the chooser's map (`draw.ts`), of the whole country,
 * so zooming out goes on from the yard's plan to the land round it, the town and the country without
 * an edge. Made from what the yard on its site opened (`countryside.ts`: the region, its towns, roads
 * and the parts Leaf keeps, taken in as land is wanted), the two far maps from Leaf (fetched the first
 * time the view goes far out), the towns' names (`townNames`), the capital's sites' names (`siteNames`),
 * and who holds which site in the open towns (their claims, asked while the view is far out).
 *
 * On the card as one sheet a margin larger than the view, the next made ahead of where the view is
 * going (`ahead.ts`), so a trap driven at a road's pace crosses it without a hitch.
 */
import { COUNTRY_SEED, OPEN_TOWNS, siteNames, townNames } from "@sequoia-leaf/country";
import { type Land as YardLand, NONE, type Yard } from "@sequoia-leaf/factory";
import type { Painter } from "@sequoia-leaf/kit/painter.ts";
import { type Ctx, makeCanvas } from "@sequoia-leaf/kit/util.ts";
import { mapShape, type Parcel, readMap } from "@sequoia-leaf/land";

import { type CountryRegion, fetchPart, type PartsNet } from "../country.ts";
import type { Homes } from "../home/routes.ts";
import { heldBy } from "../home/sites.ts";
import type { Site } from "../site.ts";
import { Ahead, type Painting } from "./ahead.ts";
import { MapDrawing, pixelAt, type Plate, type Scale, SITES_FROM, tilesOf } from "./draw.ts";
import type { Look } from "./fences.ts";
import { drawSprite } from "./pixels.ts";
import { LABEL_ROOM, wordPixels } from "./plates.ts";
import type { Bounds } from "./zoom.ts";

/** Milliseconds a frame spends making the land's pictures, and taking in parts of the plan. */
const WORK_MS = 8;
const PARTS_MS = 1;
/** Milliseconds between two askings of who holds which site, while the view is far out. */
const CLAIMS_EVERY = 30_000;

const meets = (a: Bounds, b: Bounds): boolean => !(a.x1 < b.x0 || a.x0 > b.x1 || a.y1 < b.y0 || a.y0 > b.y1);

export class CountryFar {
  /** Whether the land the view's sheet needs was all made at the last frame: for a review page. */
  made = false;
  /** Screen pixels to a pixel of the game's letters, as the map was last written: the marks over it are drawn by it too. */
  px = 1;
  readonly #country: CountryRegion;
  readonly #site: Site;
  readonly #net: PartsNet;
  readonly #homes: Homes;
  readonly #towns: ReadonlyMap<number, string>;
  #drawing: MapDrawing | null = null;
  #asked = false;
  #names: CapitalNames | null = null;
  /** Who holds which site in the open towns (`heldBy`): a claim with no name known is still held. */
  #held: ReadonlyMap<number, string | null> = new Map();
  #askedAt = -Infinity;
  /** The sheets on the card, the next made ahead of the view (`ahead.ts`), and the version of what is to be drawn. */
  readonly #ahead = new Ahead();
  #version = 0;
  /** The yard's plans cut to its plots, by their pixels a tile, and the mask they are cut with. */
  readonly #cuts = new Map<number, { c: HTMLCanvasElement; g: Ctx; painted: number; land: YardLand; owns: string }>();
  #mask: { land: YardLand; owns: string; c: HTMLCanvasElement } | null = null;

  constructor(country: CountryRegion, site: Site, net: PartsNet, homes: Homes) {
    this.#country = country;
    this.#site = site;
    this.#net = net;
    this.#homes = homes;
    this.#towns = townNames(country.region.layout.towns);
    country.came((box) => {
      // A town's part came: the land it laid lanes on is made again, and the sheet drawn again.
      this.#drawing?.changed(box);
      this.#version++;
    });
  }

  /** The drawing, once the far maps came (asked for the first time the view goes far out). */
  #ready(): MapDrawing | null {
    if (!this.#asked) void this.#load();
    this.#asked = true;
    return this.#drawing;
  }

  async #load(): Promise<void> {
    const { layout, land } = this.#country.region;
    const capital = layout.towns[0] ?? { x: 0, y: 0 };
    const [region, town] = await Promise.all([fetchPart(this.#net, "map-region"), fetchPart(this.#net, "map-town")]);
    const regionTexels = region === null ? null : readMap(region, COUNTRY_SEED, "region", capital);
    const townTexels = town === null ? null : readMap(town, COUNTRY_SEED, "town", capital);
    const townMap = townTexels === null ? null : { texels: townTexels, shape: mapShape("town", capital) };
    this.#drawing = new MapDrawing({
      land,
      outline: (p) => layout.outline(p),
      sitesIn: (box) =>
        layout
          .sitesIn(Math.floor(box.x0), Math.floor(box.y0), Math.ceil(box.x1), Math.ceil(box.y1))
          .filter((p) => p.kind === "home" && meets(box, { x0: p.x, y0: p.y, x1: p.x + p.w, y1: p.y + p.h })),
      lines: () => [...layout.roads, ...layout.townParts.flatMap((t) => t.lanes)],
      squares: () =>
        layout.towns.map((t) => ({
          x: t.x,
          y: t.y,
          w: t.square[0],
          h: t.square[1],
          name: this.#towns.get(t.id) ?? "",
          capital: t.id === 0,
        })),
      props: () => layout.props,
      townMap,
      regionMap: regionTexels === null ? null : { texels: regionTexels, shape: mapShape("region", capital) },
    });
    // Made once the capital's part is there: now, or whenever it comes.
    this.#names = new CapitalNames(() =>
      townMap !== null && layout.townPartKnown(0) !== undefined ? siteNames(layout.homes(0), capital, townMap) : null,
    );
    this.#version++;
  }

  /** Asks who holds which site in the open towns, now and every half minute while the view is far out. */
  #ask(now: number): void {
    if (now - this.#askedAt < CLAIMS_EVERY) return;
    this.#askedAt = now;
    void Promise.all(OPEN_TOWNS.map((t) => this.#homes.claims(t))).then((all) => {
      const held = heldBy(all.flatMap((claims) => claims ?? []));
      if ([...held].join() !== [...this.#held].join()) this.#version++;
      this.#held = held;
      return all;
    });
  }

  /** How a site is marked: yours, somebody's, or free. */
  #look(p: Parcel): Look {
    return siteLook(p, this.#site.box, this.#held);
  }

  /**
   * A frame at a far rung: the picture's scale and its corner on the country's grid (`sc`). Makes a
   * little more of what it shows, draws its sheet again where needed, and lays it on the card.
   */
  frame(g: Painter, sc: Scale, now: number): void {
    const drawing = this.#ready();
    if (drawing === null) return;
    this.#ask(now);
    // The towns' sites and lanes are drawn at a town's rungs: further out, roads and towns alone.
    if (sc.s >= SITES_FROM) this.#country.wantTowns(tilesOf(sc));
    this.#country.work(PARTS_MS);
    const wants = this.#ahead.wants(sc);
    if (drawing.prepare(wants, WORK_MS, () => performance.now())) this.#version++;
    this.made = drawing.made(wants);
    this.#ahead.frame(g, sc, this.#painting(drawing), this.#version, now);
  }

  /** What the sheets are drawn with: the map, your home's mark and the plates, at the page's words' pixels. */
  #painting(drawing: MapDrawing): Painting {
    const px = (this.px = wordPixels(window.devicePixelRatio || 1));
    drawing.lineWidth = px;
    const marking = {
      look: (p: Parcel) => this.#look(p),
      holder: (p: Parcel) => this.#held.get(p.n) ?? null,
      picked: null,
    };
    const name = (p: Parcel): string | undefined => this.#names?.now.get(p.n);
    const whose = (p: Parcel): string | null => (this.#look(p) === "yours" ? null : (this.#held.get(p.n) ?? null));
    return {
      px,
      draw: (g, sc) => {
        drawing.draw(g, sc, marking);
        this.#homeMark(g, sc, px);
      },
      plates: (sc) => [this.#homePlate(sc, px), ...drawing.plates(sc, LABEL_ROOM * px, name, whose, null)],
      made: (sc) => drawing.made(sc),
    };
  }

  /** Where your home's middle is on a picture. */
  #homeAt(sc: Scale): { x: number; y: number } {
    const b = this.#site.box;
    return pixelAt(sc, b.x + b.w / 2, b.y + b.h / 2);
  }

  /** Your home's mark far out (under two pixels a tile), drawn as large as the words, whatever the rung. */
  #homeMark(g: Ctx, sc: Scale, px: number): void {
    if (sc.s < 2) drawSprite(g, "home", px, this.#homeAt(sc));
  }

  /** Your home's plate, at every rung, first of all. */
  #homePlate(sc: Scale, px: number): Plate {
    const at = this.#homeAt(sc);
    const below = Math.max(6 * px, Math.round((this.#site.box.h / 2) * sc.s)) + 12 * px;
    return { x: at.x, y: at.y + below, text: "Your home", gold: true, rank: 0 };
  }

  /**
   * The yard's plan at `P` pixels a tile with all but the yard's own plots cut away (its site's land for
   * sale, and its land's tiles of no plot), for the country under it to show: a copy, cut again only when
   * the plan was painted again or the yard owns other plots.
   */
  cut(plan: HTMLCanvasElement, y: Yard, P: number, painted: number): HTMLCanvasElement {
    const owns = y.plots.join(",");
    const kept = this.#cuts.get(P);
    if (kept?.painted === painted && kept.land === y.land && kept.owns === owns) return kept.c;
    if (this.#mask?.land !== y.land || this.#mask.owns !== owns) this.#mask = { land: y.land, owns, c: ownMask(y) };
    const same = kept?.c.width === plan.width && kept.c.height === plan.height;
    const { c, g } = same ? kept : makeCanvas(plan.width, plan.height);
    g.globalCompositeOperation = "copy";
    g.drawImage(plan, 0, 0);
    g.globalCompositeOperation = "destination-in";
    g.imageSmoothingEnabled = false;
    g.drawImage(this.#mask.c, 0, 0, plan.width, plan.height);
    g.globalCompositeOperation = "source-over";
    this.#cuts.set(P, { c, g, painted, land: y.land, owns });
    return c;
  }

  /** How many sheets were drawn whole at once, and made ahead in strips (`ahead.ts`): for a review page. */
  get sheets(): { readonly whole: number; readonly ahead: number } {
    return this.#ahead.counts;
  }

  /** The card took everything back: the sheet is put again at the next frame. */
  wipe(): void {
    this.#ahead.wipe();
  }
}

/** The capital's sites' names (`siteNames`), made the first time they are asked for once what they need is there (`make` gives null until then). */
export class CapitalNames {
  readonly #make: () => ReadonlyMap<number, string> | null;
  #names: ReadonlyMap<number, string> | null = null;

  constructor(make: () => ReadonlyMap<number, string> | null) {
    this.#make = make;
  }

  /** The names as they are: none until they can be made. */
  get now(): ReadonlyMap<number, string> {
    this.#names ??= this.#make();
    return this.#names ?? NO_NAMES;
  }
}
const NO_NAMES: ReadonlyMap<number, string> = new Map();

/** How a site is marked far out: yours (its box is your site's), somebody's (held, `heldBy`), or free. */
export function siteLook(
  p: Parcel,
  mine: { readonly x: number; readonly y: number; readonly w: number; readonly h: number },
  held: ReadonlyMap<number, string | null>,
): Look {
  if (p.x === mine.x && p.y === mine.y && p.w === mine.w && p.h === mine.h) return "yours";
  return held.has(p.n) ? "taken" : "free";
}

/** A tile a pixel, opaque where the land's tile is on a plot the yard owns. */
function ownMask(y: Yard): HTMLCanvasElement {
  const { land } = y;
  const owned = land.plots.map((p) => y.plots.includes(p.plot));
  const { c, g } = makeCanvas(land.w, land.h);
  const img = g.createImageData(land.w, land.h);
  for (let i = 0; i < land.w * land.h; i++) if (owned[land.plot[i] ?? NONE] === true) img.data[i * 4 + 3] = 255;
  g.putImageData(img, 0, 0);
  return c;
}

/** The country at the far rungs, once a yard on its site has opened it (`countryside.ts`); null for a yard alone. */
export const countryFar: { now: CountryFar | null } = { now: null };
