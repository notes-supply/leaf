import {
  catalogOf,
  type ComponentId,
  type FigureId,
  isComponentId,
  isToolId,
  type Piece,
  pieceAt,
  pieces,
  type RackItem,
  type RunView,
  type Spot,
  spotOf,
  toolRefusal,
} from "@sequoia-leaf/raid";

import { handing, reachOf, reachOfOffer } from "./logic.ts";
import { type Aim, pairsOf, wanters } from "./making.ts";
import { zoneSeats } from "./zone.ts";

export type Held =
  { what: "pawn"; id: number } | { what: "offer"; at: number; kind: FigureId } | { what: "item"; item: RackItem };

export type Gesture =
  | { at: "idle" }
  | { at: "picked"; held: Held }
  | {
      at: "dragging";
      pointer: number;
      held: Held;
      x: number;
      y: number;
      over: Spot | null;
      aim: Aim | null;
      shop: boolean;
    };

export const IDLE: Gesture = { at: "idle" };

export type HandEvent =
  | { e: "pick"; held: Held }
  | { e: "carry"; pointer: number; held: Held; x: number; y: number }
  | { e: "move"; pointer: number; x: number; y: number; over: Spot | null; aim: Aim | null; shop: boolean }
  | { e: "lift"; pointer: number | null }
  | { e: "clear" };

export function handStep(g: Gesture, ev: HandEvent): Gesture {
  switch (ev.e) {
    case "pick":
      return { at: "picked", held: ev.held };
    case "carry":
      return g.at === "dragging"
        ? g
        : { at: "dragging", pointer: ev.pointer, held: ev.held, x: ev.x, y: ev.y, over: null, aim: null, shop: false };
    case "move":
      return g.at === "dragging" && g.pointer === ev.pointer
        ? { ...g, x: ev.x, y: ev.y, over: ev.over, aim: ev.aim, shop: ev.shop }
        : g;
    case "lift":
      return g.at === "dragging" && (ev.pointer === null || ev.pointer === g.pointer) ? IDLE : g;
    case "clear":
      return IDLE;
  }
}

export function tapOf(g: Gesture, pairs: readonly RackItem[], on: Aim): "down" | "aim" | "pick" {
  const item = g.at === "picked" && g.held.what === "item" ? g.held : null;
  if (!item) return "pick";
  if ("piece" in on) return "aim";
  if (pairs.includes(on.rack)) return "aim";
  return on.rack === item.item ? "down" : "pick";
}

export interface Marks {
  seats: number[];
  swaps: number[];
  slots: number[];
  zone: number[];
  target: Spot | null;
  picked: number;
  held: number;
  item: RackItem | null;
  takers: number[];
  taker: number;
  pairs: RackItem[];
  pair: RackItem | null;
  wanters: number[];
  at: { x: number; y: number };
  ghost: { kind: FigureId } | { item: RackItem } | null;
  forging: ComponentId | null;
}

export interface Seen {
  aim: Aim | null;
  item: RackItem | null;
}
const UNSEEN: Seen = { aim: null, item: null };

const EMPTY: Marks = {
  seats: [],
  swaps: [],
  slots: [],
  zone: [],
  target: null,
  picked: -1,
  held: -1,
  item: null,
  takers: [],
  taker: -1,
  pairs: [],
  pair: null,
  wanters: [],
  at: { x: 0, y: 0 },
  ghost: null,
  forging: null,
};

const itemMarks = (held: Extract<Held, { what: "item" }>): Marks => ({
  ...EMPTY,
  item: held.item,
  forging: isComponentId(held.item) ? held.item : null,
});

function heldMarks(g: Gesture): Marks {
  if (g.at === "idle") return EMPTY;
  const held = g.held;
  if (g.at === "picked")
    return held.what === "item" ? itemMarks(held) : held.what === "pawn" ? { ...EMPTY, picked: held.id } : EMPTY;
  const at = { x: g.x, y: g.y };
  if (held.what === "pawn") return { ...EMPTY, at, held: held.id, target: g.over };
  if (held.what === "offer") return { ...EMPTY, at, ghost: { kind: held.kind }, target: g.over };
  return { ...itemMarks(held), at, ghost: { item: held.item } };
}

function aimMarks(g: Gesture, seen: Seen): Pick<Marks, "taker" | "pair"> | null {
  const aim = g.at === "dragging" ? g.aim : g.at === "picked" ? seen.aim : null;
  if (g.at === "idle" || g.held.what !== "item" || !aim) return null;
  return "piece" in aim ? { taker: aim.piece, pair: null } : { taker: -1, pair: aim.rack };
}

function reachMarks(held: Held, run: RunView): Partial<Marks> {
  if (held.what === "pawn") {
    const from = spotOf(run, held.id);
    const piece = from ? pieceAt(run, from) : null;
    if (!from || !piece) return {};
    const reach = reachOf(run, from);
    return {
      seats: reach.seats,
      swaps: reach.swaps,
      slots: [...reach.slots, ...reach.slotSwaps],
      zone: zoneSeats(run, piece.kind),
    };
  }
  if (held.what === "offer") {
    const reach = reachOfOffer(run, held.at);
    return { seats: reach.seats, slots: reach.slots, zone: zoneSeats(run, held.kind) };
  }
  const item = held.item;
  if (isToolId(item)) {
    const takes = (p: Piece): boolean => {
      const to = spotOf(run, p.id);
      return to !== null && toolRefusal(run, item, to) === null;
    };
    return { takers: pieces(run).flatMap((p) => (takes(p) ? [p.id] : [])), pairs: [] };
  }
  return {
    takers: pieces(run).flatMap((p) => (handing(catalogOf(run), p, item).can ? [p.id] : [])),
    pairs: pairsOf(run, item),
  };
}

export function marksOf(g: Gesture, run: RunView | null, seen: Seen = UNSEEN): Marks {
  const held = g.at === "idle" ? null : g.held;
  const wanted = held === null ? seen.item : held.what === "item" ? held.item : null;
  return {
    ...heldMarks(g),
    ...aimMarks(g, seen),
    ...(run && wanted ? { wanters: wanters(run, wanted).map((p) => p.id) } : {}),
    ...(run && held ? reachMarks(held, run) : {}),
  };
}
