/**
 * The country round a yard on its site at the far rungs of the page's own zoom (`zoom.ts`'s
 * `countryFar`, `far.ts`): the same drawing as the chooser's map (`draw.ts`), of the whole country,
 * so zooming out goes on from the yard's plan to the land round it, the town and the country without
 * an edge. Made from what the yard on its site opened (`countryside.ts`: the region, its towns, roads
 * and the parts Leaf keeps, taken in as land is wanted), the two far maps from Leaf (asked for from the
 * page's first frames, and made into pictures a little a frame), the towns' names (`townNames`), the capital's sites' names (`siteNames`),
 * and who holds which site in the open towns (their claims, asked while the view is far out).
 *
 * On the card as tiles drawn once and kept, those of a margin round the view made ahead of where it is
 * going (`ahead.ts`), so a trap driven at a road's pace crosses it without a hitch, and only what
 * changed is drawn and sent to the card again.
 */
import {
  COUNTRY_SEED,
  OPEN_TOWNS,
  OUTPOST_THINGS,
  siteCodes,
  siteNamesSteps,
  townNames,
  townSiteMap,
} from "@sequoia-leaf/country";
import type { Land as YardLand, Yard } from "@sequoia-leaf/factory";
import { savesData } from "@sequoia-leaf/kit/net.ts";
import { screenFrameMs } from "@sequoia-leaf/kit/pace.ts";
import type { Painter } from "@sequoia-leaf/kit/painter.ts";
import type { Pen } from "@sequoia-leaf/kit/pix.ts";
import type { Ctx, Pt } from "@sequoia-leaf/kit/util.ts";
import { mapShape, type Parcel, readMap, type Region } from "@sequoia-leaf/land";

import { type CountryRegion, fetchBytes, fetchPart, type PartsNet } from "../country.ts";
import type { Packed } from "../figure/feet.ts";
import type { Homes } from "../home/routes.ts";
import { heldBy } from "../home/sites.ts";
import { opening } from "../opened.ts";
import { origin } from "../origin.ts";
import type { Site } from "../site.ts";
import { lap } from "../spent.ts";
import { yardComing } from "../stills/awaited.ts";
import { Ahead, type Painting } from "./ahead.ts";
import { BEYOND, MapDrawing, pixelAt, type Plate, type Scale, SITES_FROM, type Square, tilesOf } from "./draw.ts";
import { type Look, siteLook } from "./fences.ts";

export { siteLook };
import { linesOf, onSquare, squareBox } from "./lines.ts";
import { markerReach } from "./marker-reach.ts";
import { drawSprite } from "./pixels.ts";
import { homePlate, LABEL_ROOM, townRanks, wordPixels } from "./plates.ts";
import { cutPlan, plotMask } from "./plots.ts";
import { type LandPool, landWorkers } from "./pool.ts";
import { FarSites, OWN, SitedLand, sitedStands, siteMapPath, StillMaps, type StillSite, townMapName } from "./sites.ts";
import { standsIn } from "./stands.ts";
import type { Bounds } from "./zoom.ts";

/** Milliseconds the page is quiet (nothing of the near view outstanding) before the country's own far map is asked for. */
const QUIET_MS = 3_000;
/** Whether the browser says to save data (`savesData`), as the far map reads it: a test's own. */
export const dataSaving = { now: savesData };

/**
 * The most milliseconds a frame at a far rung spends making the land's pictures on the page, and the
 * share of the screen's frame time it takes below that (`screenFrameMs`): a share like every other, so
 * the land's work never takes a whole frame (it was 8 ms, more than a frame at 144 Hz, until 12-08).
 */
const WORK_MS = 4;
const WORK_SHARE = 1 / 4;
const workMs = (): number => Math.min(WORK_MS, screenFrameMs() * WORK_SHARE);
/** Milliseconds of a near frame the land of a far rung not shown yet is made in (`prepare`). */
const AHEAD_WORK_MS = 2;
const PARTS_MS = 1;
/** Milliseconds between two askings of who holds which site, while the view is far out. */
const CLAIMS_EVERY = 30_000;
/** How often a town's map of its sites is asked for at most while its sites are in view: Leaf's `max-age`. */
const SITE_MAPS_EVERY = 60_000;
/** Tiles round a town's home reach where its sites' boxes may lie. */
const SITE_MARGIN = 200;

/** Milliseconds left of a frame's share until `until` (the page's clock): none past it. */
const left = (until: number): number => Math.max(0, until - performance.now());

const meets = (a: Bounds, b: Bounds): boolean => !(a.x1 < b.x0 || a.x0 > b.x1 || a.y1 < b.y0 || a.y0 > b.y1);

/** Where the yard that runs lies far out: its land's corner in the country's tiles, where `origin.ts` says. */
export function runningCorner(): { readonly x: number; readonly y: number } {
  const o = origin();
  return { x: Math.round(o.x / 16), y: Math.round(o.y / 16) };
}

export class CountryFar {
  /** Whether the land the view's sheet needs was all made at the last frame, and whether the view's own land is made and on the screen: for a review page. */
  made = false;
  shown = false;
  /** Whether the view's land was made at the rung's own pixels or the next rung out's at the last frame: for a review page. */
  covered = false;
  /** The version of what is drawn at which the view's own land was all made; null while it is not. */
  #viewMade: number | null = null;
  /** Screen pixels to a pixel of the game's letters, as the map was last written: the marks over it are drawn by it too. */
  px = 1;
  readonly #country: CountryRegion;
  /** Your home's site; none for a member with no yard there (`wander.ts`). */
  #site: Site | null;
  readonly #net: PartsNet;
  readonly #homes: Homes;
  readonly #towns: ReadonlyMap<number, string>;
  #drawing: MapDrawing | null = null;
  /** The region's and the town's far maps and the drawing made of them, once asked for: what the country's own waits on to be laid. */
  #loaded: Promise<void> | null = null;
  #asked = false;
  #countryAsked = false;
  /** Since when nothing of the near view has been outstanding (`ahead`); none while something is. */
  #quietSince: number | null = null;
  /** The land workers, started the first time the view goes far out; none where none will start. */
  readonly #pool: () => LandPool | null;
  #names: CapitalNames | null = null;
  /** Who holds which site in the open towns (`heldBy`): a claim with no name known is still held. */
  #held: ReadonlyMap<number, string | null> = new Map();
  /**
   * Whether you may take no outpost now (as many as may be taken, or your tier's commission not done):
   * then an outpost town's free site is not for you (`cannot`). The page's word (`countryside.ts`), read
   * again with who holds which site.
   */
  outpostsShut: () => boolean = () => false;
  /** The sites of your yards (your outposts, by their numbers): marked yours (gold) from the frame the page has them, a site just taken included (`countryside.ts`). */
  ownSites: () => readonly number[] = () => [];
  #yours: { key: string; sites: ReadonlySet<number> } = { key: "", sites: new Set() };
  #shut = false;
  #askedAt = -Infinity;
  /** The tiles on the card, those round the view made ahead (`ahead.ts`), and the version of what is to be drawn. */
  readonly #ahead = new Ahead();
  /** Every site's own land far out: the towns' maps of their sites, and your own from your running yard (`ownLand`). */
  readonly #sites = new FarSites();
  /** When each town's map was last asked for, by town. */
  readonly #mapsAsked = new Map<number, number>();
  /** Your yard's land and which plots it owns, as last told (`ownLand`). */
  #own: { land: YardLand; key: string } | null = null;
  /** The neighbours' yards held still, as maps of their sites (`stillLands`), let go with each still (`stillGone`). */
  readonly #stills = new StillMaps(this.#sites);
  #version = 0;
  /** Whether a tile is on a town's square, made once the towns are known (`onSquare`). */
  #squares: ((x: number, y: number) => boolean) | null = null;
  /** The view the map was last drawn for (`frame`): where its plates are drawn. */
  #lastSc: Scale | null = null;
  /** The yard's plans cut to its plots, by their pixels a tile, and the mask they are cut with. */
  readonly #cuts = new Map<number, { c: HTMLCanvasElement; g: Ctx; painted: number; land: YardLand }>();
  #mask: { land: YardLand; key: string; c: HTMLCanvasElement } | null = null;

  constructor(country: CountryRegion, site: Site | null, net: PartsNet, homes: Homes) {
    this.#country = country;
    this.#site = site;
    this.#net = net;
    this.#homes = homes;
    this.#towns = townNames(country.region.layout.towns);
    this.#pool = landWorkers(country);
    country.came((box) => {
      // A town's part came: the land it laid lanes on is made again, and drawn again where it shows.
      this.#changed(this.#drawing?.changed(box) ?? box);
    });
  }

  /** A block of the walking solid's feet, made by the land's workers (`figure/solid.ts`); null where none will start. */
  feet(bx: number, by: number): Promise<Packed | null> {
    return this.#pool()?.feet(bx, by) ?? Promise.resolve(null);
  }

  /** Your home is `site` from now (taken where you stood): marked yours, with its mark and plate. */
  home(site: Site): void {
    this.#site = site;
    this.#changed(null);
  }

  /** What is drawn changed in a box of tiles (null: anywhere): the tiles it meets drawn again, a little a frame, and the plates placed again. */
  #changed(box: Bounds | null): void {
    this.#version++;
    this.#ahead.changed(box);
  }

  /** Land was made: drawn where it was missing. */
  #landCame(): void {
    this.#version++;
    this.#ahead.landCame();
  }

  /** Your home's site's number (the plan's site at its box), once the plan holds it; none with no home. */
  get homeSite(): number | null {
    const b = this.#site?.box;
    if (b === undefined) return null;
    const at = this.#country.region.layout.sitesIn(b.x, b.y, b.x + b.w, b.y + b.h);
    return at.find((p) => p.x === b.x && p.y === b.y && p.w === b.w && p.h === b.h)?.n ?? null;
  }

  /** The drawing, once the far maps came (asked for from the page's first frames, `ahead`). */
  #ready(): MapDrawing | null {
    if (!this.#asked) {
      opening.farMaps = performance.now();
      this.#loaded = this.#load();
    }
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
      land: new SitedLand(this.#country.kept, this.#sites),
      outline: (p) => layout.outline(p),
      sitesIn: (box) =>
        layout
          .sitesIn(Math.floor(box.x0), Math.floor(box.y0), Math.ceil(box.x1), Math.ceil(box.y1))
          .filter((p) => p.kind === "home" && meets(box, { x0: p.x, y0: p.y, x1: p.x + p.w, y1: p.y + p.h })),
      lines: () =>
        linesOf(
          layout.roads,
          layout.townParts.flatMap((t) => t.lanes),
        ),
      squares: () =>
        layout.towns.map((t) => ({
          id: t.id,
          x: t.x,
          y: t.y,
          w: t.square[0],
          h: t.square[1],
          name: this.#towns.get(t.id) ?? "",
          capital: t.id === 0,
          kind: t.kind,
        })),
      props: () => layout.props,
      stands: sitedStands((x, y, w, h) => standsIn(land, layout, x, y, w, h), this.#sites),
      country: { land, base: layout, sites: this.#sites },
      // The land workers, given the sites' own lands the page holds: each job is sent its block's.
      makers: () => {
        const pool = this.#pool();
        if (pool !== null) pool.sites = this.#sites;
        return pool;
      },
      townMap,
      regionMap: regionTexels === null ? null : { texels: regionTexels, shape: mapShape("region", capital) },
    });

    // Made once the capital's part is there: now, or whenever it comes.
    this.#names = new CapitalNames((into) =>
      townMap !== null && layout.townPartKnown(0) !== undefined
        ? siteNamesSteps(layout.homes(0), capital, townMap, into)
        : null,
    );
    this.#version++;
  }

  /**
   * What the map makes once, made ahead until `until` (the page's clock), whatever rung the view stands
   * at (`main.ts` asks it after every frame, a share of the frame's time, from the page's first frames):
   * the far maps (asked for), their pictures, a strip at a time, then the capital's sites' names, a site
   * at a time; never in the frame that first shows them. Once all names are made the plates are placed
   * again with them.
   */
  ahead(until: number, open: boolean, now = performance.now()): void {
    // How long nothing of the near view has been outstanding (`open`: its land and ground in).
    this.#quietSince = open ? (this.#quietSince ?? now) : null;
    // Opened once what a player needs first has come, or the view went far out first: what it makes once is made before then.
    if (!open && !this.#asked) return;
    const drawing = this.#ready();
    // The country's own map once the page has gone quiet after that, unless the browser says to save data: then at the first far view.
    if (this.#quietSince !== null && now - this.#quietSince >= QUIET_MS && !dataSaving.now()) this.#wantCountry();
    if (drawing === null) return;
    if (!drawing.picturesAhead(until)) return;
    const names = this.#names;
    if (names === null || names.whole) return;
    if (names.step(until)) this.#version++;
  }

  /**
   * The country at the town's grain (`map-country`, 16.8 MB as it is, 878 KB as Leaf sends it): asked
   * for once the page has gone quiet after the near view's land and ground came (`ahead`, `QUIET_MS`),
   * or the first time the view goes far out, whichever comes first (beside the other two, not after
   * them); only the second where the browser says to save data. Which Leaf may still be drawing up; the
   * furthest rungs use it once it comes and the drawing is made, and the region's far map meanwhile.
   */
  #wantCountry(): void {
    if (this.#countryAsked) return;
    this.#countryAsked = true;
    opening.countryMap = performance.now();
    const capital = this.#country.region.layout.towns[0] ?? { x: 0, y: 0 };
    void Promise.all([fetchPart(this.#net, "map-country"), this.#loaded]).then(([bytes]) => {
      const texels = bytes === null ? null : readMap(bytes, COUNTRY_SEED, "country", capital);
      if (texels === null || this.#drawing === null) return null;
      this.#drawing.countryCame({ texels, shape: mapShape("country", capital) });
      this.#changed(null);
      return texels;
    });
  }

  /** Asks who holds which site in the open towns, now and every half minute while the view is far out. */
  #ask(now: number): void {
    if (now - this.#askedAt < CLAIMS_EVERY) return;
    this.#askedAt = now;
    const shut = this.outpostsShut();
    if (shut !== this.#shut) this.#changed(null);
    this.#shut = shut;
    void Promise.all(OPEN_TOWNS.map((t) => this.#homes.claims(t))).then((all) => {
      const held = heldBy(all.flatMap((claims) => claims ?? []));
      const changed = [...held].join() !== [...this.#held].join();
      this.#held = held;
      if (changed) this.#changed(null);
      return all;
    });
  }

  /** How a site is marked: yours, somebody's, free, or (an outpost town's free site while you may take none) not for you. */
  #look(p: Parcel): Look {
    const kind = this.#country.region.layout.towns[p.town]?.kind;
    const shut = this.#shut && kind !== undefined && OUTPOST_THINGS[kind] !== null;
    return siteLook(p, this.#site?.box ?? null, this.#held, shut, this.#yours.sites);
  }

  /** Your yards' sites as the page has them now: when they change (an outpost taken or given up), the map is drawn again with them. */
  #mine(): void {
    const sites = this.ownSites();
    const key = sites.join();
    if (key === this.#yours.key) return;
    this.#yours = { key, sites: new Set(sites) };
    this.#changed(null);
  }

  /**
   * A frame at a far rung: the picture's scale and its corner on the country's grid (`sc`). Makes a
   * little more of what it shows, draws its tiles where needed, and lays them on the card.
   */
  frame(g: Painter, sc: Scale, now: number): void {
    const drawing = this.#ready();
    this.#wantCountry();
    if (drawing === null) return;
    this.#ask(now);
    this.#mine();
    // The towns' sites and lanes are drawn at a town's rungs: further out, roads and towns alone.
    if (sc.s >= SITES_FROM) this.#country.wantTowns(tilesOf(sc));
    const wants = this.#ahead.wants(sc);
    // A pixel a tile, round the capital, the land Leaf keeps: drawn from what comes, nothing worked out.
    if (sc.s === 1) this.#country.wantKept(tilesOf(wants));
    // Every site from its own land, from a quarter of a pixel a tile in: further out a site is a few pixels.
    if (sc.s >= 1 / 4) this.#wantSiteMaps(tilesOf(wants), now);
    this.#country.work(PARTS_MS);
    if (drawing.prepare(wants, workMs(), () => performance.now(), sc)) this.#landCame();
    lap("far land");
    this.made = drawing.made(wants);
    this.covered = drawing.covered(sc);
    this.#viewMade = drawing.made(sc) ? (this.#viewMade ?? this.#version) : null;
    this.#ahead.frame(g, sc, this.#painting(drawing), this.#version, now);
    this.#lastSc = sc;
    this.shown = this.#ahead.shows(sc);
  }

  /** Whether a tile is on one of the open towns' squares (`lines.ts`, `squareBox`): kept clear of carts at the Town rung (`map/cartmarks.ts`). */
  onSquare(tx: number, ty: number): boolean {
    const squares = (this.#squares ??= onSquare(this.#country.region.layout.towns.map(squareBox)));
    return squares(tx, ty);
  }

  /** The names on the map this frame (`ahead.ts`, `plates`), drawn over what was drawn since the map (the carts and the people, `map/markers.ts`), clear of `avoid` (the picture's pixels). */
  plates(g: Pen, avoid: readonly Bounds[] = []): void {
    if (this.#lastSc !== null) this.#ahead.plates(g, this.#lastSc, this.px, avoid);
  }

  /**
   * What a press on the map at a tile of the country (`tx`, `ty`, in fractions of tiles) is on, as the
   * last frame drew it: a name's plate first (what it names), then a site under it where sites are
   * drawn, then (`towns`) a town whose square, or whose mark far out, is within a finger's reach; none
   * for bare land.
   */
  placeAt(tx: number, ty: number, towns = true): MapPlace | null {
    const sc = this.#lastSc;
    if (sc === null) return null;
    const { layout } = this.#country.region;
    const [x, y] = [tx * sc.s - sc.c.x, ty * sc.s - sc.c.y];
    const named = this.#ahead.plateAt(sc, this.px, x, y)?.of;
    const site = named === undefined || "town" in named ? undefined : layout.siteKnown(named.site);
    if (named !== undefined && "town" in named) return { is: "town", town: named.town };
    if (site !== undefined) return this.#sitePlace(site);
    const under = sc.s >= SITES_FROM ? layout.siteAt(Math.floor(tx), Math.floor(ty)) : undefined;
    if (under?.kind === "home") return this.#sitePlace(under);
    if (!towns) return null;
    const reach = (t: { readonly x: number; readonly y: number; readonly square: readonly [number, number] }) =>
      Math.max(
        Math.abs(t.x - tx) / Math.max(t.square[0], TOWN_REACH / sc.s),
        Math.abs(t.y - ty) / Math.max(t.square[1], TOWN_REACH / sc.s),
      );
    const town = layout.towns.filter((t) => reach(t) <= 1).toSorted((a, b) => reach(a) - reach(b))[0];
    return town === undefined ? null : { is: "town", town: town.id };
  }

  /**
   * Where a place pressed on the map is on the last frame's picture, with its name's plate: a town's
   * square (its mark far out, `TOWN_REACH` round), or a site's box; none before a frame was drawn.
   */
  boxOf(place: MapPlace): Bounds | null {
    const sc = this.#lastSc;
    if (sc === null) return null;
    const t = place.is === "town" ? this.#country.region.layout.towns[place.town] : undefined;
    const tiles =
      place.is === "site"
        ? { x0: place.site.x, y0: place.site.y, x1: place.site.x + place.site.w, y1: place.site.y + place.site.h }
        : t === undefined
          ? null
          : { x0: t.x - t.square[0], y0: t.y - t.square[1], x1: t.x + t.square[0] + 1, y1: t.y + t.square[1] + 1 };
    if (tiles === null) return null;
    const reach = place.is === "town" ? TOWN_REACH : 0;
    const box = {
      x0: tiles.x0 * sc.s - sc.c.x - reach,
      y0: tiles.y0 * sc.s - sc.c.y - reach,
      x1: tiles.x1 * sc.s - sc.c.x + reach,
      y1: tiles.y1 * sc.s - sc.c.y + reach,
    };
    const plate = this.nameBox(place);
    if (plate === null) return box;
    return {
      x0: Math.min(box.x0, plate.x0),
      y0: Math.min(box.y0, plate.y0),
      x1: Math.max(box.x1, plate.x1),
      y1: Math.max(box.y1, plate.y1),
    };
  }

  /** Where a place's name was drawn on the last frame's picture; none where it was not. */
  nameBox(place: MapPlace): Bounds | null {
    const of = place.is === "town" ? { town: place.town } : { site: place.site.n };
    return this.#lastSc === null ? null : this.#ahead.plateBox(this.#lastSc, this.px, of);
  }

  /** The country's region the map draws. */
  get region(): Region {
    return this.#country.region;
  }

  /** A place pressed on the map as the map has it now: a site's mark, holder and name read again, as the claims it hears change them. */
  placeNow(place: MapPlace): MapPlace {
    return place.is === "town" ? place : this.#sitePlace(place.site);
  }

  /** A site as a press on the map finds it: how it is marked, who holds it, and its name where it has one. */
  #sitePlace(p: Parcel): MapPlace {
    return {
      is: "site",
      site: p,
      look: this.#look(p),
      holder: this.#held.get(p.n) ?? null,
      name: this.#names?.now.get(p.n) ?? null,
    };
  }

  /** A town's name (`townNames`); none for no town. */
  townName(town: number): string | undefined {
    return this.#towns.get(town);
  }

  /**
   * The picture of a far rung the view is likely to step to (`sc`), made ahead in frames before it
   * does (`ahead.ts`, `prepare`): its land asked for and made, its tiles drawn a little a frame. Asked
   * by `under.ts` (`rungAhead`) from the trap's call with a road step to go to, so the first frame at the
   * rung draws nothing whole at once; in what is left of the frame's share until `until`.
   */
  prepare(g: Painter, sc: Scale, now: number, until: number): void {
    const drawing = this.#ready();
    if (drawing === null) return;
    if (sc.s >= SITES_FROM) this.#country.wantTowns(tilesOf(sc));
    const wants = this.#ahead.wants(sc);
    if (sc.s >= 1 / 4) this.#wantSiteMaps(tilesOf(wants), now);
    this.#country.work(Math.min(PARTS_MS, left(until)));
    // The land made a little a frame: the near view's frames carry this.
    const land = Math.min(AHEAD_WORK_MS, left(until));
    if (land > 0 && drawing.prepare(wants, land, () => performance.now(), sc)) this.#landCame();
    this.#ahead.prepare(g, sc, this.#painting(drawing), this.#version, now, until);
  }

  /**
   * Your running yard's land as the far rungs draw it, where that yard lies (`runningCorner`: your
   * home's site, or the outpost of yours you build in): the plots it owns cleared and the rest wild, as
   * the near view lays it. Told each frame by whoever draws the far view; made again only when it
   * changed (a plot bought, your home moved, another of your yards come to run).
   */
  ownLand(land: YardLand, owned: readonly boolean[]): void {
    if (this.#site === null) return;
    const box = runningCorner();
    const key = `${box.x},${box.y}|${owned.map((o) => (o ? 1 : 0)).join("")}`;
    if (this.#own?.land === land && this.#own.key === key) return;
    this.#own = { land, key };
    const cleared = new Set(owned.flatMap((o, n) => (o ? [n] : [])));
    this.#siteMap(OWN, townSiteMap([{ x: box.x, y: box.y, w: land.w, h: land.h, codes: siteCodes(land, cleared) }]));
  }

  /**
   * The neighbours' yards the page holds still (`stills/`), as the far rungs draw their sites: each
   * one's plots as it has cleared them, not the clearing a new yard would own (its land's corner in
   * tiles, `tiles`). Told each frame by whoever draws the far view; each made again only when it changed.
   */
  stillLands(stills: readonly StillSite[]): void {
    this.#redraw(this.#stills.told(stills));
  }

  /** A neighbour's yard let go by the stills' store: what the map kept of it goes with it. */
  stillGone(yard: Yard): void {
    this.#redraw(this.#stills.gone(yard));
  }

  /** What the maps of sites changed in is drawn again. */
  #redraw(boxes: readonly Bounds[]): void {
    for (const box of boxes) this.#changed(this.#drawing?.changed(box) ?? box);
  }

  /** The towns whose sites may lie in a box: each one's map of its sites asked for, and again a minute after it was. */
  #wantSiteMaps(box: Bounds, now: number): void {
    for (const t of this.#country.region.layout.towns) {
      const r = t.home + SITE_MARGIN;
      if (box.x1 < t.x - r || box.x0 > t.x + r || box.y1 < t.y - r || box.y0 > t.y + r) continue;
      const at = this.#mapsAsked.get(t.id);
      if (at !== undefined && now - at < SITE_MAPS_EVERY) continue;
      this.#mapsAsked.set(t.id, now);
      void fetchBytes(this.#net, siteMapPath(t.id)).then((bytes) =>
        bytes === null ? null : this.#siteMap(townMapName(t.id), bytes),
      );
    }
  }

  /** A map of sites came (a town's, or your own): drawn from now, the land workers told, what it covers drawn again. */
  #siteMap(name: string, bytes: Uint8Array): void {
    const box = this.#sites.set(name, bytes);
    if (box === null) return;
    this.#changed(this.#drawing?.changed(box) ?? box);
  }

  /**
   * The rung as it is under the near view while the view moves to it or from it (`under.ts`), on
   * `into`: its land asked for as the view's, laid from the tiles (made ahead, `prepare`), the map and
   * your home's mark. Gives where the canvas's corner lies on the country's grid at the scale.
   */
  under(g: Painter, into: { c: HTMLCanvasElement; g: Ctx }, sc: Scale, now: number): Pt {
    const drawing = this.#ready();
    this.#wantCountry();
    if (drawing === null) {
      // Not loaded yet, the first time out: plain ground, never a blank.
      [into.c.width, into.c.height] = [sc.w, sc.h];
      into.g.fillStyle = BEYOND;
      into.g.fillRect(0, 0, sc.w, sc.h);
      return sc.c;
    }
    if (drawing.prepare(sc, workMs(), () => performance.now())) this.#landCame();
    return this.#ahead.under(g, into, sc, this.#painting(drawing), now);
  }

  /** Whether every tile of a picture at a far rung is drawn (`ahead.ts`): the move out waits for it (`under.ts`, `rungWaits`). */
  drawn(sc: Scale): boolean {
    return this.#drawing !== null && this.#ahead.drawn(sc);
  }

  /**
   * The rung under the near view for the move out to it, laid on `into` ahead (`ahead.ts`, `layAhead`):
   * from the tiles `prepare` drew, `most` a frame at most until `until`, for the screen `sc` at the rung.
   */
  layUnder(into: { c: HTMLCanvasElement; g: Ctx }, sc: Scale, most: number, until: number): void {
    if (this.#drawing !== null) this.#ahead.layAhead(into, sc, most, until);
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
    // Your own site is named on your home's plate (`#homePlate`), clear of your marker and your yard's plan: no plate of its own.
    const name = (p: Parcel): string | undefined => (this.#look(p) === "yours" ? undefined : this.#names?.now.get(p.n));
    const whose = (p: Parcel): string | null => (this.#look(p) === "yours" ? null : (this.#held.get(p.n) ?? null));
    return {
      px,
      draw: (g, sc) => {
        drawing.draw(g, sc, marking);
        this.#homeMark(g, sc, px);
      },
      plates: (sc) => [
        ...this.#homePlate(sc, px),
        ...drawing.plates(sc, LABEL_ROOM * px, name, whose, null, yardComing, this.#townRank()),
      ],
      made: (sc) => drawing.made(sc),
      got: (sc) => drawing.got(sc),
    };
  }

  /** Where your home's middle is on a picture; null with no home. */
  #homeAt(sc: Scale): { x: number; y: number } | null {
    const b = this.#site?.box;
    return b === undefined ? null : pixelAt(sc, b.x + b.w / 2, b.y + b.h / 2);
  }

  /** Your home's mark far out (under two pixels a tile), drawn as large as the words, whatever the rung. */
  #homeMark(g: Ctx, sc: Scale, px: number): void {
    const at = this.#homeAt(sc);
    if (sc.s < 2 && at !== null) drawSprite(g, "home", px, at);
  }

  /** How much each town's name matters on the map (`townRanks`): by your home, or the capital with none, and the towns where you hold an outpost. */
  #townRank(): (q: Square) => number {
    const [{ layout }, box] = [this.#country.region, this.#site?.box];
    const home = box === undefined ? layout.towns[0] : { x: box.x + box.w / 2, y: box.y + box.h / 2 };
    return townRanks(home ?? { x: 0, y: 0 }, new Set([...this.#yours.sites].map((n) => layout.siteKnown(n)?.town)));
  }

  /**
   * Your home's plate, at every rung, before all others, with your site's name once it is known ("Your
   * home: Fox Meadow"); none with no home. Touching its mark (`plates.ts`): your home's, with your marker
   * that stands on it (`markerReach`), or its site where that is larger on the picture.
   */
  #homePlate(sc: Scale, px: number): Plate[] {
    const [at, box, mine] = [this.#homeAt(sc), this.#site?.box, this.#homeSite()];
    if (at === null || box === undefined) return [];
    const named = mine === undefined ? undefined : this.#names?.now.get(mine.n);
    const half = { w: Math.round((box.w / 2) * sc.s), h: Math.round((box.h / 2) * sc.s) };
    return [homePlate(at, half, markerReach(px), named === undefined ? "Your home" : `Your home: ${named}`, mine?.n)];
  }

  /** Your home's site, as the plan has it; none with no home. */
  #homeSite(): Parcel | undefined {
    const b = this.#site?.box;
    if (b === undefined) return undefined;
    return this.#country.region.layout.sitesIn(b.x, b.y, b.x + b.w, b.y + b.h).find((p) => this.#look(p) === "yours");
  }

  /**
   * The yard's plan at `P` pixels a tile with what is not its land's plots cut away, for the country under
   * it to show: on every plot the yard's own ground, as the near view has it (its forest and stream, not
   * the country's): a copy, cut again only when the plan was painted again.
   */
  cut(plan: HTMLCanvasElement, y: Yard, owned: readonly boolean[], P: number, painted: number): HTMLCanvasElement {
    // What is built is in the mask too: made again when the yard changes (`rev`).
    const key = `${owned.map((o) => (o ? 1 : 0)).join("")}|${y.rev}`;
    const kept = this.#cuts.get(P);
    if (kept?.painted === painted && kept.land === y.land && this.#mask?.key === key) return kept.c;
    if (this.#mask?.land !== y.land || this.#mask.key !== key)
      this.#mask = { land: y.land, key, c: plotMask(y, owned) };
    const { c, g } = cutPlan(plan, this.#mask.c, kept ?? null);
    this.#cuts.set(P, { c, g, painted, land: y.land });
    return c;
  }

  /** The land workers at work, and their jobs given and answered: for a review page. */
  get workers(): {
    readonly workers: number;
    readonly given: number;
    readonly came: number;
    readonly ms: number;
    readonly viewMade: boolean;
  } | null {
    const pool = this.#pool();
    return pool === null ? null : { workers: pool.workers, ...pool.counts, viewMade: this.#viewMade !== null };
  }

  /** How many frames drew a tile the view shows at once, and how many tiles were drawn a little a frame (`ahead.ts`): for a review page. */
  get sheets(): { readonly whole: number; readonly ahead: number } {
    return this.#ahead.counts;
  }
}

/** The capital's sites' names (`siteNames`, the same names a step at a time: `siteNamesSteps`), made ahead a few milliseconds a frame (`step`) once what they need is there (`make` gives null until then), never where they are read. */
export class CapitalNames {
  readonly #make: (into: Map<number, string>) => Generator<void, unknown> | null;
  #steps: Generator<void, unknown> | null = null;
  readonly #names = new Map<number, string>();
  #whole = false;
  /** How many names the last `step` made: for a test. */
  made = 0;

  constructor(make: (into: Map<number, string>) => Generator<void, unknown> | null) {
    this.#make = make;
  }

  /**
   * Makes names until `until` (the page's clock, `clock`), one site at a time, the nearest the square
   * first, none once it has passed: begun once what they need is there. Says whether every one is made.
   * Nothing else makes them.
   */
  step(until: number, clock: () => number = () => performance.now()): boolean {
    this.made = 0;
    if (this.#whole) return true;
    this.#steps ??= this.#make(this.#names);
    if (this.#steps === null) return false;
    while (clock() < until) {
      if (this.#steps.next().done === true) {
        this.#whole = true;
        return true;
      }
      this.made++;
    }
    return false;
  }

  /** The names made so far: a site not named yet has no plate this frame. Reading them makes none. */
  get now(): ReadonlyMap<number, string> {
    return this.#names;
  }

  /** Whether every name is made. */
  get whole(): boolean {
    return this.#whole;
  }
}

/** Pixels of the picture round a town's mark far out that a press on it takes. */
const TOWN_REACH = 12;

/** What a press on the far map is on (`CountryFar.placeAt`): a town, or a site of a town's, with how it is marked, who holds it, and its name. */
export type MapPlace =
  | { readonly is: "town"; readonly town: number }
  | {
      readonly is: "site";
      readonly site: Parcel;
      readonly look: Look;
      readonly holder: string | null;
      readonly name: string | null;
    };

/** The country at the far rungs, once a yard on its site has opened it (`countryside.ts`); null for a yard alone. */
export const countryFar: { now: CountryFar | null } = { now: null };
