/**
 * The tools along the bottom, and over them the line that says what is in hand with the buttons
 * that act on it: turn, and (for a finger, which cannot hover) build and put away. With
 * Select in hand the line holds what is done to the marked pieces, and the yard's blueprints. With a
 * kind in hand that the yard may build above the first grade, the line holds a button for each
 * grade it may build: the numeral and the price of one; the one chosen is lit, and is what the
 * kind's slot shows and prices.
 *
 * A kind of piece or a tool is in the dock only once the yard may use it (`usable`, which asks
 * `locked`). The cart stop's slot says how many stand of how many may, and is off when no more may.
 */

import {
  at,
  BOX,
  boxPrice,
  costOf,
  deckAt,
  FACTORY1,
  FACTORY2,
  FACTORY3,
  FACTORY_SIZES,
  factoryPrice,
  factorySize,
  floorSize,
  GATHERING,
  highest,
  isFactory,
  isGraded,
  item,
  ITEM_INFO,
  type Kind,
  kind as kindNumber,
  KIND_INFO,
  LEAPFROG,
  locked,
  MOST,
  numeral,
  priceOf,
  stops,
  type Yard,
} from "@sequoia-leaf/factory";
import { link } from "@sequoia-leaf/kit/card.ts";
import { amount, asking, asksAgain, el, icon, pressedTwice, type Spend } from "@sequoia-leaf/kit/dom.ts";
import { coinsText, shortCoins, whole } from "@sequoia-leaf/kit/say.ts";
import type { Scope } from "@sequoia-leaf/kit/scope.ts";
import { tip } from "@sequoia-leaf/kit/tip.ts";

import { PAINTS } from "../art/belts.ts";
import type { Art } from "../art/index.ts";
import { bare } from "../art/meeting.ts";
import type { Stage } from "../hand.ts";
import { turns, WORKS_KEYS, type WorksAction } from "../keymap.ts";
import { flips, pageOf } from "../kinds/index.ts";
import type { Hold } from "../kinds/kind.ts";
import { layout } from "../layout.ts";
import { activeYard } from "../outposts/active.ts";
import { pointHistory } from "../pinned.ts";
import {
  askSave,
  copyable,
  type CopyPrint,
  deleteKey,
  digest,
  isWhole,
  pasteOffered,
  piecesInHand,
  savingLine,
  turnsInHand,
  yardLine,
  type YardPress,
  yardPress,
  yardSaveOffered,
} from "../plans.ts";
import { seamAt } from "../seams.ts";
import {
  builds,
  dockOrder,
  DRAWN,
  gradeInHand,
  type Group,
  handSession,
  pickupInHand,
  pressKey,
  reachInHand,
  S,
  type Tool,
  toolHooks,
} from "../state.ts";
import {
  clearMark,
  confirm,
  flip,
  hold,
  rotate,
  setGrade,
  setTool,
  stepHistory,
  upgradeCost,
  upgradeMark,
  usable,
} from "../tools.ts";
import { aimedSpan } from "../tunnel.ts";
import { yardStep } from "../undo-where.ts";
import { CATCHING_UP, catchingUp, coins } from "../yard.ts";
import { type Belted, belted, beltsButton, upgradePrices } from "./belt-upgrade.ts";
import { cardLearnt, machineRef, openArm, openDesigns, openMarked } from "./card.ts";
import { markedClocks } from "./clocks.ts";
import { copyButton, pasteButton } from "./code.ts";
import { coversMoved } from "./covers.ts";
import { awayButton, builtLine, fingerLine, putsAway } from "./finger.ts";
import { historyButtons } from "./history.ts";
import { showLayouts } from "./mills.ts";
import { heldName, keepTyping, lineHead } from "./naming.ts";
import { $, button, fitted, iconButton, shows, when, type YardIcon, yardIcon } from "./parts.ts";
import { binButton, keepAskingInView, type Place, placeButton, placesOf, yardButtons } from "./places.ts";

/** Every kind this page draws, as a tool. */
export const TOOLS: readonly Kind[] = DRAWN;

/** The tools the yard may build, in dock order. */
export const openTools = (): Kind[] =>
  dockOrder(S.world.done).filter((k) => k !== BOX && k !== FACTORY2 && k !== FACTORY3 && usable(k));

/** Tools seen in the dock before, so that a new one can make an entrance. */
let known: Set<Kind | "select" | "paint"> | null = null;
let message: { text: string; bad: boolean } | null = null;
let messageUntil = 0;

/** A price in a slot, which has room for five digits: from six, in thousands ("600k"). Its card says it in full. */
const slotPrice = (cost: number): string => (cost < 100_000 ? String(cost) : shortCoins(cost));

/** The slot and the card share one count until a command changes the yard. */
const stopCounts = new WeakMap<Yard, { rev: number; stand: number }>();
export function stopsBuilt(w: Yard): number {
  const kept = stopCounts.get(w);
  if (kept?.rev === w.rev) return kept.stand;
  const stand = stops(w);
  stopCounts.set(w, { rev: w.rev, stand });
  return stand;
}

const stopsStand = (): { stand: number; may: number } => ({ stand: stopsBuilt(S.world), may: S.world.open.stops });

/** The same slot carries tools in the yard and in buildings. */
export function toolSlot(
  name: string,
  picture: Node,
  on: () => void,
  slot: { selected?: boolean; caption?: Node; ref?: string } = {},
) {
  const b = el(
    "button",
    "k-slot",
    { type: "button", "aria-label": name, onclick: on },
    el("span", "art", {}, picture),
    slot.caption ?? null,
  );
  if (slot.selected !== undefined) selectSlot(b, slot.selected);
  // Press to pick it up, point or keep a finger on it to see its card.
  if (slot.ref) link(b, slot.ref, { acts: true });
  return b;
}

export function selectSlot(b: HTMLElement, selected: boolean) {
  b.classList.toggle("lit", selected);
  b.setAttribute("aria-pressed", String(selected));
}

function slotFor(art: Art, place: Kind, fresh: boolean): HTMLElement {
  const k = place === FACTORY1 && builds(S.tool) && isFactory(S.tool) ? S.tool : place;
  // At the grade chosen for it: its picture, its price, and its card.
  const grade = gradeInHand(k);
  // A Factory costs what the design chosen for it costs: with none chosen, its slot names no price.
  const cost =
    S.factoryPlan?.kind === k
      ? factoryPrice(S.world, S.factoryPlan)
      : k === BOX
        ? boxPrice(S.world, S.design ?? undefined)
        : costOf(S.world, k, grade);
  const { stand, may } = stopsStand();
  // No more of a kind may stand: its slot is off, and says so when pressed.
  const limited = MOST[k] === "stops";
  const full = limited && stand >= may;
  const under = limited
    ? el("span", "k-dim", { text: `${stand} of ${may}` })
    : el("span", cost === 0 ? "k-dim" : "k-gold", { text: cost > 0 ? slotPrice(cost) : k === BOX ? "\u00a0" : "free" });
  const b = toolSlot(
    KIND_INFO[place]?.name ?? "",
    fitted(pageOf(k)?.slot?.() ?? art.icon(k, grade, undefined, S.tool === k ? S.dir : 0), 20, 19),
    () => {
      if (full && S.tool !== k) {
        say(`${locked(S.world.open, { stops: stand + 1 }) ?? "No more may stand"}.`);
        return;
      }
      setTool(S.tool === k ? null : k);
    },
    { selected: S.tool === k, caption: under, ref: machineRef(k, grade) },
  );
  b.dataset.tool = String(k);
  b.classList.toggle("new", fresh);
  b.classList.toggle("nudged", S.nudge?.tool === k && S.tool !== k);
  b.classList.toggle("off", full);
  return b;
}

/** The slot of a tool that builds nothing: Select, the spade, the brush. Its tip names the key of `act`, and says `more`. */
function plain(
  tool: "select" | "remove" | "paint",
  name: string,
  pic: YardIcon,
  act: WorksAction,
  more?: string,
  fresh = false,
): HTMLElement {
  const b = toolSlot(name, yardIcon(pic), () => setTool(S.tool === tool ? null : tool), { selected: S.tool === tool });
  b.classList.toggle("new", fresh);
  b.classList.toggle("nudged", S.nudge?.tool === tool && S.tool !== tool);
  tip(b, () => WORKS_KEYS.titled(name, act), more);
  return b;
}

function buildDock(art: Art): void {
  const open = openTools();
  const first = known === null;
  const fresh = (t: Kind | "select" | "paint"): boolean => !first && !(known?.has(t) ?? true);
  const kids = open.map((k) => slotFor(art, k, fresh(k)));
  const tools = (["select", "paint"] as const).filter(usable);
  known = new Set([...open, ...tools]);
  const others = [
    ...(usable("select")
      ? [
          plain(
            "select",
            "Select",
            "select",
            "select",
            "Mark out an area to move, copy, remove or save as a blueprint.",
            fresh("select"),
          ),
        ]
      : []),
    plain("remove", "Remove", "spade", "remove", "Right-click does the same."),
    ...(usable("paint") ? [plain("paint", "Paint", "brush", "paint", undefined, fresh("paint"))] : []),
  ];
  showTools([...kids, ...others]);
}

export function showTools(kids: readonly HTMLElement[]): void {
  const dock = $("dock");
  const row = $("tools");
  row.replaceChildren(...kids);
  // On a narrow screen, more than eight tools go in two even rows.
  const n = kids.length;
  dock.style.setProperty("--per", String(n <= 8 ? n : Math.ceil(n / 2)));
  shownIn(row, row.querySelector(".nudged, .lit"));
  toolEdges(row);
}

/** Leave each edge clear as soon as the first or last tool is in view. */
function toolEdges(row: HTMLElement): void {
  const left = row.scrollLeft;
  const end = row.scrollWidth - row.clientWidth;
  row.classList.toggle("more-left", end > 0 && left > 0.5);
  row.classList.toggle("more-right", end > 0 && left < end - 0.5);
}

/** On a phone the tools' row scrolls (`index.html`): the tool in hand, or the one a lesson points at, is scrolled into it. */
export function shownIn(row: HTMLElement, b: Element | null): void {
  const r = b?.getBoundingClientRect();
  const v = row.getBoundingClientRect();
  if (r && r.left < v.left) row.scrollLeft -= v.left - r.left;
  else if (r && r.right > v.right) row.scrollLeft += r.right - v.right;
}

const price = (n: number): string => (n === 0 ? "free" : coinsText(n));

/** What the line says with pieces in hand: why they cannot go there, or what they are and how to set them down. */
function groupLine(g: Group, f: boolean): { text: string; bad: boolean } {
  if (S.aim?.why) return { text: S.aim.why, bad: true };
  if (isWhole(g.as)) return { text: yardLine(g, S.aim), bad: false };
  const moving = g.as === "move";
  const what = moving
    ? "Move"
    : `${typeof g.as === "number" ? heldName(g.as) : "Copy"}, ${price(S.aim?.cost ?? priceOf(S.world, piecesInHand(g), true))}`;
  if (f) return { text: S.aim ? `${what}. Tap again, or Build.` : `${what}: tap where it goes.`, bad: false };
  return { text: `${what}: click to place it.${turns()}`, bad: false };
}

/** What the line says with Select in hand: of the pieces in hand, of the area marked, or how to mark one. */
function selectLine(f: boolean): { text: string; bad: boolean } {
  const g = S.group;
  if (g) return groupLine(g, f);
  if (S.saving) return { text: savingLine(), bad: false };
  const m = S.mark;
  if (m) return { text: `${m.pieces.length} piece${m.pieces.length === 1 ? "" : "s"}, ${price(m.cost)}`, bad: false };
  if (S.corner) return { text: "Now tap the opposite corner.", bad: false };
  return { text: f ? "Tap two opposite corners of an area." : "Drag over pieces to select them.", bad: false };
}

/** What the line says with nothing in hand: how to open a piece's card, until one has been opened on this device; then nothing. */
export const idleLine = (f: boolean): { text: string; bad: boolean } => ({
  text: cardLearnt() ? "" : f ? "Tap a piece for its card." : "Pick a tool, or click a piece for its card.",
  bad: false,
});

/** What the line over the dock says just now. */
function handLine(): { text: string; bad: boolean } {
  if (catchingUp()) return { text: `${CATCHING_UP}.`, bad: false };
  if (message && performance.now() < messageUntil) return message;
  const tool = S.tool;
  const f = S.finger;
  if (tool === "select") return selectLine(f);
  if (tool === null) {
    if (S.world.inside && layout(S.world).built === 0)
      return {
        text: "Run a belt from a wall opening to bring goods in. Point one at it to send them out.",
        bad: false,
      };
    if (S.picked >= 0 && S.nudge?.part === "numbers") return { text: S.nudge.text, bad: false };
    return idleLine(f);
  }
  if (tool === "remove") {
    if (S.aim?.why && (f || S.aim.why !== "Nothing to remove here")) return { text: S.aim.why, bad: true };
    return { text: f ? fingerLine(true, "") : "Click a piece to remove it.", bad: false };
  }
  if (tool === "paint") return { text: `${f ? "Tap" : "Click"} a belt to colour its whole line.`, bad: false };
  const name = S.factoryPlan?.kind === tool ? S.factoryPlan.name : (KIND_INFO[tool]?.name ?? "");
  if (S.run) {
    if (S.run.why) return { text: S.run.why, bad: true };
    const n = S.run.legs.length;
    return { text: `${n} belt${n === 1 ? "" : "s"}, ${S.run.cost === 0 ? "free" : `${S.run.cost} Coins`}`, bad: false };
  }
  if (S.aim?.why) return { text: S.aim.why, bad: true };
  if (S.hand.is === "build" && S.hand.buyer) {
    const { name, item } = S.hand.buyer;
    return {
      text: `${name} · ${ITEM_INFO[item]?.many}. ${f ? "Tap" : "Click"} a belt or free dock to send its line.`,
      bad: false,
    };
  }
  // Over a piece of its kind of a lower grade, it raises that piece: the line says to what, and for how much.
  if (S.aim?.raises !== undefined && !S.from) {
    const what = `Raise to ${numeral(S.aim.grade ?? 1)}: ${price(S.aim.cost)}.`;
    return { text: f ? `${what} Tap again, or Raise.` : `${what} Click to raise it.`, bad: false };
  }
  return { text: kindLine(tool, name, f), bad: false };
}

/** What the line says with a kind in hand, once nothing is wrong: what its kind says (a belt, a tunnel), or where to put it. */
function kindLine(tool: Kind, name: string, f: boolean): string {
  const page = pageOf(tool);
  const flipped = flips(tool);
  // Just built by a finger, any kind says so first, whatever it says otherwise.
  const built = f ? builtLine(tool, name) : null;
  if (built !== null) return built;
  if (page?.says) return page.says(holding(f, flipped));
  const plan = S.factoryPlan?.kind === tool ? S.factoryPlan : null;
  const mill = floorSize(tool, plan?.walls);
  if (mill) {
    const cost = plan ? factoryPrice(S.world, plan) : costOf(S.world, tool);
    return name + " · " + mill.w + "×" + mill.h + " inside · " + price(cost) + (f ? ". " + fingerLine(false, "") : "");
  }
  const seam = seamLine(tool);
  if (f) return `${seam}${fingerLine(false, name)}`;
  return seam === "" ? `${name}: click to place it.${turns(flipped)}` : `${seam}Click to place it.${turns(flipped)}`;
}

/** A gatherer aimed at a tile of a land with seams of what lies there: whether it is a seam, and so what it would gather. */
function seamLine(tool: Kind): string {
  const aim = S.aim;
  if (tool !== GATHERING || aim === null) return "";
  const i = at(S.world, aim.x, aim.y);
  const deck = deckAt(S.site);
  if (deck && S.world.land.deposit[i] === item(deck.gives)) return `${deck.source} gives ${deck.gives}. `;
  const seam = seamAt(S.world.land, i);
  if (seam === null) return "";
  return seam.on ? `On a seam: loads of ${whole(seam.load)}. ` : "Not on a seam: one at a time. ";
}

/** Whether what is in hand is a kind flipped to send to its other side (a sorter). */
const flipsInHand = (tool: Tool | null): boolean => typeof tool === "number" && flips(tool);

/** What a kind's line is given with it in hand (`KindPage.says`). */
function holding(finger: boolean, flipped: boolean): Hold {
  const from = S.from;
  return {
    finger,
    from: from !== null,
    away: from !== null && !!S.aim && (S.aim.x !== from.x || S.aim.y !== from.y),
    turns: turns(flipped),
    dir: S.dir,
    pickup: pickupInHand(),
    hop: reachInHand(),
  };
}

/** Everything the line over the dock shows, worked out from what is in hand, the yard and the purse: it is drawn again exactly when this differs. */
interface HandPrint {
  readonly line: { readonly text: string; readonly bad: boolean };
  readonly building: boolean;
  readonly finger: boolean;
  /** The grades the kind in hand may be built at: the numeral's grade, the price of one, and whether it is the one chosen. */
  readonly grades: readonly { readonly grade: number; readonly cost: number; readonly on: boolean }[];
  readonly kind: Kind | null;
  readonly gradesNudged: boolean;
  /** The brush's colours, and the one on it. */
  readonly tints: number | null;
  /** The places for blueprints, while Select has nothing marked or Save is asking; with Save asking, whether a press keeps the marked pieces (or the whole yard) there. */
  readonly places: readonly Place[];
  readonly saving: boolean;
  /** Save yard, with nothing marked once the yard may keep plans of the whole yard; Place, with one in hand. */
  readonly saveYard: boolean;
  readonly place: YardPress | null;
  /** Move, Copy, Remove and Save, for an area marked. */
  readonly acting: boolean;
  readonly save: boolean;
  readonly factory: { name: string; legacy: boolean; sizes: Kind[] } | null;
  /** Clock, for an area marked with a piece that has one, in a yard that may set clocks: its card (`card.ts`'s `openMarked`). */
  readonly clock: boolean;
  /** Upgrade, for an area marked or with nothing marked the whole yard (`all`): its price, and whether it asks to be pressed again; and Upgrade belts beside it. */
  readonly upgrade: Belted<Upgrade> | null;
  readonly turn: boolean;
  /** Flip, for a sorter in hand. */
  readonly flip: boolean;
  /** A blueprint held, and whether its bin asks to be pressed again. */
  readonly bin: { readonly slot: number; readonly asking: boolean } | null;
  /** Copy code, for a blueprint held but a plan of the whole yard; Paste code, with nothing marked. */
  readonly copy: CopyPrint | null;
  readonly paste: boolean;
  readonly cancel: boolean;
  /** Whether the cross puts the tool away (what `cancel` does to the hand leaves nothing in hand), for a finger, which says so in words. */
  readonly away: boolean;
  /** For a finger: the gold button, what it says, and whether what is aimed cannot go. */
  readonly go: { readonly label: string; readonly bad: boolean } | null;
}

interface Upgrade {
  readonly all: boolean;
  readonly cost: number;
  readonly asking: boolean;
  /** How many Coins the purse is short of the price: 0 when it pays. */
  readonly short: number;
}

/**
 * Upgrade, once "Upgrading an area" is known: for the area marked, or with Select in hand and
 * nothing marked, for the whole yard; nothing where nothing there can be raised.
 */
function upgradeOf(stage: Stage | null): Belted<Upgrade> | null {
  const all = stage?.is === "empty";
  if ((!all && stage?.is !== "marked") || locked(S.world.open, { use: "upgrade" }) !== null) return null;
  const { cost, belts } = upgradePrices(all ? null : stage.mark);
  return cost > 0
    ? belted({ all, cost, asking: asking(upgradeKey(all, cost)), short: Math.max(0, cost - coins()) }, belts)
    : null;
}

/** What Upgrade's press waiting for a second spends on: what it raises (the whole yard, or the area marked), at its price. */
const upgradeKey = (all: boolean, cost: number): Spend =>
  pressKey(all ? "upgrade-all" : `upgrade:${digest(S.mark?.tiles ?? [])}`, cost);

/** Upgrade (or Upgrade all) pressed, weighed against the purse now: short, the rules say by how much; else it asks twice. */
export function pressUpgrade(all: boolean): void {
  const cost = upgradeCost(all);
  if (cost > coins() || pressedTwice(handSession(), upgradeKey(all, cost), refreshDock)) upgradeMark(all);
}

/**
 * Upgrade's button: the whole price, asked twice. Short of the price, it is drawn off, and pressed
 * it says how short (the rules' own sentence) at once, asking nothing.
 */
function upgradeButton(u: Upgrade): HTMLElement {
  const key = upgradeKey(u.all, u.cost);
  const b = button(
    u.short > 0 ? "sm off" : u.asking ? "sm asking" : "sm",
    [asksAgain(key, [u.all ? "Upgrade all" : "Upgrade", amount("coin", u.cost)], "Press again")],
    () => pressUpgrade(u.all),
  );
  b.dataset.act = u.all ? "upgrade-all" : "upgrade";
  return b;
}

/** Whether a finger's gold button shows: something aimed, or a run shown, with a tool that builds or takes away; not for a plan of the whole yard, which has Place. */
const fingerGoes = (f: boolean, tool: Tool): boolean =>
  f && tool !== null && tool !== "paint" && (S.aim !== null || S.run !== null) && !isWhole(S.group?.as);

export function handPrint(): HandPrint {
  const h = S.hand;
  const tool = S.tool;
  const f = S.finger;
  const stage = h.is === "select" ? h.stage : null;
  const acting = stage?.is === "marked";
  const top = builds(tool) && isGraded(tool) ? highest(S.world.open, tool) : 1;
  const grades =
    builds(tool) && top > 1
      ? Array.from({ length: top }, (_, k) => ({
          grade: k + 1,
          cost: costOf(S.world, tool, k + 1, S.world.spare, aimedSpan(tool)),
          on: gradeInHand(tool) === k + 1,
        }))
      : [];
  const g = S.group;
  const aiming = fingerGoes(f, tool);
  return {
    line: handLine(),
    building: tool !== null,
    finger: f,
    grades,
    kind: builds(tool) ? tool : null,
    gradesNudged: S.nudge?.part === "grades",
    tints: tool === "paint" ? S.tint : null,
    places: placesOf(stage),
    saving: S.saving,
    saveYard: yardSaveOffered(stage),
    place: yardPress(),
    acting,
    save: acting && S.world.open.blueprints > 0,
    factory:
      builds(tool) && isFactory(tool)
        ? {
            name: S.factoryPlan?.name ?? "",
            legacy: S.world.designs.length > 0,
            sizes: FACTORY_SIZES.map((s) => kindNumber(s.kind)).filter(usable),
          }
        : null,
    clock: acting && markedClocks(),
    upgrade: upgradeOf(stage),
    turn: builds(tool) || turnsInHand(g),
    flip: flipsInHand(tool),
    bin: typeof g?.as === "number" ? { slot: g.as, asking: asking(deleteKey(g.as)) } : null,
    copy: copyable(g),
    paste: pasteOffered(stage),
    cancel: tool !== null,
    away: putsAway(),
    go: aiming
      ? {
          label: tool === "remove" ? "Remove" : !S.run && S.aim?.raises !== undefined ? "Raise" : "Build",
          bad: (S.run?.why ?? (S.run ? null : S.aim?.why)) != null,
        }
      : null,
  };
}

/** One of the things done to a marked area, with its key (of `act`) in its tip. */
function action(name: string, act: WorksAction, on: () => void): HTMLElement {
  const b = button(name === "Remove" ? "coral sm" : "sm", [name], on);
  tip(b, () => WORKS_KEYS.titled(name, act));
  return b;
}

export function rotateButton(on: () => void): HTMLElement {
  const turn = iconButton("wood sm", yardIcon("turn"), "Rotate", on);
  tip(
    turn,
    () => WORKS_KEYS.titled("Rotate", "rotate"),
    "With no tool picked, it rotates the piece you last pointed at.",
  );
  return turn;
}

/** Rotate, and for a sorter in hand Flip, each with its key in its tip. */
function turning(p: HandPrint): HTMLElement[] {
  const out: HTMLElement[] = [];
  if (p.turn) out.push(rotateButton(rotate));
  if (p.flip) {
    const over = iconButton("wood sm", yardIcon("flip"), "Flip", flip);
    tip(over, () => WORKS_KEYS.titled("Flip", "flip"), "Sends the sorter's item out of its other side.");
    out.push(over);
  }
  return out;
}

/** The brush's colours: a piece of belt in each, and one with none; the one on the brush (`on`) lit. */
const tintButtons = (on: number): HTMLElement[] =>
  [0, 1, 2, 3, 4, 5, 6].map((t) => {
    const name = PAINTS[t - 1]?.name ?? "No colour";
    const b = el(
      "button",
      `k-slot${on === t ? " lit" : ""}`,
      { type: "button", "aria-label": name, "aria-pressed": on === t ? "true" : "false" },
      fitted(bare(t), 10, 16),
    );
    b.addEventListener("click", () => {
      S.tint = t;
      refreshDock();
    });
    tip(b, name);
    return b;
  });

/** How far a row that scrolls sideways is scrolled: none for no row. */
const startOf = (row: Element | null): number => row?.scrollLeft ?? 0;

/** The buttons at the line’s end, which never scroll away. A finger also gets the gold button. */
export function endButtons(
  p: Pick<HandPrint, "cancel" | "away" | "go">,
  putAway?: () => void,
  build: () => void = confirm,
): HTMLElement[] {
  const out: HTMLElement[] = [];
  // A finger has no Escape: where the cross puts the tool away, it says so in words.
  if (p.cancel) out.push(awayButton(p.away, putAway));
  if (p.go) out.push(button(p.go.bad ? "sm aim off" : "sm aim", [icon("check"), p.go.label], build));
  return out;
}

/** The grades a kind in hand may be built at: the numeral and the price of one, the chosen one lit. */
function gradeButtons(p: HandPrint): HTMLElement[] {
  const kind = p.kind;
  if (kind === null) return [];
  return p.grades.map(({ grade, cost, on }) => {
    const b = el(
      "button",
      `k-slot${on ? " lit" : ""}`,
      {
        type: "button",
        "aria-label": `${KIND_INFO[kind]?.name ?? ""} ${numeral(grade)}`,
        "aria-pressed": on ? "true" : "false",
        "data-grade": String(grade),
        onclick: () => setGrade(grade),
      },
      el("b", "", { text: numeral(grade) }),
      el("span", cost === 0 ? "k-s k-dim" : "k-s k-gold", { text: cost === 0 ? "free" : slotPrice(cost) }),
    );
    // Pointing (or a finger kept on it) shows what that grade is.
    link(b, machineRef(kind, grade, aimedSpan(kind)), { acts: true });
    return b;
  });
}

/** The controls between what the line says and its pinned end buttons: tints, grades, actions, and held-tool controls. */
function rowGroups(p: HandPrint): HTMLElement[] {
  const tints = p.tints === null ? [] : tintButtons(p.tints);
  const grades = gradeButtons(p);
  const wide = [
    ...(p.upgrade ? [upgradeButton(p.upgrade), ...beltsButton(p.upgrade.belts)] : []),
    ...yardButtons(p.saveYard, p.place),
    ...(p.factory
      ? [
          button("sm", ["Saved layouts"], () => showLayouts()),
          ...(p.factory.name
            ? [
                button("wood sm", ["Empty shell"], () => {
                  S.factoryPlan = null;
                  setTool(p.kind);
                }),
              ]
            : []),
        ]
      : []),
    ...(p.factory?.legacy ? [button("wood sm", ["Old designs"], () => void openDesigns())] : []),
    ...pasteButton(p.paste),
  ];
  const marked: Node[] = p.acting
    ? [
        action("Move", "move", () => hold("move")),
        action("Copy", "paint", () => hold("copy")),
        action("Remove", "clear", clearMark),
        ...(p.save ? [button("sm save-mark", ["Save"], askSave)] : []),
        ...(p.clock ? [button("sm", ["Clock"], () => void openMarked())] : []),
      ]
    : [];
  const tools = [...turning(p), ...copyButton(p.copy), ...binButton(p.bin)];
  const out: HTMLElement[] = [];
  if (tints.length > 0) out.push(el("div", "tints", {}, ...tints));
  if (p.kind === LEAPFROG) out.push(el("div", "acts tools", {}, button("sm", ["Reach"], openArm)));
  if (p.factory && p.factory.sizes.length > 1)
    out.push(
      el(
        "div",
        "acts tools",
        {},
        ...p.factory.sizes.map((k) => {
          const n = factorySize(k)?.side ?? 1;
          const b = button("sm" + (p.kind === k ? "" : " wood"), [n + "×" + n], () => setTool(k));
          b.setAttribute("aria-pressed", String(p.kind === k));
          return b;
        }),
      ),
    );
  if (grades.length > 0) out.push(el("div", `grades${p.gradesNudged ? " nudged" : ""}`, {}, ...grades));
  if (wide.length > 0) out.push(el("div", "acts wide", {}, ...wide));
  if (marked.length > 0) out.push(el("div", "acts tight", {}, ...marked));
  if (tools.length > 0) out.push(el("div", "acts tools", {}, ...tools));
  return out;
}

/** The line over the dock, drawn from its print alone. */
export function drawHand(p: HandPrint): void {
  const places =
    p.places.length > 0 ? el("div", "places", {}, ...p.places.map((place) => placeButton(place, p.saving))) : null;
  handStrip(lineHead(p.line), rowGroups(p), endButtons(p), places, p.building, p.line.text === "");
}

/** One action line, with scrollable tools and a pinned end on small screens. */
export function handStrip(
  words: HTMLElement,
  groups: HTMLElement[] = [],
  endKids: HTMLElement[] = [],
  places: HTMLElement | null = null,
  building = false,
  empty = !words.textContent,
): void {
  const hand = $("hand");
  // Drawn again, scrollable strips stay where the player left them, so a button asking again never jumps.
  const bodyScroll = startOf(hand.querySelector(".body"));
  const gradesScroll = startOf(hand.querySelector(".grades"));
  const placesScroll = startOf(hand.querySelector(".places"));
  const row = groups.length > 0 ? el("div", "row", {}, ...groups) : null;
  const body = row || places ? el("div", "body", {}, row, places) : null;
  const ends = endKids.length > 0 ? el("div", "acts end", {}, ...endKids) : null;
  const kids: HTMLElement[] = [words];
  if (body) kids.push(body);
  if (ends) kids.push(ends);
  keepTyping(hand, kids);
  if (body) body.scrollLeft = bodyScroll;
  const gradesEl = hand.querySelector(".grades");
  if (gradesEl) gradesEl.scrollLeft = gradesScroll;
  if (places) places.scrollLeft = placesScroll;
  keepAskingInView(hand);
  hand.classList.toggle("building", building);
  // With nothing to say and no button, the line is not drawn, but it keeps its place: what measures it
  // (the card's floor, the yard's inset) measures the same, so nothing moves when it comes back.
  const message = !body && !ends && !words.childElementCount;
  const quiet = empty && body === null && ends === null;
  if (hand.classList.contains("quiet") !== quiet || hand.classList.contains("message") !== message) coversMoved();
  hand.classList.toggle("message", message);
  hand.classList.toggle("quiet", quiet);
}

let dockKey: (() => void) | null = null;
let handKey: (() => void) | null = null;

export function initDock(art: Art, life: Scope): void {
  const tools = $("tools");
  const edges = () => toolEdges(tools);
  life.on(tools, "scroll", edges, { passive: true });
  life.observe(tools, "size", edges);
  const history = historyButtons(life, stepHistory, (step) => pointHistory(step?.tiles ?? []));
  history.root.id = "yard-history";
  $("top").prepend(history.root);
  activeYard.use(() => {
    message = null;
    messageUntil = 0;
  });
  dockKey = when(
    () =>
      `${openTools().join()}|${usable("select")}|${usable("paint")}|${S.tool}|${S.tool === LEAPFROG ? S.dir : 0}|${S.design}|${S.factoryPlan?.id}|${S.nudge?.tool}|${openTools()
        .map(
          (k) =>
            `${gradeInHand(k)}:${costOf(S.world, k === FACTORY1 && builds(S.tool) && isFactory(S.tool) ? S.tool : k, gradeInHand(k))}`,
        )
        .join()}|${openTools().some((k) => MOST[k] === "stops") ? `${stopsStand().stand}/${stopsStand().may}` : ""}`,
    () => {
      buildDock(art);
    },
  );
  const refreshHand = shows(handPrint, drawHand);
  handKey = () => {
    history.set("undo", yardStep("undo"));
    history.set("redo", yardStep("redo"));
    refreshHand();
  };
  toolHooks.changed = refreshDock;
  toolHooks.said = say;
  refreshDock();
}

/** Keep the yard's controls and their listeners intact across a visit. Only the
 * contents change. Both scenes use the same shelf, action line and measurements. */
export function borrowDock(life: Scope): void {
  const tools = $("tools"),
    hand = $("hand"),
    dock = $("dock");
  const slots = [...tools.childNodes],
    line = [...hand.childNodes];
  const per = dock.style.getPropertyValue("--per"),
    classes = hand.className,
    left = tools.scrollLeft;
  const savedDock = dockKey,
    savedHand = handKey;
  dockKey = handKey = null;
  life.hold(() => {
    dockKey = savedDock;
    handKey = savedHand;
    dock.style.setProperty("--per", per);
    tools.replaceChildren(...slots);
    tools.scrollLeft = left;
    toolEdges(tools);
    hand.className = classes;
    hand.replaceChildren(...line);
    refreshDock();
    coversMoved();
  });
}

export function refreshDock(): void {
  dockKey?.();
  handKey?.();
}

/** Says something on the line over the dock for a few seconds. */
export function say(text: string, bad = true): void {
  if (!text) return;
  message = { text, bad };
  messageUntil = performance.now() + 2600;
  handKey?.();
}
