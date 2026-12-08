import { available, catalogOf, figureOf, type Roster } from "./content/catalog.ts";
import { type FigureId, isFigureId, type Stars, type Tier, TIERS } from "./content/figures.ts";
import type { Era } from "./content/releases.ts";
import { LEVELS, STALL_ODDS } from "./content/rooms.ts";
import type { Way } from "./content/ways.ts";
import type { Placed } from "./party.ts";

export type { Roster } from "./content/catalog.ts";
interface OnWay {
  readonly way: Way;
}

export function rosterOf(awards: readonly string[]): Roster {
  const roster: Partial<Record<FigureId, number>> = {};
  for (const award of awards) {
    const copy = /^copies:((?:figure|headliner):[^:]+):(\d)$/.exec(award);
    const prize = copy?.[1] ?? /^pull:((?:figure|headliner):[^:]+)$/.exec(award)?.[1];
    const id = prize === undefined ? null : figureOf(prize);
    if (id) roster[id] = Math.max(roster[id] ?? 0, copy ? Math.min(LEVELS.most, Number(copy[2]) - 1) : 0);
  }
  return roster;
}

export function readRoster(v: unknown): Roster | null {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return null;
  const roster: Partial<Record<FigureId, number>> = {};
  for (const [id, level] of Object.entries(v)) {
    if (!isFigureId(id) || !Number.isInteger(level) || level < 0 || level > 999) return null;
    roster[id] = level;
  }
  return roster;
}

const rosterIn = ({ way: { figures } }: OnWay): Roster | null => (figures.pool === "own" ? figures.roster : null);
export const levelOf = (run: OnWay, kind: FigureId): number => Math.min(LEVELS.most, rosterIn(run)?.[kind] ?? 0);

export function placedOf(run: OnWay, p: Omit<Placed, "seat" | "level"> & { kind: FigureId }, seat: number): Placed {
  const level = levelOf(run, p.kind);
  return { kind: p.kind, stars: p.stars, seat, items: p.items.slice(), fed: p.fed, ...(level > 0 && { level }) };
}

export interface Holding {
  readonly board: readonly ({ readonly kind: FigureId; readonly stars: Stars } | null)[];
  readonly bench: readonly ({ readonly kind: FigureId; readonly stars: Stars } | null)[];
}
export const heldOf = (run: Holding): FigureId[] =>
  [...run.board, ...run.bench].flatMap((p) => (p && p.stars < 3 ? [p.kind] : []));

export const stallPool = (run: OnWay & Holding & { readonly era: Era }, tier: Tier): readonly FigureId[] =>
  available(catalogOf(run), { for: "stall", figures: run.way.figures, tier, holds: heldOf(run) });

export function stallOdds(run: OnWay & Holding & { readonly level: number; readonly era: Era }): number[] {
  const odds = STALL_ODDS[Math.min(run.level, STALL_ODDS.length) - 1] ?? STALL_ODDS[0] ?? [];
  return odds.map((weight, i) => {
    const tier = TIERS[i];
    return tier !== undefined && stallPool(run, tier).length > 0 ? weight : 0;
  });
}
