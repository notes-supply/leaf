/**
 * The Clock section (`src/clock/section.ts`) on made-up pieces in a made-up yard, to judge before
 * the rules have a clock: the page's own entry with this file in place of `src/main.ts`, built and
 * photographed by `review/clock-shots.ts`.
 *
 * Each piece's card is the kit's own, pinned as the yard pins one: beside its piece on a wide
 * screen, a sheet along the bottom on a phone. The card is drawn again each second, as a working
 * piece's is, held while the section is typed in or held (`busy`, `kept`): the way it is to be
 * mounted. Setting a clock sets it on the made-up pieces at once and counts the yard's slots.
 *
 *     ?piece=mill|workshop|gatherer|boiler|five|alike   whose card (five mills that differ, or alike)
 *     &free=0|2|6                                       slots the yard has free, of 6
 *     &under=locked                                     under 100% not unlocked yet
 *     &match                                            where a Match button would sit
 *
 * `window.clock` works it from outside: `stage` another piece, `say` what the section shows,
 * `at` a percent on the slider, `field` a field, `sent` what was asked of the yard.
 */
import { ALL_ITEMS, item, ITEM_INFO, kind, type KindName, LAND } from "@sequoia-leaf/factory";
import { pick, refresh, register, surface } from "@sequoia-leaf/kit/card.ts";
import { el } from "@sequoia-leaf/kit/dom.ts";
import { sheetsWhere } from "@sequoia-leaf/kit/measure.ts";
import { scope } from "@sequoia-leaf/kit/scope.ts";
import { fontsReady } from "@sequoia-leaf/kit/text.ts";

import { makeArt } from "../src/art/index.ts";
import { type Clocked, type ClockView, slotsFor } from "../src/clock/clock.ts";
import { ratio } from "../src/clock/ratio.ts";
import { type ClockSection, clockSection } from "../src/clock/section.ts";
import { fitted, pic, yardIcon } from "../src/ui/parts.ts";
import { SMALL } from "../src/ui/screens.ts";

// What stops the page as it opens is kept for whoever drives it (`clock-shots.ts` waits for the handles).
const fault = (why: unknown): void => void Object.assign(window, { clockFault: String(why) });
window.addEventListener("error", (e) => fault(e.error ?? e.message));
window.addEventListener("unhandledrejection", (e) => fault(e.reason));

await fontsReady();
const art = makeArt(LAND);
sheetsWhere(SMALL);

const ref = (name: Parameters<typeof item>[0]): string => `item:${item(name)}`;
const rate = (label: string, name: Parameters<typeof item>[0], perMinute: number, d = 1): Clocked["rates"][number] => ({
  ref: ref(name),
  label,
  perMinute: ratio(perMinute, d),
});

/** A made-up piece: what its card's head says, and what it does at 100. */
interface Made {
  readonly name: string;
  readonly kind: KindName;
  readonly tag: string;
  readonly pieces: readonly Clocked[];
}

const mill = (clock: number, d = 1, worked = 1): Clocked => ({
  clock: ratio(clock, d),
  rates: [rate("Takes", "deadfall", 40), rate("Makes", "plank", 20)],
  power: { gives: false, base: 4 },
  worked,
});

const MILL: Made = { name: "Mill", kind: "mill", tag: "Saws deadfall into planks.", pieces: [mill(100)] };
const MADE: Readonly<Record<string, Made>> = {
  mill: MILL,
  workshop: {
    name: "Workshop",
    kind: "workshop",
    tag: "Makes lanterns, with shells left over.",
    pieces: [
      {
        clock: ratio(100),
        rates: [
          rate("Takes", "glass", 45),
          rate("Takes", "ingot", 30),
          rate("Takes", "oil", 15, 2),
          rate("Makes", "lantern", 15),
          rate("Makes", "shell", 10, 3),
        ],
        power: { gives: false, base: 12 },
        worked: 0.87,
      },
    ],
  },
  gatherer: {
    name: "Gatherer",
    kind: "gatherer",
    tag: "Picks up deadfall.",
    pieces: [
      { clock: ratio(100), rates: [rate("Gathers", "deadfall", 30)], power: { gives: false, base: 2 }, worked: 1 },
    ],
  },
  boiler: {
    name: "Boiler",
    kind: "boiler",
    tag: "Burns lamp oil for power.",
    pieces: [{ clock: ratio(100), rates: [rate("Burns", "oil", 6)], power: { gives: true, base: 20 }, worked: 1 }],
  },
  five: {
    name: "5 mills",
    kind: "mill",
    tag: "Selected.",
    pieces: [mill(100), mill(100), mill(150), mill(50, 1, 0.62), mill(100, 3)],
  },
  alike: { name: "5 mills", kind: "mill", tag: "Selected.", pieces: [1, 2, 3, 4, 5].map(() => mill(100)) },
};

/** The made-up yard: the piece whose card is up, its clocks, and the slots no piece uses. */
const yard: {
  made: Made;
  pieces: Clocked[];
  free: number;
  under: boolean;
  match: boolean;
  section: ClockSection | null;
  sent: string[];
} = { made: MILL, pieces: [], free: 2, under: false, match: false, section: null, sent: [] };
const OF = 6;

/** Sets the clock on every made-up piece, as the rules will: the slots they used are free again, and those they use now are not. */
function set(n: number, d: number): void {
  const before = yard.pieces.reduce((sum, p) => sum + slotsFor(p.clock), 0);
  yard.pieces = yard.pieces.map((p) => ({ ...p, clock: ratio(n, d) }));
  yard.free += before - yard.pieces.reduce((sum, p) => sum + slotsFor(p.clock), 0);
  yard.sent.push(`${n}/${d}`);
  yard.section?.show(view());
}

const view = (): ClockView => ({
  pieces: yard.pieces,
  slots: { free: yard.free, of: OF },
  under: yard.under ? "node:governor" : null,
  set,
});

const items = new Map(ALL_ITEMS.map((k) => [String(k), k]));
register("item", (id) => {
  const k = items.get(id);
  return k === undefined ? null : { name: ITEM_INFO[k]?.name ?? "", icon: art.item(k) };
});
register("node", (id) =>
  id === "governor" ? { name: "Governor", icon: yardIcon("research"), tag: "Tier 4 research" } : null,
);
const nothing = (): void => undefined;
register("piece", () => {
  const section = yard.section;
  if (!section) return null;
  return {
    name: yard.made.name,
    icon: fitted(art.icon(kind(yard.made.kind), 1), 22, 22),
    tag: yard.made.tag,
    blocks: [{ body: section.node }],
    actions: [
      { label: "Rotate", on: nothing },
      { label: "Move", on: nothing },
      { label: "Remove", look: "coral sm", on: nothing },
    ],
  };
});

// The backdrop: the yard's dusk, the piece standing where the card is pinned beside it, and on a phone the tools' bar the sheet stands on.
const spot = el("div", "", { id: "spot" });
spot.style.cssText = "position:fixed;left:18vw;top:34vh;";
const bar = el("div", "k-shelf");
bar.style.cssText = "position:fixed;left:0;right:0;bottom:0;height:60px;";
document.body.replaceChildren(spot, bar);
document.body.style.background = "#2f5c34";
document.documentElement.style.setProperty("--sheet-floor", "60px");
surface(document.body);

function pin(): void {
  spot.replaceChildren(pic(art.icon(kind(yard.made.kind), 1), 3));
  const b = spot.getBoundingClientRect();
  pick("piece:made", b.x, b.y, b.width, b.height, { foot: true });
  if (!yard.match) return;
  // Where Match would sit: at the end of what the piece takes, as it sets the clock to what arrives.
  const takes = [...document.querySelectorAll(".clk .k-label")].find((l) => l.textContent?.startsWith("Takes"));
  const match = el("button", "k-btn wood sm", { type: "button", id: "match", text: "Match" });
  // After the label's rule, at the row's end.
  match.style.order = "1";
  takes?.append(match);
}

function stage(to: { piece?: string; free?: number; under?: boolean; match?: boolean }): void {
  yard.section?.close();
  yard.made = MADE[to.piece ?? ""] ?? yard.made;
  yard.pieces = [...yard.made.pieces];
  yard.free = to.free ?? 2;
  yard.under = to.under ?? false;
  yard.match = to.match ?? false;
  yard.sent = [];
  yard.section = clockSection(view());
  pick(null, 0, 0);
  pin();
}

const asked = new URLSearchParams(location.search);
stage({
  piece: asked.get("piece") ?? "mill",
  free: Number(asked.get("free") ?? 2),
  under: asked.get("under") === "locked",
  match: asked.has("match"),
});

// A working piece's card is drawn again as its numbers move: here each second, held while the section is busy.
scope().every(1000, () => {
  const section = yard.section;
  if (section && !section.busy()) section.kept(refresh);
});

const middle = (node: Element | null | undefined): { x: number; y: number } | null => {
  const r = node?.getBoundingClientRect();
  return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null;
};
const text = (selector: string): string =>
  [...document.querySelectorAll(selector)].map((n) => n.textContent ?? "").join(" ");

Object.assign(window, {
  clock: {
    stage,
    /** What the section shows: its fields, what it reads, where the peg is, and how it stands. */
    say(): string {
      const fields = [...document.querySelectorAll<HTMLInputElement>(".clk-field")].map(
        (f) => `${f.value || f.placeholder}${f.classList.contains("bad") ? "!" : ""}`,
      );
      const peg = document.querySelector<HTMLElement>(".clk-slide");
      const state = ["refused", "mixed", "typing"].filter((c) => document.querySelector(".clk")?.classList.contains(c));
      const pips = [...document.querySelectorAll(".clk-pip")].map(
        (p) => p.className.replace("clk-pip", "").trim() || "free",
      );
      return [
        fields.join(" | "),
        text(".clk-val"),
        `peg ${peg?.getAttribute("aria-valuenow") ?? ""}`,
        `pips ${pips.join(",")}`,
        state.join(",") || "plain",
        `sent ${yard.sent.join(",") || "none"}`,
      ].join(" ; ");
    },
    /** Where a percent is on the slider. */
    at(percent: number): { x: number; y: number } | null {
      const r = document.querySelector(".clk-rail")?.getBoundingClientRect();
      return r ? { x: r.left + (r.width * percent) / 250, y: r.top + r.height / 2 } : null;
    },
    field: (i: number) => middle(document.querySelectorAll(".clk-field")[i]),
    middle: (selector: string) => middle(document.querySelector(selector)),
    /** The card's box, for a picture cut to it. */
    box(): { x: number; y: number; w: number; h: number } | null {
      const r = document.querySelector(".k-info.pinned")?.getBoundingClientRect();
      return r ? { x: r.left, y: r.top, w: r.width, h: r.height } : null;
    },
    up: () => document.querySelector(".k-info.pinned") !== null,
  },
});
