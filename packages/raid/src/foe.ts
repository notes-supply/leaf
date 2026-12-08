import { below, type Met, mix, pick } from "@sequoia-leaf/core";

import { boonNumber, FIGHT_BOONS } from "./content/boons.ts";
import { type Catalog, catalogOf } from "./content/catalog.ts";
import { ENDLESS } from "./content/endless.ts";
import { type BossId, isBossId, isFigureId } from "./content/figures.ts";
import { type Era, eraOf, isEra } from "./content/releases.ts";
import { LEVELS, MAX_LEVEL, ROOMS, type RoomSpec, type SparStrength, TRAILS } from "./content/rooms.ts";
import { shut } from "./content/rules.ts";
import { isHeld, sparAt } from "./endless.ts";
import type { FightResult, FightSetup, FightSummary } from "./fight/types.ts";
import { COLS } from "./hex.ts";
import { chairsUsed, isParty, isRecord, type Party, type Placed } from "./party.ts";
import { roomOf, type RoomRun } from "./room.ts";
import type { Run } from "./run.ts";
import { sparParty } from "./spar.ts";
import { counts, courseOf, trailOf } from "./way.ts";
import { seatOpen } from "./wing.ts";

const mostFielded = (cat: Catalog): number => MAX_LEVEL + boonNumber(cat, "extrachair", "more");

function asMet(p: Placed, levels: boolean): Placed {
  const level = levels ? Math.min(LEVELS.most, p.level ?? 0) : 0;
  return {
    kind: p.kind,
    stars: p.stars,
    seat: p.seat,
    items: p.items.slice(),
    fed: p.fed,
    ...(level > 0 && { level }),
  };
}

// A run meets only boards kept in its own era.
export const keptBoard = (setup: Pick<FightSetup, "era" | "sides">): Party & { readonly era: Era } => ({
  ...setup.sides[0],
  era: setup.era,
});
export const keptEra = (data: unknown): Era | null => (isRecord(data) && isEra(data.era) ? data.era : null);
// Whether a run of an era meets a kept board: one kept in that era; one kept before boards said, by a run of an era up to gaz-stall's, which every board was kept in until then.
function keptFor(data: unknown, era: Era): boolean {
  const kept = keptEra(data);
  return kept === null ? era <= eraOf("gaz-stall") : kept === era;
}

export function boardMet(cat: Catalog, met: Met, levels = false, chairs = 0): Party | null {
  const { data } = met;
  if (!isParty(data) || data.figures.length === 0 || !keptFor(data, cat.era)) return null;
  const fits = (kind: string): boolean =>
    isFigureId(kind) && cat.figures[kind] !== undefined && (levels || cat.figures[kind].everyones);
  if (!data.figures.every((p) => fits(p.kind))) return null;
  if (chairsUsed(cat, data.figures) > mostFielded(cat) + chairs) return null;
  const board: Party = {
    who: met.name,
    by: met.player,
    title: "their board at this room",
    figures: data.figures.map((p) => asMet(p, levels)),
    boons: data.boons.filter((b) => FIGHT_BOONS.includes(b)),
    might: 100,
  };
  return isParty(board) ? board : null;
}

export const regularAt = (
  cat: Catalog,
  seed: number,
  roomIndex: number,
  trailIndex: number,
  strength?: SparStrength,
  closed?: ReadonlySet<number>,
): Party => sparParty(cat, mix(seed, 700 + roomIndex), roomIndex, trailIndex, strength, closed);

function sparring(
  cat: Catalog,
  seed: number,
  roomIndex: number,
  trailIndex: number,
  met: Met | undefined,
  levels: boolean,
): Party {
  const regular = regularAt(cat, seed, roomIndex, trailIndex);
  const board = met === undefined ? null : boardMet(cat, met, levels);
  if (board === null || met === undefined) return regular;
  return below({ rng: mix(seed, 900 + roomIndex) }, met.of + 1) < met.of ? board : regular;
}

export function opposition(
  cat: Catalog,
  seed: number,
  roomIndex: number,
  trailIndex: number,
  met?: Met,
  levels = false,
): Party {
  const room = ROOMS[roomIndex];
  if (!room || room.kind === "spar") return sparring(cat, seed, roomIndex, trailIndex, met, levels);
  return forest(seed, roomIndex, room, trailIndex);
}

export function foeOf(run: Pick<Run, "era"> & RoomRun, seed: number, met?: Met): Party {
  const course = courseOf(run.way);
  const trail = trailOf(run.way);
  const { levelsMet } = counts(run.way);
  if (course.across === "met") return opposition(catalogOf(run), seed, run.room, trail, met, levelsMet);
  const room = roomOf(run);
  const closed = shut(room.rules);
  const spec = course.rooms(run.room);
  if (spec && room.kind !== "spar") {
    const party = forest(seed, run.room, spec, trail, room.might);
    return { ...party, figures: seatOpen(party.figures, closed) };
  }
  const regular = regularAt(catalogOf(run), seed, run.room, trail, sparAt(run.room), closed);
  const held = isHeld(run, run.room) && met ? boardMet(catalogOf(run), met, levelsMet, ENDLESS.chairs) : null;
  return held ?? regular;
}

const MIGHT_MOST = 1000;

export function forest(seed: number, roomIndex: number, room: RoomSpec, trailIndex: number, grown = 100): Party {
  const trail = TRAILS[trailIndex] ?? TRAILS[0];
  const plan = pick({ rng: mix(seed, 300 + roomIndex) }, room.plans);
  const figures: Placed[] = [];
  for (const [kind, stars, col, row, from] of plan.party) {
    if ((from ?? 0) > trailIndex) continue;
    figures.push({ kind, stars, seat: row * COLS + col, items: [], fed: 0 });
  }
  return {
    who: "The forest",
    title: plan.name,
    figures,
    boons: [],
    might: Math.min(
      MIGHT_MOST,
      Math.round((((room.kind === "boss" ? trail?.boss : trail?.trouble) ?? 100) * grown) / 100),
    ),
  };
}

export function across(
  foe: Party,
  fight: Pick<FightSummary, "result" | "standing">,
): { result: FightResult; standing: [number, number]; boss: BossId | null; met?: string } {
  const { result, standing } = fight;
  const boss = foe.figures.map((p) => p.kind).find(isBossId) ?? null;
  return foe.by === undefined ? { result, standing, boss } : { result, standing, boss, met: foe.by };
}
