/**
 * The country behind the yard: one view, the world, wherever the painter can draw it (`countryFor`). The world's ground
 * (`view/country.ts`) is drawn through the yard's own camera (`world-camera.ts`), with the sites' and towns' name plates
 * in the yard's hand, the yard on the capital's home site nearest its square until the page asks Leaf for its own. It is
 * fetched and made only once the yard's first frame is drawn, and drawn once the card has made it: it never holds the
 * yard back. Where it is not drawn (the 2D painter, the world shut), the yard is alone, bounded by its own ground.
 */
import type { Land, Yard } from "@sequoia-leaf/factory";
import type { Painter } from "@sequoia-leaf/kit/painter.ts";
import { loadPart } from "@sequoia-leaf/kit/part.ts";
import type { Scope } from "@sequoia-leaf/kit/scope.ts";
import { clamp, type Pt } from "@sequoia-leaf/kit/util.ts";
import { type Site, SIZE, type Town, type World } from "@sequoia-leaf/world";
import { type MarketPlot, marketStreet } from "@sequoia-leaf/world/market";
import type { Grown } from "@sequoia-leaf/world/regions";

import { TILE } from "./art/belts.ts";
import { gatePost, gateSign, signBounds, signPost, signSize } from "./art/gate-sign.ts";
import { gate } from "./art/machines.ts";
import type { Sprite } from "./art/pal.ts";
import { city, drawCapital, makeCapital, overCapital } from "./city/capital.ts";
import {
  type Box,
  type Label,
  type LabelSize,
  type Named,
  type Placed,
  placeLabels,
  widestOf,
} from "./country/card.ts";
import { windowFor } from "./country/cells.ts";
import type { PostScene } from "./country/post.ts";
import type { Country, SiteIn } from "./country/regions.ts";
import { prepareTraps } from "./country/trap.ts";
import { framing, inWorld, madeBox, place, signsAt } from "./view/camera.ts";
import {
  type Bake,
  CountryView,
  type Looks,
  makeLooks,
  prepareTowns,
  type SiteTiles,
  warmTerrain,
} from "./view/country.ts";
import { worldKnown } from "./world-known.ts";

const shown: {
  view: CountryView | null;
  world: Grown | null;
  /** The country by region, once it has come: what the page holds of each (`country/regions.ts`). */
  country: Country | null;
  asked: (() => void) | null;
} = {
  view: null,
  world: null,
  country: null,
  asked: null,
};
/** The world as the country holds it, once it has come; null till then. */
export const countryWorld = (): Grown | null => shown.world;
/**
 * The site at a tile by its outline (sites.png), as its place in the world's sites plus 1, 0 on none; undefined till
 * the country and that region's pictures have come.
 */
export const countrySiteAt = (x: number, y: number): number | undefined => shown.country?.siteAt(x, y);
/** The ground under a country tile outside the yard's own plots, once its region has come. */
export const countryGroundAt = (x: number, y: number): number | undefined => shown.country?.groundAt(x, y);
/** Once a region's ground arrives its plots are fixed, including after the country grows. */
const streets = new WeakMap<Town, readonly MarketPlot[]>();
export function streetOf(world: World, town: Town): readonly MarketPlot[] {
  const kept = streets.get(town);
  if (kept) return kept;
  const land = shown.country;
  if (!land || land.groundAt(town.square.x, town.square.y) === undefined) return [];
  const plots = marketStreet(world, world.towns.indexOf(town), (x, y) => land.groundAt(x, y));
  streets.set(town, plots);
  return plots;
}

/** A site (its place in the world's sites) as its region's land is made from, once the country has come (`Country.siteIn`). */
export const countrySiteIn = (at: number): SiteIn | null => shown.country?.siteIn(at) ?? null;

/** What the country's interface (`country/wired.ts`) asks of the drawing: whether the country is behind the yard, its marks over it, and what a site's plate says. */
export const joined: {
  /** The home whose orders the page shows, even when building at an outpost or visiting. */
  home: () => Site | undefined;
  behind: () => boolean;
  over: (p: Painter, corner: Pt) => void;
  /** Drawn last of the frame, over the yard and the names (the trap). */
  top: (p: Painter, corner: Pt) => void;
  /** The names to draw, best first; and what of the page they keep clear of (the status line, the card, the key). */
  labels: (world: World) => readonly Label[];
  clear: () => readonly DOMRect[];
  /** What a site's signpost says, whether somebody holds it (its gate is drawn over the yard), and whether a founder does. */
  sign: (site: Site) => { readonly text: string; readonly held: boolean; readonly founder: boolean };
  posts: ReadonlyMap<number, PostScene>;
  /** Drawn under the names, in the frame's pixels (`names`): a loading dock's way to a town (`country/pick.ts`). */
  under: (p: Painter, toScreen: (x: number, y: number) => Pt, unit: number) => void;
  /** Before the country is drawn: what changed of the marks painted into its kept tiles is said (`countryMarksMoved`). */
  before: () => void;
  /** The marks painted into the country's kept tiles below 8 pixels a tile (`CountryView.bake`); null for none. */
  bake: Bake | null;
} = {
  home: () => undefined,
  behind: () => true,
  over: () => undefined,
  top: () => undefined,
  labels: (world) => [
    ...world.towns.map((t) => ({ text: t.name, x: t.square.x + t.square.w / 2, y: t.square.y })),
    ...(TILE * framing.k >= 1 ? world.sites : [])
      .filter((s) => s.x !== place.x || s.y !== place.y)
      .map((s) => ({ text: s.name, x: s.x + s.w / 2, y: s.y + s.h / 2 })),
  ],
  clear: () => [],
  sign: (site) => ({ text: site.name, held: false, founder: false }),
  posts: new Map(),
  under: () => undefined,
  before: () => undefined,
  bake: null,
};

/** The view's tiles kept below 8 pixels a tile are painted with whatever `joined.bake` paints, as it is set. */
const bakeJoined: Bake = {
  key: () => joined.bake?.key() ?? "",
  draw: (gl, cam, w, h) => joined.bake?.draw(gl, cam, w, h),
};

/**
 * The names as the last frame placed them, the sites' signposts as it drew them close in (`signposts`), each in the
 * frame's pixels, and where those pixels lie on the page: the one place a press finds a sign (`signUnder`).
 */
export const named: {
  placed: readonly Placed[];
  posts: { readonly of: Named; readonly box: Box }[];
  roadside: { readonly site: Site; readonly box: Box }[];
  left: number;
  top: number;
  kx: number;
  ky: number;
} = {
  placed: [],
  posts: [],
  roadside: [],
  left: 0,
  top: 0,
  kx: 1,
  ky: 1,
};

/** Whether box `b` (left, top, width, height) holds the point (`x`, `y`). */
const holds = (b: Box | null, x: number, y: number): boolean =>
  b !== null && x >= b[0] && y >= b[1] && x < b[0] + b[2] && y < b[1] + b[3];

// Close to a gate, the same sign can be approached on foot in world pixels.
export function walkingSign(x: number, y: number): Site | undefined {
  return named.roadside.findLast((post) => holds(post.box, x, y))?.site;
}

/**
 * The name placed under a point of the page (CSS pixels), board or post, as the last frame drew it: the one drawn last
 * (on top) of those `which` keeps. What a sign shows is what a press on it finds, anywhere on it.
 */
export function placedUnder(x: number, y: number, which: (l: Placed) => boolean = () => true): Placed | null {
  const [px, py] = [(x - named.left) * named.kx, (y - named.top) * named.ky];
  return named.placed.findLast((l) => which(l) && (holds(l.board, px, py) || holds(l.post, px, py))) ?? null;
}

/** What the sign under a point of the page names (CSS pixels): a name placed over the map, or a site's signpost close in. */
export function signUnder(x: number, y: number): Named | null {
  const label = placedUnder(x, y, (l) => l.of !== undefined)?.of;
  if (label !== undefined) return label;
  const [px, py] = [(x - named.left) * named.kx, (y - named.top) * named.ky];
  return named.posts.findLast((p) => holds(p.box, px, py))?.of ?? null;
}

/**
 * Whether the page is the world: with the world open, wherever the painter can draw it (`drawable`, the graphics card's).
 * On the 2D painter a yard keeps to its own ground, bounded by it; a member choosing a home (`choosing`: a first one,
 * or one for a built yard on no site) has the country's interface all the same, as the choice is made on it.
 */
export const countryFor = (o: {
  readonly open: boolean;
  readonly drawable: boolean;
  readonly choosing: boolean;
}): boolean => o.open && (o.drawable || o.choosing);

export { linkTerrain } from "./view/country.ts";

/** Fetch the terrain while the yard art is being drawn. Leave the painter
 * alone until the first frame, when its camera and controls are in place. */
export function fetchCountry(waiting: () => boolean) {
  return loadPart(import("./country-data.ts"), "the map", waiting)
    .then((part) => part?.countryData())
    .then(
      (country) => ({ country }),
      (error: unknown) => ({ error }),
    );
}
export function askCountry(
  p: Painter,
  held: Scope,
  opened: (world: World) => unknown,
  failed: (e: unknown) => void,
  fetching: ReturnType<typeof fetchCountry>,
): void {
  warmTerrain(p);
  shown.asked = () => {
    void fetching
      .then(async (result) => {
        if ("error" in result) throw result.error;
        if (!result.country) return failed(null);
        const world = await openCountry(p, held, result.country);
        return opened(world);
      })
      .catch(failed);
  };
}

/** The world fetched and laid on the painter's card (again whenever the card is restored), the yard placed on its site. */
async function openCountry(p: Painter, held: Scope, country: Country): Promise<Grown> {
  const { world } = country;
  await makeCapital(country, held);
  const pictures = p.webgl ? await prepareTowns(world, held) : undefined;
  prepareTraps(p);
  const capital = world.towns.find((t) => t.kind === "capital") ?? world.towns[0];
  const near = (s: { x: number; y: number }): number =>
    capital ? Math.hypot(s.x - capital.square.x, s.y - capital.square.y) : 0;
  const site = world.sites.filter((s) => s.kind === "home").toSorted((a, b) => near(a) - near(b))[0];
  const win = windowFor(null, { x: site?.x ?? place.x, y: site?.y ?? place.y, w: 0, h: 0 }, 0);
  const first = win[0] === 0 && win[1] === 0 ? country.picturesOn(win) : null;
  const looks = await makeLooks(p, world, held, pictures, first?.region.size === SIZE ? first.pictures : undefined);
  if (site) Object.assign(place, { x: site.x, y: site.y });
  Object.assign(madeBox, country.made);
  shown.world = world;
  worldKnown.now = world;
  shown.country = country;
  const lay = (prepared?: Looks): void => {
    shown.view = null;
    p.custom((gl) => {
      const view = new CountryView(gl, country, place, prepared);
      view.bake = bakeJoined;
      shown.view = view;
    });
  };
  lay(looks);
  p.restored(lay);
  return world;
}

/** The country over the whole frame, under everything the yard draws, the picture's corner at `corner`; it opens at the first call (`askCountry`). */
export function drawCountry(p: Painter, corner: Pt): void {
  const go = shown.asked;
  shown.asked = null;
  go?.();
  const v = shown.view;
  const ready = v !== null && v.ready() && joined.behind();
  if (v !== null) v.baked = false;
  joined.before();
  if (ready) inWorld(p, corner, (_, cam, w, h) => v.draw(cam, w, h));
  joined.over(p, corner);
}

export function drawStreets(p: Painter, corner: Pt): void {
  if (countryShown()) drawCapital(p, corner);
}

/** Whether this frame's country came from tiles kept with the map's marks painted in: then only the marks not painted are drawn over it. */
export const countryBaked = (): boolean => shown.view?.baked === true;

/** The marks painted into the country's kept tiles changed on `boxes` of the world: the tiles there are made again. */
export const countryMarksMoved = (boxes: readonly { x: number; y: number; w: number; h: number }[]): void =>
  shown.view?.letMarksGo(boxes);

/** Each tile's site on the card, for the map's marks; undefined until the country is laid. */
export const countrySites = (): SiteTiles | undefined => shown.view?.sites;

/**
 * Whether the yard on `land` is drawn on its site with the country round it (`Art.sited`, its ground it has not cleared
 * left to the country): a site's land (a land record), only while the country is drawn, else that ground would show
 * nothing under it (a country not ready yet or that could not be made). A yard on no site's land is the forest's.
 */
export const yardOnCountry = (land: Pick<Land, "id">): boolean => land.id !== undefined && countryShown();

/**
 * Whether a yard's own gate is drawn (`art.m.gate`, and its lamp): where the yard is alone, in a fence that runs across.
 * On the country the site's own gate stands where the yard's is (`signposts`); a site's gate on its west or east side has
 * none of the yard's own.
 */
export const gateDrawn = (L: {
  readonly yard: Pick<Yard, "land">;
  readonly gate: { readonly out: readonly [number, number] };
}): boolean => !yardOnCountry(L.yard.land) && L.gate.out[0] === 0;

/** Whether the country is drawn behind the yard this frame (its view made, and behind as the Map or a home asks). */
export const countryShown = (): boolean => shown.view?.ready() === true && joined.behind();

/** What is drawn over everything else of the frame (`joined.top`), the picture's corner at `corner`. */
export function drawCountryTop(p: Painter, corner: Pt): void {
  if (shown.view?.ready() === true && joined.behind()) joined.top(p, corner);
  overCapital(p, corner);
}

/** The country's name plates over the yards on their sites (`drawCountry` lays the country under them); out where the yard is its plan, its signposts too. */
export function drawCountryNames(p: Painter, corner: Pt): void {
  if (city.walk?.reveal && !city.walk.map) {
    named.placed = [];
    named.roadside.length = 0;
    return;
  }
  const v = shown.view;
  if (v === null || !v.ready() || !joined.behind()) return;
  // Close in they stand among the yard's things (`standSignposts`).
  if (framing.k < 1) {
    named.roadside.length = 0;
    signposts(corner, framing.k, { w: p.canvas.width, h: p.canvas.height }, (s, x, y, by) =>
      p.stretch(s.c, x - s.ax * by, y - s.ay * by, s.c.width * by, s.c.height * by),
    );
  }
  names(p, corner);
}

/** A picture of the country's among the yard's: its foot in the frame's pixels from its corner, the frame's pixels to one of its own, and how near it stands (the yard's pixels down; a sign over all). */
type Lay = (s: Sprite, x: number, y: number, by: number, near: number) => void;

/** How near a sign stands: over all that stands, as a name is never under what moves. */
const OVER_ALL = 1e9;

/** Close in, each signpost and held gate in a frame `view` large whose corner is `corner`, the view `z` screen pixels to a yard's pixel: listed among what stands (`lay`). */
export function standSignposts(
  corner: Pt,
  z: number,
  view: { readonly w: number; readonly h: number },
  lay: Lay,
): void {
  named.roadside.length = 0;
  if (shown.view?.ready() === true && joined.behind()) signposts(corner, z, view, lay);
}

/** Where a site's signpost stands, in tiles, its board `half` tiles either side of its post: beside its gate, clear of its spur (two tiles across); on a west or east side, inside the fence, the board over the plot, not the lane. */
export function signpostAt(s: Site, half: number): Pt {
  const { x, y } = s.gate;
  if (s.faces === "s") return { x: x + 1.2 + half, y: y + 1 };
  if (s.faces === "n") return { x: x + 1.2 + half, y: y - 0.2 };
  return { x: s.faces === "w" ? x + 0.4 + half : x - 0.4 - half, y: y - 1.3 };
}

export function gateView(
  focus: Pt,
  feet: Pt,
  [x, y, w, h]: Box,
  half: { w: number; h: number },
  pad: number,
  distance: number,
): Pt {
  const amount = clamp((96 - distance) / (96 - 33), 0, 1);
  if (!amount) return focus;
  function adjust(aim: number, foot: number, side: number, start: number, size: number) {
    const space = side - pad;
    if (space <= 0 || size > 2 * space) return aim;
    const limit = side * 0.68;
    const target = clamp(clamp(aim, start + size - space, start + space), foot - limit, foot + limit);
    return aim + (target - aim) * amount;
  }
  return { x: adjust(focus.x, feet.x, half.w, x, w), y: adjust(focus.y, feet.y, half.h, y, h) };
}

export function entranceView(
  site: Site,
  home: { w: number; h: number },
  sign: { width: number; height: number },
  room: { w: number; h: number },
  tile: number,
  dpr: number,
): Pt {
  const { yard, gate } = site;
  const words = Math.max(1, Math.round(dpr * 1.5));
  const z = (tile * dpr) / TILE;
  const by = (z < 1 ? words / z : signSize(words, z)) / TILE;
  const half = Math.floor(sign.width / 2) * by;
  const post = signpostAt(site, half);
  function frame(g: number, start: number, wide: number, need: number, low: number, high: number, span: number) {
    const side = Math.min(wide, need) / 2;
    const centre = clamp(g, start + side, start + wide - side);
    const from = Math.min(g - 1.5, low);
    const to = Math.max(g + 1.5, high);
    const space = (span / 2 - 6) / tile;
    return to - from > 2 * space ? (from + to) / 2 : clamp(centre, to - space, from + space);
  }
  return {
    x: frame(gate.x, yard.x, yard.w, home.w, post.x - half, post.x + sign.width * by - half, room.w),
    y: frame(gate.y, yard.y, yard.h, home.h, post.y - sign.height * by, post.y, room.h),
  };
}

const pictures: { arch: Sprite | null; post: Sprite | null } = { arch: null, post: null };

/**
 * From `SIGNPOSTS_FROM` in, each site's signpost by its gate, saying whose it is (`joined.sign`); and at a held
 * site's gate, over its yard, the Works' gate (`gate`), or on its west or east side its two posts. A free
 * site's gate is in its fence (`view/country.ts`). A gate is a pixel to a yard's pixel; a sign's words are no
 * smaller than the page's (`signSize`), as large as them out where the yard is its plan, as a label's.
 */
function signposts(corner: Pt, z: number, view: { readonly w: number; readonly h: number }, lay: Lay): void {
  named.posts = [];
  const world = shown.world;
  if (!world || !signsAt(z)) return;
  const words = Math.max(1, Math.round((window.devicePixelRatio || 1) * 1.5));
  // The frame's pixels to a yard's: one close in, the zoom out at the plan's steps.
  const fk = framing.k;
  const by = fk < 1 ? words : signSize(words, z);
  const put = (s: Sprite, x: number, y: number, k: number, near: number): void => {
    const [fx, fy] = [((x - place.x) * TILE - corner.x) * fk, ((y - place.y) * TILE - corner.y) * fk];
    const [l, t] = [fx - s.ax * k, fy - s.ay * k];
    if (l + s.c.width * k > 0 && t + s.c.height * k > 0 && l < view.w && t < view.h) lay(s, fx, fy, k, near);
  };
  for (const site of world.sites) {
    const g = site.gate;
    // Nothing of a site far from the frame is asked for: its sign's words are a picture of their own.
    const [gx, gy] = [((g.x - place.x) * TILE - corner.x) * fk, ((g.y - place.y) * TILE - corner.y) * fk];
    if (gx < -view.w || gy < -view.h || gx > 2 * view.w || gy > 2 * view.h) continue;
    const { text, held, founder } = joined.sign(site);
    if (held && (site.faces === "n" || site.faces === "s"))
      put((pictures.arch ??= gate()), g.x, g.y, fk, (g.y - place.y) * TILE);
    else if (held)
      for (const dy of [-1.05, 1.3])
        put((pictures.post ??= gatePost()), g.x, g.y + dy, fk, (g.y + dy - place.y) * TILE);
    // A founder's sign flies the founder's banner over its board.
    const s = gateSign(text, true, founder);
    const at = signpostAt(site, (s.ax * by) / fk / TILE);
    put(s, at.x, at.y, by, OVER_ALL + (at.y - place.y) * TILE);
    if (city.walk) {
      const k = by / fk;
      named.roadside.push({
        site,
        box: [at.x * TILE - s.ax * k, at.y * TILE - s.ay * k, s.c.width * k, s.c.height * k],
      });
    }
    // Where it stands, for a press on it (`signUnder`).
    const [fx, fy] = [((at.x - place.x) * TILE - corner.x) * fk, ((at.y - place.y) * TILE - corner.y) * fk];
    named.posts.push({ of: { site: site.id }, box: [fx - s.ax * by, fy - s.ay * by, s.c.width * by, s.c.height * by] });
  }
}

/** Tiles along a side of a cell of the grid the sites' names are found by (`labelIndex`). */
const LABEL_CELL = 64;

/** The cell of the grid a point in tiles is in (`LABEL_CELL`). */
const cellOf = (x: number, y: number): number => Math.floor(y / LABEL_CELL) * 4096 + Math.floor(x / LABEL_CELL);

/** A list of labels as the names are placed from it: each one's size, the widest name of each kind, and where each site's name stands. */
interface LabelIndex {
  readonly sizes: ReadonlyMap<Label, LabelSize>;
  readonly widest: { readonly held: number; readonly free: number };
  /** The labels, in the list's order, of those that are not a site's name and those of sites' names that stand in a box of tiles. */
  within(x0: number, y0: number, x1: number, y1: number): readonly Label[];
}
const indexed: { labels: readonly Label[] | null; k: number; index: LabelIndex | null } = {
  labels: null,
  k: 0,
  index: null,
};

/**
 * The index of the labels the names are placed from, made again only when the list (`joined.labels` keeps the same one
 * while what it says holds) or the signs' size changes: a frame then sizes and places only the labels on the screen.
 */
export function labelIndex(labels: readonly Label[], k: number, sizeOf: (l: Label) => LabelSize): LabelIndex {
  if (indexed.labels === labels && indexed.k === k && indexed.index !== null) return indexed.index;
  const sizes = new Map(labels.map((l) => [l, sizeOf(l)] as const));
  const cells = new Map<number, number[]>();
  const always: number[] = [];
  labels.forEach((l, n) => {
    // A site's name stands only at its foot; any other label may stand elsewhere (`Label.otherwise`), so it is always tried.
    if (l.room === undefined || l.otherwise !== undefined) always.push(n);
    else {
      const key = cellOf(l.x, l.y);
      const at = cells.get(key);
      if (at === undefined) cells.set(key, [n]);
      else at.push(n);
    }
  });
  const index: LabelIndex = {
    sizes,
    widest: widestOf(labels, (l) => sizes.get(l) ?? sizeOf(l)),
    within(x0, y0, x1, y1) {
      const found = [...always];
      for (let j = Math.floor(y0 / LABEL_CELL); j <= Math.floor(y1 / LABEL_CELL); j++)
        for (let i = Math.floor(x0 / LABEL_CELL); i <= Math.floor(x1 / LABEL_CELL); i++)
          found.push(...(cells.get(cellOf(i * LABEL_CELL, j * LABEL_CELL)) ?? []));
      return found.toSorted((a, b) => a - b).flatMap((n) => labels[n] ?? []);
    },
  };
  Object.assign(indexed, { labels, k, index });
  return index;
}

/**
 * The names over the country, in the yard's own sign (`gateSign`), placed by `placeLabels` in the order
 * `joined.labels` gives them, clear of what `joined.clear` keeps clear. Close in, a pixel of the sign to the yard's;
 * out where the yard is its plan, a whole number of times enlarged, as large as the page's words.
 */
function names(p: Painter, corner: Pt): void {
  const world = shown.world;
  if (!world) return;
  const k = framing.k < 1 ? Math.max(1, Math.round((window.devicePixelRatio || 1) * 1.5)) : 1;
  // In the painter's own units (the canvas's pixels over its scale), as the signs are placed and drawn.
  const [W, H] = [p.canvas.width / p.scale, p.canvas.height / p.scale];
  // Only a panel to keep clear of or a label to press needs the canvas's place on the page this frame.
  const measure = () => {
    const { left, top, width, height } = p.canvas.getBoundingClientRect();
    return { left, top, kx: W / (width || 1), ky: H / (height || 1) };
  };
  const panels = joined.clear();
  const page = panels.length ? measure() : null;
  const clear = page
    ? panels.map((r): Box => [
        (r.left - page.left) * page.kx,
        (r.top - page.top) * page.ky,
        r.width * page.kx,
        r.height * page.ky,
      ])
    : [];
  const pole = signPost();
  // As the whole sign stands (`gateSign`): its board, then its post down to the foot; a board of its own on the same post.
  const sizeOf = (l: Label): LabelSize => {
    const board = signBounds(l.text, l.sign);
    // Take one step off a large sign when the full board has nowhere to stand.
    const by = l.scale === "compact" ? (k > 2 ? k - 1 : k) : (l.scale ?? k);
    return {
      w: board.width * by,
      h: board.height * by,
      ax: board.ax * by,
      post: board.post * by,
      postW: pole.c.width * by,
      postX: -pole.ax * by,
    };
  };
  const toScreen = (x: number, y: number): Pt => ({
    x: Math.round(((x - place.x) * TILE - corner.x) * framing.k),
    y: Math.round(((y - place.y) * TILE - corner.y) * framing.k),
  });
  const feet = city.walk?.body;
  const screen = {
    w: W,
    h: H,
    clear,
    pxPerTile: TILE * framing.k,
    ...(feet ? { walker: walkerBounds(toScreen(feet.drawX / TILE, feet.drawY / TILE), k, framing.k) } : {}),
  };
  joined.under(p, toScreen, k);
  // The labels whose foot may be on the screen, in their order, each one's size worked out once for the list.
  const index = labelIndex(joined.labels(world), k, sizeOf);
  const tile = TILE * framing.k;
  const [x0, y0] = [place.x + corner.x / TILE, place.y + corner.y / TILE];
  const onScreen = index.within(x0 - 1, y0 - 1, x0 + W / tile + 1, y0 + H / tile + 1);
  const sized = (l: Label): LabelSize => index.sizes.get(l) ?? sizeOf(l);
  const placed = placeLabels(onScreen, screen, sized, toScreen, index.widest);
  for (const l of placed) {
    p.stretch(l.sign ?? gateSign(l.text, false).c, ...l.board);
    // Over the board's edge, as the whole sign's post runs, and to its own edge past the foot.
    if (l.post) p.stretch(pole.c, l.post[0], l.post[1] - k, l.post[2], l.post[3] + 2 * k);
  }
  named.placed = placed;
  // Where the canvas lies on the page, for a press on a name or a signpost (`signUnder`).
  if (placed.length || named.posts.length) Object.assign(named, page ?? measure());
}

/** Room for the body, or its pin below street scale, including its tap target. */
export function walkerBounds(foot: Pt, sign: number, scale: number): Box {
  const x = Math.max(8 * sign, 10 * scale);
  const y = Math.max(8 * sign, 26 * scale);
  return [foot.x - x, foot.y - y, 2 * x, y + 6 * sign];
}
