/**
 * The Clock section on the page's own cards, on a small yard of the page's own (`test/clock-yard.ts`:
 * a gatherer, a mill, a workshop, a boiler, five mills in a row), run ten ticks a second. Nothing is
 * opened from Leaf (`S.alone`): a clock set here is set on that yard by the rules, and sent nowhere.
 *
 * No goal lets a yard set clocks yet, so the page shows none of this to a player. Here the yard is
 * told it may (`clocking`), by this file alone; and so that a locked side has something to name, the
 * goal that gives the drawing board is given clocks below 100%, as the unlocks are to give it.
 *
 * It is the page's own entry with this file in place of `src/main.ts`, built and photographed by
 * `review/clock-shots.ts`. `window.clock` works it: `stage` says what the yard may do and puts every
 * clock back to 100%, `card` and `marked` open a piece's card and the five mills', `open` presses a
 * phone's card for the clock's own, `say` says what
 * the section shows, `at` and `field` give places on it, `another` and `pasted` stand copies.
 */
import * as F from "@sequoia-leaf/factory";
import { fromLeaf } from "@sequoia-leaf/kit/purse.ts";

import { CLOCK_BUTTON, CLOCK_ID, PERCENT_ID } from "../src/clock/names.ts";
import { S } from "../src/state.ts";
import { aimAt, hold, markEnd, markOver, markStart, pickFrom, place, setTool, takeAway } from "../src/tools.ts";
import { closeCard, openCard, openMarked } from "../src/ui/card.ts";
import { AT, clocking, clockYard } from "../test/clock-yard.ts";
import { installHandles } from "./handles.ts";

// What stops the page as it opens is kept for whoever drives it (`clock-shots.ts` waits for the handles).
const fault = (why: unknown): void => void Object.assign(window, { clockFault: String(why) });
window.addEventListener("error", (e) => fault(e.error ?? e.message));
window.addEventListener("unhandledrejection", (e) => fault(e.reason));

const board = F.ALL_GOALS.find((g) => F.GOALS[g]?.title === "A drawing board");
const unlocks = board === undefined ? undefined : F.GOALS[board]?.unlocks;
if (unlocks) Reflect.set(unlocks, "underclock", true);

const asked = new URLSearchParams(location.search);
S.world = clockYard();
S.alone = true;
fromLeaf({ coins: 1_000_000, leaf: 0, version: 0 });
const { page } = await import("../src/main.ts");
const opened = await page;
if (opened) installHandles(opened);
setInterval(() => {
  if (!S.held) F.stepTo(S.world, S.world.tick + 1);
}, F.TICK_MS);

type Named = "gatherer" | "mill" | "workshop" | "boiler";
/** Where Another's piece and a pasted copy are stood. */
const COPIES = [
  [10, 4],
  [12, 4],
] as const;
const tileOf = ([x, z]: readonly [number, number]): number => F.at(S.world, x, z);
const clockOf = (i: number): string => {
  const c = F.clockAt(S.world.holders, F.holderOf(S.world, i));
  return c ? `${c.n}/${c.d}` : "1/1";
};
/** The next press is a finger's, as the kit hears it: a card asked for is a sheet on a phone. */
const byFinger = (): void =>
  void document.documentElement.dispatchEvent(new PointerEvent("pointerdown", { pointerType: "touch", bubbles: true }));
const middle = (node: Element | null | undefined): { x: number; y: number } | null => {
  const r = node?.getBoundingClientRect();
  return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null;
};
/** Brings the page's parts up to date with the yard now, as each frame does: a headless browser draws few frames of its own. */
const settle = (): void => window.works?.skip(0);
const text = (selector: string): string =>
  [...document.querySelectorAll(selector)].map((n) => n.textContent ?? "").join(" ");

/** What the yard may do, from now: `dark` is the yard as every player's is today. Every clock goes back to 100%, and what is up is put away. */
function stage(to: { slots?: number; under?: boolean; above?: boolean; dark?: boolean }): void {
  closeCard();
  setTool(null);
  const y = S.world;
  // The copies stood before (`another`, `pasted`) are taken away.
  for (const [x, z] of COPIES) if (y.kind[F.at(y, x, z)] !== F.NONE) takeAway(x, z);
  const every = Array.from({ length: y.kind.length }, (_, i) => i);
  F.setClocks(y, every, { n: 1, d: 1 });
  if (to.dark) clocking(y, { under: false, above: false, slots: 0 });
  else clocking(y, { under: to.under ?? true, above: to.above ?? true, slots: to.slots ?? 6 });
  window.works?.look(12, 11);
  settle();
}

stage({
  slots: Number(asked.get("slots") ?? 6),
  under: asked.get("under") !== "locked",
  above: asked.get("above") !== "locked",
  dark: asked.has("dark"),
});

Object.assign(window, {
  clock: {
    stage,
    /** A piece's card, asked for as a press on its tile asks: by a finger with `touch`. */
    card(name: Named, touch = false): void {
      closeCard();
      if (touch) byFinger();
      const [x, z] = AT[name];
      openCard(x, z);
      settle();
    },
    /** The five mills marked with Select, and their card asked for as the line's Clock button asks. */
    marked(touch = false): void {
      closeCard();
      setTool("select");
      markStart(...AT.five[0]);
      markOver(...(AT.five[4] ?? AT.five[0]));
      markEnd();
      if (touch) byFinger();
      openMarked();
      settle();
    },
    /** Sets the clock of a piece by the rules' command, as its card would: what it comes to. */
    set(name: Named, n: number, d: number): string {
      F.setClocks(S.world, [tileOf(AT[name])], { n, d });
      return clockOf(tileOf(AT[name]));
    },
    /** Another, picked from the mill and stood beside it: the clock the new one stands at. */
    another(): string {
      closeCard();
      pickFrom(...AT.mill);
      const stood = place(...COPIES[0]);
      setTool(null);
      return `${stood ? "stood" : "not stood"} at ${clockOf(F.at(S.world, ...COPIES[0]))}`;
    },
    /** The mill copied with Select and set down beside it: the clock the copy stands at. */
    pasted(): string {
      closeCard();
      setTool("select");
      markStart(...AT.mill);
      markOver(...AT.mill);
      markEnd();
      hold("copy");
      aimAt(...COPIES[1]);
      const stood = place(...COPIES[1]);
      setTool(null);
      return `${stood ? "stood" : "not stood"} at ${clockOf(F.at(S.world, ...COPIES[1]))}`;
    },
    /** What the section shows: its fields, what it reads, where the peg is, how it stands, and each named piece's clock as the rules hold it. */
    say(): string {
      settle();
      const fields = [...document.querySelectorAll<HTMLInputElement>(".clk-field")].map(
        (f) => `${f.value || f.placeholder}${f.classList.contains("bad") ? "!" : ""}`,
      );
      const state = ["refused", "mixed", "typing", "slotless"].filter((c) =>
        document.querySelector(".clk")?.classList.contains(c),
      );
      const pips = [...document.querySelectorAll(".clk-pip")].map(
        (p) => p.className.replace("clk-pip", "").trim() || "free",
      );
      const clocks = (["gatherer", "mill", "workshop", "boiler"] as const).map((n) => clockOf(tileOf(AT[n])));
      return [
        fields.join(" | "),
        // Every read value but the last, how much it worked, which moves with the yard.
        [...document.querySelectorAll(".clk-val")]
          .slice(0, -1)
          .map((n) => n.textContent ?? "")
          .join(" "),
        `peg ${document.querySelector(".clk-slide")?.getAttribute("aria-valuenow") ?? ""}`,
        `pips ${pips.join(",")}`,
        state.join(",") || "plain",
        `clocks ${clocks.join(",")} five ${AT.five.map((at) => clockOf(tileOf(at))).join(",")}`,
      ].join(" ; ");
    },
    /** What the line over the dock says, and the buttons of an area marked. */
    line: () => `${text("#hand .say")} [${text("#hand .acts.tight .k-btn")}]`,
    /** A phone's card names the clock and is pressed for the clock's own card: that press. Where the section stands on the piece's card already, nothing. */
    open(): void {
      document.querySelector<HTMLElement>(`.k-info.pinned .${CLOCK_BUTTON}`)?.click();
      settle();
    },
    /** Whether the names another module points at the Clock by are there: the section's own element and its percent field, each once. */
    named: () =>
      String(
        document.querySelectorAll(`#${CLOCK_ID}`).length === 1 &&
          document.querySelector(`#${CLOCK_ID} #${PERCENT_ID}`) === document.querySelectorAll(".clk-field")[0],
      ),
    /** What a card's locked rows say, and whether the card is up. */
    locked: () => text(".clk-locked"),
    up: () => document.querySelector(".k-info.pinned") !== null,
    /** Where a percent is on the slider, brought into view. */
    at(percent: number): { x: number; y: number } | null {
      const rail = document.querySelector(".clk-rail");
      rail?.scrollIntoView({ block: "nearest" });
      const r = rail?.getBoundingClientRect();
      return r ? { x: r.left + (r.width * percent) / 250, y: r.top + r.height / 2 } : null;
    },
    /** The middle of a field, brought into view. */
    field(i: number): { x: number; y: number } | null {
      const f = document.querySelectorAll(".clk-field")[i];
      f?.scrollIntoView({ block: "nearest" });
      return middle(f);
    },
    middle: (selector: string) => middle(document.querySelector(selector)),
    /** The card's box, for a picture cut to it. */
    box(): string {
      const r = document.querySelector(".k-info.pinned")?.getBoundingClientRect();
      return r ? `${Math.round(r.width)}x${Math.round(r.height)}+${Math.round(r.left)}+${Math.round(r.top)}` : "";
    },
  },
});
