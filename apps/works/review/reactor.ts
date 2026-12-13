/**
 * The reactor and its generators in a yard of the page's own (`test/reactor-yard.ts`: the block of four ringed by
 * eight generators, one alone that runs hot, one blocked by its spent rods, one cold, and two with too little to take
 * their heat), run ten ticks a second. Nothing is opened from Leaf (`S.alone`).
 *
 * It is the page's own entry with this file in place of `src/main.ts`, built and photographed by
 * `review/reactor-shots.ts`. `window.reactor` works it: `rest` puts everything away, `see` looks at one of its
 * pieces, `zoom` steps the view to so many pixels a tile, `stands` says how each stands by the rules, `run` runs the
 * yard on, `take` takes a kind in hand and `aim` aims it, `card` opens a piece's card and `tile` gives a tile's place
 * on the page.
 */
import * as F from "@sequoia-leaf/factory";
import { fromLeaf } from "@sequoia-leaf/kit/purse.ts";

import { noteTick } from "../src/counters.ts";
import { S } from "../src/state.ts";
import { aimAt, setTool } from "../src/tools.ts";
import { closeCard, openCard } from "../src/ui/card.ts";
import { fuel, REACTORS, reactorYard, RING } from "../test/reactor-yard.ts";
import { installHandles } from "./handles.ts";

// What stops the page as it opens is kept for whoever drives it (`reactor-shots.ts` waits for the handles).
const fault = (why: unknown): void => void Object.assign(window, { reactorFault: String(why) });
window.addEventListener("error", (e) => fault(e.error ?? e.message));
window.addEventListener("unhandledrejection", (e) => fault(e.reason));

S.world = reactorYard();
S.alone = true;
fromLeaf({ coins: 1_000_000, leaf: 0, version: 0 });
const { page } = await import("../src/main.ts");
const opened = await page;
if (opened) installHandles(opened);

/** The block kept in rods, so it burns for as long as it is looked at. */
function tick(): void {
  const y = S.world;
  for (const [x, z] of REACTORS.block) {
    const i = F.at(y, x, z);
    const r = F.holderOf(y, i);
    if (F.held(y.holders, r, F.ROD) < 2) fuel(y, i, 2);
    // Its spent rods carted off by hand: nothing can leave a block ringed all round.
    y.holders.out[r] = F.NONE;
    y.holders.more[r] = 0;
  }
  F.stepTo(y, y.tick + 1);
  noteTick(y);
}
setInterval(() => {
  if (!S.held) tick();
}, F.TICK_MS);

/** Brings the page's parts up to date with the yard now, as each frame does: a headless browser draws few frames of its own. */
const settle = (): void => window.works?.skip(0);
const PLACES = {
  ring: [RING.x + RING.w / 2 - 0.5, RING.z + RING.h / 2 - 0.5],
  alone: [REACTORS.alone[0] + 3, REACTORS.alone[1]],
  cold: [REACTORS.cold[0], REACTORS.cold[1]],
  pair: [REACTORS.pair[0] + 3, REACTORS.pair[1] - 1],
  free: [36, 20],
} as const;

Object.assign(window, {
  reactor: {
    /** What is up is put away and nothing is in hand. */
    rest(): void {
      closeCard();
      setTool(null);
      document.getElementById("feed")?.replaceChildren();
      settle();
    },
    /** Looks at one of its places. */
    see(what: keyof typeof PLACES): void {
      const [x, z] = PLACES[what];
      window.works?.look(x, z);
      settle();
    },
    /** Steps the view until a tile is `px` pixels of the page across, and says what it came to. */
    zoom(px: number): string {
      for (let n = 0; n < 24; n++) {
        const now = (window.works?.view().z ?? 1) * 16;
        if (Math.abs(now - px) < 0.01) break;
        window.works?.zoom(now < px ? 1 : -1);
        window.works?.skip(1);
      }
      settle();
      return String((window.works?.view().z ?? 1) * 16);
    },
    /** How each stands, by the rules: the block's four, the one alone, the blocked one, the cold one, and the pair. */
    stands(): string {
      const y = S.world;
      const [px, pz] = REACTORS.pair;
      return [
        ...REACTORS.block,
        REACTORS.alone,
        REACTORS.blocked,
        REACTORS.cold,
        [px, pz] as const,
        [px + 3, pz] as const,
      ]
        .map(([x, z]) => F.status(y, F.pieceOf(y, F.at(y, x, z)))?.state ?? "none")
        .join(", ");
    },
    /** The yard run on so many ticks at once. */
    run(ticks: number): void {
      for (let k = 0; k < ticks; k++) tick();
      settle();
    },
    /** A kind taken in hand by its name, and aimed at the free ground. */
    aim(kind: F.KindName): string {
      closeCard();
      window.works?.look(...PLACES.free);
      setTool(F.kind(kind));
      settle();
      aimAt(...PLACES.free);
      settle();
      return document.querySelector("#hand .say")?.textContent ?? "";
    },
    /** A piece's card, by its place's name. */
    card(what: "alone" | "blocked" | "cold" | "ring"): string {
      closeCard();
      setTool(null);
      const [x, z] = what === "ring" ? REACTORS.block[0] : REACTORS[what];
      openCard(x, z);
      settle();
      return (document.querySelector(".k-info.pinned")?.textContent ?? "").replaceAll(/\s+/g, " ").trim().slice(0, 160);
    },
    /** How long a frame of the view takes to make, over so many frames: the page's own bench, as it says it. */
    bench(frames: number): string {
      const b = window.works?.bench(frames);
      return b
        ? `${Object.entries(b.ms)
            .map(([k, v]) => `${k} ${v.toFixed(2)}`)
            .join(", ")} ms; ${b.pieces} pieces`
        : "no bench";
    },
    /** The dock's slots whose price runs past them: none where every price fits its slot. */
    spills(): string {
      const wide = [...document.querySelectorAll<HTMLElement>("#dock button.k-slot")].flatMap((b) => {
        const price = b.lastElementChild;
        if (!(price instanceof HTMLElement)) return [];
        const [p, s] = [price.getBoundingClientRect(), b.getBoundingClientRect()];
        return p.left < s.left - 0.5 || p.right > s.right + 0.5 || price.scrollWidth > price.clientWidth + 1
          ? [`${b.getAttribute("aria-label") ?? ""} ${price.textContent ?? ""}`]
          : [];
      });
      return wide.length === 0 ? "every price fits" : wide.join(", ");
    },
    /** A slot of the dock brought into view, by its kind's name. */
    slot(name: string): { x: number; y: number } | null {
      const b = document.querySelector(`#dock [aria-label="${name}"]`);
      b?.scrollIntoView({ block: "nearest", inline: "center" });
      const r = b?.getBoundingClientRect();
      return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null;
    },
  },
});
