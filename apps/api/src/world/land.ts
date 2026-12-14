/**
 * A Works yard set on a home site's land (LAND-2): the site's land made from the world's files under the rule for what
 * the yard holds (`packages/country`: the stamp of the guild plots it holds, natural plots round them), kept as a land
 * record (`works_lands`, named by the SHA-256 of its text), and the yard placed on it (`placeOn`), nothing it holds
 * moved but by the stamp's offset. A yard that has bought a plot of its site's own land is settled there: its home is never
 * given up, and it moves only to a site with room to grow (`SETTLED_ROOM`), or back to a home it stood on.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import type { YardWay } from "@sequoia-leaf/core";
import {
  backTo,
  builtOf,
  filledParts,
  fits,
  holdsOn,
  homeRule,
  landOr,
  outpostRule,
  ruleNeeds,
  settledRefusal,
  settles,
  suggestedHome,
  yardNeeds,
  yardRule,
} from "@sequoia-leaf/country";
import { offWorldGround, type WorldGround, worldSiteGround } from "@sequoia-leaf/country/world";
import * as F from "@sequoia-leaf/factory";
import { savedHome } from "@sequoia-leaf/factory/codec.ts";
import { plotsOfRecord } from "@sequoia-leaf/factory/landrecord.ts";
import type { Site, World } from "@sequoia-leaf/world";
import { readGrey } from "@sequoia-leaf/world/png";

export { keptBox, settled } from "@sequoia-leaf/country";

import type { Bodies } from "../play/games.ts";

const dataFile = (f: string) => readFileSync(fileURLToPath(import.meta.resolve(`@sequoia-leaf/world/data/${f}`)));

/**
 * The world's ground, heights and site outlines, from the world package's files: a site's land is made on its outline
 * (sites.png), the land `first-check.ts` judges.
 */
export function worldGround(size: number): WorldGround {
  return {
    size,
    ground: readGrey(dataFile("ground.png")).bytes,
    height: readGrey(dataFile("height.png")).bytes,
    sites: readGrey(dataFile("sites.png")).bytes,
  };
}

/**
 * Why a yard is not placed on a site: settled on its own site, more than the site holds, a site the land maker cannot
 * make a land on for it (`no_room`, its reason in a player's words), or not placed by the rules.
 */
export type Unplaced = "settled" | "too_small" | "no_room" | "not_placed" | "unreadable" | "unchanged";
export type Placing =
  | {
      readonly text: string;
      readonly record: { readonly id: string; readonly body: string };
      /** Pieces the land could not stand where they stood, given back in full (`placeOn`). */
      readonly returned?: readonly F.Returned[];
    }
  | { readonly refused: Unplaced; readonly why: string };

const GUILD = new Set(F.LAND.plots.map((p) => p.id));
const oldPlot = (p: { id: string }) => GUILD.has(p.id) && p.id !== F.YARD_PLOT;

/**
 * Whether a yard stands on land of before the world (12-10): the guild land, or a land with guild plots laid on it. Such
 * a yard is laid again round what it built (`relaid`).
 */
export const preWorld = (y: F.Yard): boolean => y.land.id === undefined || y.land.plots.some(oldPlot);

// Only the saved home and the immutable land's plot table matter here. A
// move itself always checks the live yard again in its lane.
export function homePlots(text: string) {
  const home = savedHome(text);
  if (!home) return null;
  return {
    land: home.land,
    read(bodies: Bodies) {
      const body = bodies.get(home.land);
      const plots = body && plotsOfRecord(body);
      if (!plots) return null;
      return { old: plots.some(oldPlot), settled: plots.some((p) => home.plots.has(p.id) && settles(p)) };
    },
  };
}

/** The land records a yard's text names, read from their bodies; those without a body are left out (the yard then does not read). */
export function landsOf(text: string, bodies: Bodies): F.Lands {
  return new Map(
    F.landsNamed(text).flatMap((id) => {
      const body = bodies.get(id);
      const land = body === undefined ? null : F.landFromRecord(body, id);
      return land === null ? [] : [[id, land] as const];
    }),
  );
}

/**
 * Each cart route's length after a move to a site with roads `ways` to the towns (`townWays`): a route to a town as long
 * as the new site's road to it. Routes to outposts have already taken their new length in `placing`.
 */
export const keptLengths = (y: F.Yard, ways: readonly (number | null)[] = []): number[] =>
  y.routes.map((r) => (r.town === null ? r.length : (ways[r.town] ?? r.length)));

/** A box across and down, in tiles. */
export interface Box {
  readonly w: number;
  readonly h: number;
}

const idOf = (body: string): string => new Bun.CryptoHasher("sha256").update(body).digest("hex");

/**
 * A yard's text set on a site's land, with that land's record, its routes to towns as long as the site's roads (`ways`); or
 * why not. `stood` is the box it left this site with, where it stood here before (`world_stood`): back with a box no
 * larger, its box is asked no clear ground round it (`SiteRule.home.back`), and a settled yard no room to grow.
 */
export function placing(
  world: WorldGround,
  site: Site,
  place: number,
  text: string,
  bodies: Bodies,
  ways: readonly (number | null)[] = [],
  stood: Box | null = null,
  pace: () => void = still,
  between: readonly YardWay[] = [],
): Placing {
  const y = F.decode(text, landsOf(text, bodies));
  if (y === null) return { refused: "unreadable", why: "That yard does not read" };
  const back = backTo(y, stood);
  const rule = yardRule(y, back);
  // The page's own rule (`fits`), asked before any land is made: a site it does not offer is never built to refuse it.
  if (!fits(site, ruleNeeds(rule)))
    return { refused: "too_small", why: "That site cannot hold all your yard has built" };
  const ground = worldSiteGround(world, site, place);
  const settledWhy = settledRefusal(ground, y, back);
  if (settledWhy !== null) return { refused: "settled", why: settledWhy };
  // Only a move changes the ends of running routes. Keep the loads in their carts and their place in the round.
  if (between.length > 0) {
    y.towns = { ...y.towns, between };
    F.relengthRoutes(y);
  }
  return laidOn(y, ground, rule, "now", ways, pace);
}

/**
 * A yard of before the world laid again round what it built (12-10): on its home site's land where it holds one (`home`),
 * else on ground of its own off the world (`offWorldGround`), which it leaves when it takes a home. Whatever it has
 * bought; nothing is asked of the site but room.
 */
export function relaid(home: Home | null, text: string, bodies: Bodies, pace: () => void = still): Placing {
  const y = F.decode(text, landsOf(text, bodies));
  if (y === null) return { refused: "unreadable", why: "That yard does not read" };
  if (!preWorld(y)) return { refused: "unchanged", why: "That yard's land is the world's already" };
  // It stood on the guild land, even one that never ran: its room by its depot comes with it (`ran`); and one that built
  // nothing but its depot is laid round it too, every plot it could buy carried whole (12-11, the lead), not given a new
  // yard's land (`fresh`), which only a new member's first home takes.
  const built = builtOf(y);
  const rule = homeRule({ ...built, ran: true, fresh: false });
  // Off the world, room for all the land it owns and could buy.
  const tiles = built.plots.reduce((n, p) => n + (p.owned || p.offer ? p.tiles : 0), 0);
  const ground =
    home === null
      ? offWorldGround(ruleNeeds(rule).room, y.seed ?? 0x0ff, tiles)
      : worldSiteGround(home.ground, home.site, home.place);
  // Laid again for its owner, not by them: their time away is what it was.
  return laidOn(y, ground, rule, "kept", [], pace);
}

/**
 * A yard of the world on its own home with its land's holes filled (`filledParts`): every tile on a plot as it was, natural
 * plots for sale grown over ground inside the outline that was on none (12-13, `holesOf`).
 */
export function filledHome(home: Home, text: string, bodies: Bodies, pace: () => void = still): Placing {
  const y = F.decode(text, landsOf(text, bodies));
  const body = y?.land.id === undefined ? undefined : bodies.get(y.land.id);
  const parts = body === undefined ? null : F.landPartsOf(body);
  if (y === null || parts === null) return { refused: "unreadable", why: "That yard does not read" };
  pace();
  const filled = filledParts(worldSiteGround(home.ground, home.site, home.place), parts, yardRule(y), y.plots);
  pace();
  const record = F.landText(filled);
  const id = idOf(record);
  const land = F.landFromRecord(record, id);
  if (land === null) throw new Error("A land made for a yard does not read back");
  const placed = F.placeOn(
    y,
    land,
    null,
    y.routes.map((r) => r.length),
    "kept",
  );
  if ("refused" in placed) return { refused: "not_placed", why: placed.refused };
  return { text: F.encode(placed.yard), record: { id, body: record }, returned: placed.returned ?? [] };
}

/** Dry tiles inside a home's outline on no plot of a land laid there: ground the page calls off the map. */
export function holesOf(home: Home, land: F.Land): number {
  const g = worldSiteGround(home.ground, home.site, home.place);
  if (land.w !== g.w || land.h !== g.h) return 0;
  let n = 0;
  for (let i = 0; i < g.w * g.h; i++) if (g.inside[i] === 1 && land.plot[i] === F.NONE && land.water[i] !== 1) n++;
  return n;
}

/** A home site as its land is made: its region's ground, the site set in that region's tiles, and its place there. */
export interface Home {
  readonly ground: WorldGround;
  readonly site: Site;
  readonly place: number;
}

/** A yard set on the land a rule makes on a site's ground, with that land's record; or why not. */
function laidOn(
  y: F.Yard,
  ground: Parameters<typeof landOr>[0],
  rule: Parameters<typeof landOr>[1],
  seen: F.Seen,
  ways: readonly (number | null)[],
  pace: () => void,
): Placing {
  pace();
  const parts = landOr(ground, rule);
  pace();
  if ("refused" in parts) return { refused: "no_room", why: parts.refused };
  const body = F.landText(parts);
  const id = idOf(body);
  const land = F.landFromRecord(body, id);
  if (land === null) throw new Error("A land made for a yard does not read back");
  pace();
  const placed = F.placeOn(y, land, holdsOn(rule.home?.built ?? null, parts), keptLengths(y, ways), seen);
  pace();
  if ("refused" in placed) return { refused: "not_placed", why: placed.refused };
  return { text: F.encode(placed.yard), record: { id, body }, returned: placed.returned ?? [] };
}

/** An outpost gate's land kind and seams' richness, as `gateSeams` says them, which the land maker reads. */
export type OutpostLanding = {
  readonly kind: Parameters<typeof outpostRule>[0];
  readonly rich: Parameters<typeof outpostRule>[1];
};

/** An outpost gate's land, made by the outpost rule for what its gate holds (`gateSeams`, `outpostRule`), as a land record; or why not. */
export function outpostLand(
  home: Home,
  { kind, rich }: OutpostLanding,
  pace: () => void = still,
):
  | { readonly record: { readonly id: string; readonly body: string } }
  | { readonly refused: "no_room"; readonly why: string } {
  pace();
  const parts = landOr(worldSiteGround(home.ground, home.site, home.place), outpostRule(kind, rich));
  pace();
  if ("refused" in parts) return { refused: "no_room", why: parts.refused };
  const body = F.landText(parts);
  return { record: { id: idOf(body), body } };
}

/** No rest between a land's steps: for the land made where nothing else waits on the thread (tools, tests). */
const still = (): void => undefined;

/** A site of the world set in the tiles of its region, the region's top left at `at`. */
export const siteIn = (site: Site, [ax, ay]: readonly [number, number]): Site => ({
  ...site,
  x: site.x - ax,
  y: site.y - ay,
  gate: { x: site.gate.x - ax, y: site.gate.y - ay },
  yard: { ...site.yard, x: site.yard.x - ax, y: site.yard.y - ay },
});

/** Home sites tried, at most, for a yard with none, before it is laid off the world. */
export const HOMES_TRIED = 8;

/**
 * The free home sites Leaf would pick for a yard of before the world that has none, in the order it tries them: of those
 * that fit it, the one suggested (`suggestedHome`), then the next, up to `HOMES_TRIED`.
 */
export function homesFor(world: World, text: string, bodies: Bodies, taken: (site: Site) => boolean): Site[] {
  const y = F.decode(text, landsOf(text, bodies));
  if (y === null) return [];
  const need = yardNeeds(y);
  const tried: Site[] = [];
  for (let k = 0; k < HOMES_TRIED; k++) {
    const site = suggestedHome(world, need, (s) => tried.includes(s) || taken(s));
    if (site === undefined) break;
    tried.push(site);
  }
  return tried;
}

/**
 * The first of `homes` (as `homesFor` orders them) with room for all the land the yard owns, and the yard laid there,
 * each refusal said in `said`; null where none takes it: it is laid off the world.
 */
export function firstTaking(
  homes: readonly (Home | null)[],
  text: string,
  bodies: Bodies,
  said: string[] = [],
  pace: () => void = still,
): { readonly index: number; readonly laid: Placing } | null {
  for (const [index, home] of homes.entries()) {
    if (home === null) continue;
    const laid = relaid(home, text, bodies, pace);
    if (!("refused" in laid)) return { index, laid };
    said.push(`a ${home.site.yard.w}x${home.site.yard.h} yard box: ${laid.refused}, ${laid.why}`);
  }
  return null;
}

/** The home Leaf picks for a yard of before the world that has none, and the yard laid there (`homesFor`, `firstTaking`); null where none takes it. */
export function houseFor(
  world: World,
  homeOf: (site: Site) => Home | null,
  text: string,
  bodies: Bodies,
  taken: (site: Site) => boolean,
  said: string[] = [],
): { readonly site: Site; readonly laid: Placing } | null {
  const sites = homesFor(world, text, bodies, taken);
  const took = firstTaking(sites.map(homeOf), text, bodies, said);
  const site = took === null ? undefined : sites[took.index];
  return took === null || site === undefined ? null : { site, laid: took.laid };
}
