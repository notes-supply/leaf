/**
 * Designs and Factories on the page's own cards, on a yard of the page's own (`test/factory-yard.ts`:
 * a bench block to save, two designs kept, a row of Factories standing), run ten ticks a second.
 * Nothing is opened from Leaf (`S.alone`). Opened with `?designs`, which lights designs for review.
 *
 * It is the page's own entry with this file in place of `src/main.ts`, built and photographed by
 * `review/factory-shots.ts`. `window.factory` works it: `mark` marks the bench block with Select and
 * `line` says the line over the dock, `unsavable` marks a piece the rules will not keep in a design and
 * `pointed` says what is said over it, `measure` does Leaf's measuring of what was saved and `uneven` has a
 * design rounded down, `list` opens the designs and `says` says them, `place` takes a
 * Factory of a design in hand and `aim` aims it (its ports showing), `put` sets it down, `card` opens
 * a standing Factory's card and `reads` says it, `clock` presses it for its Clock and says how far it
 * goes (`rail` gives a point along it, `clocked` the clock the rules hold), `button` gives a button's place by its words, and `cat` asks Fika.
 */
import * as F from "@sequoia-leaf/factory";
import { answerAsks, gearMill, put } from "@sequoia-leaf/factory/test/designed.ts";
import { fromLeaf } from "@sequoia-leaf/kit/purse.ts";

import { CLOCK_BUTTON } from "../src/clock/names.ts";
import { noteTick } from "../src/counters.ts";
import { S, tilePointed } from "../src/state.ts";
import { aimAt, markEnd, markOver, markStart, place, setTool, takeAway } from "../src/tools.ts";
import { closeCard, openCard } from "../src/ui/card.ts";
import { enterMill, leaveMill } from "../src/ui/mills.ts";
import { factoryYard, FREE, STANDS } from "../test/factory-yard.ts";
import { installHandles } from "./handles.ts";

// What stops the page as it opens is kept for whoever drives it (`factory-shots.ts` waits for the handles).
const fault = (why: unknown): void => void Object.assign(window, { factoryFault: String(why) });
window.addEventListener("error", (e) => fault(e.error ?? e.message));
window.addEventListener("unhandledrejection", (e) => fault(e.reason));

const made = factoryYard();
S.world = made.y;
S.alone = true;
fromLeaf({ coins: 1_000_000, leaf: 0, version: 0 });
const { page } = await import("../src/main.ts");
const opened = await page;
if (opened) installHandles(opened);

/** The Factories kept fed and emptied by hand, as the rules' proof keeps them: every one under the pylons but the last of the gears. */
const FED = [STANDS.gears[0], STANDS.gears[1], STANDS.coils].map(([x, z]) => F.at(made.y, x, z));
function feed(): void {
  const y = S.home;
  for (const t of FED) {
    const i = F.pieceOf(y, t);
    const run = y.boxes.get(i);
    const r = F.holderOf(y, i);
    if (!run?.pace || r < 0) continue;
    run.pace.ins.forEach((n, a) => {
      for (let has = F.held(y.holders, r, n); has < (run.pace?.inMost[a] ?? 0); has++) F.put(y.holders, r, n);
    });
    run.made.fill(0);
  }
}
function tick(): void {
  feed();
  F.stepTo(S.home, S.home.tick + 1);
  noteTick(S.world);
}
setInterval(() => {
  if (!S.held) tick();
}, F.TICK_MS);

/** The next press is a finger's, as the kit hears it: a card asked for is a sheet on a phone. */
const byFinger = (): void =>
  void document.documentElement.dispatchEvent(new PointerEvent("pointerdown", { pointerType: "touch", bubbles: true }));
/** Brings the page's parts up to date with the yard now, as each frame does: a headless browser draws few frames of its own. */
const settle = (): void => window.works?.skip(0);
const text = (selector: string, join = " | "): string =>
  [...document.querySelectorAll(selector)].map((n) => (n.textContent ?? "").replaceAll(/\s+/g, " ").trim()).join(join);
const xz = (t: number): readonly [number, number] => [t % S.world.land.w, Math.floor(t / S.world.land.w)];

Object.assign(window, {
  factory: {
    async mill(which: "floor" | "shell" | "wall" | "revisions" | "return" | "rates", touch: boolean, toDepot = false) {
      closeCard();
      setTool(null);
      if (S.world.inside) await leaveMill();
      const y = S.home;
      let mill = F.roomAtTile(y, F.at(y, 38, 15));
      if (!mill) {
        mill = gearMill(y);
        F.followTraffic(mill);
        if (toDepot) {
          F.remove(mill.floor, 10, 7);
          put(mill.floor, "stop", 10, 7, 0);
        }
        put(y, "factory2", 34, 18, 0);
        put(y, "factory3", 30, 17, 1);
        y.rev++;
        F.stepTo(y, y.tick + 200);
      }
      if (touch) byFinger();
      if (which === "shell") {
        window.works?.zoom(3);
        window.works?.look(37, 16);
        openCard(38, 15);
      } else if (which === "wall") {
        const big = F.roomAtTile(y, F.at(y, 30, 17));
        if (!big) throw Error("No 3×3 Modular Machine");
        for (const [j, p] of big.ports.entries()) {
          if (p.side !== 2) continue;
          const lane = Math.floor(p.inner / big.floor.land.w);
          const t = F.outerTile(big, j) - y.land.w;
          const a = t % y.land.w,
            b = Math.floor(t / y.land.w);
          put(y, "crate", a, b, 1);
          const r = F.holderOf(y, t);
          for (let n = 0; n < 200; n++)
            F.put(y.holders, r, F.item(p.lane === 0 ? "ingot" : p.lane === 1 ? "brick" : "gear"));
          for (let x = 1; x < big.floor.land.w - 1; x++) put(big.floor, "belt", x, lane, 0);
        }
        put(y, "pylon", 34, 14, 0);
        y.rev++;
        F.stepTo(y, y.tick + 150);
        await enterMill(F.factoryId(big), -1);
        window.works?.look(6, 13);
        openCard(0, 13);
      } else {
        if (which === "revisions" && !mill.plan) {
          const saved = F.act(
            mill.floor,
            { do: "saveFactory", name: "Gears", version: 0, price: 0, update: [] },
            Infinity,
          );
          if ("refused" in saved) throw Error(saved.why);
          for (let j = 0; j < 4; j++) {
            const built = F.buildFactory(y, F.FACTORY1, 30 + j, 12, 0, mill.plan, Infinity, 1);
            if (!built.ok) throw Error(built.why);
          }
          put(mill.floor, "bench", 6, 4, 0);
          y.rev++;
        }
        await enterMill(F.factoryId(mill), -1);
        if (which === "rates") {
          settle();
          document.querySelector<HTMLButtonElement>(".mill-bar button:nth-last-child(2)")?.click();
          const field = document.querySelector<HTMLInputElement>('#code input[aria-label="Target per hour"]');
          if (!field) throw Error("No hourly target");
          field.value = "5000";
          field.dispatchEvent(new Event("input"));
          document.querySelector("details.mill-openings")?.setAttribute("open", "");
        }
        if (which === "return") {
          settle();
          await leaveMill();
          window.works?.zoom(3);
          window.works?.look(37, 16);
        }
        if (which === "revisions") {
          settle();
          document.querySelector<HTMLButtonElement>(".mill-bar button:last-child")?.click();
          document.querySelector("details.mill-copies")?.setAttribute("open", "");
          document.querySelector<HTMLInputElement>("details.mill-copies label:nth-of-type(2) input")?.click();
        }
      }
      settle();
    },
    /** Walk through the commissions using the same designs. */
    tier(tier: number): void {
      S.world.open = F.openOf(F.goalsBelow(tier));
      S.world.rev++;
    },
    /** What is up is put away and nothing is in hand. */
    rest(): void {
      closeCard();
      setTool(null);
      // As it was built: the Factory set down at the free place taken up, and the designs saved since forgotten.
      const y = S.world;
      if (y.kind[F.pieceOf(y, F.at(y, ...FREE))] === F.BOX) takeAway(...FREE, true);
      y.designs.length = 2;
      y.designsMade = 2;
      S.pointed = null;
      y.rev++;
      document.getElementById("feed")?.replaceChildren();
      settle();
    },
    /** The bench block marked with Select, in view: what the line over the dock offers for it. */
    mark(): string {
      closeCard();
      const [first] = made.block;
      const last = made.block.at(-1);
      if (first === undefined || last === undefined) return "no block";
      const xs = made.block.map((t) => xz(t)[0]);
      const zs = made.block.map((t) => xz(t)[1]);
      window.works?.look(Math.min(...xs) + 4, Math.min(...zs) + 2);
      settle();
      setTool("select");
      markStart(Math.min(...xs), Math.min(...zs));
      markOver(Math.max(...xs), Math.max(...zs));
      markEnd();
      settle();
      return this.line();
    },
    /** A standing Factory marked with Select: a piece the rules will not keep in a design, and say so of. */
    unsavable(): string {
      closeCard();
      const [x, z] = STANDS.gears[0];
      window.works?.look(x + 4, z + 2);
      settle();
      setTool("select");
      markStart(x - 1, z - 1);
      markOver(x + 1, z + 1);
      markEnd();
      settle();
      return this.line();
    },
    /** What is said over a tile of the yard for a refusal about it, and the tile. */
    pointed(): string {
      const p = tilePointed();
      return p ? `${p.text} @ ${p.x}, ${p.y}` : "nothing";
    },
    /** Leaf's part, done here: each design waiting is measured, and its measure lands. */
    measure(): void {
      answerAsks(S.world);
      for (let k = 0; k < F.LANDS_AFTER + 2; k++) tick();
      settle();
    },
    /** The newest design measured as one that runs unevenly, rounded down by 1 an hour. */
    uneven(): void {
      const y = S.world;
      const d = y.designs.at(-1);
      const [out] = d ? F.designReading(d).outs : [];
      if (!d || !out) return;
      const cut = F.counts();
      cut[out.item] = 1;
      y.designs[y.designs.length - 1] = { ...d, made: { ...d.made, cut } };
      y.rev++;
      settle();
    },
    /** The designs listed, from the Select line's own button. */
    list(): void {
      closeCard();
      setTool("select");
      settle();
      [...document.querySelectorAll<HTMLElement>("#hand .k-btn")].find((b) => b.textContent === "Designs")?.click();
      settle();
    },
    /** The buttons the line over the dock offers. */
    line: (): string => text("#hand .acts .k-btn", " / "),
    /** What the line over the dock says. */
    said: (): string => text("#hand .say"),
    /** What the card of designs says: its head, then each design's name, its rows and its buttons. */
    says(): string {
      settle();
      const c = ".k-info.pinned";
      const blocks = [...document.querySelectorAll(`${c} .k-info-block`)].map((b) => {
        const rows = [...b.querySelectorAll(".dsg-row, .k-d")].map((r) =>
          (r.textContent ?? "").replaceAll(/\s+/g, " ").trim(),
        );
        const buttons = [...b.querySelectorAll(".k-btn")].map(
          (n) =>
            `${(n.textContent ?? "").replaceAll(/\s+/g, " ").trim()}${n.classList.contains("off") ? " (off)" : ""}`,
        );
        return [b.querySelector(".k-info-title, .k-label")?.textContent ?? "", ...rows, buttons.join(" / ")]
          .filter((s) => s !== "")
          .join(" ; ");
      });
      return [
        `${text(`${c} .k-info-head .k-name`)}: ${text(`${c} .k-info-head .k-info-tag, ${c} .k-info-tag`)}`,
        ...blocks,
      ].join(" || ");
    },
    /** A Factory of the member's design of a number taken in hand, and aimed at the free place, its ports showing. */
    aim(touch = false): string {
      closeCard();
      window.works?.look(FREE[0] + 1, FREE[1] + 1);
      settle();
      if (touch) byFinger();
      aimAt(...FREE);
      settle();
      return `${S.hand.is} ${S.design ?? "none"}`;
    },
    /** The Factory in hand set down where it is aimed: whether one stands there after, and of which design. */
    put(): string {
      const did = place(...FREE);
      settle();
      const i = F.pieceOf(S.world, F.at(S.world, ...FREE));
      return `${did ? "placed" : "not placed"} ; design ${F.boxDesignAt(S.world, i) ?? "none"}`;
    },
    /** A standing Factory's card: the first of the gears, the one of coils and bulbs, or the one out of the pylons' reach. */
    card(which: "gears" | "coils" | "dark" | "new", touch = false): void {
      closeCard();
      setTool(null);
      const [x, z] =
        which === "gears" ? STANDS.gears[0] : which === "coils" ? STANDS.coils : which === "dark" ? STANDS.dark : FREE;
      if (touch) byFinger();
      else window.works?.look(x + 6, z + 2);
      settle();
      openCard(x, z);
      settle();
    },
    /** What the Factory's card that is up says: its name and what it says of itself, its numbers, its rows and its buttons. */
    reads(): string {
      settle();
      const c = ".k-info.pinned";
      return [
        text(`${c} .k-info-head .k-name`),
        text(`${c} .k-info-tag`),
        text(`${c} .k-info-stats`),
        // What it holds moves with the yard: said without its counts.
        text(`${c} .k-info-rows`).replaceAll(/×[\d,]+/g, "×N"),
        text(`${c} .k-info-acts .k-btn`, " / "),
      ].join(" ; ");
    },
    /** The Clock pressed for from the Factory's card: how far its slider goes, and whether a side above 100 is offered. */
    clock(): string {
      document.querySelector<HTMLElement>(`.k-info.pinned .${CLOCK_BUTTON}`)?.click();
      settle();
      const slide = document.querySelector(".clk-slide");
      const ticks = [...document.querySelectorAll<HTMLElement>(".clk-tick")]
        .filter((t) => t.getClientRects().length > 0)
        .map((t) => t.textContent);
      return `to ${slide?.getAttribute("aria-valuemax") ?? "?"} ; ${document.querySelector(".clk.slotless") ? "no slots" : "slots"} ; marks ${ticks.join(", ")}`;
    },
    /** A point along the Clock's rail, from 0 at its start to 1 at its end. */
    rail(along: number): { x: number; y: number } | null {
      const r = document.querySelector(".clk-rail")?.getBoundingClientRect();
      return r ? { x: r.left + r.width * along, y: r.top + r.height / 2 } : null;
    },
    /** The clock of the Factory set down at the free place, by the rules, in percent. */
    clocked(): string {
      const y = S.world;
      const c = F.clockAt(y.holders, F.holderOf(y, F.pieceOf(y, F.at(y, ...FREE))));
      return c ? `${(c.n / c.d) * 100}%` : "100%";
    },
    /** The yard run on so many ticks at once, the fed Factories kept fed. */
    run(ticks: number): void {
      for (let k = 0; k < ticks; k++) tick();
      settle();
    },
    /** How each standing Factory stands, by the rules: the three of gears, the one of coils, the one in the dark. */
    stands(): string {
      const y = S.world;
      return [...STANDS.gears, STANDS.coils, STANDS.dark]
        .map(([x, z]) => F.status(y, F.pieceOf(y, F.at(y, x, z)))?.state ?? "none")
        .join(", ");
    },
    /** The middle of the button with these words, the `n`th of them on the page. */
    button(words: string, n = 0): { x: number; y: number } | null {
      const b = [...document.querySelectorAll(".k-btn")].filter((k) =>
        (k.textContent ?? "").replaceAll(/\s+/g, " ").trim().startsWith(words),
      )[n];
      b?.scrollIntoView({ block: "nearest" });
      const r = b?.getBoundingClientRect();
      return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null;
    },
    /** The cat asked for its questions; then the question about Factories pressed, and what it answers. */
    cat(): string {
      document.querySelector<HTMLElement>("#cat")?.click();
      settle();
      const find = (): HTMLElement | undefined =>
        [...document.querySelectorAll<HTMLElement>("#catsay button")].find((b) =>
          /build inside a Modular Machine/.test(b.textContent ?? ""),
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
