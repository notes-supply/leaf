/**
 * What the screen keeps in mind: the yard itself, where the member is looking, what they have in
 * hand, and what is being shown about it. Everything the screen's parts share lives here.
 */

import {
  ALL_KINDS,
  type ArmDistance,
  type Clock,
  type Dir,
  emptyYard,
  type FactoryPlan,
  FIXED,
  type Goal,
  highest,
  type Hop,
  hopPickup,
  type HopReach,
  hopReach,
  type Kind,
  KIND_COUNT,
  LAND,
  LEAPFROG,
  type Leg,
  openOf,
  type Piece,
  type Plot,
  unlockedBy,
  type Yard,
  yardAt,
} from "@sequoia-leaf/factory";
import { shown } from "@sequoia-leaf/kit/card.ts";
import type { Spend } from "@sequoia-leaf/kit/dom.ts";
import { type Scope, scope } from "@sequoia-leaf/kit/scope.ts";
import type { Pt } from "@sequoia-leaf/kit/util.ts";

import { TILE } from "./art/belts.ts";
import { aimOf, groupOf, type Hand, type HandEvent, IDLE, markOf, runOf, step, type Tile, toolOf } from "./hand.ts";
import { pageOf } from "./kinds/index.ts";
import { activeYard } from "./outposts/active.ts";
import { resolution } from "./resolution.ts";
import type { Nudge } from "./teach.ts";

/**
 * The kinds of piece this page draws and builds: those whose page module gives them a place in the
 * dock (`KindPage.dock`), in that order. The dock puts them in the order a yard unlocked them
 * (`dockOrder`); the pick and the drawing read this list; a test holds it to every kind in the tables
 * but the depot, which is never built.
 */
export const DRAWN: readonly Kind[] = ALL_KINDS.filter((k) => pageOf(k)?.dock !== undefined).toSorted(
  (a, b) => (pageOf(a)?.dock ?? 0) - (pageOf(b)?.dock ?? 0),
);
const drawn = new Uint8Array(KIND_COUNT);
for (const k of DRAWN) drawn[k] = 1;
// The depot is drawn, and has its card, though nobody builds one: it is not in the dock.
for (const k of ALL_KINDS) if (FIXED[k] === 1) drawn[k] = 1;
/** Whether this page draws a kind of piece: those it builds (`DRAWN`), and the depot. */
export const draws = (k: number): boolean => drawn[k] === 1;

/** What a line of belt is built with, and used most: the first four slots, once each is unlocked (`KindPage.line`). */
const LINE: readonly Kind[] = ALL_KINDS.filter((k) => pageOf(k)?.line !== undefined).toSorted(
  (a, b) => (pageOf(a)?.line ?? 0) - (pageOf(b)?.line ?? 0),
);

/** The kinds a new yard may build, as `DRAWN` has them. */
const NEW_YARD = DRAWN.filter((k) => (openOf([]).kinds[k] ?? 0) > 0);

/**
 * Every tool in the order it sits in the dock, which is also the order of the keys (`tool` in
 * `keymap.ts`), for a yard that has done these goals in this order: the four a line is built with,
 * then the rest in the order the yard unlocked them (what a new yard has, then what each goal
 * unlocked), so that a tool unlocked later goes after the others and moves none; then any left, as
 * `DRAWN` has them.
 */
export function dockOrder(done: readonly Goal[]): Kind[] {
  // Kinds alone are read, which no land changes.
  const later = done.flatMap((g) => unlockedBy(g, LAND).flatMap((u) => (u.is === "kind" ? [u.kind] : [])));
  return [...new Set([...LINE, ...NEW_YARD, ...later, ...DRAWN])];
}

/**
 * What is in the member's hand: a kind of piece to build (by its number), the spade that takes
 * things away, Select for many pieces at once, the brush that colours lines, or nothing.
 */
export type Tool = Kind | "remove" | "select" | "paint" | null;
/** Whether a tool is something to build. */
export const builds = (tool: Tool): tool is Kind => typeof tool === "number";

/**
 * What an aim or a run was worked out from, beside its tile, the tool and what is in hand: the yard
 * and the rules' count of its changes then (`y.rev`), the Coins to hand then, and what it costs. Of
 * the purse it reads only whether the Coins cover the cost, and when they do not, by how much. When
 * the yard has changed, or the Coins to hand have in a way it reads, it is worked out again for the
 * same tile (`keepAim`, in `tools.ts`).
 */
export interface Reckoned {
  yard: Yard;
  rev: number;
  coins: number;
  cost: number;
}

/** A place being pointed at to build on, and what would come of it. */
export interface Aim extends Reckoned {
  x: number;
  y: number;
  /** Why it cannot go there, or nothing if it can. */
  why: string | null;
  /** What it would cost. */
  cost: number;
  /**
   * The grade the piece would stand at: the one in hand, or over a piece of its kind of a higher
   * grade, that piece's, which is only turned. Not said for a tool that builds nothing.
   */
  grade?: number;
  /** Over a piece of its kind of a lower grade: the grade that piece has, which this would raise. */
  raises?: number;
  /** For a tunnel, the tile its far mouth would come up on: worked out once for the aim, not each frame. */
  far?: number;
  /** For a matching whole-yard plan, the tick and whether any carrier held an item when last checked. */
  tick?: number;
  carrying?: boolean;
  /** For a tunnel, the tiles the one it is priced as passes under, which its price at each grade goes by. */
  span?: number;
}

/** A run of belt shown before it is laid. */
export interface Run extends Reckoned {
  legs: Leg[];
  /** Belts already standing that the run would turn, as tile and way. */
  turns: { x: number; y: number; dir: Dir }[];
  cost: number;
  why: string | null;
}

/** An area marked with Select: its corners, the tiles of the pieces in it, the pieces, and what they cost. */
export interface Mark {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  tiles: number[];
  pieces: Piece[];
  cost: number;
}

/** A set of pieces in hand, to be set down as one. */
export interface Group {
  /** The marked pieces being moved, a copy of them, or the blueprint in a place (by its number). */
  as: "move" | "copy" | number;
  /** For a move or a copy, the tiles of the pieces taken up: what stands there is what is set down, as the rules do it. */
  tiles: readonly number[];
  /** Quarter turns to the right it has been given. */
  turns: Dir;
  /** Where it is aimed (`S.aim`): the pieces as they would stand, and why each cannot. */
  at: Piece[];
  why: (string | null)[];
}

/** What is held, as a press waiting to be pressed again is for it: the tool, Select's stage, and the pieces or blueprint held. */
const heldOf = (h: Hand): string =>
  `${String(toolOf(h))}:${h.is === "select" ? `${h.stage.is}:${String(groupOf(h)?.as ?? "")}` : ""}`;

/** What lasts while the same thing is held (`heldOf`), such as a press waiting for its second. */
const sessions = scope().turns();

/**
 * What is held now holds this: a press waiting to be pressed again on it (`pressedTwice`: Upgrade,
 * Save over a kept place, the bin, Place). It closes as what is held changes (another tool, stage
 * or blueprint, or none), so that no second press confirms what the first was not for.
 */
export const handSession = (): Scope => sessions(heldOf(S.hand));

/** Moves what is in hand (`hand.ts`): the one way anything changes it, which ends what it held if that changed. */
export function moveHand(e: HandEvent): void {
  S.hand = step(S.hand, e);
  handSession();
}

/**
 * What a press that waits for a second (`pressedTwice`) spends on: exactly what it confirms, and
 * the yard's count of changes (`rev`), so that any change to the yard lets it go and no second press
 * confirms what the first was not shown; and its price (0 where nothing is paid). A yard taken from
 * Leaf in place of the copy lets it go too (`yard.ts`).
 */
export const pressKey = (target: string, price = 0): Spend => ({ on: `${target}@${S.world.rev}`, price });

/** Called whenever the tool in hand, or what it is aimed at, changes, and to say something: the interface listens (`dock.ts`). */
export const toolHooks: { changed: () => void; said: (text: string, bad?: boolean) => void; designs: () => void } = {
  changed: () => {},
  said: () => {},
  designs: () => {},
};

/** The tile whose card is pinned open, as the kit's cards have it: the one source of what the yard marks. -1 for none. */
function pinnedTile(): number {
  const card = shown();
  // A piece's clock, pressed for from its card, is still about its tile.
  if (!card?.pinned) return -1;
  const id = /^(?:tile|clock):(\d+)$/.exec(card.ref)?.[1];
  return id === undefined ? -1 : Number(id);
}

// Values with tile, plot or piece coordinates belong to this visit to a yard.
// Settings such as grades, borders and the last tool direction follow the member.
const yardFields = () => ({
  cam: { x: 0, y: 0 },
  view: { w: 320, h: 200, z: 4, dpr: 1 },
  hand: IDLE,
  clock: null,
  hop: null,
  design: null,
  factoryPlan: null,
  trace: null,
  hover: null,
  cartOrder: null,
  dockQueueReceipt: null,
  brought: null,
  clearing: new Map<Plot, { at: number; x: number; y: number; reach: number }>(),
  felling: new Map<number, number>(),
  nudge: null,
  benchHint: null,
  pointed: null,
});

export const S: {
  /**
   * The page's copy of Leaf's yard (`yard.ts`), as the rules hold it: the home, and in it the outposts
   * (`Yard.outposts`). This is what runs, what a command is done to and sent
   * for, and what is held to Leaf's check.
   */
  home: Yard;
  /** The site of the outpost of yours you stand in (`yours.ts`), or null for the home: the yard you build in. */
  readonly site: number | null;
  /**
   * The yard you build in: the home, or the outpost of yours you stand in (`site`). Everything on the
   * screen that is a yard's (what stands, its power, plots and land, the dock, the tools and
   * the cards) is this one's; what is the player's (Coins, goals, research, the board, Undo) an
   * outpost reads from its home (the rules' `outposts.ts`), so it reads the same in any of them. Set,
   * it is a yard put in place of the page's: the home, stood in.
   */
  world: Yard;
  /**
   * Whose yard it is when it is not the member's own: a visit, where they look about and change
   * nothing. Each part of the screen that acts on the yard asks this.
   */
  visiting: { readonly id: string; name: string } | null;
  /**
   * The yard was handed to the page by a review page of its own (`review/bench.ts`), not opened from
   * Leaf: nothing is opened, sent or kept, and the yard is not run on but by `works.bench`.
   */
  alone: boolean;
  /** Seconds the screen has been running, and whether its clock is being stepped by hand from outside. */
  t: number;
  held: boolean;
  /** An interior covers the yard. Only its picture is suspended. */
  inInterior: boolean;
  /** The top-left corner of what is on screen, in the yard's pixels. */
  cam: Pt;
  /**
   * The view's size in the yard's pixels, how many screen pixels to each, and the screen's own
   * ratio. `z` is a whole number, but for a step of the plan (`zoom.ts`), where it is under 1: a
   * half or a quarter.
   */
  view: { w: number; h: number; z: number; dpr: number };
  /** What is in hand (`hand.ts`): the one value the tool, its aim, a run, a mark and the pieces held are read from. */
  hand: Hand;
  readonly tool: Tool;
  readonly aim: Aim | null;
  readonly run: Run | null;
  /** Where a finger's run starts, or the tunnel in hand goes in: the tile a first tap or click set. */
  readonly from: Tile | null;
  /** With Select in hand: the area marked, the first corner of one being marked, the pieces held, and whether Save (or Save yard) is asking where. */
  readonly mark: Mark | null;
  readonly corner: Tile | null;
  readonly group: Group | null;
  readonly saving: boolean;
  /** The way a piece in hand faces, and for a sorter, whether it sends the thing it is set to to its right. */
  dir: Dir;
  right: boolean;
  /** The clock of the piece the kind in hand was picked from (Another): what the next ones are stood at; null for 100%, or a kind picked from the dock. */
  clock: Clock | null;
  /** Another copies both distances and the filter. A fresh tool changes only what is chosen. */
  hop: Hop | null;
  /** The design the Factory in hand does (the rules' box), by its number: null with none chosen. */
  design: number | null;
  factoryPlan: FactoryPlan | null;
  trace: { x: number; y: number; until: number } | null;
  /** The grade each kind of piece is built at when it is in hand, by kind: 0 for one never chosen, which is the first (`gradeInHand`). */
  grades: Uint8Array;
  /** The colour on the brush, 1 to 6, or 0 to take colour off: kept while the page is open. */
  tint: number;
  /** The tile the mouse is over, if it is over the yard. */
  hover: { x: number; y: number } | null;
  /** The last touch was a finger, so building is aimed first and built on a second tap. */
  finger: boolean;
  /** The tile whose card is pinned open (the kit's pinned card is the one source of it), or -1. */
  readonly picked: number;
  /** The order or receipt on this dock's card, good only for that route and fleet. */
  cartOrder: { route: number; carts: number; count: number; bought?: number } | null;
  /** Keep the button in place until the member leaves the dock they just changed. */
  dockQueueReceipt: number | null;
  /**
   * The tile the view was last brought to (a walk of the Trouble list, a tap on the map), when, in
   * screen seconds, and whether its card was opened: on a phone it is not, and the piece is marked
   * with no card (`markedTiles`) until the walk ends or a tap asks about the yard. The mark on it
   * closes in for a moment (`pinPulse`).
   */
  brought: { readonly tile: number; readonly at: number; readonly card: boolean } | null;
  /** Plots being cleared before the member's eyes: when each began, in screen seconds, where from, and how far it goes (`CLEARS`, `floor.ts`). */
  clearing: Map<Plot, { at: number; x: number; y: number; reach: number }>;
  /** Redwoods being felled before the member's eyes, by their place in the land's `trees`: when each began, in screen seconds. */
  felling: Map<number, number>;
  /** Which panel is open. */
  panel: string | null;
  /** The nudge being said (`teach.ts`): over its tile, or beside the part of the interface it is about. */
  nudge: Nudge | null;
  /** A place the member asked to see for the guild order. */
  benchHint: Nudge | null;
  /** A refusal said over the tile it is about (a save as a design the rules refuse for one piece), until `until` on the screen's clock. */
  pointed: { readonly text: string; readonly x: number; readonly y: number; readonly until: number } | null;
  /** The place of the blueprint in hand whose code was just copied, for a moment while it is held (`ui/code.ts`), or -1. */
  copied: number;
  /** Whether owned plot borders and per-plot plates are shown over the yard (`borders.ts`). */
  borders: boolean;
} = {
  home: emptyYard(LAND),
  get site() {
    return activeYard.site;
  },
  get world() {
    return (S.site === null ? null : yardAt(S.home, S.site)) ?? S.home;
  },
  set world(y: Yard) {
    S.home = y;
    activeYard.enter(null);
  },
  visiting: null,
  alone: false,
  t: 0,
  held: false,
  inInterior: false,
  ...yardFields(),
  get tool() {
    return toolOf(S.hand);
  },
  get aim() {
    return aimOf(S.hand);
  },
  get run() {
    return runOf(S.hand);
  },
  get from() {
    const h = S.hand;
    return h.is === "beltTaps" || h.is === "tunnel" ? h.from : null;
  },
  get mark() {
    return markOf(S.hand);
  },
  get corner() {
    return S.hand.is === "select" && S.hand.stage.is === "marking" ? S.hand.stage.corner : null;
  },
  get group() {
    return groupOf(S.hand);
  },
  get saving() {
    return S.hand.is === "select" && (S.hand.stage.is === "saving" || S.hand.stage.is === "savingYard");
  },
  dir: 0,
  right: false,
  grades: new Uint8Array(KIND_COUNT),
  tint: 1,
  finger: false,
  get picked() {
    return pinnedTile();
  },
  panel: null,
  copied: -1,
  borders: false,
};

activeYard.use((life) => {
  life.hold(() => {
    Object.assign(S, yardFields());
    sessions(null);
  });
});

/** Building over an Arm keeps each end unless it was set in hand. */
function armUnderHand(): number {
  const a = S.aim;
  if (!a) return -1;
  const i = a.y * S.world.land.w + a.x;
  return S.world.kind[i] === LEAPFROG ? i : -1;
}

export const reachInHand = (): HopReach => S.hop?.reach ?? hopReach(S.world, armUnderHand());
export const pickupInHand = (): ArmDistance => S.hop?.pickup ?? hopPickup(S.world, armUnderHand());

/** Where the piece in hand stands, aimed at a tile: there, but for a tunnel whose way in is set, which stands where it goes in. */
export const standsOn = (aim: Tile): Tile => (S.hand.is === "tunnel" ? S.hand.from : aim);

/** The nudge being said over a tile of the yard, if the one being said is. */
export const tileNudge = (): Nudge | null => (S.nudge?.part === undefined ? S.nudge : null);

/**
 * Words pointing at a thing of the page, in its pixels: in a bubble over it, its tail on `x` at `y`; where
 * there is no room over it, under it, from `under`. A lesson's over its tile, and the square's signpost's
 * for a member with no home (`square-press.ts`).
 */
export interface Tip {
  readonly text: string;
  readonly x: number;
  readonly y: number;
  readonly under: number;
}

/** The tile a refusal is being said over, while it is. */
export const tilePointed = (): NonNullable<typeof S.pointed> | null =>
  S.pointed !== null && S.t < S.pointed.until ? S.pointed : null;

/** Keep a lesson behind a pinned card for when it closes. Refusals still speak at once. */
export function tileTip(): Tip | null {
  const n = tilePointed() ?? (shown()?.pinned ? null : tileNudge());
  return n === null ? null : { text: n.text, x: n.x * TILE + 8, y: n.y * TILE - 6, under: n.y * TILE + 28 };
}

/**
 * The grade a kind of piece is built at when it is in hand: the one chosen for it, no higher than
 * the yard may build; the first for a kind never chosen, and 1 too for a kind with no grade.
 */
export function gradeInHand(k: Kind): number {
  return Math.max(1, Math.min(S.grades[k] ?? 1, highest(S.world.open, k)));
}
/** The grade the tool in hand builds at: 1 for a tool that builds nothing. */
export const handGrade = (): number => (builds(S.tool) ? gradeInHand(S.tool) : 1);
/** World coordinates on the physical display's pixel grid, shared by the camera, pointer and overlays. */
export function seenFrom(v: number): number {
  const s = resolution.grid(S.view.z);
  return Math.round(v * s) / s;
}

/** Carry the old screen origin when changing the grid, including when waking onto a finer one. */
export const eyeX = (): number => resolution.origin.x + seenFrom(S.cam.x - resolution.from.x);
export const eyeY = (): number => resolution.origin.y + seenFrom(S.cam.y - resolution.from.y);

/** A point on the page as a point in the yard, in the yard's pixels. */
export function toYard(pageX: number, pageY: number): Pt {
  const k = S.view.dpr / S.view.z;
  return { x: pageX * k + eyeX(), y: pageY * k + eyeY() };
}

/** A point in the yard as a point on the page. */
export function toPage(x: number, y: number): Pt {
  const k = S.view.z / S.view.dpr;
  return { x: (x - eyeX()) * k, y: (y - eyeY()) * k };
}

/** The tile a point on the page is over. */
export function tileAt(pageX: number, pageY: number): { x: number; y: number } {
  const p = toYard(pageX, pageY);
  return { x: Math.floor(p.x / TILE), y: Math.floor(p.y / TILE) };
}

/** The middle of a tile, in the yard's pixels. */
export const mid = (x: number, y: number): Pt => ({ x: x * TILE + TILE / 2, y: y * TILE + TILE / 2 });
