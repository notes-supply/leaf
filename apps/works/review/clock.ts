/**
 * The Clock section on the page's own cards, on a small yard of the page's own (`test/clock-yard.ts`:
 * a gatherer, a mill, a workshop, a boiler, five mills in a row), run ten ticks a second. Nothing is
 * opened from Leaf (`S.alone`): a clock set here is set on that yard by the rules, and sent nowhere.
 *
 * The yard has every goal done but its clock shut; `clocking` says which sides it may set and how many
 * slots, as each picture needs.
 *
 * It is the page's own entry with this file in place of `src/main.ts`, built and photographed by
 * `review/clock-shots.ts`. `window.clock` works it: `stage` says what the yard may do and puts every
 * clock back to 100%, `card` and `marked` open a piece's card and the five mills', `open` presses a
 * piece's card for the clock's own and `back` goes back from it, `say` says what the section shows,
 * `beside` and `end` where its card stands and how it ends, `at` and `field` give places on it,
 * `another` and `pasted` stand copies; `run` runs the yard on tick by tick, `area` marks any area and
 * asks for its Clock, `match` says how Match stands, and `undo` is Undo.
 */
import * as F from "@sequoia-leaf/factory";
import { fromLeaf } from "@sequoia-leaf/kit/purse.ts";

import { CLOCK_BUTTON, CLOCK_ID, MATCH_ID, PERCENT_ID } from "../src/clock/names.ts";
import { noteTick } from "../src/counters.ts";
import { S } from "../src/state.ts";
import { aimAt, hold, markEnd, markOver, markStart, pickFrom, place, setTool, takeAway, undo } from "../src/tools.ts";
import { closeCard, openCard, openMarked, tileBox } from "../src/ui/card.ts";
import { tileRef } from "../src/ui/refs.ts";
import { AT, clocking, clockYard } from "../test/clock-yard.ts";
import { installHandles } from "./handles.ts";

// What stops the page as it opens is kept for whoever drives it (`clock-shots.ts` waits for the handles).
const fault = (why: unknown): void => void Object.assign(window, { clockFault: String(why) });
window.addEventListener("error", (e) => fault(e.error ?? e.message));
window.addEventListener("unhandledrejection", (e) => fault(e.reason));

const asked = new URLSearchParams(location.search);
S.world = clockYard();
S.alone = true;
fromLeaf({ coins: 1_000_000, leaf: 0, version: 0 });
const { page } = await import("../src/main.ts");
const opened = await page;
if (opened) installHandles(opened);
/** The yard run on a tick, and the page's own counts noted of it, as the page's copy is run (`catch-up.ts`). */
function tick(): void {
  F.stepTo(S.world, S.world.tick + 1);
  noteTick(S.world);
}
setInterval(() => {
  if (!S.held) tick();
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
/** The face a node's words are set in: its font and its colour. */
const face = (n: Element): string => `${getComputedStyle(n).font} ${getComputedStyle(n).color}`;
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
    /** A piece's card, asked for as a press on its tile asks: by a finger with `touch`; else by a mouse, with the piece in view left of the middle, where a card has room beside it. */
    card(name: Named, touch = false): void {
      closeCard();
      const [x, z] = AT[name];
      if (touch) byFinger();
      else window.works?.look(x + 3, z + 1);
      settle();
      openCard(x, z);
      settle();
    },
    /** The five mills marked with Select, in view over the dock, and their card asked for as the line's Clock button asks. */
    marked(touch = false): void {
      closeCard();
      window.works?.look(14, 14);
      settle();
      setTool("select");
      markStart(...AT.five[0]);
      markOver(...(AT.five[4] ?? AT.five[0]));
      markEnd();
      if (touch) byFinger();
      openMarked();
      settle();
    },
    /** Any area marked with Select, corner to corner, and its card asked for as the line's Clock button asks. */
    area(x0: number, z0: number, x1: number, z1: number, touch = false): void {
      closeCard();
      window.works?.look((x0 + x1) / 2 + 5, (z0 + z1) / 2);
      settle();
      setTool("select");
      markStart(x0, z0);
      markOver(x1, z1);
      markEnd();
      if (touch) byFinger();
      openMarked();
      settle();
    },
    /** The yard run on so many ticks at once, each counted as the page counts its own, and the page brought up to date. */
    run(ticks: number): void {
      for (let k = 0; k < ticks; k++) tick();
      settle();
    },
    /** How Match stands: there to press, dimmed with why as its title, or not there. */
    match(): string {
      settle();
      const b = document.getElementById(MATCH_ID);
      if (!b || b.hidden) return "no Match";
      return b.classList.contains("off") ? `Match off: ${b.title}` : "Match on";
    },
    /** Undo, as its key does it: each named piece's clock after, and the boiler's gatherer's. */
    undo(): string {
      undo();
      settle();
      return this.clocks();
    },
    /** The clocks of the gatherer, the mill, the workshop, the boiler and the boiler's own gatherer, as the rules hold them. */
    clocks(): string {
      const at = [AT.gatherer, AT.mill, AT.workshop, AT.boiler, [6, 14]] as const;
      return at.map((xz) => clockOf(tileOf(xz))).join(",");
    },
    /** What the section's fields say, in order. */
    fields(): string {
      settle();
      const fields = [...document.querySelectorAll<HTMLInputElement>(".clk-field")];
      return fields.map((f) => f.value || f.placeholder).join(" | ");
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
        [...document.querySelectorAll(".clk-rows > .clk-val")]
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
    /** A piece's card names the clock on a button, pressed for the clock's own card: that press. */
    open(): void {
      document.querySelector<HTMLElement>(`.k-info.pinned .${CLOCK_BUTTON}`)?.click();
      settle();
    },
    /** Back, pressed on the clock's card: the name of the card that is up after, and whether it still has a Back. */
    back(): string {
      document.querySelector<HTMLElement>(".k-info.pinned .k-info-back")?.click();
      settle();
      // A name's grade is held to it by a space that does not break: said here as a plain one.
      const name = text(".k-info.pinned .k-info-head .k-name").replaceAll(/\s+/g, " ").trim();
      return `${name}${document.querySelector(".k-info.pinned .k-info-back") ? " <" : ""}`;
    },
    /** Whether the card that is up is a sheet, or stands clear of what it is for (a named piece, or the five mills) and whole on the screen. */
    beside(name: Named | "five"): string {
      const card = document.querySelector(".k-info.pinned");
      const c = card?.getBoundingClientRect();
      if (!card || !c) return "no card";
      if (card.classList.contains("sheet")) return "sheet";
      const boxes = (name === "five" ? AT.five : [AT[name]]).map(([x, z]) =>
        tileBox(x, z, tileRef(F.at(S.world, x, z))),
      );
      const [x0, y0] = [Math.min(...boxes.map((b) => b.x)), Math.min(...boxes.map((b) => b.y))];
      const [x1, y1] = [Math.max(...boxes.map((b) => b.x + b.w)), Math.max(...boxes.map((b) => b.y + b.h))];
      const seen = x0 >= 0 && y0 >= 0 && x1 <= window.innerWidth && y1 <= window.innerHeight;
      const clear = c.right <= x0 || c.left >= x1 || c.bottom <= y0 || c.top >= y1;
      const whole = c.left >= 0 && c.top >= 0 && c.right <= window.innerWidth && c.bottom <= window.innerHeight;
      return `${seen ? "in view" : "out of view"}, ${clear ? "clear" : "covered"}, ${whole ? "whole" : "cut"}`;
    },
    /** The card scrolled to its end: whether its last row is whole in what shows, and whether its foot still fades as with more below. */
    async end(): Promise<string> {
      const mid = document.querySelector(".k-info.pinned .k-info-mid");
      const last = [...document.querySelectorAll(".clk-rows > *")].at(-1);
      if (!mid || !last) return "no card";
      mid.scrollTop = mid.scrollHeight;
      // The kit hears the scroll a frame on, and says then whether more is below.
      await new Promise((done) => setTimeout(done, 200));
      const [m, l] = [mid.getBoundingClientRect(), last.getBoundingClientRect()];
      const whole = l.top >= m.top && l.bottom <= m.bottom && l.bottom <= window.innerHeight;
      return `${whole ? "whole" : "cut"}, ${mid.classList.contains("more") ? "fades" : "no fade"}`;
    },
    /** A locked row beside a row that is read: whether the two are set alike (label and value, each in the same face), whether the name is on the label's line or under it, and whether it is whole. */
    lockedRow(): string {
      const row = document.querySelector(".clk-locked");
      const [what, val, name] = [".clk-what", ".clk-val", ".k-thing-name"].map((q) => row?.querySelector(q));
      const [what0, val0] = [".clk-rows > .clk-what:not(:has(.k-thing))", ".clk-rows > .clk-val"].map((q) =>
        document.querySelector(q),
      );
      if (!row || !what || !val || !name || !what0 || !val0) return "no row";
      const alike = face(what) === face(what0) && face(name) === face(val0);
      const ends = Math.round(val.getBoundingClientRect().right) === Math.round(val0.getBoundingClientRect().right);
      const [w, v, n] = [what, val, name].map((node) => node.getBoundingClientRect());
      const under = (v?.top ?? 0) >= (w?.bottom ?? 0) - 1;
      const lines = Math.round((n?.height ?? 0) / val0.getBoundingClientRect().height);
      const whole = name.scrollWidth <= name.clientWidth && name.scrollHeight <= name.clientHeight;
      return `${alike ? "alike" : "unlike"}, ${ends ? "ends with the numbers" : "ends elsewhere"}, ${under ? "name under" : "name beside"}, lines ${lines}, ${whole ? "name whole" : "name cut"}`;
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
