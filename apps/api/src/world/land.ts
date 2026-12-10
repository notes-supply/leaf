/**
 * A Works yard set on a home site's land (LAND-2): the site's land made from the world's files under the rule for what
 * the yard holds (`packages/country`: the stamp of the guild plots it holds, natural plots round them), kept as a land
 * record (`works_lands`, named by the SHA-256 of its text), and the yard placed on it (`placeOn`), nothing it holds
 * moved but by the stamp's offset. A yard that holds anything of its site's own land (a natural plot: owns, has cleared,
 * is clearing or has smog on one) is settled there: it is never moved again, nor its home given up.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { fits, landOr, yardNeeds, yardRule } from "@sequoia-leaf/country";
import { type WorldGround, worldSiteGround } from "@sequoia-leaf/country/world";
import * as F from "@sequoia-leaf/factory";
import type { Site } from "@sequoia-leaf/world";
import { readGrey } from "@sequoia-leaf/world/png";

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
export type Unplaced = "settled" | "too_small" | "no_room" | "not_placed" | "unreadable";
export type Placing =
  | { readonly text: string; readonly record: { readonly id: string; readonly body: string } }
  | { readonly refused: Unplaced; readonly why: string };

const GUILD = new Set(F.LAND.plots.map((p) => p.id));
/** Whether a yard holds anything of its site's own land, a plot the guild land has not: settled there for good. */
export const settled = (y: F.Yard): boolean => F.reachedPlots(y).some((id) => !GUILD.has(id));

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
 * as the new site's road to it; a route between yards as it was, outposts not being offered yet.
 */
export const keptLengths = (y: F.Yard, ways: readonly (number | null)[] = []): number[] =>
  y.routes.map((r) => (r.town === null ? r.length : (ways[r.town] ?? r.length)));

const idOf = (body: string): string => new Bun.CryptoHasher("sha256").update(body).digest("hex");

/** A yard's text set on a site's land, with that land's record, its routes to towns as long as the site's roads (`ways`); or why not. */
export function placing(
  world: WorldGround,
  site: Site,
  place: number,
  text: string,
  bodies: Bodies,
  ways: readonly (number | null)[] = [],
): Placing {
  const y = F.decode(text, landsOf(text, bodies));
  if (y === null) return { refused: "unreadable", why: "That yard does not read" };
  if (settled(y)) return { refused: "settled", why: "Your yard has bought a plot of its site's land: it stays there" };
  // The page's own rule (`fits`), asked before any land is made: a site it does not offer is never built to refuse it.
  if (!fits(site, yardNeeds(y))) return { refused: "too_small", why: "That site cannot hold all your yard's plots" };
  const parts = landOr(worldSiteGround(world, site, place), yardRule(y));
  if ("refused" in parts) return { refused: "no_room", why: parts.refused };
  const body = F.landText(parts);
  const id = idOf(body);
  const land = F.landFromRecord(body, id);
  if (land === null) throw new Error(`The land made for site ${site.id} does not read back`);
  const placed = F.placeOn(y, land, keptLengths(y, ways));
  if ("refused" in placed) return { refused: "not_placed", why: placed.refused };
  return { text: F.encode(placed.yard), record: { id, body } };
}
