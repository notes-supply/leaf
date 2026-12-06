/**
 * The country round a yard on its site (`docs/COUNTRY.md`, section 11). It opens for a yard whose land
 * is a land record (`Land.id`) on a site Leaf knows (`siteOf`, `site.ts`), on a Leaf that has the country's
 * plan (`openCountry`); any other yard opens alone, as before, and nothing of the country is fetched.
 *
 * Open, the page's space stays the running yard's pixels, and `origin.ts` says where its corner lies
 * in the country. The floor paints the country's ground with the yard's laid over it
 * (`art/sited.ts`); the camera may travel over the site's box and the country round it (`frame`), and
 * zoom out as far as the floor's window allows; each frame asks the region for the land the view
 * shows and takes in what came (`step`); and what stands on the country's land (trees, a town's
 * houses and lamps, boulders) is drawn among the yard's pieces, and its lights with the yard's
 * (`standing`), but on the yard's own plots, which are the yard's to draw.
 */
import { type Land, NONE } from "@sequoia-leaf/factory";
import type { Pt } from "@sequoia-leaf/kit/util.ts";

import { TILE } from "./art/belts.ts";
import { countryPictures, pictureOf } from "./art/country/sprites.ts";
import { type Stand, standingIn } from "./art/country/standing.ts";
import type { Sprite } from "./art/pal.ts";
import { type SitedGround, sitedGround } from "./art/sited.ts";
import { type CountryRegion, openCountry, PARTS_MS, type PartsNet } from "./country.ts";
import { CountrySolid } from "./figure/solid.ts";
import type { Box } from "./ground-source.ts";
import type { Light } from "./lamplight.ts";
import { fromCountry, runAt, toCountry } from "./origin.ts";
import { siteOf } from "./site.ts";

/** How far past the site's box the camera may travel, in art pixels: forty tiles of the country round it. */
const LOOK_OUT = 640;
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
  readonly ground: SitedGround;
  /** What is solid in the country, for you out of your gate (`figure/out.ts`). */
  readonly solid: CountrySolid;
  /** The box the camera may travel: the site's box and the country round it, and round you wherever you are (`around`). */
  readonly frame: Box;
  /** You are at a place (the page's): the camera may travel round it too, as far as round the site. */
  around(p: Pt): void;
  /** A frame: asks for the land a view of the page shows, and takes in a little of what came. */
  step(view: Box): void;
  /** What stands in the country round a view of the page, not on the yard's plots, far to near. */
  round(view: Box): Round;
}

/** The pictures of what stands in the country, drawn the first time a yard on its site asks. */
const drawn: { pics: ReturnType<typeof countryPictures> | null } = { pics: null };

/** Lists what stands in the country round a view of the page (`stand`, its foot from the view's corner), among the yard's own. */
export function standsRound(view: Box, stand: (s: Sprite, x: number, y: number, z: number) => void): void {
  const round = opened.now?.round(view);
  if (round === undefined) return;
  drawn.pics ??= countryPictures();
  for (const s of round.things) {
    const pic = pictureOf(drawn.pics, s);
    const [x, y] = [s.x - view.x, s.y - view.y];
    if (pic && x > -80 && x < view.w + 80 && y > -8 && y < view.h + 80) stand(pic, x, y, s.y);
  }
}

/** The lights of a town's lamps and windows round a view of the page, in the page's pixels: with the yard's own (`eachLamp`). */
export function lightsRound(view: Box, emit: (l: Light) => void): void {
  for (const l of opened.now?.round(view).lights ?? []) emit(l);
}

/** The country round the running yard, once it has opened; null for a yard alone. */
const opened: { now: Countryside | null } = { now: null };
export const countryside = (): Countryside | null => opened.now;

/** The country round a yard on `land`, opened from Leaf; null for a yard that stands alone. */
export async function openCountryside(land: Land, net: PartsNet): Promise<Countryside | null> {
  const site = await siteOf(land);
  if (site === null) return null;
  const corner = { x: site.box.x * TILE, y: site.box.y * TILE };
  const region = await openCountry(net);
  if (region === null) return null;
  runAt(corner);
  const ground = sitedGround(region.region, land);
  const solid = new CountrySolid(region.region);
  const kept: { box: Box | null; round: Round } = { box: null, round: { things: [], lights: [] } };
  region.came((box) => {
    ground.changed(box);
    solid.changed(box);
    kept.box = null;
  });
  const round = { x: -LOOK_OUT, y: -LOOK_OUT, w: land.w * TILE + LOOK_OUT * 2, h: land.h * TILE + LOOK_OUT * 2 };
  const frame = { ...round };
  /** Whether a foot (the country's pixels) is on one of the yard's plots. */
  const onYard = (x: number, y: number): boolean => {
    const at = fromCountry(x, y);
    const [tx, ty] = [Math.floor(at.x / TILE), Math.floor(at.y / TILE)];
    return tx >= 0 && ty >= 0 && tx < land.w && ty < land.h && (land.plot[ty * land.w + tx] ?? NONE) !== NONE;
  };
  opened.now = {
    region,
    ground,
    solid,
    frame,
    around(p) {
      const [x0, y0] = [Math.min(round.x, p.x - LOOK_OUT), Math.min(round.y, p.y - LOOK_OUT)];
      const [x1, y1] = [Math.max(round.x + round.w, p.x + LOOK_OUT), Math.max(round.y + round.h, p.y + LOOK_OUT)];
      Object.assign(frame, { x: x0, y: y0, w: x1 - x0, h: y1 - y0 });
    },
    step(view) {
      const at = toCountry(view.x, view.y);
      const [tx, ty] = [Math.floor(at.x / TILE), Math.floor(at.y / TILE)];
      const [x1, y1] = [tx + Math.ceil(view.w / TILE) + WANTED, ty + Math.ceil(view.h / TILE) + WANTED];
      region.want({ x0: tx - WANTED, y0: ty - WANTED, x1, y1 });
      region.work(PARTS_MS);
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
  return opened.now;
}
