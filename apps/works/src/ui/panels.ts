/**
 * The yard's books, each a panel: the orders, the tier's own screen (`tier.ts`), research
 * (`research.ts`), where the power comes from and goes, and the yard's sheet (`views.ts`: the map,
 * the trouble and what the yard makes and needs, which is the depot's panel). The tier's screen and
 * research are full sheets on a phone.
 */

import {
  ALL_GOALS,
  counting,
  type Counts,
  drawsAsOwn,
  type Goal,
  GOALS,
  isFilled,
  type Kind,
  KIND_INFO,
  LAND,
  powerSummary,
  SWAP_EVERY,
  swapRefusal,
  takenDownBy,
  TICK_MS,
  tierName,
  unlockedBy,
  type Yard,
} from "@sequoia-leaf/factory";
import { keepCardsBeside, mentions } from "@sequoia-leaf/kit/card.ts";
import { choices } from "@sequoia-leaf/kit/choices.ts";
import { amount, asking, asksAgain, el, icon, pressedTwice, replay, type Spend } from "@sequoia-leaf/kit/dom.ts";
import { exact, whole } from "@sequoia-leaf/kit/say.ts";
import { type Scope, scope } from "@sequoia-leaf/kit/scope.ts";
import { sfx } from "@sequoia-leaf/kit/sound.ts";
import { tip, tipOff } from "@sequoia-leaf/kit/tip.ts";

import type { Art } from "../art/index.ts";
import { autoOpen } from "../auto.ts";
import { city, type PackPage } from "../city/state.ts";
import { activeYard } from "../outposts/active.ts";
import { yardSfx } from "../sound.ts";
import { pressKey, S } from "../state.ts";
import { doNow, screen } from "../yard.ts";
import { autoHandRows } from "./autohand.ts";
import { board } from "./board.ts";
import { clearingCard, clearingLine, queueCard, queueLine } from "./clearing.ts";
import { coverBoxes } from "./covers.ts";
import { equipment } from "./equipment.ts";
import {
  goalCard,
  head,
  leaves,
  type Listed,
  lockChip,
  type Need,
  needs,
  some,
  unlocks,
  type Wants,
  wants,
  wantsIn,
} from "./goal.ts";
import { feed, inYard, noticeBook } from "./notes.ts";
import { inOrbit, orbit } from "./orbit.ts";
import { $, button, iconButton, shows, wantWords, yardIcon } from "./parts.ts";
import { itemNames } from "./refs.ts";
import { commissionPurpose } from "./relations.ts";
import { researchHooks, researchScreen } from "./research.ts";
import {
  given,
  gives as rewards,
  needsOf,
  type Next,
  nextUp,
  nextWords,
  orderLine,
  researchOpen,
  tierOpen,
} from "./standing.ts";
import { beginButton, tierHooks, tierScreen } from "./tier.ts";
import { findMaker, sheet, sheetIcon, sheetTitle } from "./views.ts";

export type PanelId = "equipment" | "notices" | "orders" | "board" | "tier" | "research" | "depot" | "power" | "orbit";

/** What the panels ask of the rest of the screen. */
export const panelHooks: {
  /** Hand a filled standing order over, by its id. */
  handOver: (order: number) => void;
  changed: () => void;
} = { handOver: () => {}, changed: () => {} };

/** What each panel is called: the tier's screen, by the tier. */
const TITLES: Record<PanelId, () => string> = {
  equipment: () => "Equipment",
  notices: () => "Notices",
  orders: () => "Orders",
  board: () => "Top yards",
  tier: () => tierName(S.world.open.tier),
  orbit: () => "In orbit",
  research: () => "Research",
  depot: sheetTitle,
  power: () => "Power",
};

/** The lesson that puts the board of side orders up. */
const BOARD_AT = ALL_GOALS.find((g) => unlockedBy(g, LAND).some((u) => u.is === "board"));

/** An order on the list, as far as where it goes in the list is concerned: which it is, and whether it is filled. */
interface Placed {
  readonly id: number;
  readonly full: boolean;
}

const filledFirst = <T extends Placed>(list: readonly T[]): T[] =>
  list.toSorted((a, b) => Number(b.full) - Number(a.full));

/**
 * The side orders in the places the list shows them, given the places it showed them in (by id).
 * An order still on the board keeps its place, so one that fills does not move. When one has left
 * (handed over or swapped), those that stay are put filled first. An order new to the list goes
 * last, where the place waiting for it was; when the list opens, every order is new to it.
 */
export function placed<T extends Placed>(places: readonly number[], hung: readonly T[]): T[] {
  const kept = places.flatMap((id) => hung.find((s) => s.id === id) ?? []);
  const fresh = hung.filter((s) => !places.includes(s.id));
  return [...(kept.length < places.length ? filledFirst(kept) : kept), ...filledFirst(fresh)];
}

/** An order of the board as the orders panel prints it: who asks, their line and pay, what it wants, whether it is filled or counts yet, and why it cannot be swapped now. */
interface OrderLine extends Placed {
  readonly from: string;
  readonly line: string;
  readonly pay: number;
  readonly want: Wants;
  readonly counting: boolean;
  readonly why: string | null;
}

/** More than one of a kind, by its name: Mills, Benches, Studies. */
export const plural = (name: string): string =>
  /[^aeiou]y$/.test(name) ? `${name.slice(0, -1)}ies` : /(?:ch|sh|s|x)$/.test(name) ? `${name}es` : `${name}s`;

/** Whether the tier before draws orders just as the yard's own (`drawsAsOwn`), worked out once for each change the rules count (`y.rev`). */
const backKept: { yard: Yard | null; rev: number; same: boolean } = { yard: null, rev: -1, same: false };
function backIsSame(w: Yard): boolean {
  if (backKept.yard !== w || backKept.rev !== w.rev)
    Object.assign(backKept, { yard: w, rev: w.rev, same: drawsAsOwn(w, 1) });
  return backKept.same;
}

/**
 * What the orders panel prints: the node in hand and what it still waits on, or with nothing in hand
 * what comes next; whether the board is up and its places; and each order.
 */
export function ordersPrint(): {
  readonly hand: Goal | -1;
  readonly needs: readonly Need[];
  readonly next: Next | null;
  readonly board: boolean;
  readonly hooks: number;
  /** The yard's tier; how many tiers back its board is set; how many orders setting it back would replace now; and whether the tier before draws them just as its own. */
  readonly tier: number;
  readonly back: number;
  readonly replaces: number;
  readonly same: boolean;
  readonly orders: readonly OrderLine[];
  /** How many side orders the yard has handed over, ever: as the Tally's board in town counts them. */
  readonly handed: number;
  /** Whether the page hands filled orders over by itself (`auto.ts`), on this device: the switch as kept. */
  readonly auto: boolean;
  /** Whether the yard has unlocked that (the order clerk); until it has, the switch is locked and nothing goes. */
  readonly autoOpen: boolean;
  readonly clearing: ReturnType<typeof clearingLine>;
  /** The line of clearings and what the page bought for it (`clearing.ts`): drawn again when any of it changes. */
  readonly queue: ReturnType<typeof queueLine>;
} {
  const w = S.world;
  return {
    hand: w.hand,
    needs: w.hand === -1 ? [] : needsOf(w.hand, true),
    next: w.hand === -1 ? nextUp() : null,
    board: w.open.board,
    hooks: w.open.hooks,
    tier: w.open.tier,
    back: w.boardBack,
    replaces: takenDownBy(w, 1).length,
    same: w.open.board && w.open.tier > 0 && backIsSame(w),
    orders: w.board.map((s) => ({
      id: s.id,
      full: isFilled(s.want, s.filled),
      from: s.from,
      line: orderLine(s),
      pay: s.pay,
      want: wantsIn(s.want),
      counting: counting(s, w.tick),
      why: swapRefusal(w, s.id),
    })),
    handed: w.handed,
    auto: screen.autoHandOver === true,
    autoOpen: autoOpen(w),
    clearing: clearingLine(),
    queue: queueLine(),
  };
}

/** What comes before the side orders while there are none: the lesson they open after. */
const boardStart = (p: ReturnType<typeof ordersPrint>): HTMLElement[] =>
  !p.board && BOARD_AT !== undefined
    ? [
        el("div", "k-d", {
          text: `Side orders open after lesson ${LESSONS.indexOf(BOARD_AT) + 1}: ${GOALS[BOARD_AT]?.title}.`,
        }),
      ]
    : [];

/**
 * What the choice of the board's tier says: what orders of the tier before are, and what choosing them
 * does now. Where they are just the yard's own, so: past the foundry, at tier 10, whose orders no table
 * has yet, which draws tier 9's (`drawsAsOwn`). From tier 9 back to tier 8 they are smaller, as from
 * every tier before.
 */
export function boardTierWords(p: {
  readonly tier: number;
  readonly back: number;
  readonly replaces: number;
  readonly same: boolean;
}): string {
  const before = p.tier - 1;
  const alike = `the same size and pay as tier ${p.tier} orders`;
  if (p.same)
    return p.back > 0
      ? `New orders come from tier ${before}. They are ${alike}.`
      : `Tier ${before} orders are ${alike}.`;
  const are = `smaller, only ask for things from tier ${before} and before, and pay tier ${before} rates`;
  if (p.back > 0)
    return `New orders come from tier ${before}. They are ${are}. Switch to tier ${p.tier} for bigger orders that pay more.`;
  const replaced = p.replaces === 1 ? "1 unfilled order" : `${p.replaces} unfilled orders`;
  return `Tier ${before} orders are ${are}.${p.replaces > 0 ? ` Switching replaces ${replaced} now.` : ""}`;
}

/**
 * Which tier the board's new orders are of, once it is up past the first tier: the yard's, or the one
 * before it (`setBoardBack`), for a factory built for the tier before; and what that means.
 */
function boardTierChoice(p: ReturnType<typeof ordersPrint>): HTMLElement[] {
  if (!p.board || p.tier === 0) return [];
  const chosen = p.back > 0 ? "back" : "own";
  const row = choices(
    [
      { id: "own", name: `Tier ${p.tier}` },
      { id: "back", name: `Tier ${p.tier - 1}` },
    ],
    {
      kind: "radio",
      name: "Orders from",
      chosen,
      look: "sm",
      choose: (id) => {
        const did = doNow({ do: "boardBack", back: id === "back" ? 1 : 0 });
        if ("refused" in did) {
          row.select(chosen);
          row.focus();
          yardSfx.no();
          feed(`${did.why}.`, "coral");
          return;
        }
        sfx.paper();
        panelHooks.changed();
      },
    },
  );
  return [
    el("div", "k-row board-tier", {}, el("span", "k-label", { text: "Orders from" }), row.el),
    el("div", "k-d", { text: boardTierWords(p) }),
  ];
}

/** What the side orders begin with once they are up: the tier they are of, and the switch that hands them over by itself. */
const boardRows = (p: ReturnType<typeof ordersPrint>): HTMLElement[] => [
  ...boardTierChoice(p),
  ...autoHandRows(p, () => panelHooks.changed()),
];

/**
 * What closes the side orders, once there are any: a place for each order Leaf has yet to hang (the
 * order takes that place), then how many the yard has handed over.
 */
const boardEnd = (p: ReturnType<typeof ordersPrint>): HTMLElement[] =>
  p.board
    ? [
        ...Array.from({ length: Math.max(0, p.hooks - p.orders.length) }, () =>
          el("div", "k-card order waiting", {}, el("div", "k-dim", { text: "A new order is on its way." })),
        ),
        el("div", "k-d", { text: `Orders handed over: ${whole(p.handed)}` }),
      ]
    : [];

/** What swapping an order gives up: what has been given to it so far, counted. */
const swapKey = (id: number): Spend =>
  pressKey(`swap:${id}`, S.world.board.find((b) => b.id === id)?.filled.reduce((sum, n) => sum + n, 0) ?? 0);

/**
 * Whether a press on an order's Swap goes ahead: at once while nothing has been given to it; else
 * on a second press for the same order with as much given, while its panel stays open (`life`).
 * The list moves up under the pointer after a hand over: what has been given is not lost to one press.
 */
export function swapPressed(life: Scope, id: number, again: () => void): boolean {
  const spend = swapKey(id);
  return spend.price === 0 || pressedTwice(life, spend, again);
}

/** Where the keyboard goes back to when a list is drawn again, by what it was on: the tier chosen, or the switch. */
const REFOCUS: readonly (readonly [string, string])[] = [
  [".board-tier", ".board-tier [tabindex='0']"],
  [".auto-hand", ".auto-hand .k-switch"],
];

/**
 * Puts a list's new children in, and the keyboard back where it was, drawn again: on an order's
 * button, on that order's; on the board's tier, on the tier chosen; on the switch, on the switch.
 */
function redrawn(body: HTMLElement, kids: readonly HTMLElement[]): void {
  const on = document.activeElement?.closest<HTMLElement>("[data-order]")?.dataset.order;
  const onPart = REFOCUS.find(([part]) => document.activeElement?.closest(part))?.[1] ?? null;
  body.replaceChildren(...kids);
  const again = on === undefined ? onPart : `[data-order="${on}"] .k-btn`;
  if (again) body.querySelector<HTMLElement>(again)?.focus({ preventScroll: true });
}

function orders(_art: Art, body: HTMLElement, life: Scope): () => void {
  let live: Listed[] = [];
  let places: number[] = [];
  const draw = (p: ReturnType<typeof ordersPrint>): void => {
    live = [];
    const g = p.hand;
    const o = g === -1 ? undefined : GOALS[g];
    const kids: HTMLElement[] = [];
    if (g !== -1 && o) {
      // The node in hand, picked out.
      const lists = some(
        wants(wantsIn(o.want), () => S.world.got[g] ?? null),
        needs(p.needs, { given, begin: beginButton }),
        unlocks(g, rewards(g), { tierShown: true }),
        leaves(g),
      );
      live.push(...lists);
      kids.push(goalCard(g, o.pay > 0 ? el("span", "k-chip", {}, amount("coin", o.pay)) : null, lists, true));
    } else if (p.next) {
      // Nothing in hand: what comes next, as the corner says it, and the way to the tier's screen.
      const { label, title, line } = nextWords(p.next);
      const ask = p.next.is === "locked" ? commissionPurpose(p.next.goal, false) : null;
      kids.push(
        el(
          "div",
          ask ? "k-card lit goal commission" : "k-card lit goal",
          {},
          label ? el("div", "k-label", {}, ...mentions(label, ask?.mentions ?? [])) : null,
          ask && p.next.is === "locked" ? head(p.next.goal) : el("div", "k-title", { text: title }),
          ask ? el("div", "k-read", {}, ...mentions(ask.what, ask.mentions)) : null,
          p.next.is === "locked" ? lockChip(line) : el("div", "k-d", { text: line }),
          p.next.is === "done" || !tierOpen()
            ? null
            : button("sm", [`Open ${tierName(S.world.open.tier).split(":")[0] ?? ""}`], () => openPanel("tier")),
        ),
      );
    }
    // Before the side orders: when they open, or the plot being cleared and the line after it.
    kids.push(
      ...boardStart(p),
      ...clearingCard(life, () => draw(ordersPrint()), live),
      ...queueCard(),
      ...boardRows(p),
    );
    const shown = placed(places, p.orders);
    places = shown.map((s) => s.id);
    for (const s of shown) {
      const filled = (): Counts | null => S.world.board.find((b) => b.id === s.id)?.filled ?? null;
      const rows = wants(s.want, filled);
      if (rows) live.push(rows);
      const ask = swapKey(s.id);
      const act = s.full
        ? button("sm", ["Hand over"], () => {
            panelHooks.handOver(s.id);
          })
        : button(
            `wood sm${s.why === null ? "" : " off"}${asking(ask) ? " asking" : ""}`,
            [asksAgain(ask, ["Swap"], "Swap?")],
            (b) => {
              const no = swapRefusal(S.world, s.id);
              // The list moves up under the pointer after a hand over: what has been delivered is not lost to one press.
              if (no === null && !swapPressed(life, s.id, again)) return;
              if (no !== null || "refused" in doNow({ do: "swap", order: s.id })) {
                yardSfx.no();
                replay(b, "shake");
                feed(`${no ?? "It cannot be swapped"}.`, "coral");
                return;
              }
              sfx.paper();
              panelHooks.changed();
            },
          );
      if (!s.full)
        tip(
          act,
          "Swap",
          s.why ?? `Replaces this order with a new one. Free, once every ${(SWAP_EVERY * TICK_MS) / 60_000} minutes.`,
        );
      // Keep pay and the button beside the requester. The bars name the goods.
      kids.push(
        el(
          "div",
          // One Leaf has just hung is quiet until it counts.
          s.full ? "k-card order ready" : s.counting ? "k-card order" : "k-card order hung",
          { "data-order": s.id },
          el(
            "div",
            "k-row",
            {},
            el("div", "k-name", { text: s.from }),
            el("span", "k-row", {}, amount("coin", s.pay), act),
          ),
          rows?.node ?? null,
          el(
            "div",
            "k-d",
            {},
            ...mentions(
              s.line,
              s.want.flatMap(([k]) => itemNames(k)),
            ),
          ),
        ),
      );
    }
    kids.push(...boardEnd(p));
    // A list shorter than it is scrolled would slide down: it keeps that much room at its end.
    const top = body.scrollTop;
    const need = top + body.clientHeight;
    redrawn(body, kids);
    if (top > 0 && need > body.scrollHeight)
      body.append(el("div", "", { style: `flex: none; height: ${need - body.scrollHeight}px` }));
    body.scrollTop = top;
  };
  /** Draws the list again as it is now: for a button that asks to be pressed twice. */
  const again = (): void => draw(ordersPrint());
  const shape = shows(ordersPrint, draw);
  return () => {
    shape();
    for (const l of live) l.update();
  };
}

// ---------- power ----------

/** A line of the power book: what, how many, and the power that comes to. */
const row = (name: string, about: string, n: number, lit = false): HTMLElement[] => [
  el("span", "", { text: name }),
  el("span", "k-s k-dim", { text: about }),
  el("span"),
  el("span", lit ? "num k-gold" : "num", { text: exact(n) }),
];

/** A row of the power book: what it is of, what it says of them, and the power they give or draw. */
interface PowerRow {
  readonly kind: Kind;
  readonly about: string;
  readonly n: number;
}

/**
 * What the power book prints, as the rules' `powerSummary` counts it: the power made and used, and
 * the speed when short; what the depot gives; for each kind that gives power, how many give it now
 * (waterwheels turning, boilers burning) and how many stand idle (out of reach, cold), and the power
 * they give; and for each kind that draws, how many are in reach and in the dark, what one draws at
 * its grade (from the least to the most, where grades differ), and what those in reach draw.
 */
export function powerPrint(): {
  readonly supply: number;
  readonly demand: number;
  readonly speed: number;
  readonly depot: number;
  readonly gives: readonly PowerRow[];
  readonly draws: readonly { readonly kind: Kind; readonly about: string; readonly drawn: number }[];
} {
  const s = powerSummary(S.world);
  return {
    supply: s.supply,
    demand: s.demand,
    speed: s.speed,
    depot: s.depot,
    gives: s.gives.map((g) => {
      const [giving, idle] = g.burns ? ["burning", "cold"] : ["turning", "out of reach"];
      return { kind: g.kind, about: `${g.giving} ${giving}${g.idle ? `, ${g.idle} ${idle}` : ""}`, n: g.gives };
    }),
    draws: s.draws.map((d) => {
      const [least, most] = d.each;
      const each = least === most ? exact(least) : `${exact(least)} to ${exact(most)}`;
      // What one draws is said of those in reach only: one in the dark draws nothing.
      return {
        kind: d.kind,
        about:
          d.lit === 0
            ? `${d.dark} in the dark`
            : `${d.lit} in reach${d.dark ? `, ${d.dark} in the dark` : ""}, ${each} each`,
        drawn: d.drawn,
      };
    }),
  };
}

function powerBook(_art: Art, body: HTMLElement): () => void {
  const draw = (p: ReturnType<typeof powerPrint>): void => {
    const short = p.speed < 100;
    const gives = [
      ...row(S.world.site === null ? "The depot" : "The outpost house", "always", p.depot, true),
      ...p.gives.flatMap((g) => row(plural(KIND_INFO[g.kind]?.name ?? ""), g.about, g.n, true)),
    ];
    const draws = p.draws.flatMap((d) => row(plural(KIND_INFO[d.kind]?.name ?? ""), d.about, d.drawn));
    body.replaceChildren(
      el(
        "div",
        "k-d",
        {},
        "Lit tiles have power. The depot and every pylon connected to it light the tiles around them. A machine on a dark tile does not work and uses no power.",
      ),
      el("div", "k-dim", { text: `Made: ${exact(p.supply)}` }),
      el("div", "rows", {}, ...gives),
      el("div", "k-dim", { text: `Used: ${exact(p.demand)}` }),
      draws.length > 0 ? el("div", "rows", {}, ...draws) : el("div", "k-dim", { text: "Nothing is using power yet." }),
      el(
        "div",
        short ? "k-card lit" : "k-card",
        {},
        el(
          "div",
          "k-grow",
          {},
          short ? `Not enough power: every machine works at ${p.speed}% speed` : "Enough power",
          el("div", "k-d", {
            text: short
              ? "To make more power, build a waterwheel beside the stream or a boiler fed with deadfall. To use less, remove machines that are doing nothing."
              : `${exact(p.supply - p.demand)} power to spare.`,
          }),
        ),
      ),
    );
  };
  return shows(powerPrint, draw);
}

// ---------- opening and closing ----------

/** Each panel's builder: from its body and what it holds while it is open (`life`), how to bring it up to date. */
type Book = (art: Art, body: HTMLElement, life: Scope, initial?: Goal) => () => void;
function equipPage(art: Art, body: HTMLElement, first: PackPage) {
  return equipment(
    art,
    body,
    first,
    (g, from) => openPanel("research", g, from.getBoundingClientRect()),
    closePanel,
    findMaker,
  );
}
const BUILD: Record<PanelId, Book> = {
  equipment: (art, body) => equipPage(art, body, "equipment"),
  notices: (_art, body) => noticeBook(body, closePanel),
  orders,
  board,
  orbit: (_art, body, life) => orbit(body, life),
  tier: (_art, body) => tierScreen(body),
  research: (_art, body, life, initial) => researchScreen(body, life, findMaker, initial),
  depot: (art, body) => sheet(art, body),
  power: powerBook,
};
const HEAD: Record<PanelId, () => Node> = {
  equipment: () => yardIcon("equipment"),
  notices: () => icon("mail"),
  orders: () => yardIcon("orders"),
  board: () => yardIcon("board"),
  orbit: () => yardIcon("projects"),
  tier: () => yardIcon("projects"),
  research: () => yardIcon("research"),
  depot: () => sheetIcon(),
  power: () => yardIcon("bolt"),
};
/** The panels that are a full sheet on a phone: each is a screen of its own, with rows to tap. */
const FULL: ReadonlySet<PanelId> = new Set<PanelId>(["equipment", "tier", "research", "notices", "orbit"]);

/** The panel open: how it is brought up to date, and what it holds while it is open (a Swap waiting for its second press), closed as it shuts or another opens. */
let open: { readonly refresh: () => void; readonly life: Scope } | null = null;
let theArt: Art | null = null;
/** The control the focus was on when the panel opened: it has the focus back when the panel shuts. */
let opener: HTMLElement | null = null;

export function initPanels(art: Art): void {
  activeYard.use((life) => life.hold(closePanel));
  theArt = art;
  city.pack = (first) =>
    presentPanel("equipment", TITLES.equipment(), HEAD.equipment(), true, (body) => equipPage(art, body, first));
  tierHooks.changed = (): void => panelHooks.changed();
  tierHooks.research = (): void => openPanel("research");
  tierHooks.close = closePanel;
  tierHooks.orbit = (): void => openPanel("orbit");
  researchHooks.orbit = tierHooks.orbit;
  researchHooks.changed = (): void => panelHooks.changed();
}

export function openPanel(id: PanelId, goal?: Goal, from?: DOMRect): void {
  if (S.panel === id) {
    if (id === "research" && (goal !== undefined || from)) researchHooks.show?.(goal, from);
    return;
  }
  // A panel is there only once it has something to say.
  if (id === "orbit" && !inOrbit()) return;
  if (!theArt || (id === "tier" && !tierOpen()) || (id === "research" && !researchOpen())) return;
  const art = theArt;
  presentPanel(id, TITLES[id](), HEAD[id](), FULL.has(id), (body, life) => BUILD[id](art, body, life, goal));
  if (id === "research" && from) researchHooks.show?.(undefined, from);
}

/** The Works has one open book, including when a building supplies its pages. */
export function presentPanel(
  id: string,
  label: string,
  picture: Node,
  full: boolean,
  build: (body: HTMLElement, life: Scope) => () => void,
): void {
  tipOff();
  S.panel = id;
  const p = $("panel");
  // The control the focus is on, outside the panel; from inside one panel to another, the first's.
  const from = document.activeElement;
  if (from instanceof HTMLElement && from !== document.body && !p.contains(from)) opener = from;
  p.hidden = true;
  p.classList.toggle("full", full);
  p.replaceChildren();
  // Which panel it is, for the page's styles: the yard's sheet is a full sheet on a phone.
  p.dataset.panel = id;
  const x = iconButton("wood sm", icon("close"), "Close", closePanel);
  // A title in two parts ("Tier 2: The stream") breaks between them where it must.
  const [first = "", ...rest] = label.split(": ");
  const title = el(
    "h2",
    "k-title",
    { id: "panel-title" },
    el("span", "", { text: rest.length > 0 ? `${first}:` : first }),
    ...(rest.length > 0 ? [" ", el("span", "", { text: rest.join(": ") })] : []),
  );
  p.append(el("header", "k-head", {}, picture, title, x));
  const body = el("div", "k-body k-scroll");
  keepCardsBeside(p, id === "tier" || id === "orders" || id === "notices" ? coverBoxes : undefined);
  p.append(body);
  open?.life.close();
  const life = scope();
  open = { refresh: build(body, life), life };
  open.refresh();
  p.hidden = false;
  // The focus goes into the panel, so the next Tab is in it and not along the toolbar; the control it
  // was on (the book's button, most often) has it back when the panel shuts.
  x.focus({ preventScroll: true });
  replay(p, "slide");
  sfx.open();
  document.body.classList.add("panel-open");
  panelHooks.changed();
}

export function closePanel(): void {
  if (!S.panel) return;
  S.panel = null;
  const inside = $("panel").contains(document.activeElement);
  $("panel").hidden = true;
  $("panel").replaceChildren();
  if (inside && opener?.isConnected) opener.focus({ preventScroll: true });
  opener = null;
  open?.life.close();
  open = null;
  tipOff();
  sfx.close();
  document.body.classList.remove("panel-open");
  panelHooks.changed();
}

export function togglePanel(id: PanelId): void {
  if (S.panel === id) closePanel();
  else openPanel(id);
}

export function refreshPanel(): void {
  if (S.panel === "notices" && !inYard()) return closePanel();
  open?.refresh();
}

/** The part of the page the panel is covering, if one is open. */
export function panelBox(): DOMRect | null {
  return S.panel ? $("panel").getBoundingClientRect() : null;
}

/** What an order asks for, in a sentence, for a tip. */
export const asks = (want: Counts): string => wantWords(want);
/** The lessons, in their order. */
const LESSONS = ALL_GOALS.filter((g) => GOALS[g]?.kind === "lesson");
