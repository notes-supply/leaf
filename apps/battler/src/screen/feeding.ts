import { mealFor, type RunView, type Spot } from "@sequoia-leaf/raid";

const gregsIn = (row: RunView["board"], on: Spot["on"]): { spot: Spot; stars: number }[] =>
  row
    .flatMap((piece, at) => (piece?.kind === "greg" ? [{ spot: { on, at }, stars: piece.stars }] : []))
    .toSorted((a, b) => b.stars - a.stars);

export const gregsOf = (run: RunView): Spot[] =>
  [...gregsIn(run.board, "board"), ...gregsIn(run.bench, "bench")].map((g) => g.spot);

export type FeedOffer = { to: Spot; gained: number } | { full: true } | null;

export function feedOffer(run: RunView, from: Spot): FeedOffer {
  const gregs = gregsOf(run);
  if (gregs.length === 0 || from.on !== "bench") return null;
  for (const to of gregs) {
    const meal = mealFor(run, from, to);
    if (meal.ok) return { to, gained: meal.gained };
    if (meal.code !== "greg_full") return null;
  }
  return { full: true };
}

export const feedWords = (offer: Exclude<FeedOffer, null>): string =>
  "full" in offer ? "Greg is full" : `Feed Greg +${offer.gained}%`;
