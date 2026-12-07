/**
 * The country round a yard on its site (`docs/COUNTRY.md`, section 11). It opens for a yard whose land
 * is a land record (`Land.id`) on a site Leaf knows (`siteOf`, `site.ts`), on a Leaf that has the country's
 * plan (`openCountry`); any other yard opens alone, as before, and nothing of the country is fetched.
 * It opens too round a member with no yard there (`wander.ts`), whose yard with no land lies at the
 * country's corner; and when they take a home where they stand, the yard on its site comes to run in
 * it (`settle`), the page's places moving with it (`origin.ts`).
 *
 * Open, the page's space stays the running yard's pixels, and `origin.ts` says where its corner lies
 * in the country. The floor paints the country's ground with the yard's laid over it
 * (`art/sited.ts`); the camera may travel anywhere over the country (`camera.ts` works out its bounds: the yard's box bounds
 * nothing), and zoom out as far as the floor's window allows; each frame asks the region for the land the view
 * shows and takes in what came (`step`); and what stands on the country's land (trees, a town's
 * houses and lamps, boulders) is drawn among the yard's pieces, and its lights with the yard's
 * (`standing`), but on the yard's own plots, which are the yard's to draw.
 */
import { townPart } from "@sequoia-leaf/country";
import { type Land, NONE, outpostRefusal } from "@sequoia-leaf/factory";
import { REGION } from "@sequoia-leaf/land";

import { TILE } from "./art/belts.ts";
import { countryPictures, pictureOf } from "./art/country/sprites.ts";
import { type Stand, standingIn } from "./art/country/standing.ts";
import type { Sprite } from "./art/pal.ts";
import { type Laid, type SitedGround, sitedGround } from "./art/sited.ts";
import { askAhead, type CountryRegion, openCountry, PARTS_MS, type PartsNet } from "./country.ts";
import { CountrySolid } from "./figure/solid.ts";
import type { Box, GroundSource } from "./ground-source.ts";
import { homesOn } from "./home/routes.ts";
import type { Light } from "./lamplight.ts";
import { CountryFar, countryFar } from "./map/country.ts";
import { fromCountry, runAt, toCountry } from "./origin.ts";
import { type Site, siteOf } from "./site.ts";
import { S } from "./state.ts";

/** Tiles round the view whose land is asked for: a town's part comes before the view reaches its lanes. */
const WANTED = 160;
/** How far past the view what stands is found at once, in art pixels: found again only once the view leaves that box. */
const AROUND = 256;

/** What stands in the country round the view: each thing in the page's pixels (its foot), and the lights among them. */
export interface Round {
  readonly things: readonly Stand[];
  readonly lights: readonly Light[];
}

export interface Countryside {
  readonly region: CountryRegion;
  /** The country's ground with the running yard's laid over it: laid again for a yard that comes to run (`settle`). */
  readonly ground: SitedGround;
  /** What is solid in the country, for you out of your gate (`figure/out.ts`). */
  readonly solid: CountrySolid;
  /** A frame: asks for the land a view of the page shows, and takes in a little of what came. */
  step(view: Box): void;
  /** Whether the land the view last stepped showed is all in the plan and taken in: what a player needs first has come (`main.ts`, the far maps wait for it). */
  readonly nearIn: boolean;
  /** What stands in the country round a view of the page, not on the plots of the yard or the neighbours' laid, far to near. */
  round(view: Box): Round;
  /**
   * The neighbours' lands held still (`stills/`), each with its corner in the country: laid over the
   * ground (and again over the ground a yard that comes to run brings, `settle`), and what stands of
   * the country on their plots is theirs to draw.
   */
  lay(lands: readonly Laid[]): void;
  /**
   * The yard on `land`, on `site`, runs from now (a home taken where you stand): the page's places
   * become its pixels (`runAt`), its ground is laid in the country, and the far map marks your home.
   */
  settle(land: Land, site: Site): void;
  /**
   * Another of your yards, on `land` whose corner lies at `corner` in the country (art pixels), runs
   * from now (you stepped onto its land, `yours.ts`): the page's places become its pixels (`runAt`), and
   * the ground, the same source, runs it (`SitedGround.run`), so nothing of it is painted again.
   */
  run(land: Land, corner: { readonly x: number; readonly y: number }): void;
  /**
   * The country is the page's (`countryside()`, the far map): at once for a page that opened in it; for
   * a yard drawn before it (`sited`), as you come out into it (`come-out.ts`), so that everything of the
   * map turns on in that one moment.
   */
  arrive(): void;
}

/** Whether a place of a land (its own pixels) is on one of its plots. */
function onPlots(l: Land, x: number, y: number): boolean {
  const [tx, ty] = [Math.floor(x / TILE), Math.floor(y / TILE)];
  return tx >= 0 && ty >= 0 && tx < l.w && ty < l.h && (l.plot[ty * l.w + tx] ?? NONE) !== NONE;
}

/** The pictures of what stands in the country, drawn the first time a yard on its site asks. */
const drawn: { pics: ReturnType<typeof countryPictures> | null } = { pics: null };

/**
 * The country whose stands and lights are drawn over `ground`, the ground the page draws: the page's;
 * else one opened round a yard drawn on its site, before you come out into it, where `ground` is its
 * own: what stands comes in with its ground, never over a yard alone's (the country not had meanwhile).
 */
const roundOf = (ground: GroundSource): Countryside | null =>
  opened.now ?? (before.now !== null && before.now.ground === ground ? before.now : null);

/** Lists what stands in the country round a view of the page (`stand`, its foot from the view's corner), among the yard's own, over the ground the page draws. */
export function standsRound(
  view: Box,
  ground: GroundSource,
  stand: (s: Sprite, x: number, y: number, z: number) => void,
): void {
  const round = roundOf(ground)?.round(view);
  if (round === undefined) return;
  drawn.pics ??= countryPictures();
  for (const s of round.things) {
    const pic = pictureOf(drawn.pics, s);
    const [x, y] = [s.x - view.x, s.y - view.y];
    if (pic && x > -80 && x < view.w + 80 && y > -8 && y < view.h + 80) stand(pic, x, y, s.y);
  }
}

/** The lights of a town's lamps and windows round a view of the page, in the page's pixels, over the ground the page draws: with the yard's own (`eachLamp`). */
export function lightsRound(view: Box, ground: GroundSource, emit: (l: Light) => void): void {
  for (const l of roundOf(ground)?.round(view).lights ?? []) emit(l);
}

/** The whole country, in the page's pixels: the camera's bounds round a yard on its site, where the yard's box bounds nothing. */
export function countryFrame(): Box {
  const edge = fromCountry(0, 0);
  return { x: edge.x, y: edge.y, w: REGION * TILE, h: REGION * TILE };
}

/** The country round the running yard, once it has opened; null for a yard alone. */
const opened: { now: Countryside | null } = { now: null };
/** The country opened round a yard drawn on its site, before it is the page's (`arrive`). */
const before: { now: Countryside | null } = { now: null };
export const countryside = (): Countryside | null => opened.now;

/** The running yard's corner in the country: its site's box's, or the country's own for a yard with no land (`wander.ts`). */
const cornerOf = (site: Site | null): { x: number; y: number } =>
  site === null ? { x: 0, y: 0 } : { x: site.box.x * TILE, y: site.box.y * TILE };

/** Asks for the land a view of the page shows and takes in a little of what came; says whether all of it is in the plan and taken in. */
function stepNear(region: CountryRegion, view: Box): boolean {
  const at = toCountry(view.x, view.y);
  const [tx, ty] = [Math.floor(at.x / TILE), Math.floor(at.y / TILE)];
  const [x1, y1] = [tx + Math.ceil(view.w / TILE) + WANTED, ty + Math.ceil(view.h / TILE) + WANTED];
  const all = region.want({ x0: tx - WANTED, y0: ty - WANTED, x1, y1 });
  region.work(PARTS_MS);
  return all && !region.taking;
}

/** Whether you may take no outpost now (as many as may be taken, or your tier's commission not done; the rules' own refusal): an outpost town's free sites are not for you then. */
function outpostsShut(): boolean {
  const no = outpostRefusal(S.home, Number.POSITIVE_INFINITY);
  return no?.code === "too_many" || no?.code === "not_yet";
}

/** A yard on its site before the country round it is open: the site, and the yard's ground, the country plain round it till the country comes. */
export interface Sited {
  readonly site: Site;
  readonly ground: SitedGround;
}

/**
 * Where a yard on `land` stands in the country, known before the country is open (one question to
 * Leaf, where the country waits on its waters): its site, the page's places put on it (`origin.ts`),
 * and its ground, the country plain round it till `openCountryside` lays the country in. Null for a
 * yard that stands alone.
 */
export async function siteYard(land: Land, net: PartsNet): Promise<Sited | null> {
  const site = await siteOf(land);
  if (site === null) return null;
  runAt(cornerOf(site));
  // The near view at a home or an outpost needs its town's part: asked now, beside the waters.
  if (site.kind !== "estate") askAhead(net, townPart(site.town));
  return { site, ground: sitedGround(null, land) };
}

/** What a countryside keeps: the land that runs, its ground, the box what stands was found for and what stands there, the lands laid, and whether the view's land is in. */
interface Kept {
  land: Land;
  ground: SitedGround;
  box: Box | null;
  round: Round;
  laid: Parameters<Countryside["lay"]>[0];
  nearIn: boolean;
}

/** What a countryside opens on: the site (asked for unless `sited` says it), the region from Leaf, and the ground, which takes the country in. */
async function openedOn(land: Land, net: PartsNet, yardless: boolean, sited: Sited | null) {
  const site = sited?.site ?? (yardless ? null : await siteOf(land));
  if (site === null && !yardless) return null;
  const region = await openCountry(net);
  if (region === null) return null;
  if (sited === null) runAt(cornerOf(site));
  const ground = sited?.ground ?? sitedGround(null, land);
  ground.countryCame(region.region);
  return { site, region, ground };
}

/**
 * The country round a yard on `land`, opened from Leaf; null for a yard that stands alone. With
 * `yardless`, round a member with no yard there. With `sited` (`siteYard`), round a yard already
 * drawn on its site: its ground takes the country in as it comes, and nothing is asked again.
 */
export async function openCountryside(
  land: Land,
  net: PartsNet,
  yardless = false,
  sited: Sited | null = null,
): Promise<Countryside | null> {
  const on = await openedOn(land, net, yardless, sited);
  if (on === null) return null;
  const { site, region, ground } = on;
  const far = new CountryFar(region, site, net, homesOn());
  far.outpostsShut = outpostsShut;
  const solid = new CountrySolid(region.region);
  // The walking solid's feet are made by the land's workers: no search a press starts makes land on the page's thread.
  solid.makeWith({ feet: (bx, by) => far.feet(bx, by) });
  const kept: Kept = {
    land,
    ground,
    box: null,
    round: { things: [], lights: [] },
    laid: [],
    nearIn: false,
  };
  /** Whether a foot (the country's pixels) is on one of the plots of the yard, or of a neighbour's laid. */
  const onYard = (x: number, y: number): boolean => {
    const at = fromCountry(x, y);
    return onPlots(kept.land, at.x, at.y) || kept.laid.some((l) => onPlots(l.land, x - l.at.x, y - l.at.y));
  };
  const now: Countryside = {
    region,
    get ground() {
      return kept.ground;
    },
    get nearIn() {
      return kept.nearIn;
    },
    solid,
    lay(lands) {
      kept.laid = lands;
      kept.box = null;
      kept.ground.lay(lands);
    },
    settle(l, s) {
      runAt(cornerOf(s));
      Object.assign(kept, { land: l, ground: sitedGround(region.region, l), box: null });
      // The neighbours' lands already laid, over the new ground too.
      kept.ground.lay(kept.laid);
      countryFar.now?.home(s);
    },
    arrive() {
      countryFar.now = far;
      opened.now = now;
      before.now = null;
    },
    run(l, corner) {
      runAt(corner);
      kept.land = l;
      kept.box = null;
      kept.ground.run(l);
    },
    step(view) {
      kept.nearIn = stepNear(region, view);
    },
    round(view) {
      const b = kept.box;
      if (b && view.x >= b.x && view.y >= b.y && view.x + view.w <= b.x + b.w && view.y + view.h <= b.y + b.h)
        return kept.round;
      const box = { x: view.x - AROUND, y: view.y - AROUND, w: view.w + AROUND * 2, h: view.h + AROUND * 2 };
      const at = toCountry(box.x, box.y);
      const found = standingIn(region.region, { x: at.x, y: at.y, w: box.w, h: box.h });
      const o = toCountry(0, 0);
      kept.box = box;
      kept.round = {
        things: found.things
          .filter((s) => !onYard(s.x, s.y))
          .map((s) => ({ list: s.list, n: s.n, x: s.x - o.x, y: s.y - o.y }))
          .toSorted((a, z) => a.y - z.y),
        lights: found.lights
          .filter((l) => !onYard(l.x, l.y))
          .map((l) => ({ x: l.x - o.x, y: l.y - o.y, r: l.r, power: l.power, reach: l.reach })),
      };
      return kept.round;
    },
  };
  region.came((box) => {
    now.ground.changed(box);
    solid.changed(box);
    kept.box = null;
  });
  if (sited === null) now.arrive();
  else before.now = now;
  return now;
}
