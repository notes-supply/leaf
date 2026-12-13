/**
 * The line of clearings on the page's own cards, on the game's own land: a yard past tier 4's
 * commission that owns the first ring, with the order clerk known, run ten ticks a second. Nothing is
 * opened from Leaf (`S.alone`): what is lined up here is lined up on that yard by the rules, and what
 * the page buys for the queue it buys from the purse this page is given.
 *
 * It is the page's own entry with this file in place of `src/main.ts`, built and photographed by
 * `review/queue-shots.ts`. `window.queue` works it: `stage` makes the yard anew (a line of three, one
 * waiting on another, unless it says; the clerk known unless it says; so many Coins), `plot` opens a
 * plot's card and `orders` the Orders panel, `card` and `says` say what each shows, `fill` delivers
 * everything the clearing being done wants, `coins` fills the purse, `run` runs the yard on, and
 * `button` gives a button's place by its words.
 */
import * as F from "@sequoia-leaf/factory";
import { fromLeaf } from "@sequoia-leaf/kit/purse.ts";

import { noteTick } from "../src/counters.ts";
import { forgetBuys } from "../src/queue-buys.ts";
import { clerkGoal } from "../src/queue.ts";
import { S } from "../src/state.ts";
import { closeCard } from "../src/ui/card.ts";
import { installHandles } from "./handles.ts";

// What stops the page as it opens is kept for whoever drives it (`queue-shots.ts` waits for the handles).
const fault = (why: unknown): void => void Object.assign(window, { queueFault: String(why) });
window.addEventListener("error", (e) => fault(e.error ?? e.message));
window.addEventListener("unhandledrejection", (e) => fault(e.reason));

const WORKINGS = F.plotOn(F.LAND, "workings");
const FLATS = F.plotOn(F.LAND, "flats");

/** A yard that owns the first ring of the game's land, past tier 4's commission. */
function firstRing(): F.Yard {
  const y = F.create({ seed: 5, tier: 5 });
  for (let more = true; more;) {
    const p = y.land.plots.find((q) => q.ring === 1 && F.plotState(y, q.plot).state === "for sale");
    more = p !== undefined;
    if (p) F.buyPlot(y, p.plot, F.plotPrice(y, p.plot), Infinity);
  }
  y.history = [];
  return y;
}
/** A plot to clear that is for sale only once The Old Workings is the yard's. */
function behind(y: F.Yard): F.Plot {
  const p = y.land.plots.find(
    (q) =>
      q.step <= y.open.land &&
      F.plotClearing(y.land, q.plot) !== null &&
      F.plotState(y, q.plot).state === "not yet" &&
      y.land.touch[q.plot]?.includes(WORKINGS) === true,
  );
  if (!p) throw new Error("no plot behind The Old Workings");
  return p.plot;
}

S.world = firstRing();
S.alone = true;
fromLeaf({ coins: 0, leaf: 0, version: 0 });
const { page } = await import("../src/main.ts");
const opened = await page;
if (opened) installHandles(opened);
function tick(): void {
  F.stepTo(S.world, S.world.tick + 1);
  noteTick(S.world);
}
setInterval(() => {
  if (!S.held) tick();
}, F.TICK_MS);

/** The purse this page is given: each new one a later version, which the page takes over the last. */
const purse = { version: 0 };

/** The next press is a finger's, as the kit hears it: a card asked for is a sheet on a phone. */
const byFinger = (): void =>
  void document.documentElement.dispatchEvent(new PointerEvent("pointerdown", { pointerType: "touch", bubbles: true }));
/** Brings the page's parts up to date with the yard now, as each frame does: a headless browser draws few frames of its own. */
const settle = (): void => window.works?.skip(0);
const text = (selector: string, join = " | "): string =>
  [...document.querySelectorAll(selector)].map((n) => (n.textContent ?? "").replaceAll(/\s+/g, " ").trim()).join(join);
const idOf = (p: F.Plot): string => F.plotName(S.world.land, p);
const nameOf = (p: F.Plot): string => S.world.land.plots[p]?.name ?? "";

Object.assign(window, {
  queue: {
    /**
     * The yard as a picture needs it, as its owner left it: The Old Workings being cleared, and with
     * `line` (unless false) the flats and the plot behind the workings lined up after it. `clerk`
     * false: the order clerk is not known, and nothing is lined up. The purse holds `coins`.
     */
    stage(to: { clerk?: boolean; line?: boolean; coins?: number } = {}): string {
      closeCard();
      // What the last picture's yard said in the corner is not this one's.
      document.getElementById("feed")?.replaceChildren();
      const y = S.world;
      // Back to the first ring, nothing cleared or lined up, and the clerk as asked.
      const fresh = firstRing();
      Object.assign(y, {
        plots: fresh.plots,
        cleared: [],
        clearing: null,
        clearQueue: [],
        queueCleared: [],
        begun: 0,
        till: 0,
      });
      const by = clerkGoal();
      y.done = fresh.done.filter((g) => g !== by);
      if (to.clerk !== false && by !== null) y.done = [...y.done, by];
      F.reopen(y);
      F.takeClearing(y, WORKINGS, "");
      if (to.clerk !== false && to.line !== false) F.lineUp(y, [FLATS, behind(y)]);
      F.changed(y);
      y.rev++;
      forgetBuys();
      fromLeaf({ coins: to.coins ?? 0, leaf: 0, version: ++purse.version });
      settle();
      return [nameOf(WORKINGS), ...y.clearQueue.map(nameOf)].join(", ");
    },
    /** A plot's card, asked for as a press on it asks: `which` is the workings, the flats, or the plot behind the workings. */
    plot(which: "workings" | "flats" | "behind", touch = false): string {
      closeCard();
      const p = which === "workings" ? WORKINGS : which === "flats" ? FLATS : behind(S.world);
      window.works?.seePlot(idOf(p));
      settle();
      if (touch) byFinger();
      window.works?.seePlot(idOf(p), true);
      settle();
      return nameOf(p);
    },
    /** The Orders panel, opened. */
    orders(): void {
      closeCard();
      if (S.panel !== "orders") window.works?.open("orders");
      settle();
      // The line under the plot being cleared, brought into view where Orders scrolls.
      document.querySelector('[data-order="queue"]')?.scrollIntoView({ block: "start" });
    },
    /** What the plot's card that is up says: its name, its chip, its sentences, its rows' labels and its buttons. */
    card(): string {
      settle();
      const c = ".k-info.pinned";
      return [
        text(`${c} .k-info-head .k-name`),
        text(`${c} .k-info-head .k-chip`) || "no chip",
        text(`${c} .k-info-block`),
        text(`${c} .k-info-rows .k-label`),
        [...document.querySelectorAll(`${c} .k-info-acts .k-btn`)]
          .map((b) => `${(b.textContent ?? "").trim()}${b.classList.contains("off") ? " (off)" : ""}`)
          .join(" / ") || "no buttons",
      ].join(" ; ");
    },
    /** What Orders says of the line: its head, each row's lines and which of its presses are off, and what was bought. */
    says(): string {
      settle();
      const rows = [...document.querySelectorAll('[data-order="queue"] .q-row')].map((r) => {
        const off = [...r.querySelectorAll(".q-acts .k-btn.off")].map((b) => b.textContent ?? "").join(",");
        const lines = [...r.querySelectorAll(".k-name, .k-chip, .k-d")].map((n) => (n.textContent ?? "").trim());
        return `${lines.join(" / ")}${off ? ` [${off} off]` : ""}`;
      });
      const head = text('[data-order="queue"] > .k-row');
      const bought = text('[data-order="bought"] .k-row', ", ");
      const clearing = text('[data-order="clearing"] .k-name');
      return [
        clearing || "nothing being cleared",
        head || "no line",
        ...rows,
        bought ? `bought: ${bought}` : "nothing bought",
      ].join(" ; ");
    },
    /** Everything the clearing being done wants is delivered to it. */
    fill(): void {
      const c = S.world.clearing;
      if (c) c.filled.set(c.want);
    },
    /** The purse holds so many Coins. */
    coins(n: number): void {
      fromLeaf({ coins: n, leaf: 0, version: ++purse.version });
      settle();
    },
    /** The yard run on so many ticks at once, then the page's own clock so many seconds, in which it buys what the queue cleared. */
    run(ticks: number, seconds = 0): string {
      for (let k = 0; k < ticks; k++) tick();
      if (seconds > 0) window.works?.skip(seconds);
      settle();
      const y = S.world;
      return `owns the workings: ${y.plots.includes(WORKINGS)} ; to buy: ${y.queueCleared.map(nameOf).join(", ") || "none"} ; clearing: ${y.clearing ? nameOf(y.clearing.plot) : "none"} ; lined up: ${y.clearQueue.map(nameOf).join(", ") || "none"}`;
    },
    /** The middle of the button with these words: on the plot's card, or with `row`, on that lined-up plot's row of the line (0 for the next to begin). */
    button(words: string, row = -1): { x: number; y: number } | null {
      const within = row < 0 ? document : document.querySelectorAll('[data-order="queue"] .q-row[data-plot]')[row];
      const b = [...(within?.querySelectorAll(".k-btn") ?? [])].find((n) => (n.textContent ?? "").trim() === words);
      b?.scrollIntoView({ block: "nearest" });
      const r = b?.getBoundingClientRect();
      return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null;
    },
    /** The cat asked for its questions; then the question about clearing several plots pressed, and what it answers. */
    cat(): string {
      document.querySelector<HTMLElement>("#cat")?.click();
      settle();
      const find = (): HTMLElement | undefined =>
        [...document.querySelectorAll<HTMLElement>("#catsay button")].find((b) =>
          /several plots/.test(b.textContent ?? ""),
        );
      if (!find())
        [...document.querySelectorAll<HTMLElement>("#catsay button")].find((b) => b.textContent === "More")?.click();
      settle();
      const ask = find();
      if (!ask) return "no question";
      ask.click();
      settle();
      return text("#catsay", "");
    },
  },
});
