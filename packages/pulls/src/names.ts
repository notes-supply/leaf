/**
 * What prizes and pools are called, as the Grove's page, Leaf's Discord answers and their videos say them: a figure
 * by the raid's name for it, a banner's headliner by its banner's rules, a pool by its banner's name.
 */
import { BANNERS, GROVE } from "@sequoia-leaf/raid/content/banners.ts";
import { type Catalog, catalogAt } from "@sequoia-leaf/raid/content/catalog.ts";
import { type FigureId, figureIn, isFigureId } from "@sequoia-leaf/raid/content/figures.ts";
import { LOOK_KINDS, LOOKS } from "@sequoia-leaf/raid/content/looks.ts";
import { LAST_ERA } from "@sequoia-leaf/raid/content/releases.ts";
import { thingOf } from "@sequoia-leaf/town/things.ts";

import type { BannerPerson } from "./wire.ts";

/** The grove's own name. */
export const EVERGREEN = "Evergreen";

function headlinerName(banner: string, people: readonly BannerPerson[]): string | null {
  const row = BANNERS.find((b) => b.id === banner);
  if (row?.look === "set" || row?.shows === "title") return figureIn(catalogAt(LAST_ERA), row.headliner).name;
  return people.find((b) => b.id === banner)?.headliner?.name ?? null;
}
export const setHeadliner = (banner: string): FigureId | null =>
  BANNERS.find((b) => b.id === banner && b.look === "set")?.headliner ?? null;

export const poolName = (pool: string, banners: readonly BannerPerson[]): string =>
  pool === GROVE ? EVERGREEN : (BANNERS.find((b) => b.id === pool)?.name ?? headlinerName(pool, banners) ?? "A banner");

export function prizeName(cat: Catalog, prize: string, banners: readonly BannerPerson[]): string {
  const [kind = "", id = ""] = prize.split(":");
  if (kind === "figure") return isFigureId(id) ? figureIn(cat, id).name : id;
  if (kind === "thing") return thingOf(id)?.name ?? id;
  if (kind === "look") return LOOK_KINDS.flatMap((k) => LOOKS[k]).find((l) => l.id === id)?.name ?? id;
  return headlinerName(id, banners) ?? "The headliner";
}
