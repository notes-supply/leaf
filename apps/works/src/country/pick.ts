/**
 * Where a loading dock sends, picked on the map (`sends/offering.ts` opens it from the dock's card). The view is taken
 * out until your home and every town a cart of yours can reach are in sight, and each of those towns is marked with
 * its name, a cart's time there and back and the goods its order wants (`art/town-mark.ts`); other towns are as on the
 * plain map. Pointing at a town, tapping it or giving it the keys' focus shows its way, the road from your gate to its
 * square along the world's roads in your home's gold, and its card in the map's own dock (`country.ts`): the road, the
 * time, what it wants in words, and Send here. A press picks a town and keeps its card up; it never sends, as a send
 * has no Undo (the only way back is taking the dock up, which loses the route and its carts). Enter on a town sends.
 * Back, Escape or a send puts the view back exactly where it was, its zoom kept as the yard's never the picker's
 * (`keepView`). Shut, nothing here runs: no frame pays for it.
 */
import { CART_HOLDS, CARTS_FIRST, type Item, ITEM_INFO, itemNamed, roundTrip } from "@sequoia-leaf/factory";
import { layer } from "@sequoia-leaf/kit/dialog.ts";
import { el, unit } from "@sequoia-leaf/kit/dom.ts";
import type { Painter } from "@sequoia-leaf/kit/painter.ts";
import { INK } from "@sequoia-leaf/kit/palette.ts";
import { tilesText, timeText, whole } from "@sequoia-leaf/kit/say.ts";
import type { Pt } from "@sequoia-leaf/kit/util.ts";
import { along, edgeLength, route, type Site, type World } from "@sequoia-leaf/world";

import { TILE } from "../art/belts.ts";
import { townMark } from "../art/town-mark.ts";
import { furthestStep, inset, inView, keepView, restAt, takeTo } from "../camera.ts";
import { named } from "../country-behind.ts";
import { WORKS_KEYS } from "../keymap.ts";
import { framing, place } from "../view/camera.ts";
import { lookAt, worldAt, worldCamera } from "../world-camera.ts";
import { type Card, type Label, townLabel } from "./card.ts";

/**
 * A town a loading dock can send to: its place among the world's towns, name, road in tiles, its order's goods (none
 * with no order) and those as words, and what it builds with as words (none where Leaf told none).
 */
export interface PickTown {
  readonly town: number;
  readonly name: string;
  readonly length: number;
  readonly wants: readonly Item[];
  readonly words: string | null;
  readonly builds: string | null;
}

/** How many of each good a town's building has been sold, by name, by all members and by you (`GET /v1/game/world/towns`). */
export interface Built {
  readonly all: Readonly<Record<string, number>>;
  readonly yours: Readonly<Record<string, number>>;
}

/** What the picker is opened with: the towns, nearest first, and the send, which says why not or null once done. */
export interface PickAsk {
  readonly towns: readonly PickTown[];
  send(t: PickTown): string | null;
}

/** What the map's interface (`country.ts`) shows while a town is picked: the card of the town shown, and Back. */
export interface PickShown {
  readonly card: Card | null;
}

/** What the picker asks of the map's interface (`wired.ts` sets it once the world is open). */
export const pickHooks: {
  world: () => World | null;
  home: () => Site | undefined;
  root: () => HTMLElement | null;
  redraw: () => void;
  built: (town: number) => Built | null;
} = { world: () => null, home: () => undefined, root: () => null, redraw: () => undefined, built: () => null };

/** How long the pointer rests on another town before its card takes the place of the one picked (ms): crossing a town on the way to the card changes nothing. */
const RESTS_MS = 250;
/** The words over the map while picking. */
export const PICK_WORDS = "Pick a town for this dock's carts";

const up: {
  ask: PickAsk | null;
  /** The town under the mouse, by its place in the ask's towns, and since when; the one picked (pressed, tapped, focused). */
  pointed: number | null;
  since: number;
  picked: number | null;
  /** The town whose way and card are shown, as last drawn. */
  shown: number | null;
  said: string | null;
  back: (() => void) | null;
  layered: (() => void) | null;
  list: HTMLElement | null;
  /** Frames until the town picked is brought into view, if the card's sheet covers it: 0 for none. */
  reveal: number;
  /** Whether the town picked was the keys' choice: the mouse points at nothing till it moves, and where it was. */
  keyed: boolean;
  mouse: Pt | null;
  /** Each town's road from your gate, as a point a tile along it, worked out the first time it is shown. */
  ways: Map<number, Float32Array>;
} = {
  ask: null,
  pointed: null,
  since: 0,
  picked: null,
  shown: null,
  said: null,
  back: null,
  layered: null,
  list: null,
  reveal: 0,
  keyed: false,
  mouse: null,
  ways: new Map(),
};

/** Whether a dock is picking a town. */
export const picking = (): boolean => up.ask !== null;

type Fact = readonly [label: string, value: string];
/** What every route is: what a cart carries, its price and the carts it comes with. */
const CART_FACTS: readonly Fact[] = [
  ["A cart carries", whole(CART_HOLDS)],
  ["A route costs", "nothing"],
  ["Carts to start", whole(CARTS_FIRST)],
];
/** Counts by a good's name as words: "1,200 hull sections and 30 steel hulls"; "0" for none. */
function countWords(c: Readonly<Record<string, number>>): string {
  const all = Object.entries(c).flatMap(([name, n]) => {
    const k = itemNamed(name);
    return n > 0 ? [`${whole(n)} ${k === null ? name : (ITEM_INFO[k]?.many ?? name)}`] : [];
  });
  return all.length <= 1 ? (all[0] ?? "0") : `${all.slice(0, -1).join(", ")} and ${all.at(-1) ?? ""}`;
}
/** What a town builds with, what it pays for it, and how many have been sold to its building, by all and by you. */
function buildFacts(t: PickTown): readonly Fact[] {
  if (t.builds === null) return [];
  const built = pickHooks.built(t.town);
  return [
    ["Builds with", t.builds],
    ["Pays for them", "twice the depot's price"],
    ...(built === null
      ? []
      : ([
          ["Built so far", countWords(built.all)],
          ["Yours", countWords(built.yours)],
        ] as const)),
  ];
}
/** A town's route, a row each: the time there and back, the road, what its order wants, what it builds with, and the carts. */
const cardFacts = (t: PickTown): readonly Fact[] => [
  ["There and back", timeText(roundTrip(t.length))],
  ["Road", tilesText(t.length)],
  ...(t.words === null ? [] : [["Wants", t.words] as const]),
  ...buildFacts(t),
  ...CART_FACTS,
];
/** The rows as a screen reader says them. */
const factWords = (facts: readonly Fact[]): string => facts.map(([label, value]) => `${label}: ${value}.`).join(" ");

/** Whether the card is docked beside the map (a wide screen, `country.css`) rather than a sheet along the foot. */
const docked = (): boolean => innerWidth > 760;

/**
 * Opens the picker over the map, taking the view out to frame your home and the towns: false where it cannot (no map
 * on this page, no home, no town to send to), and nothing changes.
 */
export function openPick(ask: PickAsk): boolean {
  const [w, home, root] = [pickHooks.world(), pickHooks.home(), pickHooks.root()];
  if (w === null || home === undefined || root === null || ask.towns.length === 0) return false;
  closePick();
  // Your home may have moved since the ways were worked out.
  const fresh = { pointed: null, picked: null, shown: null, said: null, reveal: 0, keyed: false, mouse: null };
  Object.assign(up, { ask, ...fresh, ways: new Map() });
  up.back = keepView();
  frame(w, home, ask.towns);
  up.list = townList(ask.towns);
  root.prepend(up.list);
  up.layered = layer(() => root, closePick, keys);
  // For a review page: what is pointed at, picked and shown, by the towns' names, and what was said.
  Reflect.set(globalThis, "worksPicking", () => {
    const name = (i: number | null): string | null => (i === null ? null : (ask.towns[i]?.name ?? null));
    return {
      pointed: name(up.pointed),
      picked: name(up.picked),
      shown: name(up.shown),
      said: up.said,
      open: picking(),
    };
  });
  // The keys' first Tab goes to the nearest town.
  root.tabIndex = -1;
  root.focus({ preventScroll: true });
  document.body.classList.add("c-picking");
  pickHooks.redraw();
  return true;
}

/** Puts the picker away (Back, Escape, a send): the view exactly where it was. */
export function closePick(): void {
  if (up.ask === null) return;
  up.ask = null;
  up.list?.remove();
  up.list = null;
  document.body.classList.remove("c-pointing", "c-picking");
  const [back, layered] = [up.back, up.layered];
  [up.back, up.layered] = [null, null];
  back?.();
  layered?.();
  pickHooks.redraw();
}

/** The towns for the keys and screen readers, nearest first: each a button that says what its card says, Enter sending. */
function townList(towns: readonly PickTown[]): HTMLElement {
  return el(
    "div",
    "c-towns",
    { role: "group", "aria-label": PICK_WORDS },
    ...towns.map((t, i) =>
      el("button", "c-town", {
        type: "button",
        "aria-label": `${t.name}. ${factWords(cardFacts(t))} Enter sends here.`,
        onfocus: () => {
          up.keyed = true;
          pick(i);
        },
        onclick: () => send(i),
        text: t.name,
      }),
    ),
  );
}

/** The arrow keys go round the towns; the yard's own keys wait till the picker is put away, but walking, zoom and Escape (Back). */
function keys(e: KeyboardEvent): boolean {
  const list = up.list;
  if (list === null) return false;
  const by =
    e.key === "ArrowDown" || e.key === "ArrowRight" ? 1 : e.key === "ArrowUp" || e.key === "ArrowLeft" ? -1 : 0;
  if (by !== 0) {
    e.preventDefault();
    const all = [...list.children].filter((b): b is HTMLElement => b instanceof HTMLElement);
    const at = all.findIndex((b) => b === document.activeElement);
    all[at < 0 ? (by > 0 ? 0 : all.length - 1) : (at + by + all.length) % all.length]?.focus();
    return true;
  }
  const act = WORKS_KEYS.of(e);
  return act !== undefined && !["up", "down", "left", "right", "zoomIn", "zoomOut", "back"].includes(act.id);
}

/** The town at the place `i` of the ask's picked: its way and card shown, brought into view if the card covers it. */
function pick(i: number | null): void {
  if (up.picked !== i) up.said = null;
  up.picked = i;
  up.reveal = i === null ? 0 : 2;
  redraw();
}

/** A town's carts sent: done, the picker goes; refused, why is said on its card. */
function send(i: number): void {
  const t = up.ask?.towns[i];
  if (up.ask === null || t === undefined) return;
  const why = up.ask.send(t);
  if (why === null) {
    closePick();
    return;
  }
  up.picked = i;
  up.said = why;
  redraw();
}

/** The card's Send here, for the town at its place among the world's. */
export function pickSend(town: number): void {
  const i = up.ask?.towns.findIndex((t) => t.town === town) ?? -1;
  if (i >= 0) send(i);
}

/** The card's close: nothing picked; with nothing picked, the picker put away (Back). */
export const unpick = (): void => (up.picked === null ? closePick() : pick(null));

function redraw(): void {
  up.shown = shownNow();
  pickHooks.redraw();
}

/** The town shown: the one pointed at, once it has rested there while another is picked; else the one picked. */
function shownNow(): number | null {
  const { pointed, picked } = up;
  if (pointed === null || up.keyed) return picked;
  return picked === null || performance.now() - up.since >= RESTS_MS ? pointed : picked;
}

/** A world point as the yard's pixels, for the camera. */
const yardPx = (p: Pt): Pt => ({ x: (p.x - place.x) * TILE, y: (p.y - place.y) * TILE });

/**
 * A mark's pixels to the screen's out where the yard is its plan: as the Map's labels (`names`), or on a cramped screen
 * (a phone, upright or on its side) a step smaller, its words never under the page's smallest (10 pixels).
 */
const markScale = (): number => {
  const dpr = window.devicePixelRatio || 1;
  return Math.max(1, Math.round(dpr * (Math.min(innerWidth, innerHeight) < 500 ? 1.15 : 1.5)));
};
/** A mark's pixels to the page's. */
const markPx = (): number => markScale() / (window.devicePixelRatio || 1);

/**
 * The view taken out, eased, to the nearest step that shows your home and every town to send to with its mark, clear
 * of the line over the map; on a wide screen, of the card docked at the side too (`country.css`), which then never
 * covers a town.
 */
function frame(w: World, home: Site, towns: readonly PickTown[]): void {
  const boxes = [home, ...towns.flatMap((t) => w.towns[t.town]?.square ?? [])];
  const x0 = Math.min(...boxes.map((b) => b.x));
  const y0 = Math.min(...boxes.map((b) => b.y));
  const x1 = Math.max(...boxes.map((b) => b.x + b.w));
  const y1 = Math.max(...boxes.map((b) => b.y + b.h));
  const [u, k] = [unit(), markPx()];
  const marks = towns.map((t) => townMark(markOf(t), false));
  const markW = Math.max(...marks.map((c) => c.width)) * k;
  const markH = (Math.max(...marks.map((c) => c.height)) + 11) * k;
  const side = docked() ? 154 * u : 0;
  const room = {
    l: markW / 2 + 4 * u,
    t: 30 * u + markH,
    r: innerWidth - side - markW / 2 - 4 * u,
    b: innerHeight - 6 * u,
  };
  const fits = (n: number): boolean => {
    const s = restAt(n).scale;
    return (x1 - x0) * s <= room.r - room.l && (y1 - y0) * s <= room.b - room.t;
  };
  let n = restAt(0).closest;
  while (n > furthestStep() && !fits(n)) n--;
  const s = restAt(n).scale;
  const mid = { x: (x0 + x1) / 2, y: (y0 + y1) / 2 };
  // The point the view rests on puts the box's middle at the room's: the camera rests a point in the middle of what the
  // interface leaves clear as it stands when it gets there (`look`).
  takeTo(n, () => {
    const clear = { x: (inset.left + innerWidth - inset.right) / 2, y: (inset.top + innerHeight - inset.bottom) / 2 };
    const want = { x: (room.l + room.r) / 2, y: (room.t + room.b) / 2 };
    return yardPx({ x: mid.x + (clear.x - want.x) / s, y: mid.y + (clear.y - want.y) / s });
  });
}

const markOf = (t: PickTown): { name: string; time: string; wants: readonly Item[] } => ({
  name: t.name,
  time: timeText(roundTrip(t.length)),
  wants: t.wants,
});

/** The towns' marks for the Map's labels (`joined.labels`), nearest first, each over its square and kept, lit where shown or pointed at. */
/** What `pickLabels` reads besides the world: the labels are the same while these are. */
export const pickInputs = (): readonly unknown[] => [
  up.ask,
  up.shown,
  up.pointed,
  up.picked,
  framing.k < 1 ? markScale() : 0,
];

export function pickLabels(w: World): Label[] {
  const ask = up.ask;
  if (ask === null) return [];
  return ask.towns.flatMap((t, i) => {
    const town = w.towns[t.town];
    if (town === undefined) return [];
    const q = town.square;
    const lit = i === up.shown || i === up.pointed || i === up.picked;
    return [
      {
        ...townLabel(w, town),
        sign: townMark(markOf(t), lit),
        ...(framing.k < 1 ? { scale: markScale() } : {}),
        // Crowded (a short screen, a grown world), a mark gives way to its name alone: its card says the rest.
        small: townMark(markOf(t), lit, true),
        keep: true,
        otherwise: [
          { x: q.x + q.w / 2, y: q.y + q.h, way: "down" },
          { x: q.x, y: q.y + q.h / 2, way: "left" },
          { x: q.x + q.w, y: q.y + q.h / 2, way: "right" },
        ],
      },
    ];
  });
}

/** The town under a point of the page (CSS pixels): on its mark as the last frame placed it, or on its square. */
function townAt(x: number, y: number): number | null {
  const ask = up.ask;
  const w = pickHooks.world();
  if (ask === null || w === null) return null;
  const [px, py] = [(x - named.left) * named.kx, (y - named.top) * named.ky];
  for (const l of named.placed) {
    const [bx, by, bw, bh] = l.board;
    if (l.sign === undefined || px < bx || py < by || px >= bx + bw || py >= by + bh) continue;
    const i = ask.towns.findIndex((t) => t.name === l.text);
    if (i >= 0) return i;
  }
  const at = worldAt(x, y);
  // A few pixels round a square, which far out is hardly one.
  const pad = 6 / worldCamera().scale;
  const i = ask.towns.findIndex((t) => {
    const q = w.towns[t.town]?.square;
    return (
      q !== undefined && at.x >= q.x - pad && at.y >= q.y - pad && at.x < q.x + q.w + pad && at.y < q.y + q.h + pad
    );
  });
  return i < 0 ? null : i;
}

/** A press on the map while picking: the town there picked, or none. Always the picker's. */
export function pickPress(x: number, y: number): boolean {
  if (up.ask === null) return false;
  const i = townAt(x, y);
  up.keyed = false;
  up.pointed = i;
  up.since = 0;
  pick(i);
  return true;
}

/** Each frame, while picking: the town under the mouse (none where it is off the map or a finger is used), the way and card shown, and the town picked brought into view. */
export function tickPick(mouse: Pt | null): void {
  if (up.ask === null) return;
  if (mouse !== null && (mouse.x !== up.mouse?.x || mouse.y !== up.mouse.y)) up.keyed = false;
  up.mouse = mouse;
  const at = mouse === null ? null : townAt(mouse.x, mouse.y);
  if (at !== up.pointed) {
    up.pointed = at;
    up.since = performance.now();
    document.body.classList.toggle("c-pointing", at !== null);
    pickHooks.redraw();
  }
  if (shownNow() !== up.shown) redraw();
  if (up.reveal > 0 && --up.reveal === 0) reveal();
}

/** The town picked brought into the clear of the card, if the card's sheet covers it. */
function reveal(): void {
  const t = up.picked === null ? undefined : up.ask?.towns[up.picked];
  const q = t === undefined ? undefined : pickHooks.world()?.towns[t.town]?.square;
  if (q === undefined) return;
  const at = yardPx({ x: q.x + q.w / 2, y: q.y });
  if (!inView(at.x, at.y, 0)) lookAt(q.x + q.w / 2, q.y + q.h / 2);
}

/**
 * What the map's interface shows while picking: the card of the town shown. Docked beside the map, the card is up from
 * the first, so the map never moves under the pointer as a card comes and goes (`camera.ts` rests the world in what the
 * card leaves clear); a sheet along a phone's foot comes with a town tapped.
 */
export function pickShown(): PickShown | null {
  if (up.ask === null) return null;
  const t = up.shown === null ? undefined : up.ask.towns[up.shown];
  if (t === undefined)
    return {
      card: docked()
        ? {
            title: "Send to a town",
            under: "",
            lines: ["Point at a town to see its road and what it wants."],
            facts: CART_FACTS,
            said: null,
            question: null,
            buttons: [],
          }
        : null,
    };
  return {
    card: {
      title: t.name,
      under: "",
      lines: [],
      facts: cardFacts(t),
      said: up.said,
      question: null,
      buttons: [{ label: "Send here", does: { send: t.town }, tone: "send" }],
    },
  };
}

/** A town's road from your gate, a point every tile along it (none where no road joins them), worked out once. */
function wayOf(w: World, home: Site, town: number): Float32Array {
  const had = up.ways.get(town);
  if (had !== undefined) return had;
  const t = w.towns[town];
  const path = t === undefined ? null : route(w, home.node, t.node);
  const out: number[] = [];
  let node = home.node;
  for (const i of path ?? []) {
    const e = w.edges[i];
    if (e === undefined) continue;
    const len = edgeLength(e);
    const flip = e.b === node;
    for (let s = 0; s < len; s++) {
      const p = along(e, flip ? len - s : s);
      out.push(p.x, p.y);
    }
    node = flip ? e.a : e.b;
  }
  const end = t?.square;
  if (end !== undefined) out.push(end.x + end.w / 2, end.y + end.h / 2);
  const made = Float32Array.from(out);
  up.ways.set(town, made);
  return made;
}

/** The squares of the way a frame draws, kept from frame to frame: their corners in the frame's pixels, two numbers each. */
const cells: number[] = [];

/**
 * The way of the town shown, under the names (`joined.under`): a line of whole squares of a sign's pixel (`unit`) along
 * the road, gold over an ink edge, as your home is marked on the map. Only what is on the frame is laid.
 */
export function drawWay(p: Painter, toScreen: (x: number, y: number) => Pt, unit: number): void {
  const t = up.shown === null ? undefined : up.ask?.towns[up.shown];
  if (t === undefined) return;
  const [w, home] = [pickHooks.world(), pickHooks.home()];
  if (w === null || home === undefined) return;
  const way = wayOf(w, home, t.town);
  const v = Math.max(1, Math.round(unit / 2));
  const o = toScreen(0, 0);
  const px = TILE * framing.k;
  const [W, H] = [p.canvas.width / p.scale, p.canvas.height / p.scale];
  cells.length = 0;
  let [lx, ly] = [Number.NaN, Number.NaN];
  for (let i = 2; i < way.length; i += 2) {
    const ax = o.x + (way[i - 2] ?? 0) * px;
    const ay = o.y + (way[i - 1] ?? 0) * px;
    const bx = o.x + (way[i] ?? 0) * px;
    const by = o.y + (way[i + 1] ?? 0) * px;
    if (Math.max(ax, bx) < -4 * v || Math.max(ay, by) < -4 * v || Math.min(ax, bx) > W || Math.min(ay, by) > H)
      continue;
    const n = Math.max(1, Math.ceil(Math.max(Math.abs(bx - ax), Math.abs(by - ay)) / v));
    for (let s = 0; s <= n; s++) {
      const x = Math.floor((ax + ((bx - ax) * s) / n) / v) * v;
      const y = Math.floor((ay + ((by - ay) * s) / n) / v) * v;
      if (x === lx && y === ly) continue;
      [lx, ly] = [x, y];
      cells.push(x, y);
    }
  }
  for (let i = 0; i < cells.length; i += 2) p.rect((cells[i] ?? 0) - v, (cells[i + 1] ?? 0) - v, 4 * v, 4 * v, INK);
  for (let i = 0; i < cells.length; i += 2) p.rect(cells[i] ?? 0, cells[i + 1] ?? 0, 2 * v, 2 * v, HOME_GOLD);
}

/** Your home's gold, as the map marks your home (`wired.ts`). */
const HOME_GOLD = "#ffc247";
