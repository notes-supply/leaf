/**
 * The plot being cleared, as Orders shows it above the side orders: what it wants, each a picture, a
 * bar and a count kept up to date; its Hand over once everything is delivered, else its Stop, which
 * asks first, saying that what was delivered is not given back (`clearing.ts` in the rules).
 *
 * Under it, with the order clerk, the line of clearings (`queue.ts`): the plots the queue cleared that
 * are still to buy, the one being cleared, then those lined up, in order, each with its price as the
 * land stands; one lined up with what it wants delivered, why it waits, and a press to move it sooner
 * or later or take it out; the line's total, which is what its rows cost bought in that order; and
 * what the page bought for the queue since it was opened (`queue-buys.ts`).
 */
import { clearingReady, clearingWant, type Counts, type Plot, plotPrice } from "@sequoia-leaf/factory";
import { link, mentions } from "@sequoia-leaf/kit/card.ts";
import { amount, asking, asksAgain, el, pressedTwice } from "@sequoia-leaf/kit/dom.ts";
import { coinsText } from "@sequoia-leaf/kit/say.ts";
import type { Scope } from "@sequoia-leaf/kit/scope.ts";

import { handClearing, lineUpLand, stopClearing } from "../plots.ts";
import { boughtByQueue } from "../queue-buys.ts";
import { type Lined, lineMoved, lineWithout, queueView } from "../queue.ts";
import { pressKey, S } from "../state.ts";
import { coins } from "../yard.ts";
import { type Listed, wants, wantsIn } from "./goal.ts";
import { button } from "./parts.ts";
import { itemNames, plotMention, plotRef } from "./refs.ts";

/** Reading the land never starts, stops or moves its clearing. */
function plotName(p: { readonly plot: Plot; readonly name: string }): HTMLElement {
  const name = el("span", "k-thing-name", { text: p.name });
  link(name, plotRef(p.plot));
  return name;
}

/** The plot being cleared, as Orders prints it: which, whether everything is delivered, and what buying it costs now. */
export function clearingLine(): {
  readonly plot: Plot;
  readonly start: string;
  readonly name: string;
  readonly full: boolean;
  readonly price: number;
} | null {
  const w = S.world;
  const c = w.clearing;
  const plot = c ? w.land.plots.find((p) => p.plot === c.plot) : undefined;
  return c && plot
    ? { plot: c.plot, start: c.start, name: plot.name, full: clearingReady(w), price: plotPrice(w, c.plot) }
    : null;
}

/** What has been delivered to the plot being cleared, as it is now. */
const filled = (): Counts | null => S.world.clearing?.filled ?? null;

/** Stopping the clearing, as a spend to be pressed twice for: one key for that clearing as it stands. */
const stopKey = (plot: Plot, start: string): ReturnType<typeof pressKey> => pressKey(`stop-clearing:${plot}:${start}`);

/**
 * The card of the plot being cleared, its rows put in `live` to be kept up to date; nothing while no
 * plot is being cleared. `again` draws Orders again, for Stop's question.
 */
export function clearingCard(life: Scope, again: () => void, live: Listed[]): HTMLElement[] {
  const line = clearingLine();
  const want = line ? clearingWant(S.world, line.plot) : null;
  if (!line || !want) return [];
  const rows = wants(wantsIn(want), filled);
  if (rows) live.push(rows);
  const ask = stopKey(line.plot, line.start);
  const act = line.full
    ? button("sm", ["Hand over"], () => void handClearing(line.plot, line.start))
    : button(`wood sm${asking(ask) ? " asking" : ""}`, [asksAgain(ask, ["Stop"], "Stop?")], () => {
        if (pressedTwice(life, ask, again)) stopClearing(line.plot, line.start);
      });
  const node = el(
    "div",
    line.full ? "k-card order clearing ready" : "k-card order clearing",
    { "data-order": "clearing" },
    el("div", "k-row", {}, el("div", "k-name", {}, "Clearing ", plotName(line)), act),
    rows?.node ?? null,
    asking(ask)
      ? el("div", "k-d", {}, "Stop clearing ", plotName(line), "? The goods delivered are not given back.")
      : el("div", "k-d", { text: `Once it is handed over, it can be bought for ${coinsText(line.price)}.` }),
  );
  return [node];
}

/** The line of clearings as Orders prints it: the line and its total, how many Coins there are, and what the page bought for it; null with nothing to show. Never in a visit. */
export function queueLine(): {
  readonly line: readonly Lined[];
  readonly total: number;
  readonly coins: number;
  readonly bought: ReturnType<typeof boughtByQueue>;
} | null {
  const view = S.visiting === null ? queueView(S.world) : null;
  // The plot being cleared is in the line where it stands, so the rows come to the total; alone, its own card says it all.
  const line = view?.line.some((l) => l.is !== "clearing") ? view.line : [];
  const bought = S.visiting === null ? boughtByQueue() : [];
  // The purse is part of what is printed only while a cleared plot waits for Coins: Orders is not drawn again with every Coin earned.
  const purse = line.some((l) => l.is === "to buy") ? coins() : 0;
  return line.length === 0 && bought.length === 0 ? null : { line, total: view?.total ?? 0, coins: purse, bought };
}

/** A row of the line: a plot the queue cleared, still to buy, with whether the Coins for it are there; the one being cleared; or a plot lined up, with what it wants, why it waits, and its presses. */
function queueRow(l: Lined, place: number, of: number, purse: number): HTMLElement {
  const price = el("span", "k-chip", {}, amount("coin", l.price));
  if (l.is === "clearing")
    return el(
      "div",
      "q-row",
      {},
      el("div", "k-row", {}, el("div", "k-name", {}, plotName(l)), price),
      el("div", "k-d", { text: "Being cleared." }),
    );
  if (l.is === "to buy") {
    const short = Math.max(0, l.price - purse);
    return el(
      "div",
      "q-row",
      {},
      el("div", "k-row", {}, el("div", "k-name", {}, plotName(l)), price),
      el("div", "k-d", {
        text: short > 0 ? `Cleared. You need ${coinsText(short)} more to buy it.` : "Cleared. Buying it.",
      }),
    );
  }
  const move = (by: number, label: string, off: boolean): HTMLElement =>
    button(off ? "slate sm off" : "slate sm", [label], () => {
      if (!off) lineUpLand(lineMoved(S.world, l.plot, by));
    });
  return el(
    "div",
    "q-row",
    { "data-plot": String(l.plot) },
    el("div", "k-row", {}, el("div", "k-name", {}, `${place}. `, plotName(l)), price),
    el("div", "k-d", {}, ...mentions(l.wants, l.goods.flatMap(itemNames))),
    l.waits === null
      ? null
      : el("div", "k-d q-waits", {}, ...mentions(`${l.waits.text}.`, [l, ...l.waits.plots].map(plotMention))),
    el(
      "div",
      "q-acts",
      {},
      move(-1, "Sooner", place === 1),
      move(1, "Later", place === of),
      button("wood sm", ["Take out"], () => void lineUpLand(lineWithout(S.world, l.plot))),
    ),
  );
}

/** The line of clearings under the plot being cleared, and what the page bought for it; nothing with neither. */
export function queueCard(): HTMLElement[] {
  const q = queueLine();
  if (!q) return [];
  const lined = q.line.filter((l) => l.is === "lined up");
  const rows = q.line.map((l) => queueRow(l, lined.indexOf(l) + 1, lined.length, q.coins));
  const line =
    rows.length === 0
      ? []
      : [
          el(
            "div",
            "k-card order queue",
            { "data-order": "queue" },
            el(
              "div",
              "k-row",
              {},
              el("div", "k-name", { text: "Lined up to clear" }),
              el("span", "k-chip", {}, "Total ", amount("coin", q.total)),
            ),
            ...rows,
          ),
        ];
  const bought =
    q.bought.length === 0
      ? []
      : [
          el(
            "div",
            "k-card order queue",
            { "data-order": "bought" },
            el("div", "k-name", { text: "Bought for your queue" }),
            ...q.bought.map((b) =>
              el(
                "div",
                "k-row",
                {},
                el("div", "k-d", {}, b.site === S.world.site ? plotName(b) : b.name),
                el("span", "k-chip", {}, amount("coin", b.price)),
              ),
            ),
          ),
        ];
  return [...line, ...bought];
}
