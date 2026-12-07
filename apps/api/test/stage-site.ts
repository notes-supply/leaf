/**
 * Tester's yard placed on a real home site of the country's capital, for the Works' page in the
 * country (`stage-works.ts`, `{ place: { site } }` or `{ place: { near } }`): the site's land made by
 * the country's own rule (`siteLand`, `homeRule` for the plots the yard has reached), kept as Leaf
 * keeps a land record, and the yard placed on it (`placeOn`). The play server opens the region from
 * the plan's parts it serves (`play.ts --country <parts>`), once. No claim is kept, so Leaf's word by
 * the land record's id is none: the page is told by the review page, which asks the play server for
 * the site its member's yard was last placed on (`lastPlaced`, `GET /test/play/works/site`).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { COUNTRY_SEED, holds, homeRule, siteLand, STARTER } from "@sequoia-leaf/country";
import {
  build,
  CRATE,
  goal,
  LAND,
  landFromRecord,
  landText,
  placeOn,
  PYLON,
  reopen,
  type Yard,
} from "@sequoia-leaf/factory";
import { openRegion, type Parcel, readBase, readTown, readWaters, type Region } from "@sequoia-leaf/land";
import { codeMark, keptName } from "@sequoia-leaf/land/cache";
import { Effect } from "effect";

import { LandRecords } from "../src/play/lands.ts";

/**
 * A site placed on, as the page reads Leaf's word by a land record's id (`site.ts`): its number in the
 * plan, its kind and town, its box and gate in tiles of the country, and its owner's name.
 */
export interface Sited {
  readonly site: number;
  readonly kind: "home";
  readonly town: number;
  readonly box: { readonly x: number; readonly y: number; readonly w: number; readonly h: number };
  readonly gate: { readonly x: number; readonly y: number };
  readonly owner: string;
}

/** The site each member's yard was last placed on, by their id, for their page to be told (`GET /test/play/works/site`). */
export const lastPlaced = new Map<string, Sited>();

/**
 * Which site: by its number, the nth nearest the capital's square (0 the nearest) of those that
 * hold the yard, or the one nearest another site (`beside`, a neighbour's); and, for looking at the
 * land past the stamp, `open` (its natural plots are for sale: the goals that open steps 5 and 6
 * done) and `own` (that many natural plots, nearest the depot, bought and cleared, a few crates and
 * a pylon built on the first).
 */
export type Which = ({ readonly site: number } | { readonly near: number } | { readonly beside: number }) & {
  readonly open?: boolean;
  readonly own?: number;
};

const regions = new Map<string, Region>();

/** The capital's region from the plan's parts in a folder, with the capital's own part. */
export function capitalIn(dir: string): Region {
  const had = regions.get(dir);
  if (had) return had;
  const part = (name: string): Uint8Array =>
    new Uint8Array(readFileSync(join(dir, keptName(STARTER, COUNTRY_SEED, name, codeMark()))));
  const region = openRegion(STARTER, COUNTRY_SEED, {
    base: readBase(part("base")),
    waters: readWaters(part("waters"), COUNTRY_SEED),
    works: false,
  });
  region.layout.addTown(readTown(part("town-0")));
  regions.set(dir, region);
  return region;
}

/**
 * The capital's region with the parts of the towns `sites` lie in added (`country-routes.ts`): the
 * towns nearest the capital first, each read only while a site is still not in the plan, so a route
 * between the capital's own sites reads no other town's part.
 */
export function townsFor(dir: string, sites: readonly number[]): Region {
  const region = capitalIn(dir);
  const plan = region.layout;
  const capital = plan.towns[0] ?? { x: 0, y: 0 };
  const near = plan.towns.toSorted(
    (a, b) => Math.hypot(a.x - capital.x, a.y - capital.y) - Math.hypot(b.x - capital.x, b.y - capital.y),
  );
  for (const t of near) {
    if (sites.every((n) => plan.site(n) !== undefined)) break;
    if (plan.townPartKnown(t.id) !== undefined) continue;
    const name = keptName(STARTER, COUNTRY_SEED, `town-${t.id}`, codeMark());
    plan.addTown(readTown(new Uint8Array(readFileSync(join(dir, name)))));
  }
  return region;
}

/** The capital's region with every town's part added, for a review that needs them all: once. */
export function everyTownIn(dir: string): Region {
  const region = capitalIn(dir);
  for (const t of region.layout.towns) {
    if (region.layout.townPartKnown(t.id) !== undefined) continue;
    const name = keptName(STARTER, COUNTRY_SEED, `town-${t.id}`, codeMark());
    region.layout.addTown(readTown(new Uint8Array(readFileSync(join(dir, name)))));
  }
  return region;
}

/** Every plot a yard holds anything of, by id: what a home's stamp must reach. */
const reachedBy = (y: Yard): string[] =>
  y.land.plots.flatMap((p) =>
    y.plots.includes(p.plot) ||
    y.cleared.includes(p.plot) ||
    y.clearing?.plot === p.plot ||
    (y.smog.level[p.plot] ?? 0) > 0
      ? [p.id]
      : [],
  );

/** The home sites of the capital that hold a yard which has reached `reached`, the nearest its square first. */
function homesFor(region: Region, reached: readonly string[]): Parcel[] {
  const t = region.layout.towns[0];
  if (t === undefined) return [];
  const r = t.home + 200;
  return region.layout
    .sitesIn(t.x - r, t.y - r, t.x + r, t.y + r)
    .filter((s) => s.kind === "home" && s.town === 0 && holds(region, s, reached))
    .toSorted((a, b) => Math.hypot(a.cut.x - t.x, a.cut.y - t.y) - Math.hypot(b.cut.x - t.x, b.cut.y - t.y));
}

/** Of the home sites that hold a yard, the one nearest the site numbered `n` whose box does not meet its own (the plan's sites are choices, and overlap). */
function besideOf(homes: readonly Parcel[], n: number): Parcel | undefined {
  const by = homes.find((s) => s.n === n);
  if (by === undefined) return undefined;
  const far = (s: Parcel): number => Math.hypot(s.x + s.w / 2 - by.x - by.w / 2, s.y + s.h / 2 - by.y - by.h / 2);
  const meets = (s: Parcel): boolean => s.x < by.x + by.w && by.x < s.x + s.w && s.y < by.y + by.h && by.y < s.y + s.h;
  return homes.filter((s) => !meets(s)).toSorted((a, b) => far(a) - far(b))[0];
}

/** Opens a yard's natural plots for sale: the goals that open steps 5 and 6 done. */
export function openPastTheStamp(y: Yard): void {
  for (const id of ["kits", "roadbed"]) if (!y.done.includes(goal(id))) y.done.push(goal(id));
  reopen(y);
}

/** Opens a placed yard's natural plots for sale, and gives it the nearest of them, bought and cleared, as `which` asks. */
function pastTheStamp(y: Yard, which: Which): void {
  if (which.open === true || (which.own ?? 0) > 0) openPastTheStamp(y);
  const [dx, dy] = y.land.depot;
  const natural = y.land.plots
    .filter((p) => !LAND.plots.some((q) => q.id === p.id) && !y.plots.includes(p.plot))
    .toSorted((a, b) => Math.hypot(a.x - dx, a.y - dy) - Math.hypot(b.x - dx, b.y - dy));
  const owned = natural.slice(0, which.own ?? 0);
  for (const p of owned) {
    y.plots.push(p.plot);
    y.cleared.push(p.plot);
  }
  // On the first of them, a few crates and a pylon, built by the rules (no Coins asked): a plot past the stamp built on.
  const first = owned[0];
  if (first === undefined) return;
  let built = 0;
  for (let ty: number = first.y; ty < first.y + first.h && built < 6; ty += 3)
    for (let tx: number = first.x; tx < first.x + first.w && built < 6; tx += 3) {
      const i = ty * y.land.w + tx;
      if (y.land.plot[i] !== first.plot || y.land.water[i] === 1) continue;
      if (build(y, built === 2 ? PYLON : CRATE, tx, ty, 0, Number.POSITIVE_INFINITY).ok) built++;
    }
}

/** The yard of `owner` placed on a capital home site's land, and the site; null where the site does not hold it or it is refused. */
export const placeOnSite = (y: Yard, dir: string, which: Which, now: number, owner: string) =>
  Effect.gen(function* () {
    const region = capitalIn(dir);
    const reached = reachedBy(y);
    const homes = homesFor(region, reached);
    const site =
      "site" in which
        ? homes.find((s) => s.n === which.site)
        : "near" in which
          ? homes[which.near]
          : besideOf(homes, which.beside);
    if (site === undefined) return null;
    const text = landText(siteLand(region, site, homeRule(reached)));
    const id = yield* (yield* LandRecords).keep(text, now);
    const land = landFromRecord(text, id);
    const did = land === null ? null : placeOn(y, land);
    if (did === null || "refused" in did) return null;
    pastTheStamp(did.yard, which);
    const gate = site.gate ?? { x: site.x + Math.floor(site.w / 2), y: site.y };
    const sited: Sited = {
      site: site.n,
      kind: "home",
      town: site.town,
      box: { x: site.x, y: site.y, w: site.w, h: site.h },
      gate: { x: gate.x, y: gate.y },
      owner,
    };
    return { yard: did.yard, sited };
  });
