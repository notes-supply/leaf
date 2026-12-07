/**
 * A member's yard taking a real home site of the country's capital for its home, for the Works' page
 * in the country (`stage-works.ts`, `{ place: { site } }`, `{ near }` or `{ beside }`): a yard Leaf
 * could have made, the home taken through the chooser's own call (`takeSite`, `Homes.take`), claimed
 * and revisioned, so Leaf says the home by the land's id and an outpost's offer does not ask for one.
 * The play server opens the region the site is chosen in from the plan's parts it serves (`play.ts
 * --country <parts>`), once. The review page may still ask the play server for the site last taken
 * (`lastPlaced`, `GET /test/play/works/site`).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

import type { PlayerId } from "@sequoia-leaf/core";
import { COUNTRY_SEED, holds, STARTER } from "@sequoia-leaf/country";
import { build, CRATE, FACTORY, goal, LAND, PYLON, reopen, type Yard } from "@sequoia-leaf/factory";
import { openRegion, type Parcel, readBase, readTown, readWaters, type Region } from "@sequoia-leaf/land";
import { codeMark, keptName } from "@sequoia-leaf/land/cache";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";

import { Homes } from "../src/country/homes.ts";
import { keepStaged } from "./stage-kept.ts";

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
export function pastTheStamp(y: Yard, which: Which): void {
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

/** The capital home site `which` asks for, of those that hold a yard: none where none does. */
export function siteFor(region: Region, y: Yard, which: Which): Parcel | undefined {
  const homes = homesFor(region, reachedBy(y));
  return "site" in which
    ? homes.find((s) => s.n === which.site)
    : "near" in which
      ? homes[which.near]
      : besideOf(homes, which.beside);
}

/** A take asked again while it is coming (its land being made, a part of the plan being kept), for at most a minute. */
const takenBy = (homes: Homes["Service"], player: PlayerId, site: number) =>
  Effect.gen(function* () {
    for (let k = 0; k < 600; k++) {
      const taken = yield* homes.take({ playerId: player, guest: false }, site);
      if (taken.is !== "coming") return taken;
      yield* Effect.promise(() => Bun.sleep(100));
    }
    return null;
  });

/**
 * The yard `y` of `player` taking a capital home site for its home through the chooser's own call
 * (`Homes.take`: the site's land made, the claim kept, the yard placed and kept over its `rev`), as a
 * member takes one: the yard staged so far kept first, for the take to read, and the member's claims
 * let go (their yard is staged anew, so a claim of theirs would name a yard no longer there). Says the
 * site, as the page reads Leaf's word by a land's id; or why Leaf refused it, and nothing is placed.
 * The caller reads the yard back as Leaf kept it.
 */
export const takeSite = (player: PlayerId, y: Yard, region: Region, which: Which, now: number, owner: string) =>
  Effect.gen(function* () {
    const site = siteFor(region, y, which);
    if (site === undefined) return { refused: "No home site of the capital holds that yard" };
    yield* keepStaged(player, "works", FACTORY.encode(y), FACTORY.postcard?.(y), now);
    const sql = yield* SqlClient.SqlClient;
    yield* sql`DELETE FROM world_claims WHERE player_id = ${player}`;
    const taken = yield* takenBy(yield* Homes, player, site.n);
    if (taken === null) return { refused: "The site's land was still being made after a minute" };
    if (taken.is === "refused") return { refused: taken.message };
    if (taken.is !== "taken") return { refused: `Leaf answered ${taken.is}` };
    const gate = site.gate ?? { x: site.x + Math.floor(site.w / 2), y: site.y };
    const sited: Sited = {
      site: site.n,
      kind: "home",
      town: site.town,
      box: { x: site.x, y: site.y, w: site.w, h: site.h },
      gate: { x: gate.x, y: gate.y },
      owner,
    };
    return { sited };
  });
