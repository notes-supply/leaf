/**
 * A splitter's shares on the page's own cards, on a small yard of the page's own
 * (`test/shares-yard.ts`: four gatherers fill a line, a splitter sends it ahead and left, each way a
 * run of belt to the depot), run ten ticks a second. Nothing is opened from Leaf (`S.alone`): shares
 * set here are set on that yard by the rules, and sent nowhere.
 *
 * It is the page's own entry with this file in place of `src/main.ts`, built and photographed by
 * `review/shares-shots.ts`. `window.shares` works it: `stage` puts the splitter back to sending in
 * turn (or as it says) and says whether the yard may set shares, `card` opens the splitter's card and
 * `open` presses it for the shares' own, `say` says
 * what the section shows and the rules hold, `ways` what the splitter's card says of its ways, `run`
 * runs the yard on, `minute` counts what the splitter deals each way in a minute, `riding` what rides each run, and the rest give
 * places to press.
 */
import * as F from "@sequoia-leaf/factory";
import { fromLeaf } from "@sequoia-leaf/kit/purse.ts";

import { noteTick } from "../src/counters.ts";
import { SHARES_BUTTON, SHARES_ID } from "../src/shares/names.ts";
import { S } from "../src/state.ts";
import { closeCard, openCard } from "../src/ui/card.ts";
import { RUNS, sharesYard, sharing, SPLITTER } from "../test/shares-yard.ts";
import { installHandles } from "./handles.ts";

// What stops the page as it opens is kept for whoever drives it (`shares-shots.ts` waits for the handles).
const fault = (why: unknown): void => void Object.assign(window, { sharesFault: String(why) });
window.addEventListener("error", (e) => fault(e.error ?? e.message));
window.addEventListener("unhandledrejection", (e) => fault(e.reason));

S.world = sharesYard();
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

const here = (): number => F.at(S.world, ...SPLITTER);
/** The next press is a finger's, as the kit hears it: a card asked for is a sheet on a phone. */
const byFinger = (): void =>
  void document.documentElement.dispatchEvent(new PointerEvent("pointerdown", { pointerType: "touch", bubbles: true }));
const middle = (node: Element | null | undefined): { x: number; y: number } | null => {
  node?.scrollIntoView({ block: "nearest" });
  const r = node?.getBoundingClientRect();
  return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null;
};
/** Brings the page's parts up to date with the yard now, as each frame does: a headless browser draws few frames of its own. */
const settle = (): void => window.works?.skip(0);
const text = (selector: string, join = " "): string =>
  [...document.querySelectorAll(selector)].map((n) => (n.textContent ?? "").replaceAll(/\s+/g, " ").trim()).join(join);
/** The shares the rules hold for the splitter: each way's and what a blocked way does, or that it sends in turn. */
function held(): string {
  const packed = F.sharesAt(S.world, here());
  if (packed === 0) return "in turn";
  return `${[0, 1, 2].map((w) => F.wayShare(packed, w)).join(",")} ${F.spills(packed) ? "passes" : "holds"}`;
}
/** A card opened as a press on a tile opens it: by a finger with `touch`; else by a mouse, with the tile in view left of the middle, where a card has room beside it. */
function cardAt(x: number, z: number, touch: boolean): void {
  closeCard();
  if (touch) byFinger();
  else window.works?.look(x + 6, z + 1);
  settle();
  openCard(x, z);
  settle();
}

Object.assign(window, {
  shares: {
    /** The splitter as a picture needs it: every way open but `shut`, sending in turn or with `each` (and `spill`); `locked`: the yard may set no shares. What is up is put away. */
    stage(
      to: { each?: readonly [number, number, number]; spill?: boolean; locked?: boolean; shut?: number } = {},
    ): string {
      closeCard();
      const y = S.world;
      sharing(y, true);
      for (const way of [0, 1, 2]) F.setWay(y, ...SPLITTER, way, way !== to.shut);
      F.setSharesAt(y, ...SPLITTER, to.each ? F.packShares(to.each, to.spill ?? true) : null);
      sharing(y, to.locked !== true);
      // Done by the rules outside a command: the page is told the yard has changed, as a command tells it.
      y.rev++;
      window.works?.look(SPLITTER[0] + 5, SPLITTER[1]);
      settle();
      return held();
    },
    card: (touch = false): void => cardAt(...SPLITTER, touch),
    /** The splitter's card names its shares on a button, pressed for the shares' own card: that press. */
    open(): void {
      document.querySelector<HTMLElement>(`.k-info.pinned .${SHARES_BUTTON}`)?.click();
      settle();
    },
    /** What the splitter's card says of its ways (as they lie round its picture: ahead, left, right), its Shares button or the locked row, and whether the card is a sheet. */
    ways(): string {
      settle();
      const card = document.querySelector(".k-info.pinned");
      const ways = [...document.querySelectorAll(".k-info.pinned .ways > .k-btn")].map(
        (b) => b.getAttribute("aria-label") ?? "",
      );
      const button =
        text(`.k-info.pinned .${SHARES_BUTTON}`) || `no button${text(".shr-locked") ? `, ${text(".shr-locked")}` : ""}`;
      return `${ways.join(" / ")} ; ${button}${card?.classList.contains("sheet") ? " ; sheet" : ""}`;
    },
    /** What the section shows: each row's share, what it is of a round and a minute; which steps are off; whether In turn can be pressed; what a blocked way does; and what the rules hold. */
    say(): string {
      settle();
      const section = document.getElementById(SHARES_ID);
      if (!section) return `no section ; ${held()}`;
      const rows = [...section.querySelectorAll<HTMLInputElement>(".shr-field")].map((f) => {
        const step = f.parentElement;
        const data = step?.nextElementSibling;
        const off = [...(step?.querySelectorAll<HTMLButtonElement>(".shr-by") ?? [])].map((b) => b.disabled);
        const says = `${data?.querySelector(".shr-of")?.textContent ?? ""} ${data?.querySelector(".shr-rate")?.textContent ?? ""}`;
        return `${f.value}${f.classList.contains("bad") ? "!" : ""} ${says}${off[0] ? " -off" : ""}${off[1] ? " +off" : ""}`;
      });
      const none = text(`#${SHARES_ID} .shr-none`, ",");
      const turns = section.querySelector<HTMLButtonElement>(".shr-turns");
      const blocked = [...section.querySelectorAll(".shr-blocked > .k-btn")]
        .filter((b) => b.getAttribute("aria-pressed") === "true")
        .map((b) => b.textContent ?? "");
      return [
        rows.join(" | "),
        none || "all send",
        turns?.disabled ? "in turn" : "In turn",
        blocked.join(","),
        held(),
      ].join(" ; ");
    },
    /** The yard run on so many ticks at once, and the page brought up to date. */
    run(ticks: number): void {
      for (let k = 0; k < ticks; k++) tick();
      settle();
    },
    /** A minute of the yard: how many things the splitter dealt each way, by its place in its round, and how many ride each run at the end. */
    minute(): string {
      const dealt = [0, 0, 0];
      for (let k = 0; k < F.MINUTE; k++) {
        const s = S.world.shares.get(here());
        const [at, way] = [s?.dealt ?? -1, s?.order[s.dealt] ?? -1];
        tick();
        if (s && way >= 0 && s.dealt !== at) dealt[way] = (dealt[way] ?? 0) + 1;
      }
      settle();
      return `dealt ${dealt.join(",")}`;
    },
    /** How many things ride the twelve tiles of each run now: at 1 and 5, 2 and 10, to one as a thing comes on or goes off. */
    riding(): string {
      const on = (run: readonly (readonly [number, number])[]): number =>
        run.reduce((n, [x, z]) => n + (S.world.item[F.at(S.world, x, z)] === F.NONE ? 0 : 1), 0);
      const [ahead, left] = [on(RUNS.ahead), on(RUNS.left)];
      return Math.abs(ahead - 2) <= 1 && Math.abs(left - 10) <= 1
        ? "2 ahead, 10 left, to one"
        : `${ahead} ahead, ${left} left`;
    },
    /** Both runs of belt brought into view, the cards put away: from `far` steps of the wheel further out, for a phone. */
    see(far = 0): void {
      closeCard();
      window.works?.zoom(-far);
      window.works?.look(21, 7);
      settle();
    },
    /** The cat asked for its questions; then the question about shares pressed, and what it answers. */
    cat(): string {
      document.querySelector<HTMLElement>("#cat")?.click();
      settle();
      const find = (): HTMLElement | undefined =>
        [...document.querySelectorAll<HTMLElement>("#catsay button")].find((b) =>
          /share of a line/.test(b.textContent ?? ""),
        );
      if (!find())
        [...document.querySelectorAll<HTMLElement>("#catsay button")].find((b) => b.textContent === "More")?.click();
      settle();
      const ask = find();
      if (!ask) return "no question";
      ask.click();
      settle();
      return text("#catsay");
    },
    /** Show me, pressed on the cat's answer: the name of the card that comes up (waited for, two seconds at most), and whether the Shares button is on it. */
    show(): Promise<string> {
      [...document.querySelectorAll<HTMLElement>("#catsay button")].find((b) => b.textContent === "Show me")?.click();
      const said = (): string => {
        settle();
        const name = text(".k-info.pinned .k-info-head .k-name");
        return `${name}${document.querySelector(`.${SHARES_BUTTON}`) ? ", Shares there" : ""}`;
      };
      return new Promise((done) => {
        const began = Date.now();
        const t = setInterval(() => {
          if (said() === "" && Date.now() - began < 2000) return;
          clearInterval(t);
          done(said());
        }, 100);
      });
    },
    up: () => document.querySelector(".k-info.pinned") !== null,
    field: (row: number) => middle(document.querySelectorAll(`#${SHARES_ID} .shr-field`)[row]),
    less: (row: number) => middle(document.querySelectorAll(`#${SHARES_ID} .shr-step`)[row]?.firstElementChild),
    more: (row: number) => middle(document.querySelectorAll(`#${SHARES_ID} .shr-step`)[row]?.lastElementChild),
    middle: (selector: string) => middle(document.querySelector(selector)),
    /** The size of the smallest thing to press in the section, in CSS pixels: a finger's is 44 at least. */
    smallest(): string {
      const boxes = [...document.querySelectorAll(`#${SHARES_ID} button, #${SHARES_ID} input`)].map((n) =>
        n.getBoundingClientRect(),
      );
      return `${Math.round(Math.min(...boxes.map((b) => b.width)))}x${Math.round(Math.min(...boxes.map((b) => b.height)))}`;
    },
    /** Whether the card that is up is whole on the screen, and whether it scrolls. */
    whole(): string {
      const c = document.querySelector(".k-info.pinned")?.getBoundingClientRect();
      const mid = document.querySelector(".k-info.pinned .k-info-mid");
      if (!c) return "no card";
      const whole = c.left >= 0 && c.top >= 0 && c.right <= window.innerWidth && c.bottom <= window.innerHeight;
      const hidden = mid ? mid.scrollHeight - mid.clientHeight : 0;
      // A name cut short by its column counts as cut too.
      const names = [...document.querySelectorAll(`#${SHARES_ID} .shr-what`)].every(
        (n) => n.scrollWidth <= n.clientWidth,
      );
      return `${whole && names ? "whole" : "cut"}${hidden > 1 ? `, scrolls ${hidden}` : ""}`;
    },
  },
});
