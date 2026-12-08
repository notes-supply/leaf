import { STONE } from "@sequoia-leaf/kit/palette.ts";
import type { FightEvent, Suit } from "@sequoia-leaf/raid";

import type { Pt } from "./geometry.ts";

export interface Flying {
  col: string;
  trail: boolean;
  land: (() => void) | null;
  card?: Suit;
}
export const flying = (o: Partial<Flying>): Flying => ({
  col: o.col ?? STONE[3],
  trail: o.trail ?? false,
  land: o.land ?? null,
  ...(o.card && { card: o.card }),
});

export type Stands = Pt & { readonly tall: number };
export interface CardDrawn {
  readonly pip: (suit: Suit, on: Stands) => void;
  readonly stick: (suit: Suit, on: Stands) => void;
}

export function dealing(
  ev: Extract<FightEvent, { t: "shot" }>,
  where: () => Stands | null,
  mark: (() => void) | null,
  drawn: CardDrawn,
): Pick<Flying, "land" | "card"> {
  const suit = ev.card;
  if (!suit) return { land: mark };
  const land = (): void => {
    mark?.();
    const on = where();
    if (!on) return;
    drawn.pip(suit, on);
    if (ev.what === "ability") drawn.stick(suit, on);
  };
  return { land, card: suit };
}
