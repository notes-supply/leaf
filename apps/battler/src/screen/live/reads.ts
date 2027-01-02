import { catalogOf, type FightResult, figureIn, refusalText, type RunView, VERSUS } from "@sequoia-leaf/raid";
import { startsAt } from "@sequoia-leaf/raid/sitting/lobby.ts";
import { CHAIRS, SITTING_REFUSALS, waitingOn } from "@sequoia-leaf/raid/sitting/sitting.ts";
import type { SeatView, SittingView } from "@sequoia-leaf/raid/sitting/view.ts";

import { opening } from "../logic.ts";

export const secondsTo = (at: number, now: number): number => Math.max(0, Math.ceil((at - now) / 1000));

const STAGES: Readonly<Record<SittingView["stage"]["at"], string>> = {
  open: "Waiting to start",
  carousel: "Carousel",
  plan: "Planning",
  fight: "Fight",
  over: "Over",
};

export function clockOf(view: SittingView, now: number): { label: string; seconds: number | null } {
  const { stage } = view;
  const label = STAGES[stage.at];
  const starts = startsAt(stage);
  if (starts !== null) return { label, seconds: secondsTo(starts, now) };
  if (stage.at === "open" || stage.at === "over") return { label, seconds: null };
  return { label, seconds: secondsTo(stage.at === "carousel" ? stage.ends : stage.until, now) };
}
export function clockText(view: SittingView, now: number): string {
  const { label, seconds } = clockOf(view, now);
  return seconds === null ? label : `${label} · ${seconds} s`;
}

export function scoutable({ stage, you, seats }: Pick<SittingView, "stage" | "you" | "seats">): boolean {
  if (stage.at === "plan" || stage.at === "carousel") return true;
  return stage.at === "fight" && you !== null && (stage.done.includes(you) || seats[you]?.place !== null);
}

export function scoutedRun(view: SittingView, seat: number): RunView | null {
  const them = view.seats[seat];
  if (!view.run || !them) return null;
  const { board, bench, rack, acorns, level, xp, boons } = structuredClone(them.table);
  return {
    ...view.run,
    board,
    bench,
    rack,
    acorns,
    level,
    xp,
    resolve: them.resolve,
    streak: them.streak,
    stage: { phase: "plan", picks: [] },
    boons,
    foe: { ...view.run.foe, who: "", title: "", figures: [] },
    last: null,
  };
}

export const seatName = (seat: Pick<SeatView, "name">): string => opening(seat.name);

export function facingLine(view: SittingView): string | null {
  const mine = view.you === null ? null : view.seats[view.you];
  const faces = mine?.faces ?? null;
  const them = faces === null ? null : view.seats[faces];
  if (!them) return null;
  return them.faces === view.you ? `Against ${seatName(them)}` : `Against a copy of ${seatName(them)}'s board`;
}

export interface PlayerRow {
  seat: number;
  name: string;
  resolve: number;
  fill: number;
  place: number | null;
  you: boolean;
  facing: boolean;
}

export function playerRows(view: SittingView): PlayerRow[] {
  const mine = view.you === null ? null : view.seats[view.you];
  return view.seats.map((seat, i) => ({
    seat: i,
    name: seatName(seat),
    resolve: Math.max(0, seat.resolve),
    fill: Math.min(1, Math.max(0, seat.resolve / VERSUS.health)),
    place: seat.place,
    you: i === view.you,
    facing: mine?.faces === i,
  }));
}

export function ordinal(n: number): string {
  const tens = n % 100;
  if (tens >= 11 && tens <= 13) return `${n}th`;
  return `${n}${["th", "st", "nd", "rd"][n % 10] ?? "th"}`;
}
export const placeText = (place: number, seats = CHAIRS): string => `${ordinal(place)} of ${seats}`;

export type Turn =
  | { at: "none" }
  | { at: "waiting"; before: number }
  | { at: "choosing"; seconds: number }
  | { at: "taken"; offer: number };

export function turnOf(view: SittingView, now: number): Turn {
  const { stage, you } = view;
  if (stage.at !== "carousel" || you === null) return { at: "none" };
  const offer = stage.ring.findIndex((o) => o.by === you);
  if (offer >= 0) return { at: "taken", offer };
  const turn = stage.turns.indexOf(you);
  if (turn < 0) return { at: "none" };
  if (turn < stage.open) return { at: "choosing", seconds: secondsTo(stage.ends, now) };
  const taken = (seat: number): boolean => stage.ring.some((o) => o.by === seat);
  const before = stage.turns.slice(0, turn).filter((seat) => !taken(seat) && view.seats[seat]?.place === null);
  return { at: "waiting", before: before.length };
}

export function choosingNow(view: SittingView): number[] {
  const { stage } = view;
  if (stage.at !== "carousel") return [];
  return stage.turns.slice(0, stage.open).filter((seat) => !stage.ring.some((o) => o.by === seat));
}

export function paidLines(result: FightResult | null, before: RunView, after: RunView): string[] {
  const lines = [result === "win" ? "Room won" : result === "loss" ? "Room lost" : result === "draw" ? "A draw" : null];
  const health = after.resolve - before.resolve;
  const acorns = after.acorns - before.acorns;
  if (health !== 0) lines.push(`${health > 0 ? "+" : ""}${health} health`);
  if (acorns !== 0) lines.push(`${acorns > 0 ? "+" : ""}${acorns} acorns`);
  if (after.level > before.level) lines.push(`Level ${after.level}`);
  return lines.filter((line) => line !== null);
}

export function refusalWords(code: string, why = ""): string {
  if (why !== "") return why;
  const own = Object.entries(SITTING_REFUSALS).find(([c]) => c === code);
  return own ? own[1] : refusalText(code);
}

const players = (n: number): string => `${n} ${n === 1 ? "player" : "players"}`;

export function turnLine(view: SittingView, now: number): string {
  const { stage } = view;
  if (stage.at !== "carousel") return "";
  const turn = turnOf(view, now);
  if (turn.at === "taken") {
    const offer = stage.ring[turn.offer];
    return offer ? `You took ${figureIn(catalogOf(view), offer.kind).name}.` : "";
  }
  if (turn.at === "choosing") return "Your turn: choose one.";
  return turn.at === "waiting" ? `Your turn after ${players(turn.before)}.` : "";
}

export function waitingLine(view: SittingView): string {
  const { you, stage } = view;
  if (you === null || view.seats[you]?.place !== null || (stage.at !== "plan" && stage.at !== "fight")) return "";
  const left = waitingOn(view);
  if (left.includes(you)) return "";
  const [one] = left;
  const them = one === undefined ? undefined : view.seats[one];
  if (!them) return "";
  return left.length === 1 ? `Waiting for ${seatName(them)}.` : `Waiting for ${players(left.length)}.`;
}

export function clockLine(view: SittingView, now: number): string {
  if (view.stage.at === "carousel") return turnLine(view, now);
  if (view.stage.at !== "plan" && view.stage.at !== "fight") return "";
  return waitingLine(view) || (facingLine(view) ?? "");
}

export const CLOSED_UNSTARTED = "This table closed before it started.";
export const NOT_SEATED = "You are not at that table any more.";

export const seatedAt = (view: SittingView, member: string): boolean =>
  view.stage.at === "open" ? view.stage.sat.some((m) => m.id === member) : view.you !== null;
export const closedUnstarted = (view: SittingView, was: SittingView): boolean =>
  view.stage.at === "over" && view.seats.length === 0 && was.stage.at === "open";

export function countdownText(at: number, now: number): string {
  const seconds = secondsTo(at, now);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

export function ringMoves(
  room: number | null,
  was: readonly { readonly by: number | null }[],
  now: number,
  ring: readonly { readonly by: number | null }[],
): "lay" | number[] {
  if (room !== now || was.length !== ring.length) return "lay";
  return ring.flatMap((offer, i) => (offer.by !== null && was[i]?.by === null ? [i] : []));
}

export function figureBox(feet: { x: number; y: number }, tall: number, lift: number) {
  return { x: feet.x - 11, y: feet.y - lift - tall - 4, w: 22, h: tall + 14 };
}

const around = (from: number, to: number): number => {
  const d = (((to - from) % (2 * Math.PI)) + 3 * Math.PI) % (2 * Math.PI);
  return d - Math.PI;
};

export function closeUp(
  at: readonly number[],
  spots: ReadonlyMap<number, number>,
  dt: number,
  held: boolean,
  rate: number,
): number[] {
  if (held) return [...at];
  const k = Math.min(1, dt * rate);
  return at.map((a, i) => {
    const spot = spots.get(i);
    return spot === undefined ? a : a + around(a, spot) * k;
  });
}

export function stacking(feet: readonly { x: number; y: number }[]): number[] {
  const order = feet
    .map((_, i) => i)
    .toSorted((a, b) => (feet[a]?.y ?? 0) - (feet[b]?.y ?? 0) || (feet[a]?.x ?? 0) - (feet[b]?.x ?? 0));
  const stack = feet.map(() => 0);
  order.forEach((i, k) => (stack[i] = k + 1));
  return stack;
}

export function focusAfter(ring: readonly { readonly by: number | null }[], had: number): number | null {
  for (let k = 0; k < ring.length; k++) {
    const at = (had + k) % ring.length;
    if (ring[at]?.by === null) return at;
  }
  return null;
}
