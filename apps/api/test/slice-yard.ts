import { type Ctx, playerId } from "@sequoia-leaf/core";
import { FACTORY, here, type Yard } from "@sequoia-leaf/factory";

export const T0 = Date.UTC(2026, 11, 6, 12);
export const alice = playerId("00000000-0000-4000-8000-000000000a11");

export function kept(yard: Yard): string {
  yard.seen = here(yard);
  yard.at = T0;
  return FACTORY.encode(yard);
}

const ctxAt = (now: number): Ctx => ({
  now,
  player: { id: alice, guest: false },
  seed: 0,
  room: 0,
  awards: [],
  postcards: {},
});

export function oneRun(text: string, now: number): string {
  const y = FACTORY.decode(text);
  if (!y) throw new Error("the yard does not read");
  FACTORY.tend?.(y, ctxAt(now), () => true);
  return FACTORY.encode(FACTORY.advance(y, ctxAt(now)));
}
