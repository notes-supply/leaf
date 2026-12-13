/**
 * A place picked on the map: a town or another yard of yours for a loading dock's carts (`sends/offering.ts`), or a free
 * outpost gate to take (`outposts/find.ts`). The view is taken out until your home and every place offered are in sight, and each is marked
 * with its name, a cart's time there and back and the goods it is about (`art/town-mark.ts`); other places are as on
 * the plain map. Pointing at a place, tapping it or giving it the keys' focus shows its way, the road from your gate to
 * it along the world's roads in your home's gold, and its card in the map's own dock (`country.ts`), as the use makes
 * it. The card stays up when the mouse leaves. A press picks a place at once; it never acts, for what a card commits has no Undo. Enter on a place
 * acts as its card's main button does. Back, Escape or an act done puts the view back exactly where it was, its zoom
 * kept as the yard's never the picker's (`keepView`). Shut, nothing here runs: no frame pays for it.
 */
import { CART_HOLDS, CARTS_FIRST, CARTS_WAIT, type Item, roundTrip, TICK_MS } from "@sequoia-leaf/factory";
import { layer } from "@sequoia-leaf/kit/dialog.ts";
import { el, unit } from "@sequoia-leaf/kit/dom.ts";
import type { Painter } from "@sequoia-leaf/kit/painter.ts";
import { INK } from "@sequoia-leaf/kit/palette.ts";
import { tilesText, timeText, whole } from "@sequoia-leaf/kit/say.ts";
import type { Pt } from "@sequoia-leaf/kit/util.ts";
import { along, edgeLength, route, type Site, type World } from "@sequoia-leaf/world";

import { TILE } from "../art/belts.ts";
import { type MarkSays, townMark } from "../art/town-mark.ts";
import { furthestStep, inset, inView, keepView, restAt, takeTo } from "../camera.ts";
import { named } from "../country-behind.ts";
import { WORKS_KEYS } from "../keymap.ts";
import { framing, place } from "../view/camera.ts";
import { lookAt, worldAt, worldCamera } from "../world-camera.ts";
import { type Card, type Fact, factWords, type Label, townLabel } from "./card.ts";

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

/**
 * Another yard of yours a loading dock can be joined to: its site's number (none: your home) and site, its name ("Home",
 * "Outpost in Stonehill"), the road between the two yards in tiles (none where Leaf told none), and the cart docks there
 * (their tiles in that yard), or why there is none ("Build a cart dock there first").
 */
export interface PickYard {
  readonly site: number | null;
  readonly where: Site;
  readonly name: string;
  readonly length: number | null;
  readonly docks: readonly number[];
  readonly why: string | null;
}

/** What a town's order pays in Coins when it fills: in all, and to you at most, giving all you may (`shareOf`). */
export interface Pays {
  readonly all: number;
  readonly most: number;
  /** Your share for what you have given so far, in Coins; and the goods you have given, of the most you may. */
  readonly now: number;
  readonly cartPay?: number;
  readonly gave: number;
  readonly may: number;
}

/** How many of each good a town's building has been sold, by name, by all members and by you (`GET /v1/game/world/towns`). */
export interface Built {
  readonly all: Readonly<Record<string, number>>;
  readonly yours: Readonly<Record<string, number>>;
}

/** A place to pick: its key for its use (a town's place among the world's, a site's number), its label's words (none other of the ask's), the box framed and pressed, where its mark stands, its way's end on the roads, its mark, and what a screen reader says of it. */
export interface PickPlace {
  readonly key: number;
  readonly name: string;
  readonly box: { readonly x: number; readonly y: number; readonly w: number; readonly h: number };
  readonly at: Pt;
  readonly node: number;
  readonly end: Pt;
  readonly mark: MarkSays;
  readonly aria: string;
  /** Whether its mark is placed however crowded the map (a town's always); else it gives way where there is no room, unless shown or picked, still in the list and pressed in its box. */
  readonly keep?: boolean;
}

/**
 * What the picker is opened with: the line over the map, the card docked beside it before a place is shown (none), the
 * places nearest first, each place's card (with what its last act said), and what Enter or its card's main button does:
 * why not, or null once done (the picker goes).
 */
export interface PickAsk {
  readonly words: string;
  /** The site the ways run from: the yard the dock stands in; none, your home. */
  readonly from?: Site;
  readonly idle: Card | null;
  readonly places: readonly PickPlace[];
  card(p: PickPlace, said: string | null): Card;
  act(p: PickPlace): string | null;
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
  pays: (town: number) => Pays | null;
} = {
  world: () => null,
  home: () => undefined,
  root: () => null,
  redraw: () => undefined,
  built: () => null,
  pays: () => null,
};

/** How long the pointer rests on another place before its card takes the place of the one picked (ms): crossing a place on the way to the card changes nothing. */
const RESTS_MS = 250;
/** The words over the map while picking a town for a dock's carts. */
export const PICK_WORDS = "Pick a town for this dock's carts";

const up: {
  ask: PickAsk | null;
  /** The place under the mouse, by its place in the ask's places, and since when; the one picked (pointed at, pressed, tapped, focused). */
  pointed: number | null;
  since: number;
  picked: number | null;
  said: string | null;
  back: (() => void) | null;
  layered: (() => void) | null;
  list: HTMLElement | null;
  /** Frames until the place picked is brought into view, if the card's sheet covers it: 0 for none. */
  reveal: number;
  /** Whether the place picked was the keys' choice: the mouse points at nothing till it moves, and where it was. */
  keyed: boolean;
  mouse: Pt | null;
  /** Each place's road from your gate, as a point a tile along it, by its key, worked out the first time it is shown. */
  ways: Map<number, Float32Array>;
} = {
  ask: null,
  pointed: null,
  since: 0,
  picked: null,
  said: null,
  back: null,
  layered: null,
  list: null,
  reveal: 0,
  keyed: false,
  mouse: null,
  ways: new Map(),
};

/** Whether a place is being picked. */
export const picking = (): boolean => up.ask !== null;

/** The line over the map while picking: the ask's. */
export const pickWords = (): string => up.ask?.words ?? PICK_WORDS;

/** What every route is: what a cart carries, its price and the carts it comes with. */
const CART_FACTS: readonly Fact[] = [
  ["A cart carries", whole(CART_HOLDS)],
  ["A route costs", "nothing"],
  ["Carts to start", whole(CARTS_FIRST)],
];
/** How many goods in all a count by name holds. */
const sumOf = (c: Readonly<Record<string, number>>): number => Object.values(c).reduce((n, v) => n + Math.max(0, v), 0);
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
          ["Built so far", whole(sumOf(built.all))],
          ["Yours", whole(sumOf(built.yours))],
        ] as const)),
  ];
}
/** What a town's order pays, in all and to you at most, before you send it anything. */
function payFacts(t: PickTown): readonly Fact[] {
  const pays = t.words === null ? null : pickHooks.pays(t.town);
  return pays === null
    ? []
    : [
        ["Order pays", `${whole(pays.all)} Coins`],
        ["Your share", `up to ${whole(pays.most)} Coins`],
      ];
}
/** A town's route, a row each: the time there and back, the road, what its order wants and pays, what it builds with, and the carts. */
const cardFacts = (t: PickTown): readonly Fact[] => [
  ["There and back", timeText(roundTrip(t.length))],
  ["Road", tilesText(t.length)],
  ...(t.words === null ? [] : [["Wants", t.words] as const]),
  ...payFacts(t),
  ...buildFacts(t),
  ...CART_FACTS,
];

/** A route to another yard of yours, a row each: the time there and back, the road, when its first cart leaves, and the carts. */
const yardFacts = (y: PickYard): readonly Fact[] =>
  y.length === null
    ? CART_FACTS
    : [
        ["There and back", timeText(roundTrip(y.length))],
        ["Road", tilesText(y.length)],
        ["First cart leaves", timeText((CARTS_WAIT * TICK_MS) / 1000)],
        ...CART_FACTS,
      ];

/** Why a route to a yard of yours cannot be joined, if it cannot: no road Leaf told of, or no cart dock free there. */
const yardWhy = (y: PickYard): string | null => (y.length === null ? "No road joins those two yards" : y.why);

/** A yard of yours as a place to pick: keyed apart from the towns (whose keys are their places, 0 up) by its site. */
const yardKey = (y: PickYard): number => -1 - y.where.id;

/** Whether the card is docked beside the map (a wide screen, `country.css`) rather than a sheet along the foot. */
export const docked = (): boolean => innerWidth > 760;

/** What a loading dock's picker offers: the yard it stands in, the towns a cart of yours can reach and your other yards, nearest first, and what a pick does (why not, or null once done). */
export interface SendOffer {
  readonly from: Site | undefined;
  readonly towns: readonly PickTown[];
  readonly yards: readonly PickYard[];
  send(t: PickTown): string | null;
  join(y: PickYard): string | null;
}

/**
 * The picker for a loading dock's carts: the towns a cart of yours can reach, each card its road, time and what its
 * order wants; and your other yards, each card its road, time and when the first cart leaves, or why a route cannot
 * join there. Send here sends, or joins the dock to the yard's cart dock; either says why not or null once done.
 */
export function sendAsk(w: World, o: SendOffer): PickAsk {
  const towns = new Map(o.towns.map((t) => [t.town, t] as const));
  const yards = new Map(o.yards.map((y) => [yardKey(y), y] as const));
  const townPlaces = o.towns.flatMap((t): PickPlace[] => {
    const town = w.towns[t.town];
    if (town === undefined) return [];
    const q = town.square;
    return [
      {
        key: t.town,
        name: t.name,
        box: q,
        at: townLabel(w, town),
        node: town.node,
        end: { x: q.x + q.w / 2, y: q.y + q.h / 2 },
        mark: { name: t.name, time: timeText(roundTrip(t.length)), wants: t.wants },
        aria: `${t.name}. ${factWords(cardFacts(t))} Enter sends here.`,
      },
    ];
  });
  const yardPlaces = o.yards.map((y): PickPlace => {
    const s = y.where;
    const why = yardWhy(y);
    return {
      key: yardKey(y),
      name: y.name,
      box: { x: s.x, y: s.y, w: s.w, h: s.h },
      at: { x: s.x + s.w / 2, y: s.y },
      node: s.node,
      end: s.gate,
      mark: { name: y.name, time: y.length === null ? "" : timeText(roundTrip(y.length)), wants: [] },
      aria: `${y.name}, a yard of yours. ${factWords(yardFacts(y))} ${why === null ? "Enter sends here." : `${why}.`}`,
      keep: true,
    };
  });
  const what = o.towns.length === 0 ? "a yard of yours" : o.yards.length === 0 ? "a town" : "a town or a yard of yours";
  return {
    words: o.yards.length === 0 ? PICK_WORDS : "Pick where this dock's carts go",
    ...(o.from === undefined ? {} : { from: o.from }),
    idle: {
      title: `Send to ${what}`,
      under: "",
      lines: [`Point at ${what} to see its road${o.towns.length === 0 ? "" : " and what it wants"}.`],
      facts: CART_FACTS,
      said: null,
      question: null,
      buttons: [],
    },
    places: [...townPlaces, ...yardPlaces],
    card: (p, said) => {
      const t = towns.get(p.key);
      const y = yards.get(p.key);
      const why = y === undefined ? null : yardWhy(y);
      return {
        title: p.name,
        under: y === undefined ? "" : "A yard of yours",
        lines:
          why !== null
            ? [`${why}.`]
            : y?.site === null
              ? ["At home, belt loads from the cart dock into an unpacker."]
              : [],
        facts: t !== undefined ? cardFacts(t) : y !== undefined ? yardFacts(y) : [],
        said,
        question: null,
        buttons: why === null ? [{ label: "Send here", does: { send: p.key }, tone: "send" }] : [],
      };
    },
    act: (p) => {
      const t = towns.get(p.key);
      const y = yards.get(p.key);
      if (t !== undefined) return o.send(t);
      if (y === undefined) return null;
      const why = yardWhy(y);
      return why === null ? o.join(y) : `${why}.`;
    },
  };
}

/**
 * Opens the picker over the map, taking the view out to frame your home and the places: false where it cannot (no map
 * on this page, no home, no place to pick), and nothing changes.
 */
export function openPick(ask: PickAsk): boolean {
  const [w, home, root] = [pickHooks.world(), ask.from ?? pickHooks.home(), pickHooks.root()];
  if (w === null || home === undefined || root === null || ask.places.length === 0) return false;
  closePick();
  // Your home may have moved since the ways were worked out.
  const fresh = { pointed: null, picked: null, said: null, reveal: 0, keyed: false, mouse: null };
  Object.assign(up, { ask, ...fresh, ways: new Map() });
  up.back = keepView();
  up.list = placeList(ask);
  root.prepend(up.list);
  up.layered = layer(() => root, closePick, keys);
  // For a review page: what is pointed at, picked and shown, by the places' names, and what was said.
  Reflect.set(globalThis, "worksPicking", () => {
    const name = (i: number | null): string | null => (i === null ? null : (ask.places[i]?.name ?? null));
    return {
      signs: named.placed.flatMap(({ text, board: [x, y, width, height], sign }) =>
        sign && ask.places.some((p) => p.name === text)
          ? [{ name: text, x: named.left + (x + width / 2) / named.kx, y: named.top + (y + height / 2) / named.ky }]
          : [],
      ),
      pointed: name(up.pointed),
      picked: name(up.picked),
      shown: name(up.picked),
      said: up.said,
      open: picking(),
    };
  });
  // The keys' first Tab goes to the nearest place.
  root.tabIndex = -1;
  root.focus({ preventScroll: true });
  document.body.classList.add("c-picking");
  pickHooks.redraw();
  const dock = docked() ? root.querySelector(".c-dock") : null;
  frame(home, ask.places, dock ? innerWidth - dock.getBoundingClientRect().left : 0);
  return true;
}

/** Puts the picker away (Back, Escape, an act done): the view exactly where it was. */
export function closePick(view: "back" | "stay" = "back"): void {
  if (up.ask === null) return;
  up.ask = null;
  up.list?.remove();
  up.list = null;
  document.body.classList.remove("c-pointing", "c-picking");
  const [back, layered] = [up.back, up.layered];
  [up.back, up.layered] = [null, null];
  // "stay": the view goes on from here to what the act shows next (a gate taken: its card), never back to the yard
  // between, whose buttons would stand for a moment where the card's were.
  if (view === "back") back?.();
  layered?.();
  pickHooks.redraw();
}

/** The places for the keys and screen readers, nearest first: each a button that says what its card says, Enter acting. */
function placeList(ask: PickAsk): HTMLElement {
  return el(
    "div",
    "c-towns",
    { role: "group", "aria-label": ask.words },
    ...ask.places.map((p, i) =>
      el("button", "c-town", {
        type: "button",
        "aria-label": p.aria,
        onfocus: () => {
          up.keyed = true;
          pick(i);
        },
        onclick: () => act(i),
        text: p.name,
      }),
    ),
  );
}

/** The arrow keys go round the places; the yard's own keys wait till the picker is put away, but walking, zoom and Escape (Back). */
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
  const key = WORKS_KEYS.of(e);
  return key !== undefined && !["up", "down", "left", "right", "zoomIn", "zoomOut", "back"].includes(key.id);
}

/** The place at `i` of the ask's picked: its way and card shown, brought into view if the card covers it. */
function pick(i: number | null, bringIntoView = true): void {
  if (up.picked !== i) up.said = null;
  up.picked = i;
  up.reveal = i !== null && bringIntoView ? 2 : 0;
  redraw();
}

/** A place acted on (Enter, its card's main button): done, the picker goes; refused, why is said on its card. */
function act(i: number): void {
  const p = up.ask?.places[i];
  if (up.ask === null || p === undefined) return;
  const why = up.ask.act(p);
  if (why === null) {
    closePick();
    return;
  }
  up.picked = i;
  up.said = why;
  redraw();
}

/** The card's main button, for the place of that key: as Enter on it. */
export function pickAct(key: number): void {
  const i = up.ask?.places.findIndex((p) => p.key === key) ?? -1;
  if (i >= 0) act(i);
}

/** The card's Send here, for the town at its place among the world's. */
export const pickSend = pickAct;

/** The place of that key picked and its card shown, saying `said` (none): what an act answered later says. */
export function pickKey(key: number, said: string | null = null): void {
  const i = up.ask?.places.findIndex((p) => p.key === key) ?? -1;
  if (i < 0) return;
  up.keyed = true;
  pick(i);
  up.said = said;
  redraw();
}

/** The card's close: nothing picked; with nothing picked, the picker put away (Back). */
export const unpick = (): void => (up.picked === null ? closePick() : pick(null));

/** The card shown drawn again: what it says may have changed (an answer come). */
export function redraw(): void {
  pickHooks.redraw();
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
 * The view taken out, eased, to the nearest step that shows your home and every place offered with its mark, clear of
 * the line over the map; on a wide screen, of the card docked at the side too (`country.css`), which then never covers
 * a place.
 */
function frame(home: Site, places: readonly PickPlace[], side: number): void {
  const boxes = [home, ...places.map((p) => p.box)];
  const x0 = Math.min(...boxes.map((b) => b.x));
  const y0 = Math.min(...boxes.map((b) => b.y));
  const x1 = Math.max(...boxes.map((b) => b.x + b.w));
  const y1 = Math.max(...boxes.map((b) => b.y + b.h));
  const [u, k] = [unit(), markPx()];
  const marks = places.map((p) => townMark(p.mark, false));
  const markW = Math.max(...marks.map((c) => c.width)) * k;
  const markH = (Math.max(...marks.map((c) => c.height)) + 11) * k;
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

/** What `pickLabels` reads besides the world: the labels are the same while these are. */
export const pickInputs = (): readonly unknown[] => [up.ask, up.pointed, up.picked, framing.k < 1 ? markScale() : 0];

/** The places' marks for the Map's labels (`joined.labels`), nearest first, each over its place and kept, lit where shown or pointed at. */
export function pickLabels(): Label[] {
  const ask = up.ask;
  if (ask === null) return [];
  const scale = framing.k < 1 ? markScale() : undefined;
  return ask.places.map((p, i) => {
    const q = p.box;
    const lit = i === up.pointed || i === up.picked;
    const label: Label = {
      text: p.name,
      x: p.at.x,
      y: p.at.y,
      sign: townMark(p.mark, lit),
      // Crowded (a short screen, a grown world), a mark gives way to its name alone: its card says the rest.
      small: townMark(p.mark, lit, true),
      // The place shown, pointed at or picked keeps its mark, lit, however crowded the map.
      keep: lit || (p.keep ?? true),
      otherwise: [
        { x: q.x + q.w / 2, y: q.y + q.h, way: "down" },
        { x: q.x, y: q.y + q.h / 2, way: "left" },
        { x: q.x + q.w, y: q.y + q.h / 2, way: "right" },
      ],
    };
    return scale === undefined ? label : Object.assign(label, { scale });
  });
}

/** The place under a point of the page (CSS pixels): on its mark as the last frame placed it, or in its box. */
function placeAt(x: number, y: number): number | null {
  const ask = up.ask;
  if (ask === null) return null;
  const [px, py] = [(x - named.left) * named.kx, (y - named.top) * named.ky];
  for (const l of named.placed) {
    const [bx, by, bw, bh] = l.board;
    if (l.sign === undefined || px < bx || py < by || px >= bx + bw || py >= by + bh) continue;
    const i = ask.places.findIndex((p) => p.name === l.text);
    if (i >= 0) return i;
  }
  const at = worldAt(x, y);
  // A few pixels round a box, which far out is hardly one.
  const pad = 6 / worldCamera().scale;
  const i = ask.places.findIndex(
    ({ box: q }) => at.x >= q.x - pad && at.y >= q.y - pad && at.x < q.x + q.w + pad && at.y < q.y + q.h + pad,
  );
  return i < 0 ? null : i;
}

/** A press on the map while picking: the place there picked, or none. Always the picker's. */
export function pickPress(x: number, y: number): boolean {
  if (up.ask === null) return false;
  const i = placeAt(x, y);
  up.keyed = false;
  up.pointed = i;
  up.since = 0;
  pick(i);
  return true;
}

/** Each frame, while picking: the place under the mouse (none where it is off the map or a finger is used), the way and card shown, and the place picked brought into view. */
export function tickPick(mouse: Pt | null): void {
  if (up.ask === null) return;
  if (mouse !== null && (mouse.x !== up.mouse?.x || mouse.y !== up.mouse.y)) up.keyed = false;
  up.mouse = mouse;
  const at = mouse === null ? null : placeAt(mouse.x, mouse.y);
  if (at !== up.pointed) {
    up.pointed = at;
    up.since = performance.now();
    document.body.classList.toggle("c-pointing", at !== null);
  }
  // Keep the last card on the way to its button. Only a deliberate stop on another sign replaces it.
  // Never move the map to reveal a hover target under a stationary mouse.
  if (!up.keyed && at !== null && at !== up.picked && (up.picked === null || performance.now() - up.since >= RESTS_MS))
    pick(at, false);
  if (up.reveal > 0 && --up.reveal === 0) reveal();
}

/** The place picked brought into the clear of the card, if the card's sheet covers it. */
function reveal(): void {
  const q = up.picked === null ? undefined : up.ask?.places[up.picked]?.box;
  if (q === undefined) return;
  const at = yardPx({ x: q.x + q.w / 2, y: q.y });
  if (!inView(at.x, at.y, 0)) lookAt(q.x + q.w / 2, q.y + q.h / 2);
}

/**
 * What the map's interface shows while picking: the card of the place shown. Docked beside the map, the card is up
 * from the first, so the map never moves under the pointer as a card comes and goes (`camera.ts` rests the world in
 * what the card leaves clear); a sheet along a phone's foot comes with a place tapped.
 */
export function pickShown(): PickShown | null {
  const ask = up.ask;
  if (ask === null) return null;
  const p = up.picked === null ? undefined : ask.places[up.picked];
  if (p === undefined) return { card: docked() ? ask.idle : null };
  return { card: ask.card(p, up.said) };
}

/** A place's road from your gate, a point every tile along it (none where no road joins them), worked out once. */
function wayOf(w: World, home: Site, p: PickPlace): Float32Array {
  const had = up.ways.get(p.key);
  if (had !== undefined) return had;
  const path = route(w, home.node, p.node);
  const out: number[] = [];
  let node = home.node;
  for (const i of path ?? []) {
    const e = w.edges[i];
    if (e === undefined) continue;
    const len = edgeLength(e);
    const flip = e.b === node;
    for (let s = 0; s < len; s++) {
      const pt = along(e, flip ? len - s : s);
      out.push(pt.x, pt.y);
    }
    node = flip ? e.a : e.b;
  }
  out.push(p.end.x, p.end.y);
  const made = Float32Array.from(out);
  up.ways.set(p.key, made);
  return made;
}

/** The squares of the way a frame draws, kept from frame to frame: their corners in the frame's pixels, two numbers each. */
const cells: number[] = [];

/**
 * The way of the place shown, under the names (`joined.under`): a line of whole squares of a sign's pixel (`unit`) along
 * the road, gold over an ink edge, as your home is marked on the map. Only what is on the frame is laid.
 */
export function drawWay(p: Painter, toScreen: (x: number, y: number) => Pt, unit: number): void {
  const shown = up.picked === null ? undefined : up.ask?.places[up.picked];
  if (shown === undefined) return;
  const [w, home] = [pickHooks.world(), up.ask?.from ?? pickHooks.home()];
  if (w === null || home === undefined) return;
  const way = wayOf(w, home, shown);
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
