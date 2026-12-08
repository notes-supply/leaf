import type { Catalog } from "./content/catalog.ts";
import { type FigureId, figureIn } from "./content/figures.ts";
import { carriedTraits, type ItemId } from "./content/items.ts";
import { KINS, type TraitId } from "./content/traits.ts";
import { besideOf, COLS, HOME_ROWS, standRow } from "./hex.ts";

const MIDDLE_OUT = [3, 2, 4, 1, 5, 0, 6] as const;
const NONE: ReadonlySet<number> = new Set();
const middleRank = (col: number): number => MIDDLE_OUT.findIndex((c) => c === col);
const EDGES_IN = [0, 6, 1, 5, 2, 4, 3] as const;

export interface Standing {
  kind: FigureId;
  health: number;
  items?: readonly ItemId[];
}

export function arrange(
  cat: Catalog,
  party: readonly Standing[],
  leaping: boolean,
  closed: ReadonlySet<number> = NONE,
): number[] {
  const seats = party.map(() => -1);
  const taken = new Set<number>();
  const sit = (who: number, row: number, cols: readonly number[]): boolean => {
    for (const col of cols) {
      const seat = row * COLS + col;
      if (taken.has(seat) || closed.has(seat)) continue;
      taken.add(seat);
      seats[who] = seat;
      return true;
    }
    return false;
  };
  const sitIn = (who: number, rows: readonly number[], cols: readonly number[]): void => {
    for (const row of rows) if (sit(who, row, cols)) return;
    for (let row = 0; row < HOME_ROWS; row++) if (sit(who, row, cols)) return;
  };
  const spec = (i: number) => figureIn(cat, party[i]?.kind ?? "rock");
  const health = (i: number): number => party[i]?.health ?? 0;
  const everyone = party.map((_, i) => i);
  const isSneak = (i: number): boolean => leaping && spec(i).calling === "sneak";
  const close = everyone
    .filter((i) => spec(i).range <= 1 && !isSneak(i))
    .toSorted(
      (a, b) =>
        Number(spec(b).calling === "bulwark") - Number(spec(a).calling === "bulwark") || health(b) - health(a) || a - b,
    );
  const sneaks = everyone.filter(isSneak);
  const far = everyone
    .filter((i) => spec(i).range > 1)
    .toSorted((a, b) => spec(a).range - spec(b).range || health(b) - health(a) || a - b);
  if (close.length === 0 && far.length > 1) {
    const sturdiest = far
      .filter((i) => spec(i).rooted !== true && spec(i).stands !== "room")
      .toSorted((a, b) => health(b) - health(a) || a - b)[0];
    if (sturdiest !== undefined) {
      far.splice(far.indexOf(sturdiest), 1);
      close.push(sturdiest);
    }
  }
  const free = (seat: number): boolean => !taken.has(seat) && !closed.has(seat);
  const kept: number[] = [];
  for (const i of far.filter((f) => spec(f).stands === "room")) {
    const rows = [standRow(spec(i).range), standRow(spec(i).range) - 1];
    const seat = rows
      .flatMap((row) => MIDDLE_OUT.map((col) => row * COLS + col))
      .find((s) => free(s) && besideOf(s).filter(free).length >= 2);
    if (seat === undefined) continue;
    taken.add(seat);
    seats[i] = seat;
    for (const s of besideOf(seat).filter(free).slice(0, 2)) {
      taken.add(s);
      kept.push(s);
    }
  }
  for (const i of close) sitIn(i, [0, 1], MIDDLE_OUT);
  for (const i of far)
    if (seats[i] === -1) sitIn(i, [standRow(spec(i).range), standRow(spec(i).range) - 1], MIDDLE_OUT);
  for (const i of sneaks) sitIn(i, [3, 2], EDGES_IN);
  for (const s of kept) taken.delete(s);
  for (const i of everyone.filter((f) => spec(f).stands === "mana")) {
    const dearest = new Set(
      everyone
        .filter((f) => f !== i && spec(f).mana[1] > 0)
        .toSorted((a, b) => spec(b).mana[1] - spec(a).mana[1] || a - b)
        .slice(0, 2)
        .map((f) => seats[f] ?? -1),
    );
    const touches = (seat: number): number => besideOf(seat).filter((s) => dearest.has(s)).length;
    const was = seats[i] ?? -1;
    taken.delete(was);
    const best = Array.from({ length: HOME_ROWS * COLS }, (_, n) => {
      const row = HOME_ROWS - 1 - Math.floor(n / COLS);
      return row * COLS + (MIDDLE_OUT[n % COLS] ?? 0);
    })
      .filter((seat) => free(seat))
      .reduce((top, seat) => (touches(seat) > touches(top) ? seat : top), was);
    taken.add(best);
    seats[i] = best;
  }
  sitTouching(cat, party, seats, taken, free);
  sitInRow(cat, party, seats, taken, free);
  return seats;
}

function sitInRow(
  cat: Catalog,
  party: readonly Standing[],
  seats: number[],
  taken: Set<number>,
  free: (seat: number) => boolean,
): void {
  const spec = (i: number) => figureIn(cat, party[i]?.kind ?? "rock");
  for (const [i, was] of seats.entries()) {
    if (was < 0 || spec(i).stands !== "row") continue;
    const bars = (row: number): number =>
      seats.filter((s, j) => j !== i && s >= 0 && Math.floor(s / COLS) === row && spec(j).mana[1] > 0).length;
    const home = standRow(spec(i).range);
    const best = Array.from({ length: HOME_ROWS }, (_, row) => row).toSorted(
      (a, b) => bars(b) - bars(a) || Math.abs(a - home) - Math.abs(b - home) || b - a,
    )[0];
    if (best === undefined || bars(Math.floor(was / COLS)) >= bars(best)) continue;
    const seat = MIDDLE_OUT.map((col) => best * COLS + col).find(free);
    if (seat === undefined) continue;
    taken.delete(was);
    taken.add(seat);
    seats[i] = seat;
  }
}

const originsOf = (cat: Catalog, s: Standing | undefined): TraitId[] =>
  s ? carriedTraits(cat, s.kind, s.items ?? []).filter((t) => KINS.some((k) => k === t)) : [];
function touchingOrigins(cat: Catalog): TraitId[] {
  const lists = cat.order
    .filter((id) => figureIn(cat, id).stands === "touching")
    .map((kind) => originsOf(cat, { kind, health: 0 }));
  return (lists[0] ?? []).filter((t) => lists.every((l) => l.includes(t)));
}
function sitTouching(
  cat: Catalog,
  party: readonly Standing[],
  seats: number[],
  taken: Set<number>,
  free: (seat: number) => boolean,
): void {
  const kind = (i: number): FigureId => party[i]?.kind ?? "rock";
  const huddles = touchingOrigins(cat);
  const sitsTouching = (i: number): boolean =>
    figureIn(cat, kind(i)).stands === "touching" || originsOf(cat, party[i]).some((t) => huddles.includes(t));
  const movers = party
    .map((_, i) => i)
    .filter((i) => sitsTouching(i) && (seats[i] ?? -1) >= 0)
    .toSorted((a, b) => Math.floor((seats[a] ?? 0) / COLS) - Math.floor((seats[b] ?? 0) / COLS) || a - b);
  const settled: number[] = [];
  const allOf = (origins: readonly TraitId[]): number[] =>
    settled.filter((j) => originsOf(cat, party[j]).some((t) => origins.includes(t))).map((j) => seats[j] ?? -1);
  for (const i of movers) {
    const was = seats[i] ?? -1;
    const own = allOf(originsOf(cat, party[i]));
    const touches = (seat: number): number => besideOf(seat).filter((s) => own.includes(s)).length;
    settled.push(i);
    if (own.length === 0 || touches(was) > 0) continue;
    const home = standRow(figureIn(cat, kind(i)).range);
    const best = Array.from({ length: HOME_ROWS * COLS }, (_, n) => n)
      .filter((seat) => free(seat) && touches(seat) > 0)
      .toSorted(
        (a, b) =>
          touches(b) - touches(a) ||
          Math.abs(Math.floor(a / COLS) - home) - Math.abs(Math.floor(b / COLS) - home) ||
          middleRank(a % COLS) - middleRank(b % COLS),
      )[0];
    if (best === undefined) continue;
    taken.delete(was);
    taken.add(best);
    seats[i] = best;
  }
}
