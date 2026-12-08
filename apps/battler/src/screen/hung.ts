export interface Hung {
  readonly at: number;
  readonly lands: number;
}

export const hangs = (at: number, ticks: number): Hung => ({ at, lands: at + ticks });

export function fateOf(
  h: Hung,
  c: number,
  fight: { readonly over: boolean; readonly tick: number },
): "hangs" | "lands" | "never" {
  if (fight.over && fight.tick < h.lands) return "never";
  return c >= h.lands ? "lands" : "hangs";
}

export const stillCaught = (h: Hung, fellAt: number, c: number): boolean => fellAt >= h.lands || fellAt > c;

export const APART = 3;
export function bathOf(h: Hung, i: number, c: number): "itself" | "bubble" {
  return c >= h.at + i * APART && c < h.lands ? "bubble" : "itself";
}
