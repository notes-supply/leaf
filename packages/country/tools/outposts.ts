/**
 * The outposts of the sheet and the pins (`docs/COUNTRY.md` 10): six towns, one of each kind that
 * takes outposts (a crossing, a harbour, a wood's edge, hills and open country) and a second of hills,
 * whose ground differs most; and `bun run sites -- --outposts --into <folder>` draws, for each, its home
 * site nearest the square as an outpost, with its text, as the homes' sheet is drawn.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { landOf } from "@sequoia-leaf/factory";
import type { Region, TownKind } from "@sequoia-leaf/land";
import { keptTown } from "@sequoia-leaf/land/cache";

import { OUTPOST_THINGS, outpostRule, outpostShare, siteGround, siteLand, STARTER } from "../src/index.ts";
import { sitePng } from "./draw.ts";

/** The kinds of town that take outposts, in the sheet's order, and the one drawn twice. */
const KINDS: readonly TownKind[] = ["crossing", "harbour", "wood-edge", "hills", "open"];
const TWICE: TownKind = "hills";

/** The six towns of the outposts' sheet and pins: the first of each kind, and the second of hills. */
export function outpostTowns(region: Region): { readonly town: number; readonly kind: TownKind }[] {
  const towns = region.layout.towns;
  const firsts = KINDS.flatMap((kind) => towns.filter((t) => t.kind === kind).slice(0, 1));
  const second = towns.filter((t) => t.kind === TWICE)[1];
  return [...firsts, ...(second ? [second] : [])].map((t) => ({ town: t.id, kind: t.kind }));
}

/** Draws each of the six towns' home site nearest its square as an outpost, PNG and text, into a folder. */
export function drawOutposts(
  region: Region,
  into: string,
  text: (site: Parameters<typeof siteLand>[1], land: ReturnType<typeof landOf>, why: string, ms: number) => string,
): string[] {
  mkdirSync(into, { recursive: true });
  return outpostTowns(region).map(({ town, kind }, k) => {
    const site = keptTown(STARTER, region, town).cuts[0]?.parcel;
    const rule = outpostRule(kind, outpostShare(region.layout, town));
    if (site === undefined || rule === null) throw new Error(`No outpost in town ${town}`);
    const began = performance.now();
    const land = landOf(siteLand(region, site, rule));
    const ms = performance.now() - began;
    const name = `outpost-${k + 1}-${kind}`;
    const why = `an outpost in town ${town}, ${kind}, rich in ${OUTPOST_THINGS[kind]?.join(" and ")}`;
    writeFileSync(join(into, `${name}.png`), sitePng(siteGround(region, site), land));
    writeFileSync(join(into, `${name}.txt`), text(site, land, why, ms));
    return `${name.padEnd(24)} town ${String(town).padStart(2)} site ${String(site.n).padStart(11)} ${String(site.area).padStart(6)} tiles  ${String(land.plots.length).padStart(3)} plots  ${ms.toFixed(0).padStart(4)} ms  ${why}`;
  });
}
