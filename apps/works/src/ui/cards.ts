/**
 * Each card drawn from its print (`prints.ts`), and from nothing else: what a card shows of the
 * yard and the purse is in its print, and this module reaches neither (it imports nothing of the
 * page's that holds them; `cards.test.ts` holds it to that). What else a card says (names, words,
 * recipes, prices of the tables) is the rules' tables. Its buttons do what the page hands in
 * (`Hands`). So the card that is up, drawn again when its print changes (`card.ts`), can never show
 * a value it is not kept by.
 *
 * A card is named by a reference (`refs.ts` lists them):
 *
 * - a thing: its step, what it is made from and where, what it goes into, what the depot pays, and
 *   the orders asking for it (or, for one from the ground, where it lies);
 * - a kind of piece, at the first grade or a higher ("Belt II"): what it does, what it can make,
 *   its draw, pace and price at that grade;
 * - whatever stands on a tile of the yard: its kind's card at its grade, with what this one is doing
 *   and holds, what it makes and needs a minute once the yard counts, and what can be done with it
 *   (a recipe pinned, a sorter set, a grade raised, a splitter's three ways out shut or opened);
 * - a plot; a goal (a lesson, a project, a commission or a piece of research) and an order, each
 *   with its lists as `goal.ts` lays them out;
 * - a tool, a number a goal raises, a tier, and what a finished goal leaves in town.
 *
 * Every picture of a tool and of a number is looked up in a table with an entry for each
 * (`TOOL_ICON`, `PERK_ART` in `perks.ts`), so that a new one without a picture does not build.
 */
import {
  type Act,
  ALL_ITEMS,
  ALL_KINDS,
  type ArmDistance,
  BELT,
  carries,
  CHARGED,
  DEPOT,
  type Dir,
  direction,
  drawnAt,
  FIXED,
  type Fuel,
  GIVES,
  type Goal,
  goal,
  GOALS,
  gradeSays,
  GROW_OF,
  type Hop,
  type HopReach,
  isFactory,
  isItem,
  isMaker,
  isNode,
  type Item,
  ITEM_INFO,
  JOINER,
  type Kind,
  KIND_INFO,
  LEAPFROG,
  type Load,
  loadHolds,
  makes,
  MILL,
  MIX_OF,
  NODES,
  numeral,
  outsAs,
  type Plot,
  POWER,
  REACTOR,
  RECIPE,
  recipeSays,
  type Rocket,
  SPENT,
  STOP,
  STUDY,
  tierName,
  type Tool,
  TOOL_INFO,
  TUNNEL,
  type Unlock,
} from "@sequoia-leaf/factory";
import { gearName, patterns } from "@sequoia-leaf/factory/field.ts";
import {
  type Action,
  type Block,
  type Description,
  type Entry,
  face as faceOf,
  link,
  type Mention,
  mentions,
  type Row,
  type Stat,
  thing,
} from "@sequoia-leaf/kit/card.ts";
import { amount, el } from "@sequoia-leaf/kit/dom.ts";
import { exact, perMinute, powerText, whole } from "@sequoia-leaf/kit/say.ts";

import type { Art } from "../art/index.ts";
import { CLOCK_BUTTON } from "../clock/names.ts";
import type { FactoryPrint } from "../designs/designs.ts";
import type { MillPrint } from "../kinds/factory.ts";
import { pageOf } from "../kinds/index.ts";
import type { Standing } from "../kinds/kind.ts";
import type { Goods } from "../outposts/clearing-way.ts";
import type { SeamAt } from "../seams.ts";
import type { LoadSource } from "../sends/sources.ts";
import { SHARES_BUTTON } from "../shares/names.ts";
import { yardSfx } from "../sound.ts";
import { armEnds, armPace } from "./arm.ts";
import { offerRows, type Quote, wants } from "./buyers.ts";
import { clearLineAction } from "./clear-line.ts";
import type { CratePrint } from "./crate.ts";
import { type DesignHands, designsCard, type DesignsPrint } from "./designs.ts";
import { flowNode, ownPace } from "./flow.ts";
import { facts } from "./gear-facts.ts";
import {
  type Count,
  type Given,
  leaves,
  type Listed,
  lockChip,
  type Need,
  needs,
  nodeKind,
  some,
  unlocks,
  wantsGiven,
} from "./goal.ts";
import type { Rods } from "./heat.ts";
import { groundCard, type GroundPrint, type LandHands, plotCard, type PlotPrint } from "./land.ts";
import { chargePurpose, type LaunchPrint } from "./launch.ts";
import { unpacking } from "./loads.ts";
import { depositRows, madeRows, stepCard } from "./made.ts";
import type { Flow } from "./numbers.ts";
import { fitted, TOOL_ICON, yardIcon } from "./parts.ts";
import { perkCard } from "./perks.ts";
import type { Connection, PylonPrint } from "./power.ts";
import { itemNames, itemRef, machineMention, machineRef, pictureRef, recipeRef, stepRef, tierRef } from "./refs.ts";
import { commissionPurpose, type ItemPurpose, type Purpose } from "./relations.ts";
import { signCard, type SignHands, type SignPrint } from "./signs.ts";
import type { SorterPrint } from "./sorter.ts";
import { type FarOutPrint, type MouthInPrint, wayBlocks, type WaysPrint } from "./splitter.ts";
import type { Cause } from "./stoppage.ts";

// ---------- prints: what each card shows of the yard and the purse ----------

/** Another card named in a row, as printed: its reference and name, and the words beside it. */
export interface Named {
  readonly ref: string;
  readonly name: string;
  readonly note: string;
  readonly tag?: string;
}

export interface ItemPrint {
  readonly card: "item";
  readonly buyer?: Quote | null;
  readonly item: Item;
  /** Coins paid on arrival at the current tier, or null when the depot refuses the item. */
  readonly depotPay: number | null;
  readonly studied?: boolean;
  /** Why the yard may not make it yet, or nothing. */
  readonly lock: string | null;
  readonly purpose: ItemPurpose;
  /** For a thing from the ground: each plot it lies in, how many tiles of it, and whether the plot is the yard's. */
  readonly found: readonly (readonly [Plot, number, boolean])[];
  /** The node in hand and the board's orders still asking for it, with how many they are owed. */
  readonly asked: readonly Named[];
  /** The machines that make it: its recipe's own, and each the yard may build that makes it too. */
  readonly makers: readonly Kind[];
}

export interface RecipePrint extends Pick<ItemPrint, "item" | "makers"> {
  readonly card: "recipe";
}

export interface MachinePrint {
  readonly card: "machine";
  /** The Arm in hand, with both ends set before placing. */
  readonly arm?: { readonly pickup: ArmDistance; readonly reach: HopReach; readonly dir: Dir };
  /** A catalogue entry has no place or direction in the yard. */
  readonly facing: Dir | null;
  readonly kind: Kind;
  /** The grade the card is of: the first, unless it names a higher or the piece stands at one. */
  readonly grade: number;
  /** Whether its name says its grade ("Belt I"): from when the yard may build the kind above the first. */
  readonly graded: boolean;
  /** A kind this page does not draw (`DRAWN`): its card says only what it is. */
  readonly later: boolean;
  /** The share of its grade's pace a standing piece runs at, as the rules hold its clock (`clockAt`): 1 for a kind's card, and with no clock. */
  readonly clock: number;
  /** What one more costs now, as setting it down charges it: the pieces to hand counted (`costOf`). */
  readonly price: number;
  /** For a tunnel standing, the tiles it passes under, which its prices go by; 0 for any other. */
  readonly span: number;
  /** The power it gives: for the depot, as what is open says. */
  readonly gives: number;
  /** Its key in the dock, if it has one there now. */
  readonly key: string | null;
  /** What it can make, of what is open. */
  readonly recipes: readonly Item[];
  /** Personal equipment already delivered. */
  readonly issued?: readonly Item[];
  /** The goal that opens it, while the yard may not build it. */
  readonly lock: string | null;
  /** How many the yard has to hand, free to place. */
  readonly spare: number;
  /** What the kind does a minute, in sentences (`numbers.ts`): none until the yard counts. */
  readonly numbers: readonly string[];
  /** For a cart stop: how many stand, of how many may. */
  readonly stops: readonly [number, number] | null;
  /** The rockets a launch pad may be set to, of what is open (`padRockets`). */
  readonly rockets: readonly Rocket[];
}

export interface StandingPrint extends SorterPrint, CratePrint {
  readonly card: "standing";
  readonly x: number;
  readonly y: number;
  readonly machine: MachinePrint;
  readonly drawing?: Item;
  /** An Arm’s pickup and tiles skipped ahead. Its filter is in set. */
  readonly pickup?: ArmDistance;
  readonly reach?: HopReach;
  readonly burning: Fuel | null;
  readonly fuelFrom?: readonly Mention[];
  readonly rods?: Rods;
  readonly heatFrom?: readonly Mention[];
  /** What its condition says, and whether it is trouble; the state, the thing it is full of and those it waits for. */
  readonly line: string | null;
  /** Whether its ways in take turns: a joiner, a splitter with ways in, a tunnel's far mouth fed from a side (`takesTurns`). */
  readonly turns: boolean;
  readonly trouble: boolean;
  readonly state: string | null;
  readonly spare: Item | null;
  readonly missing: readonly Item[];
  /** What it holds, with how many of each; how many it may hold, where its card says; how many in all. */
  readonly holding: readonly (readonly [Item, number])[];
  readonly most: number | null;
  readonly count: number;
  /** A crate's next item still takes room at the outlet. Empty it can only remove stock. */
  readonly atOutlet?: Item;
  readonly pylon?: PylonPrint;
  /** A producer out of reach has no connection. */
  readonly connection?: Connection | null;
  /** What it makes or gathers, and how many a minute at the yard's pace now, as the card says it ("40 /min"; null when none). */
  readonly making: Item | null;
  /** A machine's recipe as its card draws it: what goes in, what comes out, and how many a minute. */
  readonly flow: Flow | null;
  /** What this piece does on this tile, with its source item when gathering. */
  readonly purpose: (Purpose & { readonly item?: Item }) | null;
  /** Placed pieces named in the current intake line. */
  readonly inlets?: readonly Mention[];
  /** The load or shortfall and the placed pieces to follow from this side of the line. */
  readonly cause: Cause | null;
  /** A gatherer's tile as seams go: whether it stands on one, and what a load holds there; none off an outpost's seams. */
  readonly seam: SeamAt | null;
  /** Docks and seams that can feed this Unpacker. */
  readonly loadSources?: readonly LoadSource[];
  readonly perMinute: string | null;
  /** How many it makes a minute now, as a number (`perMinute` says it): null where it makes nothing of its own. */
  readonly rate: number | null;
  /** What it makes, needs, gathers, studies or carries a minute, in sentences (`numbers.ts`): none until the yard counts. */
  readonly numbers: readonly string[];
  /** The one thing it is told to make, or a sorter to send to its side, or nothing. */
  readonly set: Item | null;
  /** For a Study: the research being studied, and whether research's screen is there to open (not while it is the one open). */
  readonly studying: Goal | null;
  readonly help?: number;
  readonly research: boolean;
  /** The grade it may be raised to where it stands, what that costs, and whether the Coins to hand cover it. */
  readonly raise: { readonly to: number; readonly cost: number; readonly enough: boolean } | null;
  /** Whether it takes things beside its outlets, or null where there is no choice. */
  readonly frontInputs: boolean | null;
  readonly canJoin?: boolean;
  readonly joined?: { readonly w: number; readonly h: number; readonly ready: readonly (readonly [Item, number])[] };
  /** For a crate: whether it is open. */
  readonly open: boolean;
  /** For a Study: whether its switch is on, so it takes any goods toward research, not folios alone. */
  readonly goods: boolean;
  /** For the depot: the tier whose screen is there, or nothing. */
  readonly tier: number | null;
  /** The yard's current tier, even when the tier screen is hidden (such as during a visit). */
  readonly yardTier: number;
  /** Signs earned in the markets, on the home depot only. */
  readonly signs?: true;
  /**
   * The tips of its buttons, each with its key as the player's keyboard calls it where it has one
   * (`keymap.ts`): Another's only where it can be picked up as the tool in hand.
   */
  readonly hints: { readonly rotate: string; readonly flip: string; readonly another: string | null };
  /** Whether it can be taken up to move: once Select is open. */
  readonly move: boolean;
  /** For a belt, splitter, joiner, sorter or tunnel: what rides on its line now (`belt-line.ts`); none in a visit. */
  readonly clears: Load | null;
  /** For a Factory: its design by name, and what it makes, takes and draws at its clock. */
  readonly factory: FactoryPrint | null;
  readonly mill?: MillPrint | undefined;
  /** For an outpost's house: what its clearing still asks for (none while no plot there is being cleared), and what the carts bring it. */
  readonly house?: { readonly asks: Goods | null; readonly road: Goods; readonly deck: string | null };
  /** What taking it away gives back, and whether it was one of the pieces to hand. */
  readonly refund: number;
  readonly free: boolean;
  readonly ways: WaysPrint | null;
  /** For a tunnel's way-in mouth once wide mouths are unlocked: its four intake toggles. */
  readonly mouthIn: MouthInPrint | null;
  /** For a tunnel's far mouth once wide mouths are unlocked: its output way and intake toggles. */
  readonly farOut: FarOutPrint | null;
  /** For a piece that breaks a mix (the breaker): the place in its mix of the next thing it gives. */
  readonly mix: number | null;
  /** For a grower: what it took in and gave out in the yard's last minute, as the page counted it (`grown.ts`). */
  readonly counted: { readonly took: number; readonly gave: number; readonly seconds: number } | null;
  /** For a charger or a launch pad: the time to the next beat, and a pad's reading and what the page counted of it (`launch.ts`). */
  readonly launch: LaunchPrint | null;
  /**
   * Its clock, where it has one and the yard may set clocks (never in a visit): the clock's own card
   * (`ClockPrint`), and what the clock is, said on the button that opens that card.
   */
  readonly clock: { readonly ref: string; readonly says: string } | null;
  /** With a clock other than 100%: what it draws, and a burner gives, at it, in power. */
  readonly clocked: { readonly draws: number; readonly gives: number | null } | null;
  /**
   * A splitter's shares, where the yard may set them (never in a visit): their own card
   * (`SharesPrint`), and with shares set, what they are, said on the button that opens that card ("1:5:0").
   */
  readonly shares: { readonly ref: string; readonly says: string | null } | null;
  /** For a splitter in a yard that may set no shares yet: the card of the goal that opens them, where one does. */
  readonly sharesLocked: string | null;
  readonly visiting: boolean;
}

/** The clock of a piece, or the clocks of the area Select has marked, as a card of its own: its reference, and whose it is (the piece, or how many pieces). */
export interface ClockPrint {
  readonly card: "clock";
  readonly ref: string;
  readonly of: MachinePrint | number;
}

/** A splitter's shares as a card of their own: its reference, and whose they are. */
export interface SharesPrint {
  readonly card: "shares";
  readonly ref: string;
  readonly of: MachinePrint;
}

/** A goal: a lesson, a project, a commission or a piece of research. */
export interface NodePrint {
  readonly card: "node";
  readonly buyer?: Quote | null;
  readonly gives: readonly Unlock[];
  readonly goal: Goal;
  readonly done: boolean;
  readonly inHand: boolean;
  /** A node: whether it may be taken in hand now. */
  readonly may: boolean;
  /** Research: whether it is in the line (and may be taken out), or may be put in it, or neither. */
  readonly study: "out" | "in" | null;
  /** Whether the yard can show this study on its tree. */
  readonly research: boolean;
  /** While it is not open, what is left before it opens: "9 research left". */
  readonly lock: string | null;
  /** What it wants and has been given: each thing, how many have come, of how many. */
  readonly wants: Given;
  /** What it still waits on, each with how it stands; and how far the one being studied has come, of how far. */
  readonly needs: readonly Need[];
  readonly studied: Count;
  readonly visiting: boolean;
}

export interface OrderPrint {
  readonly card: "order";
  readonly title: string;
  readonly from: string;
  readonly line: string;
  readonly pay: number;
  readonly wants: Given;
  readonly full: boolean;
}

export interface ToolPrint {
  readonly card: "tool";
  readonly tool: Tool;
}

/** A number a goal raises, as the rules make it (`unlocked`): what it is called, the number, and its sentence. */
export interface PerkPrint {
  readonly card: "perk";
  readonly unlock: Unlock;
}

export interface TierPrint {
  readonly card: "tier";
  readonly tier: number;
  readonly open: boolean;
}

/** What a finished goal leaves in town. */
export interface GiftPrint {
  readonly card: "gift";
  readonly goal: Goal;
}

export type Print =
  | ItemPrint
  | { readonly card: "step"; readonly step: number; readonly tier: number }
  | RecipePrint
  | MachinePrint
  | StandingPrint
  | GroundPrint
  | PlotPrint
  | NodePrint
  | OrderPrint
  | ToolPrint
  | PerkPrint
  | TierPrint
  | GiftPrint
  | ClockPrint
  | SharesPrint
  | SignPrint
  | DesignsPrint;

/** What a card's buttons do: the page's own tools, handed in, so that drawing a card reaches no yard. */
export interface Hands extends LandHands {
  readonly buyer: (q: Quote) => void;
  /** Does a command (a recipe, a crate shut or opened, emptying), and says whether it was done. */
  act(a: Act): boolean;
  setArm(choice: Hop): boolean;
  turn(x: number, y: number): void;
  /** Turns a standing piece directly to `dir` (a tunnel far mouth's Out buttons). */
  turnTo(x: number, y: number, dir: Dir): void;
  /** Opens or shuts one intake side of a tunnel mouth. */
  mouth(x: number, y: number, dir: Dir, open: boolean): void;
  /** Flips a sorter to send to its other side. */
  flip(x: number, y: number): void;
  another(x: number, y: number): void;
  /** Takes the piece in hand to set down somewhere else. */
  move(x: number, y: number): void;
  remove(x: number, y: number): void;
  /** Clears every item off the line through a tile (`clearLine`). */
  clearLine(x: number, y: number): void;
  /** Raises the piece on a tile to the next grade, where it stands. */
  raise(x: number, y: number): void;
  way(x: number, y: number, way: number): void;
  take(g: Goal): void;
  /** Puts a piece of research in the line, or takes it out. */
  study(g: Goal, into: boolean): void;
  panel(id: "orders" | "tier" | "research" | "depot" | "orbit", goal?: Goal, from?: HTMLElement): void;
  /** Shows another card in place of the one that is up, with a way back to it. */
  follow(ref: string, from: HTMLButtonElement): void;
  /**
   * The height in pixels to keep for the status of the piece on a tile: the tallest its status has
   * been while its card has been up (`card.ts`); 0 for a card not pinned, which keeps none.
   */
  statusRoom(x: number, y: number): number;
  /** The Clock section of the clock `ref`, for the clock's own card (`clocks.ts`): one element, the same each time the card is drawn. */
  clock(ref: string): Node | null;
  /** The Shares section of the shares `ref`, for their own card (`shares.ts`): one element, the same each time the card is drawn. */
  shares(ref: string): Node | null;
  /** What the designs' card does: a Factory of one taken in hand, one forgotten (`tools.ts`). */
  readonly headquarters: () => void;
  readonly sign: SignHands;
  readonly mill: {
    inside: (id: number, port: number) => void;
    outside: (port?: number) => void;
    replace: (id: number) => void;
    rates: (id: number) => void;
  };
  readonly design: Pick<DesignHands, "inside" | "place" | "forget">;
}

// ---------- drawing a card from its print ----------

const nameOf = (k: number): string => KIND_INFO[k]?.name ?? "";
/** A kind as a sentence starts with one: "A bench", "An assembler". */
/** The class of the line on a standing piece's card that says how it stands: what the page measures to keep the card's size (`card.ts`). */
export const STATUS = "said";
const many = (k: number): string => ITEM_INFO[k]?.many ?? "";

/** Sentences as one block of a card, each on a line of its own. */
const lines = (sentences: readonly string[]): Block[] =>
  sentences.length === 0 ? [] : [{ body: el("div", "said", {}, ...sentences.map((text) => el("div", "", { text }))) }];
/** Lists of a goal (`goal.ts`), each a block of a card. */
const listBlocks = (...lists: readonly (Listed | null)[]): Block[] => some(...lists).map((l) => ({ body: l.node }));

/** A machine's picture cut to a card's slot: a tall machine is known by its head. */
const machinePic = (art: Art, k: Kind, grade = 1, d: Dir = 0): HTMLCanvasElement =>
  fitted(pageOf(k)?.slot?.() ?? art.icon(k, grade, undefined, d), 22, 22);

/**
 * What a kind of piece is called on its card: "Belt", and once the yard may build it higher, "Belt I"
 * or "Belt II", its grade held to its name by a space that does not break, so the title stays whole
 * and the price beside it goes onto a line of its own first.
 */
const gradedName = (p: MachinePrint): string =>
  p.graded ? `${nameOf(p.kind)}\u00a0${numeral(Math.max(1, p.grade))}` : nameOf(p.kind);

/** Rows of another card named, with the words beside each. */
const entries = (named: readonly Named[]): Entry[] =>
  named.map((e) => ({ ref: e.ref, name: e.name, note: e.note, ...(e.tag ? { tag: e.tag } : {}) }));

/** What a row of a list shows of a thing: its name and its picture, as its card has them. */
export type Face = Pick<Description, "name" | "icon">;

/** An item's name and picture, on its card and in a row. */
const itemFace = (art: Art, k: Item): Face => ({ name: ITEM_INFO[k]?.name ?? "", icon: art.item(k) });

/** A kind of piece's name and picture: at its grade, or for one not open yet, as a kind. */
const machineFace = (art: Art, p: MachinePrint): Face =>
  p.later
    ? { name: nameOf(p.kind), icon: machinePic(art, p.kind) }
    : { name: gradedName(p), icon: machinePic(art, p.kind, p.grade, p.facing ?? p.arm?.dir) };

function itemCard(art: Art, p: ItemPrint, links: readonly Row[], hands: Hands): Description {
  const k = p.item;
  const info = ITEM_INFO[k];
  const product = info?.equipment?.id;
  const sources = madeRows(p);
  if (k === SPENT) sources.push({ label: "From", things: [{ ref: machineRef(REACTOR) }] });
  const uses = [{ label: "Asked for by", things: entries(p.asked) }, ...links, ...depositRows(p)];
  const { what, next, mentions } = p.purpose;
  const sale = p.buyer && p.purpose.sale ? p.buyer : null;
  // Keep the offer, cost and Send together ahead of a long ingredient list.
  const offer = offerRows(p.buyer, hands.buyer, k).map((body) => ({ body }));
  return {
    ...itemFace(art, k),
    ...(sale ? {} : { glance: what }),
    ...(product && p.studied !== undefined
      ? {
          actions: [
            {
              label: p.studied ? "Show in tree" : "Research",
              look: "wood sm",
              on: (b: HTMLButtonElement) => hands.panel("research", goal(gearName(product)), b),
            },
          ],
        }
      : {}),
    brief: sale ? wants(sale) : what,
    ...(p.depotPay === null
      ? {
          mentions: [...mentions, machineMention(DEPOT), { name: "cart stops", ref: machineRef(STOP) }],
          trouble: [...offer, { body: "The depot and cart stops won't take this." }],
        }
      : { mentions, trouble: offer }),
    stats: [
      { label: "Step", value: String(info?.step ?? 0), ref: stepRef(info?.step ?? 0) },
      ...(RECIPE[k] ? [{ label: "Recipe", value: "Show", ref: recipeRef(k) }] : []),
      ...(product
        ? [{ label: "Tier", value: String(patterns[product].tier) }, ...facts(product)]
        : [
            ...(p.depotPay === null ? [] : [{ label: "Depot pays", value: exact(p.depotPay), ref: machineRef(DEPOT) }]),
            { label: "Base worth", value: exact(info?.worth ?? 0) },
          ]),
    ],
    sections: sources
      .filter((r) => r.things.length)
      .map(({ label, things }) => ({ label, things, s: "things", look: "lines" })),
    blocks: [...(next ? [{ body: next }] : []), ...(p.lock && !links.length ? [{ body: `${p.lock}.` }] : [])],
    rows: uses.map(({ label, things }) => ({ label, things, look: "lines" })),
  };
}

/** Each amount is for one run. A second output leaves by its own outlet. */
function recipeCard(art: Art, p: RecipePrint): Description | null {
  const r = RECIPE[p.item];
  if (!r) return null;
  return {
    name: `${ITEM_INFO[p.item]?.name ?? ""} recipe`,
    icon: art.item(p.item),
    brief: ITEM_INFO[p.item]?.equipment
      ? "Choose this recipe for one item. The machine goes back to automatic work when it is finished."
      : recipeSays(p.item),
    ...(r.from.length === 0 ? { tag: "Made with power alone." } : {}),
    rows: [
      {
        label: "Takes",
        look: "lines",
        things: r.from.map((n, i) => ({ ref: itemRef(n), count: `×${r.need[i] ?? 1}` })),
      },
      {
        label: "Makes",
        look: "lines",
        things: [p.item, ...(isItem(r.also) ? [r.also] : [])].map((n) => ({ ref: itemRef(n), count: "×1" })),
      },
      {
        label: "Made by",
        look: "lines",
        things: p.makers.map((m) => ({
          ref: machineRef(m),
          note: ITEM_INFO[p.item]?.equipment ? "Make one" : perMinute(makes(m, 1, r)),
        })),
      },
    ],
  };
}

/**
 * What a piece does a minute at a grade's pace, working flat out (the rules' planner), as its kind
 * says (`KindPage.pace`): what a gatherer gathers, a machine makes (from its quickest recipe to its
 * slowest), a Study takes in, and a belt or what stands in a line of belt carries.
 */
export const paceOf = (k: Kind, grade: number, clock = 1): Stat | null => pageOf(k)?.pace?.(k, grade, clock) ?? null;

/** A kind's own blocks: how many are free to place. A price needs no sentence: the card shows it, and taking a piece away gives all of it back. */
const spareBlocks = (p: MachinePrint): Block[] => (p.spare > 0 ? [{ body: `${p.spare} free to place.` }] : []);

/** A kind of piece at a grade: what it is, what it draws, its pace and its price there. */
function machineCard(art: Art, p: MachinePrint, linked = false, hands?: Hands): Description {
  const { kind: k, grade } = p;
  // Above the first grade it says what that grade does more, and costs; at the first, what the kind is.
  const charge = k === CHARGED.by && grade === 1 && !p.later;
  const what = charge ? chargePurpose.what : grade > 1 ? gradeSays(k, grade, p.span) : (KIND_INFO[k]?.what ?? "");
  if (p.later) return { ...machineFace(art, p), tag: what };
  const stats: Stat[] = [];
  const draw = drawnAt(k, grade) / POWER;
  if (draw > 0) stats.push({ label: "Draws", value: powerText(draw) });
  if ((GIVES[k] ?? 0) > 0) stats.push({ label: "Gives", value: powerText(p.gives) });
  if (p.stops) stats.push({ label: "Built", value: `${p.stops[0]} of ${p.stops[1]}` });
  const pace = p.arm
    ? { label: "Moves", value: armPace(grade, p.clock, p.arm.reach, p.arm.pickup) }
    : paceOf(k, grade, p.clock);
  if (pace) stats.push(pace);
  if (p.key) stats.push({ label: "Key", value: p.key });
  const rows: Row[] = pageOf(k)?.rows?.(p) ?? [];
  return {
    ...machineFace(art, p),
    ...(charge ? { mentions: chargePurpose.mentions } : {}),
    tag: p.arm ? "Longer trips take more time." : p.lock && !linked ? `${what} ${p.lock}.` : what,
    brief: what,
    blocks: [
      ...spareBlocks(p),
      ...(p.arm ? armEnds(p.arm, grade, p.clock, hands ? (next) => hands.setArm(next) : undefined) : []),
      ...lines(p.numbers),
    ],
    ...(FIXED[k] === 1 ? {} : { aside: amount("coin", p.price === 0 ? "free" : p.price) }),
    stats,
    rows,
  };
}

/** What takes a standing piece up: as the tool in hand, facing the same way (Another), or itself, to set down elsewhere (Move). */
function takeUp(p: StandingPrint, hands: Hands): Action[] {
  const { x, y } = p;
  const name = nameOf(p.machine.kind).toLowerCase();
  return [
    ...(p.hints.another === null
      ? []
      : [
          {
            label: "Another",
            hint: p.hints.another,
            about: `Picks the ${name} as your tool, facing the same way.`,
            on: () => hands.another(x, y),
          },
        ]),
    ...(p.move ? [{ label: "Move", on: () => hands.move(x, y) }] : []),
  ];
}

/**
 * The line under a standing piece's name. What is wrong with it is the rules' to say, as the Trouble
 * list says it; a machine waiting for its parts, which it is short of is in its rows, not in a
 * sentence.
 */
export function saidOf(p: StandingPrint): string {
  if (p.cause) return p.cause.line;
  if (p.trouble && p.line !== null) return p.line;
  const k = p.machine.kind;
  return pageOf(k)?.standing?.said?.(p) ?? p.line ?? KIND_INFO[k]?.what ?? "";
}

/** A status can say an item's name or its plural. Only link goods the piece is actually dealing with. */
function statusNames(p: StandingPrint, status: string): Mention[] {
  const goods = new Set([
    ...p.missing,
    ...p.holding.map(([n]) => n),
    p.spare,
    p.burning?.fuel,
    p.purpose?.item,
    p.flow?.out,
    p.making,
    p.set,
  ]);
  const names: Mention[] = [...(p.cause?.mentions ?? [])];
  if (p.inlets) names.push(...p.inlets);
  if (p.pylon) names.push(p.pylon.via);
  if (p.connection) names.push(p.connection.via);
  if (p.fuelFrom) names.push(...p.fuelFrom);
  if (p.rods) names.push(...p.rods.names);
  if (p.heatFrom) names.push(...p.heatFrom);
  if (p.launch?.charge) names.push(...p.launch.charge.from);
  for (const n of goods) if (n != null) names.push(...itemNames(n));
  // The held status can still name a load that has passed the tile.
  if ((carries(p.machine.kind) || p.machine.kind === LEAPFROG) && p.state !== "idle")
    for (const n of ALL_ITEMS) {
      const name = many(n);
      if (status.includes(name)) names.push({ name, ref: itemRef(n) });
      const first = name.charAt(0).toUpperCase() + name.slice(1);
      if (status.startsWith(first)) names.push({ name: first, ref: itemRef(n) });
    }
  // A refusal can name the piece ahead or the one that would supply power.
  if (p.trouble)
    for (const k of ALL_KINDS) {
      for (const name of [nameOf(k), nameOf(k).toLowerCase()])
        if (status.includes(name)) names.push({ ref: machineRef(k), name });
    }
  return names;
}

/** A standing piece's pace now, where its kind gives its own (`Standing.pace`). */
const paceNow = (own: Standing | undefined, p: StandingPrint): Stat | null => own?.pace?.(p) ?? null;

/**
 * What a standing piece holds, as a row: a machine's parts are in its recipe's slots, so what it holds
 * besides; none where its kind's own rows say what it holds (`KindPage.holdsOwn`, a launch pad).
 */
function heldRows(p: StandingPrint, k: Kind): Row[] {
  if (pageOf(k)?.holdsOwn === true) return [];
  const holding = p.holding.filter(([t]) => !p.flow?.parts.some((part) => part.item === t));
  // The intake switch can send everything to research at once. Keep its row in place.
  if (holding.length === 0) return k === STUDY ? [{ label: "Holds", things: [], empty: "Nothing" }] : [];
  const label = p.most !== null ? `Holds, of ${p.most}` : "Holds";
  return [{ label, things: holding.map(([t, c]) => ({ ref: itemRef(t), count: `×${c}` })) }];
}

/** Opening a machine's front never turns an outlet into an input. */
function inputs(p: StandingPrint): Block[] {
  if (p.frontInputs === null) return [];
  const outs = outsAs(p.machine.kind, p.straight);
  const except = outs.length === 1 && outs[0] ? `the ${outs[0].name}` : "the outlets";
  return [
    {
      title: "Inputs",
      ...(p.rods || p.launch?.charge ? { line: true } : {}),
      body: `All but ${p.frontInputs ? except : direction(p.straight)}`,
    },
  ];
}

/** A standing piece's own power in place of its kind's: at a clock other than 100%, what it draws and what a burner gives at it. */
const ownPower = (stats: Description["stats"], p: StandingPrint): (Stat | string)[] =>
  (stats ?? []).flatMap((st) => {
    if (typeof st === "string" || (st.label !== "Draws" && st.label !== "Gives")) return [st];
    const now = st.label === "Draws" ? p.clocked?.draws : p.clocked?.gives;
    if (st.label === "Gives" && p.heatFrom) return [{ ...st, label: "Gives up to" }];
    if (st.label === "Gives" && (p.connection === null || (p.fuelFrom && !p.burning)))
      return [{ ...st, label: "Can give", value: now == null ? st.value : powerText(now) }];
    return [now === null || now === undefined ? st : { ...st, value: powerText(now) }];
  });

/** A machine standing in the yard: its kind's card, with what this one is doing and holds, and what can be done with it. */
function standingCard(art: Art, p: StandingPrint, hands: Hands): Description {
  const { machine: m, x, y } = p;
  const k = m.kind;
  const description = machineCard(art, m);
  if (m.later) return description;
  const { tag: _tag, ...base } = description;
  const rows: Row[] = heldRows(p, k);
  if (p.joined?.ready.length)
    rows.push({
      label: "Ready",
      things: p.joined.ready.map(([n, count]) => ({ ref: itemRef(n), count: `×${count}` })),
    });
  // A load a seam gives (`ItemInfo.holds`): what that is in things a minute.
  const holds = p.purpose?.item === undefined ? null : loadHolds(p.purpose.item);
  if (holds !== null)
    rows.push({ label: "Inside", things: [{ ref: itemRef(holds.thing), note: perMinute((p.rate ?? 0) * holds.n) }] });
  const page = pageOf(k);
  const own = page?.standing;
  rows.push(...(own?.rows?.(p) ?? []));
  // Its kind's rows, but where it has its own of the same name: a breaker's mix with the next picked out.
  rows.push(...(base.rows ?? []).filter((r) => !rows.some((o) => o.label === r.label)));

  const actions: Action[] = own?.actions?.(art, p, hands) ?? [];
  // Keep the lid and Rotate in place across an empty crate or a Mill starting its next batch.
  const empties =
    page?.empties === true || p.spare !== null || (p.state === "idle" && (k !== MILL || p.making === null));
  if (page?.empties === true || k === MILL || (p.count > 0 && empties))
    actions.push({
      label: p.spare !== null ? `Empty the ${many(p.spare)}` : k === MILL ? "Empty" : "Empty it",
      disabled: p.count === 0 || !empties,
      look: p.spare !== null ? "sm" : k === MILL ? "wood sm empty-mill" : "wood sm",
      hint: "Empty",
      about:
        p.spare === null
          ? "Removes the items inside. They are lost."
          : `It is full of ${many(p.spare)}, so the other item it needs cannot get in. Emptying them clears it. To stop this, bring each input in on its own belt.`,
      on: () => {
        if (hands.act({ do: "tipOut", x, y, item: p.spare })) yardSfx.take();
      },
    });
  if (p.joined || p.canJoin)
    actions.push({
      label: p.joined ? "Split" : "Join",
      toggle: "join-machines",
      look: "wood sm join-machines",
      about: p.joined
        ? "Separate the machines. Each keeps its grade, goods and work."
        : "Share one hold and clock. Belts can connect on any side.",
      on: () => {
        if (hands.act({ do: "joinMachines", x, y, on: !p.joined })) yardSfx.belt();
      },
    });
  actions.push(...(own?.more?.(art, p, hands) ?? []));
  if (p.frontInputs !== null)
    actions.push({
      label: p.frontInputs ? `Close ${direction(p.straight)} inputs` : "Take from every side",
      toggle: "front-inputs",
      look: GROW_OF[k]
        ? "wood sm grower-intake"
        : isMaker(k) || MIX_OF[k] || p.rods || p.launch?.charge
          ? "wood sm front-inputs"
          : "wood sm",
      about: "The outlets stay clear. The other three sides always take things in.",
      on: () => {
        if (hands.act({ do: "frontInputs", x, y, on: !p.frontInputs })) yardSfx.belt();
      },
    });
  // A button names the clock and opens its own card, at any width: the piece's card says its rates once and stays short.
  const clock = p.clock;
  if (clock)
    actions.push({
      label: `Clock ${clock.says}`,
      look: `wood sm ${CLOCK_BUTTON}`,
      on: (b) => hands.follow(clock.ref, b),
    });
  // A splitter's shares the same way: the button says them where it has any, and opens their own card.
  const shares = p.shares;
  if (shares)
    actions.push({
      label: shares.says === null ? "Shares" : `Shares ${shares.says}`,
      look: `wood sm ${SHARES_BUTTON}`,
      on: (b) => hands.follow(shares.ref, b),
    });
  // The depot is land: it is neither raised, turned, taken up nor taken away.
  if (FIXED[k] !== 1) {
    // A piece of a grade the yard may build higher is raised where it stands, for the difference.
    const raise = p.raise;
    if (raise) {
      const label = p.joined ? "Raise" : `Raise to ${numeral(raise.to)}`;
      actions.push({
        label,
        look: raise.enough ? "sm" : "sm off",
        after: amount("coin", raise.cost),
        hint: label,
        about: p.joined
          ? "Raises each machine one grade. Machines at the highest grade stay there."
          : p.reach !== undefined
            ? `Moves ${armPace(raise.to, 1, p.reach, p.pickup)} at this reach. Draws ${powerText(drawnAt(k, raise.to) / POWER)} power at 100%.`
            : gradeSays(k, raise.to, p.machine.span),
        on: () => hands.raise(x, y),
      });
    } else if (p.joined || p.canJoin)
      actions.push({ label: "Highest grade", look: "sm", disabled: true, on: () => hands.raise(x, y) });
    // What takes things in from every side and hands none on has no way to face (`KindPage.faces`); a tunnel's far mouth turns once wide mouths are unlocked (`farOut`).
    if (page?.faces || p.farOut !== null)
      actions.push({
        label: "Rotate",
        look: "wood sm turn-piece",
        disabled: !!p.joined,
        hint: p.hints.rotate,
        on: () => hands.turn(x, y),
      });
    if (page?.flips) actions.push({ label: "Flip", hint: p.hints.flip, on: () => hands.flip(x, y) });
    actions.push(...takeUp(p, hands), ...clearLineAction(p.clears, x, y, hands));
    actions.push({
      label: "Remove",
      look: "coral sm remove-piece",
      after: p.refund > 0 ? amount("coin", `+${whole(p.refund)}`) : null,
      hint: "Remove",
      ...(p.joined
        ? { about: "Removes the whole building. Any items inside are lost." }
        : p.mill
          ? { about: "Refunds the machine and its pieces. Move keeps everything inside." }
          : p.free
            ? {}
            : { about: "Any items inside it are lost." }),
      on: () => hands.remove(x, y),
    });
  }
  // How it stands (`STATUS`): room for two lines where the card has it, and while the card is up never less than its
  // tallest status has taken (`Hands.statusRoom`), so the card is one size whatever it says.
  const status = saidOf(p);
  const route = (k === LEAPFROG || p.ways) && p.purpose;
  const said = el("span", p.trouble ? "k-coral" : "", {}, ...mentions(status, statusNames(p, status)));
  if (p.cause) said.classList.add("cause");
  if (p.size) said.classList.add("crate-lid");
  if (p.fuelFrom) said.classList.add("burn-order");
  if (p.rods || p.launch?.charge) said.classList.add("burn-order", "wide-ports");
  if (p.launch?.charge) said.classList.add("charge-run");
  if (k === BELT) said.classList.add("belt-run");
  // The distance or direction controls keep their place when a turn swaps neighbours.
  const report = route
    ? el(
        "div",
        p.ways ? "ways-line" : "arm-line",
        {},
        el("span", "", {}, ...mentions(route.what, route.mentions)),
        route.next ? el("span", "", {}, ...mentions(route.next, route.mentions)) : null,
        said,
      )
    : said;
  const name = p.joined ? `${nameOf(k)} · ${p.joined.w}×${p.joined.h}` : base.name;
  const named = el("span", "k-thing-name", { text: name });
  if (!p.factory) link(named, machineRef(k, m.grade, m.span));
  // On a short sheet the same price is already on Remove and on the machine's own card.
  const paidBack = !p.visiting && !p.factory && !p.rods && p.refund > 0 && p.refund === m.price;
  const purpose = route ? null : p.purpose;
  const recipe = isMaker(k) && p.frontInputs === null;
  // On a backed-up line the receiver is the next link to follow. Put it
  // before the route back to the supplier, even on a short sheet.
  const heldBelt = k === BELT && p.cause !== null;
  const ends = k === JOINER || k === TUNNEL || k === STUDY || !!GROW_OF[k];
  const flow = p.flow ? flowNode(art, p.flow) : null;
  // Until the yard counts feeders, a Mill's two slots fit beside its state.
  const together = k === MILL && !p.flow?.parts.some((part) => part.perMinute !== null);
  const state =
    (recipe || ends) && purpose
      ? el(
          "div",
          ends ? "line-ends" : "recipe-run",
          {},
          el(
            "div",
            "k-col k-tight",
            {},
            purpose.next ? el("span", "", {}, ...mentions(purpose.next, purpose.mentions)) : null,
            said,
          ),
          together ? flow : null,
        )
      : p.loadSources
        ? unpacking(said, p.loadSources, p.state === "idle")
        : said;
  // Shutting an input changes the route as well as the state. Keep room for both.
  const measured = k === TUNNEL ? state : report;
  measured.classList.add(STATUS);
  const room = hands.statusRoom(x, y);
  if (room > 0) measured.style.minHeight = `${room}px`;
  return {
    ...base,
    name,
    named,
    ...(isFactory(k) && p.mill
      ? {
          aside: el(
            "span",
            "k-row",
            { "aria-label": "Power draw " + powerText(p.mill.rates.draw) },
            yardIcon("bolt"),
            powerText(p.mill.rates.draw),
          ),
        }
      : paidBack && base.aside
        ? { aside: el("span", "paid-back", {}, base.aside) }
        : {}),
    stats: [...ownPace(ownPower(base.stats, p), p.flow, paceNow(own, p)), ...(own?.stats?.(p, hands) ?? [])],
    ...(purpose
      ? {
          ...(recipe || ends || heldBelt || !purpose.next
            ? { glance: purpose.what }
            : { tag: purpose.what, glance: purpose.next }),
          mentions: purpose.mentions,
        }
      : { tag: report }),
    // What a kind says is wrong with it comes first, straight under the status; the numbers and rows are under it.
    trouble: [
      ...(purpose
        ? [
            {
              body: state,
              together:
                ends || p.size || p.pylon || p.rods || p.launch?.charge || p.connection !== undefined
                  ? ("from-top" as const)
                  : recipe || !!p.cause,
            },
          ]
        : []),
      ...(heldBelt && purpose?.next ? [{ body: purpose.next }] : []),
      ...(own?.trouble?.(p, hands) ?? []),
    ],
    blocks: [
      ...spareBlocks(m),
      ...inputs(p),
      ...(own?.blocks?.(p, hands, art) ?? []),
      ...(flow && !together ? [{ body: flow }] : []),
      ...lines(p.numbers),
      ...wayBlocks(art, m.grade, p, hands),
    ],
    ...(own?.sections ? { sections: [...(base.sections ?? []), ...own.sections(p)] } : {}),
    rows,
    ...(!p.visiting && own?.setting ? { setting: own.setting(art, p, hands) } : {}),
    actions: p.visiting ? [] : actions,
  };
}

/** A goal's picture: that of the thing that stands for it, or a note for a goal with nothing to show. */
function goalPic(p: Pick<NodePrint, "goal" | "gives">): Node {
  const ref = pictureRef(p.goal, p.gives);
  return (ref === null ? null : faceOf(ref)?.icon) ?? yardIcon("orders");
}

/**
 * A lesson, a project, a commission or a piece of research: who asks and what they say, what it
 * wants and has been given, what it needs first, what it unlocks and leaves, and what may be done
 * with it now: a node taken in hand, research put in the line or taken out.
 */
function nodeCard(p: NodePrint, hands: Hands): Description | null {
  const g = p.goal;
  const info = GOALS[g];
  if (!info) return null;
  const node = isNode(g) ? NODES[g] : undefined;
  const actions: Action[] = [];
  if (p.may) actions.push({ label: "Take it in hand", look: "sm wide", on: () => hands.take(g) });
  if (p.study) {
    const into = p.study === "in";
    actions.push({
      label: into ? "Study" : "Take out",
      toggle: `study-${g}`,
      look: into ? "sm" : "wood sm",
      on: () => hands.study(g, into),
    });
  }
  if (!node && p.research)
    actions.push({ label: "Show in tree", look: "wood sm", on: (b) => hands.panel("research", g, b) });
  // A node says what whoever asked says; research, what it is, in the sentence of the one thing it
  // unlocks. Of several, each is a row below with its own card: run together, the sentences would not
  // say whose each is.
  const [only, more] = p.gives;
  const says = node ? node.say : only && !more ? only.says : "";
  const ask = commissionPurpose(g, p.inHand);
  const status: Block[] = [];
  if (p.done) status.push({ body: node ? "Done." : "Known." });
  else if (p.inHand)
    status.push({ body: ask ? `In hand. ${ask.next}` : "In hand: what reaches the depot goes to it first." });
  else {
    if (p.lock !== null) status.push({ body: lockChip(p.lock) });
    if (ask) status.push({ body: ask.next });
  }
  return {
    name: info.title,
    icon: goalPic(p),
    tag:
      ask?.from ??
      el("span", "", {}, node ? `${nodeKind(g)}, from ${node.from} ` : "Research ", thing(tierRef(info.tier))),
    ...(ask ? { glance: ask.what, mentions: ask.mentions } : {}),
    brief: p.gives.length ? `Unlocks ${p.gives.map((u) => u.name).join(", ")}.` : says,
    ...(info.pay > 0 ? { aside: amount("coin", info.pay) } : {}),
    blocks: [
      ...offerRows(p.buyer, hands.buyer).map((body) => ({ body })),
      ...(ask || !says ? [] : [{ body: says }]),
      ...status,
      ...listBlocks(
        wantsGiven(p.wants, p.lock !== null),
        needs(p.needs, { given: () => p.studied }),
        unlocks(g, p.gives, { tierShown: !!ask }),
        leaves(g),
      ),
      ...(ask && says ? [{ body: says }] : []),
    ],
    actions: p.visiting ? [] : actions,
  };
}

const orderCard = (p: OrderPrint): Description => ({
  name: p.title,
  icon: yardIcon("orders"),
  tag: `From ${p.from}`,
  aside: amount("coin", p.pay),
  blocks: [
    { body: p.line },
    ...(p.full ? [{ body: "Filled, and waiting to be handed over." }] : []),
    ...listBlocks(wantsGiven(p.wants)),
  ],
});

/** A tool a goal unlocks, with its picture from the dock. */
const toolCard = (p: ToolPrint): Description => ({
  name: TOOL_INFO[p.tool].name,
  icon: yardIcon(TOOL_ICON[p.tool]),
  tag: TOOL_INFO[p.tool].says,
});

/** A tier: by its number and its name once it is open, by its number alone before. */
const tierCard = (p: TierPrint): Description => ({
  name: p.open ? tierName(p.tier) : `Tier ${p.tier}`,
  icon: yardIcon("projects"),
  tag: p.open ? "Open." : "Not open yet.",
});

/** What a finished goal leaves in the town. */
function giftCard(p: GiftPrint): Description | null {
  const gift = NODES[p.goal]?.gift;
  if (!gift) return null;
  const ask = commissionPurpose(p.goal, false);
  return {
    name: "In town",
    icon: yardIcon("town"),
    tag: gift.line,
    ...(ask ? { mentions: ask.mentions } : {}),
  };
}

/** A clock's own card: the Clock section, under whose it is. Nothing, where the page has no section for it. */
function clockCard(art: Art, p: ClockPrint, hands: Hands): Description | null {
  const clock = hands.clock(p.ref);
  if (!clock) return null;
  const face =
    typeof p.of === "number"
      ? { icon: yardIcon(TOOL_ICON.select), tag: `${p.of} piece${p.of === 1 ? "" : "s"}` }
      : { icon: machinePic(art, p.of.kind, p.of.grade, p.of.facing ?? undefined), tag: gradedName(p.of) };
  return { name: "Clock", ...face, blocks: [{ body: clock }] };
}

/** A splitter's shares' own card: the Shares section, under whose they are. Nothing, where the page has no section for it. */
function sharesCard(art: Art, p: SharesPrint, hands: Hands): Description | null {
  const shares = hands.shares(p.ref);
  if (!shares) return null;
  return {
    name: "Shares",
    icon: machinePic(art, p.of.kind, p.of.grade),
    tag: gradedName(p.of),
    blocks: [{ body: shares }],
  };
}

/**
 * What a row shows of a thing, from its print: its name and picture without the rest of its card,
 * for an item, a kind of piece or a goal. The card's own for anything else.
 */
export function rowFace(
  art: Art,
  p:
    | Print
    | Pick<ItemPrint, "card" | "item">
    | Pick<NodePrint, "card" | "goal" | "gives">
    | Pick<PlotPrint, "card" | "name">,
  hands: Hands,
): Face | null {
  if (p.card === "item" || p.card === "recipe") return itemFace(art, p.item);
  if (p.card === "machine") return machineFace(art, p);
  if (p.card === "plot") return { name: p.name, icon: yardIcon("plot") };
  if (p.card !== "node") return cardOf(art, p, hands);
  const info = GOALS[p.goal];
  return info ? { name: info.title, icon: goalPic(p) } : null;
}

/** A card, drawn from its print alone. */
export function cardOf(art: Art, p: Print, hands: Hands, links: readonly Row[] = []): Description | null {
  const entry = describePrint(art, p, hands, links);
  if (!entry || !links.length || p.card === "item") return entry;
  const brief = entry.brief ?? (typeof entry.tag === "string" ? entry.tag : undefined);
  const rows = [...(entry.rows ?? [])];
  for (const row of links) rows.push({ ...row, look: "lines" });
  return { ...entry, ...(brief ? { brief } : {}), rows };
}

function describePrint(art: Art, p: Print, hands: Hands, links: readonly Row[]): Description | null {
  switch (p.card) {
    case "item":
      return itemCard(art, p, links, hands);
    case "step":
      return stepCard(p.step, p.tier);
    case "recipe":
      return recipeCard(art, p);
    case "machine":
      return machineCard(art, p, links.length > 0, hands);
    case "standing":
      return standingCard(art, p, hands);
    case "ground":
      return groundCard(p, hands);
    case "plot":
      return plotCard(p, hands);
    case "node":
      return nodeCard(p, hands);
    case "order":
      return orderCard(p);
    case "tool":
      return toolCard(p);
    case "perk":
      return perkCard(art, p.unlock);
    case "tier":
      return tierCard(p);
    case "gift":
      return giftCard(p);
    case "clock":
      return clockCard(art, p, hands);
    case "shares":
      return sharesCard(art, p, hands);
    case "signs":
      return signCard(p, hands.sign);
    case "designs":
      return designsCard(p, { ...hands.design, refuse: (why) => hands.refuse(why) });
  }
}
