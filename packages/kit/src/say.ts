import { exact, num, PER_MINUTE, whole } from "@sequoia-leaf/core";

import { el } from "./dom.ts";

export {
  aMinute,
  coinsText,
  duration,
  exact,
  num,
  PER_MINUTE,
  perMinute,
  powerText,
  tilesText,
  timeText,
  whole,
} from "@sequoia-leaf/core";

export const perMinuteNode = (v: number, classes = ""): HTMLElement =>
  el("span", classes, {}, el("span", "k-name", { text: num(v) }), el("span", "k-s k-dim", { text: PER_MINUTE }));

/** A short Coin total beside a name. Keep three significant digits, rounding
 * before choosing a unit so the next million never reads as 1,000k. */
export function shortCoins(coins: number): string {
  if (coins < 100_000) return whole(coins);
  const n = Number(coins.toPrecision(3));
  if (n >= 1e12) return `${exact(n / 1e12)}t`;
  if (n >= 1e9) return `${exact(n / 1e9)}b`;
  if (n >= 1e6) return `${exact(n / 1e6)}m`;
  return `${whole(n / 1e3)}k`;
}
