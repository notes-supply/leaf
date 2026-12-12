import type { GameId } from "./games.ts";

/** An accolade names an award kept for good. Its id is the award's, even when it gives no title. */
export const ACCOLADES = [
  { id: "founder", name: "Founder", title: "Founder", earned: "Had a yard before the country opened.", game: "works" },
] as const satisfies readonly {
  id: string;
  name: string;
  title: string | null;
  earned: string;
  game: GameId;
}[];

export type AccoladeId = (typeof ACCOLADES)[number]["id"];
export const TITLES = ACCOLADES.filter((a) => a.title !== null);
export const titleOf = (id: unknown) => TITLES.find((a) => a.id === id);

export interface EarnedTitle {
  readonly id: (typeof TITLES)[number]["id"];
  readonly at: number;
}

export interface PlayerName {
  readonly name: string | null;
  readonly title?: EarnedTitle;
}

export const canWearTitle = (held: readonly EarnedTitle["id"][], id: string | null): id is EarnedTitle["id"] | null =>
  id === null || held.some((h) => h === id);

/** Held in earning order. No choice yet wears the first. A choice of None stays off across later wins. */
export const wornTitle = (held: readonly EarnedTitle[], choice: string | null | undefined): EarnedTitle | undefined =>
  choice === undefined ? held[0] : held.find((t) => t.id === choice);
