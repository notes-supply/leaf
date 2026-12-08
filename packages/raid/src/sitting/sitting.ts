import { type Catalog, catalogOf } from "../content/catalog.ts";
import { type FigureId, figureIn, type Tier } from "../content/figures.ts";
import { type ComponentId, drawnComponents, isComponentId } from "../content/items.ts";
import type { Era } from "../content/releases.ts";
import { FIGHT, REGULARS, type RoomKind, ROOMS } from "../content/rooms.ts";
import type { TraitId } from "../content/traits.ts";
import type { FightSetup, FightSummary } from "../fight/types.ts";
import type { Side } from "../hex.ts";
import type { Party } from "../party.ts";
import { partyOf, REFUSALS, type Run, type Why } from "../run.ts";

export const CHAIRS = 8;
export const TRAIL = 0;

export const CLOCK = {
  open: 30 * 60_000,
  countdown: 60_000,
  away: 20_000,
  alone: 5 * 60_000,
  together: 12_000,
  pair: 5_000,
  last: 8_000,
  take: 700,
  early: 5,
  plan: 30_000,
  planLater: 35_000,
  after: 4_000,
} as const;
export const STEP_MS = 1000 / FIGHT.hz;

export const CAROUSELS: readonly (readonly Tier[])[] = [
  [1, 1, 1, 1, 1, 1, 1, 1, 1],
  [2, 2, 2, 2, 2, 3, 3, 3, 3],
  [3, 3, 3, 4, 4, 4, 4, 5, 5],
];
export const ringItems = (cat: Catalog): readonly ComponentId[] => [...drawnComponents(cat), ...drawnComponents(cat)];
export type RingItem = ComponentId | "tongs";
export const isRingItem = (v: unknown): v is RingItem => isComponentId(v) || v === "tongs";

export interface Member {
  id: string;
  name: string;
}
export type Who = ({ is: "member" } & Member) | { is: "regular"; figure: FigureId; habit: TraitId };

export interface Seat {
  who: Who;
  run: Run;
  shown: Party;
  place: number | null;
}

export interface Offer {
  kind: FigureId;
  item: RingItem;
  by: number | null;
}

export type Stage =
  | { at: "open"; until: number; sat: Member[] }
  | { at: "carousel"; until: number; ring: Offer[]; turns: number[]; open: number; ends: number }
  | { at: "plan"; until: number; ready: number[] }
  | { at: "fight"; until: number; done: number[] }
  | { at: "over"; ended: number };

export interface Owed {
  key: string;
  member: string;
  coins: number;
}

export interface Sitting {
  rng: number;
  // The era of its last deadline, at that deadline's own moment (or of its opening, or its start): what it and every seat's run draw from.
  era: Era;
  by: string;
  room: number;
  stage: Stage;
  seats: Seat[];
  pairs: [number, number][];
  odd: [number, number] | null;
  owed: Owed[];
}

export const seatsIn = (t: Pick<Sitting, "seats">): Seat[] => t.seats.filter((seat) => seat.place === null);
export const watched = (t: Pick<Sitting, "seats">): boolean => seatsIn(t).some((seat) => seat.who.is === "member");
type Seats = { readonly seats: readonly Pick<Seat, "who" | "place">[] };
export const membersIn = (t: Seats): number[] =>
  t.seats.flatMap((seat, i) => (seat.place === null && seat.who.is === "member" ? [i] : []));
export const marked = (seats: readonly number[], seat: number, on: boolean): number[] =>
  [...seats.filter((s) => s !== seat), ...(on ? [seat] : [])].toSorted((a, b) => a - b);
export function waitingOn(t: Seats & { readonly stage: Stage }): number[] {
  const { stage } = t;
  if (stage.at === "plan") return membersIn(t).filter((seat) => !stage.ready.includes(seat));
  if (stage.at === "fight") return membersIn(t).filter((seat) => !stage.done.includes(seat));
  if (stage.at !== "carousel") return [];
  return stage.turns
    .slice(0, stage.open)
    .filter((seat) => t.seats[seat]?.place === null && !stage.ring.some((offer) => offer.by === seat));
}
export const later = (t: Pick<Sitting, "seats">, at: number, ms: number): number => (watched(t) ? at + ms : at);
export const kindOf = (room: number): RoomKind => ROOMS[room]?.kind ?? "spar";
export const planMs = (room: number): number => (room < CLOCK.early ? CLOCK.plan : CLOCK.planLater);

export const nameOf = (cat: Catalog, who: Who): string =>
  who.is === "member"
    ? who.name
    : (REGULARS.find((r) => r.kind === who.figure)?.name ?? figureIn(cat, who.figure).name);

export function signed({ who, run }: Pick<Seat, "who" | "run">): Party {
  return { ...partyOf(run), who: nameOf(catalogOf(run), who), ...(who.is === "member" && { by: who.id }) };
}

export function sideOf(setup: FightSetup, who: Who): Side {
  const across = setup.sides[1];
  const theirs =
    who.is === "member"
      ? across.by === who.id
      : across.by === undefined && across.who === nameOf(catalogOf(setup), who);
  return theirs ? 1 : 0;
}

export function sided(outcome: FightSummary, side: Side): FightSummary {
  if (side === 0) return outcome;
  const result = outcome.result === "win" ? "loss" : outcome.result === "loss" ? "win" : "draw";
  return { ...outcome, result, standing: [outcome.standing[1], outcome.standing[0]] };
}

export function facing(t: Pick<Sitting, "pairs" | "odd">, seat: number): number | null {
  for (const [home, away] of t.pairs) {
    if (home === seat) return away;
    if (away === seat) return home;
  }
  return t.odd?.[0] === seat ? t.odd[1] : null;
}

export const SITTING_REFUSALS = {
  not_open: "That table has started.",
  not_started: "The table has not started yet.",
  table_over: "That table is over.",
  seated: "You are at that table already.",
  not_seated: "You are not at that table.",
  not_opener: "You do not start this table.",
  out: "You are out.",
  carousel: "The carousel is not over yet.",
  no_carousel: "There is no carousel now.",
  no_fight: "There is no fight now.",
  moved_on: "The table has moved on.",
  not_your_turn: "It is not your turn yet.",
  picked: "You have taken a figure already.",
  taken: "Somebody took that one.",
  not_in_ring: "That is not in the ring.",
} as const;
export type SittingWhy = keyof typeof SITTING_REFUSALS;

export interface Refusal {
  ok: false;
  code: SittingWhy | Why;
  why: string;
}
const isWhy = (code: string): code is Why => Object.hasOwn(REFUSALS, code);
export const refuse = (code: SittingWhy | Why): Refusal => ({
  ok: false,
  code,
  why: isWhy(code) ? REFUSALS[code] : SITTING_REFUSALS[code],
});

const MOVES = { pick: "carousel", ready: "plan", watched: "fight" } as const;
export function notNow(at: Stage["at"], move: keyof typeof MOVES): SittingWhy | Why | null {
  if (at === MOVES[move]) return null;
  if (move === "ready") return notPlanning(at);
  return at === "over" ? "table_over" : move === "pick" ? "no_carousel" : "no_fight";
}
export function notPlanning(at: Stage["at"]): SittingWhy | Why | null {
  if (at === "plan") return null;
  return at === "open" ? "not_started" : at === "carousel" ? "carousel" : at === "fight" ? "fighting" : "table_over";
}
