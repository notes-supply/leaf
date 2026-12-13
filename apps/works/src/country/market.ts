import { POST_RUNS } from "@sequoia-leaf/core";
import type { Town } from "@sequoia-leaf/world";

export const SHOPS = [
  { at: 1, name: "Print shop", words: "Please stop licking the window." },
  { at: 3, name: "Bakery", words: "I left a pie out to cool. Have you seen a cat?" },
  { at: 9, name: "Clock shop", words: "All my clocks agree twice a day." },
  { at: 27, name: "Dye shop", words: "We had a small spill. Mind the purple ducks." },
  { at: 81, name: "Seed shop", words: "That redwood came in a very small bag." },
  { at: 243, name: "Lamp shop", words: "I leave one on for the last cart." },
  { at: 729, name: "Music shop", words: "The town band is a cat and a tin." },
  { at: 2187, name: "Ice cream shop", words: "We tried a cone of every flavour. Send help." },
] as const;

/** The square keeps its marks even when all its plots are full. */
export function shopsAt(marks: number, plots: number): number {
  let n = 0;
  for (const shop of SHOPS) {
    if (marks < shop.at || n >= plots) break;
    n++;
  }
  return n;
}
export const stampInk = (sent: number) => (sent >= POST_RUNS ? "gold" : sent > 0 ? "colour" : "empty");

export interface MarketView {
  readonly at: number | null;
  readonly plots: number;
  readonly stamp: number | null;
  readonly towns: readonly Town[];
  readonly sent: readonly number[];
  readonly visit: (at: number | null) => void;
}
