import { mix } from "@sequoia-leaf/core";
import {
  boonNumber,
  buy,
  type Catalog,
  catalogOf,
  chairsOn,
  combine,
  type ComponentId,
  countOn,
  countTraits,
  ECONOMY,
  type Era,
  fieldCap,
  fielded,
  type FightResult,
  type FigureId,
  figureIn,
  holdItem,
  HZ,
  interestCap,
  interestNow,
  isComponentId,
  type ItemId,
  kindsOn,
  legal,
  levelBoost,
  openFight,
  type Party,
  partyOf,
  picksOf,
  type Piece,
  pieces,
  placedOf,
  roomsFought,
  type RunView,
  specOf,
  type Spot,
  type Stars,
  starScale,
  type TraitId,
  type TraitShown,
  traitShown,
  traitsNow,
  traitsOf,
  type UnitKind,
  VERSUS,
  versusStage,
} from "@sequoia-leaf/raid";
import { nowCalled, regularOf, REGULARS } from "@sequoia-leaf/raid/content/rooms.ts";

export interface Reach {
  seats: number[];
  swaps: number[];
  slots: number[];
  slotSwaps: number[];
}

export function reachOf(run: RunView, from: Spot): Reach {
  const out: Reach = { seats: [], swaps: [], slots: [], slotSwaps: [] };
  const may = (to: Spot): boolean => legal(run, { do: "move", from, to });
  run.board.forEach((piece, at) => {
    if (may({ on: "board", at })) (piece ? out.swaps : out.seats).push(at);
  });
  run.bench.forEach((piece, at) => {
    if (may({ on: "bench", at })) (piece ? out.slotSwaps : out.slots).push(at);
  });
  return out;
}

export function reachOfOffer(run: RunView, offer: number): Reach {
  const after = structuredClone(run);
  const done = buy(after, offer);
  const bought = done.ok ? done.notes.find((n) => n.t === "bought") : undefined;
  const from = bought?.t === "bought" ? bought.to : null;
  if (!from) return { seats: [], swaps: [], slots: [], slotSwaps: [] };
  const reach = reachOf(after, from);
  return { seats: reach.seats, swaps: [], slots: [from.at, ...reach.slots].toSorted((a, b) => a - b), slotSwaps: [] };
}

export const canBuy = (run: RunView, offer: number): boolean => legal(run, { do: "buy", offer });

export type Handing = { can: false } | { can: true; forged: null } | { can: true; forged: ItemId; with: ComponentId };

export function handing(cat: Catalog, piece: Pick<Piece, "kind" | "items">, item: ItemId): Handing {
  const got = holdItem(cat, piece, item);
  if ("refused" in got) return { can: false };
  if (got.forged && got.with) return { can: true, forged: got.forged, with: got.with };
  return { can: true, forged: null };
}

function makes(cat: Catalog, item: ComponentId, other: ComponentId): { with: ComponentId; makes: ItemId }[] {
  const made = combine(cat, item, other);
  return made?.gives === "item" ? [{ with: other, makes: made.id }] : [];
}
export const recipesOf = (cat: Catalog, item: ComponentId): { with: ComponentId; makes: ItemId }[] =>
  cat.ids.components.flatMap((other) => makes(cat, item, other));

export function combosWithHeld(
  run: RunView,
  item: ComponentId,
  fromRack = false,
): { with: ComponentId; makes: ItemId }[] {
  const others: ComponentId[] = kindsOn(run.rack).filter(
    (held): held is ComponentId => isComponentId(held) && countOn(run.rack, held) > (fromRack && held === item ? 1 : 0),
  );
  for (const p of pieces(run)) {
    for (const held of p.items) if (isComponentId(held) && !others.includes(held)) others.push(held);
  }
  return others.flatMap((other) => makes(catalogOf(run), item, other));
}

export interface Savings {
  per: number;
  most: number;
  piles: number;
  loose: number;
  pays: number;
  toNext: number;
}
export function savings(run: RunView): Savings {
  const most = interestCap(run);
  const pays = interestNow(run);
  const per = run.boons.includes("deeppockets")
    ? boonNumber(catalogOf(run), "deeppockets", "per")
    : ECONOMY.interestPer;
  const piles = Math.min(most, Math.floor(run.acorns / per));
  return {
    per,
    most,
    piles,
    loose: run.acorns - piles * per,
    pays,
    toNext: piles >= most ? 0 : per - (run.acorns % per),
  };
}

export function streakRule(): string {
  const table = ECONOMY.streakAcorns;
  const groups: { pay: number; from: number; to: number }[] = [];
  for (let n = 1; n < table.length; n++) {
    const pay = table[n] ?? 0;
    const last = groups.at(-1);
    if (pay <= 0) continue;
    if (last && last.pay === pay && last.to === n - 1) last.to = n;
    else groups.push({ pay, from: n, to: n });
  }
  const parts = groups.map((g, i) => {
    const at =
      i === groups.length - 1 && g.to === table.length - 1
        ? `${g.from} or more`
        : g.to === g.from
          ? `${g.from}`
          : g.to === g.from + 1
            ? `${g.from} or ${g.to}`
            : `${g.from} to ${g.to}`;
    return `${g.pay} at ${at}`;
  });
  const least = groups[0]?.from ?? 2;
  return `Win or lose ${least} or more rooms in a row for extra acorns each room: ${parts.join(", ")}.`;
}
export const streakName = (streak: number): string => `${streak > 0 ? "Win" : "Loss"} streak ${Math.abs(streak)}`;
export function streakNow(run: RunView): string | null {
  const n = Math.abs(run.streak);
  if (n < 2) return null;
  return `You have ${run.streak > 0 ? "won" : "lost"} ${n} rooms in a row.`;
}

export function steppedUp(before: ReadonlyMap<TraitId, number>, run: RunView): { trait: TraitId; step: number }[] {
  const out: { trait: TraitId; step: number }[] = [];
  for (const state of traitsNow(run)) {
    if (state.step > (before.get(state.trait) ?? 0)) out.push({ trait: state.trait, step: state.step });
  }
  return out;
}
export function stepsOf(run: RunView): Map<TraitId, number> {
  const steps = new Map<TraitId, number>();
  for (const state of traitsNow(run)) steps.set(state.trait, state.step);
  return steps;
}

export class TraitWatch {
  private steps: Map<TraitId, number> | null = null;
  private of: number | null = null;
  look(run: RunView, which: number): { trait: TraitId; step: number }[] {
    const up = this.steps !== null && this.of === which ? steppedUp(this.steps, run) : [];
    this.steps = stepsOf(run);
    this.of = which;
    return up;
  }
  forget(): void {
    this.steps = null;
    this.of = null;
  }
}

export const NUDGES = ["buy", "setout", "watch", "field", "three", "item", "trait", "save", "rustle"] as const;
export type NudgeId = (typeof NUDGES)[number];

export type Doing = "plan" | "fight" | "other";

export function nudgeFor(run: RunView, doing: Doing, taught: readonly string[]): NudgeId | null {
  const fresh = (id: NudgeId): boolean => !taught.includes(id);
  if (doing === "fight") return fresh("watch") ? "watch" : null;
  if (doing !== "plan" || picksOf(run).length > 0) return null;
  const owned = pieces(run);
  const benched = run.bench.some((p) => p !== null);
  const affordable = run.stall.some((_, i) => canBuy(run, i));
  if (fresh("buy") && owned.length === 1 && affordable) return "buy";
  if (fresh("field") && benched && chairsOn(run) < fieldCap(run)) return "field";
  if (fresh("item") && kindsOn(run.rack).length > 0) return "item";
  if (fresh("setout") && run.room === 0 && fielded(run) > 0) return "setout";
  if (fresh("three") && run.room >= 1 && hasPair(owned)) return "three";
  if (fresh("trait") && traitsNow(run).some((t) => t.step > 0)) return "trait";
  if (fresh("save") && run.acorns >= ECONOMY.interestPer) return "save";
  if (fresh("rustle") && run.room >= 2 && run.rustles > 0 && !affordable) return "rustle";
  return null;
}
function hasPair(owned: readonly Piece[]): boolean {
  const seen = new Set<string>();
  for (const p of owned) {
    const key = `${p.kind}:${p.stars}`;
    if (seen.has(key)) return true;
    seen.add(key);
  }
  return false;
}

export interface Numbers {
  health: number;
  attack: number;
  speed: number;
  reach: number;
  armour: number;
  ward: number;
}
export const NUMBER_KEYS = ["health", "attack", "speed", "reach", "armour", "ward"] as const;

export function plainNumbers(cat: Catalog, kind: UnitKind, stars: Stars, level = 0): Numbers {
  const spec = specOf(cat, kind);
  const star = starScale(stars) * (1 + levelBoost(level) / 100);
  return {
    health: Math.round(spec.hp * star),
    attack: Math.round(spec.attack * star),
    speed: spec.speed,
    reach: spec.range,
    armour: spec.armour,
    ward: spec.ward,
  };
}

const EMPTY: Party = { who: "", title: "", figures: [], boons: [], might: 100 };

const startCache = new Map<string, ReadonlyMap<number, Numbers>>();
const START_CACHE_MAX = 6;

export function startNumbers(era: Era, party: Party, seat: number, against: Party = EMPTY): Numbers | null {
  const key = JSON.stringify([era, party, against]);
  let map = startCache.get(key);
  if (!map) {
    const fight = openFight({ seed: 1, era, sides: [party, against] });
    const built = new Map<number, Numbers>();
    for (const u of fight.units) {
      if (u.side !== 0 || u.summoned) continue;
      built.set(u.seat, {
        health: Math.round(u.maxHp),
        attack: Math.round(u.attack),
        speed: u.speed,
        reach: u.range,
        armour: u.armour,
        ward: u.ward,
      });
    }
    if (startCache.size >= START_CACHE_MAX) {
      const oldest = startCache.keys().next().value;
      if (oldest !== undefined) startCache.delete(oldest);
    }
    startCache.set(key, built);
    map = built;
  }
  return map.get(seat) ?? null;
}

export interface StartPlate {
  readonly hp: number;
  readonly shield: number;
  readonly mana: number;
  readonly manaFull: number;
}
export function startPlates(era: Era, ours: Party, theirs: Party): ReadonlyMap<string, StartPlate> {
  const fight = openFight({ seed: 1, era, sides: [ours, theirs] });
  return new Map(
    fight.units
      .filter((u) => !u.summoned)
      .map((u) => [
        `${u.side}:${u.seat}`,
        { hp: Math.round(u.maxHp), shield: u.shield, mana: u.mana, manaFull: u.manaFull },
      ]),
  );
}

export function pieceNumbers(run: RunView, spot: Spot): Numbers | null {
  if (spot.on === "board") return startNumbers(run.era, partyOf(run), spot.at);
  const piece = run.bench[spot.at];
  if (!piece) return null;
  const alone: Party = { ...partyOf(run), figures: [placedOf(run, piece, 7)] };
  return startNumbers(run.era, alone, 7);
}

export const traitCount = (cat: Catalog, party: Pick<Party, "figures">, trait: TraitId, own: boolean): TraitShown =>
  traitShown(cat, trait, countTraits(cat, party.figures)[trait] ?? 0, own);
export const ownWay = (run: Pick<RunView, "way"> | null | undefined): boolean => run?.way.figures.pool === "own";
export const ownTraitCount = (run: RunView, trait: TraitId): TraitShown =>
  traitCount(catalogOf(run), partyOf(run), trait, ownWay(run));
export const countWords = (c: Pick<TraitShown, "count" | "next">): string =>
  c.next === null ? String(c.count) : `${c.count}/${c.next}`;

export function whereIs(run: RunView, kind: FigureId): "board" | "bench" | "stall" | null {
  if (run.board.some((p) => p?.kind === kind)) return "board";
  if (run.bench.some((p) => p?.kind === kind)) return "bench";
  if (run.stall.includes(kind)) return "stall";
  return null;
}

export const membersOf = (cat: Catalog, trait: TraitId, among: readonly FigureId[]): FigureId[] =>
  among
    .filter((id) => traitsOf(cat, id).includes(trait))
    .toSorted((a, b) => figureIn(cat, a).tier - figureIn(cat, b).tier);

export const opening = (name: string): string => name.charAt(0).toUpperCase() + name.slice(1);
export const acrossName = (party: Pick<Party, "who" | "by">): string =>
  party.by === undefined ? nowCalled(party.who) : party.who;

export function fightTitle(result: FightResult, ticks: number): string {
  const how = result === "win" ? "Room won" : result === "loss" ? "Room lost" : "A draw";
  return `${how} · ${Math.max(1, Math.round(ticks / HZ))} s`;
}

export function watchersOf(runNumber: number, across: Pick<Party, "who" | "by">): [FigureId, FigureId] {
  const skip = regularOf(across)?.kind;
  const others = REGULARS.map((r) => r.kind).filter((k) => k !== skip);
  const roll = mix(runNumber, 0x5ea7);
  const a = others[roll % others.length] ?? "moth";
  const rest = others.filter((k) => k !== a);
  return [a, rest[(roll >>> 8) % rest.length] ?? "crab7"];
}

export const arrivalOf = (run: Pick<RunView, "room" | "record" | "before">): string =>
  `${run.room}:${roomsFought(run)}`;

export function healthWords(run: RunView | null): string {
  if (!run?.versus) {
    return `A lost room costs ${ECONOMY.lossBase} health, and 1 more for each enemy left standing, up to ${ECONOMY.lossMost}. At 0 the raid is over.`;
  }
  const room = roomsFought(run);
  const { damage } = versusStage(room);
  const now =
    damage > 0
      ? `${damage} health, and ${VERSUS.perEnemy} more for each enemy left standing`
      : `${VERSUS.perEnemy} health for each enemy left standing, at least ${VERSUS.least}`;
  const next = VERSUS.stages.find((s) => s.from > room);
  const later = next ? ` From room ${next.from + 1}: ${next.damage}, and ${VERSUS.perEnemy} for each enemy.` : "";
  return `A lost or drawn room costs ${now}.${later} At 0 you are out.`;
}
