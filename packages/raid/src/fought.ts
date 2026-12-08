import { type BoonId, isBoonId } from "./content/boons.ts";
import { type Catalog, catalogOf } from "./content/catalog.ts";
import { type Era, eraAt, isEra, LEGACY_ERA } from "./content/releases.ts";
import { nowCalled, regularOf, type RoomKind, type RoomSpec } from "./content/rooms.ts";
import { isTraitId, renamedTrait, type TraitId } from "./content/traits.ts";
import type { FightResult, FightSetup, FightSummary } from "./fight/types.ts";
import { resolveLost } from "./health.ts";
import { isPlaced, type Party, type Placed, traitSteps } from "./party.ts";
import { type Fought, type Run } from "./run.ts";
import { fields, Nonsense } from "./save.ts";
import { type CourseId, courseOf, type OldWay, oldWayOf, type Pool, wayLogged, wayOfLogged } from "./way.ts";

export type FoughtSide = {
  figures: Placed[];
  traits: Partial<Record<TraitId, number>>;
  boons: BoonId[];
};

export type FightRecord = {
  run: number;
  way: OldWay;
  course: CourseId;
  trail: number;
  pool: Pool;
  era: Era;
  room: number;
  kind: RoomKind;
  across: string;
  result: FightResult;
  margin: number;
  seconds: number;
  resolve: number;
  level: number;
  acorns: number;
  party: FoughtSide;
  against: FoughtSide | null;
  setup: FightSetup | null;
};

function left(f: Pick<FightSummary, "units">, side: 0 | 1): number {
  let hp = 0;
  let max = 0;
  for (const u of f.units) {
    if (u.side !== side || u.summoned) continue;
    hp += u.hp;
    max += u.maxHp;
  }
  return max > 0 ? hp / max : 0;
}
export const margin = (f: Pick<FightSummary, "units">): number => left(f, 0) - left(f, 1);

function acrossOf(room: RoomSpec | undefined, foe: Party): string {
  if (foe.by !== undefined) return `member:${foe.by}`;
  const regular = regularOf(foe);
  if (regular) return `regular:${regular.kind}`;
  return `plan:${room?.plans.findIndex((plan) => plan.name === nowCalled(foe.title)) ?? -1}`;
}

const sideOf = (cat: Catalog, party: Party, boons: readonly BoonId[]): FoughtSide => ({
  figures: party.figures,
  traits: traitSteps(cat, party),
  boons: [...boons],
});

export function fightRecord(runs: number, run: Run, { setup, outcome }: Fought): FightRecord {
  const [ours, theirs] = setup.sides;
  const room = courseOf(run.way).rooms(run.room);
  const kind = room?.kind ?? "spar";
  return {
    run: runs,
    way: oldWayOf(run.way),
    ...wayLogged(run.way),
    era: setup.era,
    room: run.room,
    kind,
    across: acrossOf(room, theirs),
    result: outcome.result,
    margin: Math.round(margin(outcome) * 1000) / 1000,
    seconds: Math.round(outcome.seconds * 10) / 10,
    resolve: Math.max(0, run.resolve - resolveLost(run, outcome)),
    level: run.level,
    acorns: run.acorns,
    party: sideOf(catalogOf(setup), ours, run.boons),
    against: kind === "spar" ? sideOf(catalogOf(setup), theirs, theirs.boons) : null,
    setup,
  };
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const whole = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0;
const oneOf = <T extends string>(v: unknown, all: readonly T[]): v is T => all.some((one) => one === v);

function readSide(v: unknown): FoughtSide | null {
  if (!isRecord(v) || !Array.isArray(v.figures) || !v.figures.every(isPlaced) || !isRecord(v.traits)) return null;
  if (!Array.isArray(v.boons) || !v.boons.every(isBoonId)) return null;
  const traits: Partial<Record<TraitId, number>> = {};
  for (const [kept, step] of Object.entries(v.traits)) {
    const id = renamedTrait(kept);
    if (!isTraitId(id) || !whole(step) || step === 0) return null;
    traits[id] = step;
  }
  return { figures: v.figures, traits, boons: v.boons };
}

// A record with no course, pool or era (kept before records said them, or by an older Leaf mid-deploy) is read by `way` alone, in the era live at `at`, else `LEGACY_ERA`.
function whereOf(
  v: Record<string, unknown>,
  at: number | undefined,
): Pick<FightRecord, "run" | "way" | "course" | "trail" | "pool" | "era" | "room" | "kind" | "across"> | null {
  const { run, way, room, kind, across } = v;
  const said = wayOfLogged(v);
  const era = v.era == null ? (at === undefined ? LEGACY_ERA : eraAt(at)) : isEra(v.era) ? v.era : null;
  if (!whole(run) || !oneOf(way, ["main", "own", "wilds", "deep"]) || said?.trail == null || !whole(room)) return null;
  if (!oneOf(kind, ["trouble", "spar", "boss"]) || typeof across !== "string" || across.length > 80) return null;
  return era === null
    ? null
    : { run, way, course: said.course, trail: said.trail, pool: said.pool, era, room, kind, across };
}

function howOf(
  v: Record<string, unknown>,
): Pick<FightRecord, "result" | "margin" | "seconds" | "resolve" | "level" | "acorns"> | null {
  const { result, margin: by, seconds, resolve, level, acorns } = v;
  if (!oneOf(result, ["win", "loss", "draw"]) || typeof by !== "number" || !(Math.abs(by) <= 1)) return null;
  if (typeof seconds !== "number" || !(seconds >= 0) || !whole(resolve) || !whole(level) || !whole(acorns)) return null;
  return { result, margin: by, seconds, resolve, level, acorns };
}

function setupOf(v: unknown): FightSetup | null | undefined {
  if (v === undefined || v === null) return null;
  try {
    return fields.setup(v, "the fight's setup");
  } catch (err) {
    if (err instanceof Nonsense) return undefined;
    throw err;
  }
}

export function readFight(v: unknown, at?: number): FightRecord | null {
  if (!isRecord(v)) return null;
  const where = whereOf(v, at);
  const how = howOf(v);
  const party = readSide(v.party);
  const against = v.against === null ? null : readSide(v.against);
  const setup = setupOf(v.setup);
  if (where === null || how === null || party === null || (against === null && v.against !== null)) return null;
  return setup === undefined ? null : { ...where, ...how, party, against, setup };
}

export const replayOf = (row: unknown, at?: number): FightSetup | null => readFight(row, at)?.setup ?? null;
