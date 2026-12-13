import { num, PER_MINUTE } from "@sequoia-leaf/core";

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
