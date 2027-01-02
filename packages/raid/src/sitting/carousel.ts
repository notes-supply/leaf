import { below, pick, shuffled } from "@sequoia-leaf/core";

import { available, catalogOf } from "../content/catalog.ts";
import type { FigureId, Tier } from "../content/figures.ts";
import { COLS } from "../hex.ts";
import { counted, withAll } from "../racks.ts";
import { fielded, merge, newPiece, type Note, pieces, type RunView, sellValue } from "../run.ts";
import {
  CLOCK,
  later,
  type Offer,
  type RingItem,
  ringItems,
  type Sitting,
  type SittingWhy,
  type Stage,
  waitingOn,
} from "./sitting.ts";

export type Carousel = Extract<Stage, { at: "carousel" }>;

export function join(run: RunView, kind: FigureId, item: RingItem): Note[] {
  if (run.stage.phase === "plan" && run.stage.picks[0]?.kind === "starter") run.stage.picks.shift();
  const twins = pieces(run).filter((p) => p.kind === kind && p.stars === 1).length;
  const slot = run.bench.indexOf(null);
  const piece = newPiece(run, kind);
  if (item === "tongs") run.rack = counted(run.rack, item, 1);
  else piece.items = [item];
  const placed = fielded(run) === 0 || slot >= 0;
  if (fielded(run) === 0) run.board[Math.floor(COLS / 2)] = piece;
  else if (slot >= 0) run.bench[slot] = piece;
  else if (twins < 2) {
    run.acorns += sellValue(catalogOf(run), piece);
    run.rack = withAll(run.rack, piece.items);
    return [];
  }
  const notes: Note[] = [];
  merge(run, placed ? null : piece, notes);
  return notes;
}

const left = (ring: readonly Offer[]): number[] => ring.flatMap((offer, i) => (offer.by === null ? [i] : []));
export const hasTaken = (stage: Carousel, seat: number): boolean => stage.ring.some((offer) => offer.by === seat);

export function cannotTake(stage: Carousel, seat: number, offer: number): SittingWhy | null {
  const turn = stage.turns.indexOf(seat);
  if (turn < 0 || turn >= stage.open) return "not_your_turn";
  if (hasTaken(stage, seat)) return "picked";
  const wanted = stage.ring[offer];
  if (!wanted) return "not_in_ring";
  return wanted.by === null ? null : "taken";
}

export function take(t: Sitting, stage: Carousel, seat: number, at: number): Note[] {
  const offer = stage.ring[at];
  const run = t.seats[seat]?.run;
  if (!offer || !run) return [];
  offer.by = seat;
  return join(run, offer.kind, offer.item);
}

export function takeAny(t: Sitting, stage: Carousel, seat: number): void {
  const free = left(stage.ring);
  if (free.length > 0) take(t, stage, seat, pick(t, free));
}

const isRegular = (t: Sitting, seat: number): boolean => t.seats[seat]?.who.is === "regular";
const regularsDue = (t: Sitting): number[] => waitingOn(t).filter((seat) => isRegular(t, seat));

function groupFrom(t: Sitting, stage: Carousel, from: number): number {
  if (t.room !== 0) return Math.min(stage.turns.length, from + 2);
  const regular = stage.turns.findIndex((seat) => isRegular(t, seat));
  return from === 0 && regular > 0 ? regular : stage.turns.length;
}

function letIn(t: Sitting, stage: Carousel, at: number): void {
  const from = stage.open;
  const to = groupFrom(t, stage, from);
  const regulars = stage.turns.slice(from, to).filter((seat) => isRegular(t, seat)).length;
  const most = from === 0 && t.room === 0 ? CLOCK.together : to >= stage.turns.length ? CLOCK.last : CLOCK.pair;
  stage.open = to;
  stage.ends = later(t, at, Math.max(most, (regulars + 1) * CLOCK.take));
  waitFrom(t, stage, at);
  if (waitingOn(t).length === 0) stage.until = at;
}
function waitFrom(t: Sitting, stage: Carousel, at: number): void {
  stage.until = Math.min(stage.ends, regularsDue(t).length > 0 ? later(t, at, CLOCK.take) : stage.ends);
}

export function layCarousel(t: Sitting, at: number, costs: readonly Tier[]): void {
  const items = shuffled(t, ringItems(catalogOf(t)));
  const piles = new Map<Tier, FigureId[]>();
  const ring = costs.flatMap((tier, i): Offer[] => {
    const pile = piles.get(tier) ?? [];
    if (pile.length === 0) pile.push(...shuffled(t, available(catalogOf(t), { for: "carousel", tier })));
    piles.set(tier, pile);
    const kind = pile.pop();
    const item = items[i % items.length];
    return kind && item ? [{ kind, item, by: null }] : [];
  });
  const tongs = ring[below(t, ring.length)];
  if (tongs) tongs.item = "tongs";
  const resolve = (seat: number): number => t.seats[seat]?.run.resolve ?? 0;
  const turns = t.seats
    .flatMap((seat, i) => (seat.place === null ? [i] : []))
    .toSorted((a, b) => resolve(a) - resolve(b) || a - b);
  const stage: Carousel = { at: "carousel", until: at, ring, turns, open: 0, ends: at };
  t.stage = stage;
  letIn(t, stage, at);
}

export function turnCarousel(t: Sitting, stage: Carousel): boolean {
  const at = stage.until;
  const taken = stage.ring.filter((offer) => offer.by !== null).length;
  const [regular] = regularsDue(t);
  if (regular !== undefined) takeAny(t, stage, regular);
  if (waitingOn(t).length > 0 && at < stage.ends) {
    waitFrom(t, stage, at);
    return false;
  }
  for (const seat of waitingOn(t)) takeAny(t, stage, seat);
  if (stage.open < stage.turns.length) {
    letIn(t, stage, at);
    return false;
  }
  const tookNow = stage.ring.filter((offer) => offer.by !== null).length > taken;
  if (!tookNow && at >= stage.ends) return true;
  stage.ends = later(t, at, CLOCK.take);
  stage.until = stage.ends;
  return false;
}
