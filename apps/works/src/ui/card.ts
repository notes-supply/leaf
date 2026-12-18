/**
 * The yard's things in the kit's one card (`card.ts`). Each kind of thing is registered once and
 * named by a reference (`refs.ts` lists them). A card is its print, what it shows of the yard and
 * the purse as plain values (`prints.ts`), drawn by `cards.ts`, which reaches no yard; its buttons
 * are the page's tools, handed in here. The card that is up is kept by its print: it is drawn again
 * exactly when that differs, so no value it shows can be missing from what it is kept by.
 *
 * Pointing at a thing on the yard says what it is; clicking or tapping pins its card.
 */
import {
  ARM_DISTANCES,
  at,
  carries,
  isItem,
  LEAPFROG,
  LOADING,
  machineAt,
  NONE,
  piecesAt,
  redwoodAt,
  tilesOf,
} from "@sequoia-leaf/factory";
import {
  canvasCard,
  close,
  deck,
  lastVia,
  moveCard,
  pick,
  pinnedBeside,
  point,
  refresh,
  register,
  shown,
  type Spot,
  watch,
} from "@sequoia-leaf/kit/card.ts";
import { unask, unheld } from "@sequoia-leaf/kit/dom.ts";
import { keepText, keptText } from "@sequoia-leaf/kit/keep.ts";
import { sheetScreen, sheetsWhere } from "@sequoia-leaf/kit/measure.ts";
import { loadPart } from "@sequoia-leaf/kit/part.ts";
import { GAP } from "@sequoia-leaf/kit/place.ts";
import { coinsText } from "@sequoia-leaf/kit/say.ts";
import { scope } from "@sequoia-leaf/kit/scope.ts";
import { sfx } from "@sequoia-leaf/kit/sound.ts";

import { TILE } from "../art/belts.ts";
import type { Art } from "../art/index.ts";
import { clearLineAt } from "../belt-line.ts";
import { type Box, joiningBox, pieceBox } from "../big.ts";
import { chooseSign } from "../country/signs.ts";
import { designsLit, designsOf } from "../designs/designs.ts";
import { partnerOf } from "../kinds/index.ts";
import { activeYard } from "../outposts/active.ts";
import { giveUpHere } from "../outposts/give-up.ts";
import { buyLand, clearLand, lineUpLand, takeInHand } from "../plots.ts";
import { lineWith, lineWithout } from "../queue.ts";
import { buyCartHere, changeDock, chooseCarts, dockSays, dockView, queueHere } from "../sends/docks.ts";
import { sendFrom } from "../sends/offering.ts";
import { roadCard } from "../sends/road.ts";
import { cartCard, trip } from "../sends/trip.ts";
import { yardSfx } from "../sound.ts";
import { gradeInHand, pickupInHand, reachInHand, S, toolHooks, toPage } from "../state.ts";
import {
  flipAt,
  forgetDesign,
  hold,
  keepAim,
  pickFrom,
  placeDesign,
  raiseAt,
  setTool,
  takeAway,
  turnAt,
  turnTo,
  usable,
  wayAt,
} from "../tools.ts";
import { fellAt } from "../trees.ts";
import { mouthAt } from "../tunnel.ts";
import { coins, doNow, waitingForLeaf } from "../yard.ts";
import { cardOf, type Face, type Hands, rowFace, STATUS } from "./cards.ts";
import { clockBusy, clockNode, feedClock, keepClock } from "./clocks.ts";
import { coverVersion, yardCardBoxes } from "./covers.ts";
import { showFactoryRates } from "./factory-rates.ts";
import { hudLayout } from "./measure.ts";
import { enterMill, leaveMill, showLayouts } from "./mills.ts";
import { closePanel, openPanel } from "./panels.ts";
import { facePrint, printOf, related } from "./prints.ts";
import { clockRef, DESIGNS_REF, itemRef, machineRef, plotRef, tileRef } from "./refs.ts";
import { researchHooks } from "./research.ts";
import { PHONE, SMALL } from "./screens.ts";
import { feedShares, sharesBusy, sharesNode } from "./shares.ts";
import { helpCard } from "./town-pay.ts";
import { showView } from "./views.ts";

export { itemRef, machineRef, nodeRef, orderRef, plotRef, tileRef } from "./refs.ts";

// ---------- the yard's tiles ----------

/** What a tile of the yard stands for: what is built on it, the land it is part of, or what lies in it. */
export function refAt(x: number, y: number): string | null {
  const w = S.world;
  const i = at(w, x, y);
  if (i < 0) return null;
  const plot = w.land.plots[w.land.plot[i] ?? NONE];
  if (plot && !w.plots.includes(plot.plot)) return plotRef(plot.plot);
  // A piece of more than one tile is one card, its own tile's, from any of its tiles.
  if (w.kind[i] !== NONE) return tileRef(machineAt(w, i));
  const raw = w.land.deposit[i] ?? NONE;
  if (isItem(raw)) return itemRef(raw);
  if (w.land.water[i] === 1 || redwoodAt(w, i)) return tileRef(i);
  return null;
}

/** What is riding a belt on a tile, if anything: pointing there is asking about it. */
export function riderAt(x: number, y: number): string | null {
  const w = S.world;
  const i = at(w, x, y);
  const carried = i < 0 ? NONE : (w.item[i] ?? NONE);
  return i >= 0 && carries(w.kind[i] ?? NONE) && isItem(carried) ? itemRef(carried) : null;
}

/**
 * Takes the piece on a tile in hand to move it, as Select's Move would with that piece alone marked:
 * its own tiles, so a tunnel goes without the belts that cross over it. Nothing, before Select is open.
 */
export function moveFrom(x: number, y: number): void {
  const pieces = piecesAt(S.world, [at(S.world, x, y)]);
  if (pieces.length === 0 || !usable("select")) return;
  setTool("select");
  hold("move", tilesOf(S.world, pieces));
}

/** Leaf's or the rules' words why not, said on the line over the dock with the sound of no. */
const said = (why: string): void => {
  yardSfx.no();
  toolHooks.said(why);
};

/**
 * The room kept for the status of the pinned card's piece (`STATUS`): the tallest it has been while
 * that card has been up. A status that goes back to fewer lines leaves the card the size it was, so a
 * card never jumps back. This keeps Rotate still on a sheet attached to the top as well.
 */
const room = { ref: "", wide: 0, px: 0 };

/** Each time the card is drawn: the pinned card's status is measured, and its room kept; another card's, a window of another width, or none, begins again. */
function keepStatusRoom(): void {
  const up = shown();
  const ref = up?.pinned ? up.ref : "";
  const said = ref === "" ? null : document.querySelector<HTMLElement>(`.k-info.pinned .${STATUS}`);
  if (ref !== room.ref || window.innerWidth !== room.wide) {
    Object.assign(room, { ref, wide: window.innerWidth, px: 0 });
    // What was kept was another card's, or this one's at another width: it is measured as it is.
    said?.style.removeProperty("min-height");
  }
  if (said) room.px = Math.max(room.px, Math.ceil(said.getBoundingClientRect().height));
}

/** What a card's buttons do: the page's own tools. */
/** What a card asks of Fika, the Works' cat (`guide/cat.ts` sets it as the cat is put on the page): its answer to a question, opened. */
export const catHooks: { answer: (id: string) => void } = { answer: () => undefined };

// The panel replaces the card that opened it, even when the panel was already visible behind it.
export const panelFromCard: Hands["panel"] = (id, goal, from) => {
  const pressed = from?.getBoundingClientRect();
  close();
  if (id === "depot") showView("needs");
  else openPanel(id);
  if (id === "research" && (goal !== undefined || pressed)) researchHooks.show?.(goal, pressed);
};

const HANDS: Hands = {
  buyer: (q) => {
    close();
    closePanel();
    setTool(LOADING, q);
  },
  act: (a) => {
    if ("refused" in doNow(a)) return false;
    // The buttons select immediately. Keep the printed settings in step,
    // even if Undo comes before the next tick would refresh the card.
    if (a.do === "hop" || a.do === "joinMachines") refreshCard();
    return true;
  },
  setArm: (choice) => {
    if (S.tool !== LEAPFROG) return false;
    S.hop = { ...S.hop, ...choice };
    keepAim(true);
    toolHooks.changed();
    // The other row offers different rates now, even before the next yard tick.
    refreshCard();
    return true;
  },
  turn: (x, y) => void turnAt(x, y),
  turnTo: (x, y, dir) => void turnTo(x, y, dir),
  mouth: (x, y, dir, open) => void mouthAt(x, y, dir, open),
  flip: (x, y) => void flipAt(x, y),
  another: (x, y) => void pickFrom(x, y),
  move: moveFrom,
  remove: (x, y) => void takeAway(x, y),
  clearLine: (x, y) => void clearLineAt(x, y),
  raise: (x, y) => {
    // A second press must not buy another grade or turn the Arm.
    const i = at(S.world, x, y);
    if (raiseAt(x, y) && (S.world.kind[i] === LEAPFROG || S.world.joined.has(i))) close();
  },
  way: (x, y, way) => void wayAt(x, y, way),
  buy: buyLand,
  clear: clearLand,
  lineUp: (plot) => lineUpLand(lineWith(S.world, plot)),
  takeOut: (plot) => lineUpLand(lineWithout(S.world, plot)),
  fell: fellAt,
  refuse: (why) => {
    yardSfx.no();
    toolHooks.said(`${why}.`);
  },
  take: (g) => void takeInHand(g),
  giveUp: () => void giveUpHere(said),
  how: () => catHooks.answer("feed"),
  dockAt: dockView,
  // "Send to…" takes the view to the map to pick a town on, the dock's card put away; or says why not over the dock.
  send: (x, y, to) => {
    const why = sendFrom(x, y, to);
    if (why === null) close();
    else said(why);
  },
  changeDock: (route) => changeDock(route, said),
  queueAtDock: (route) => queueHere(route, said),
  chooseCarts: (route, count) => {
    chooseCarts(route, count);
    sfx.tap();
    refreshCard();
  },
  cart: (route, count, price) => buyCartHere(route, count, price, said),
  cartShort: (price) => {
    const short = price - coins();
    if (short <= 0) return refreshCard();
    yardSfx.no();
    toolHooks.said(`You need ${coinsText(short)} more.`);
  },
  // The rules say why a piece of research cannot go in the line, on the line over the dock.
  study: (g, into) => {
    const did = doNow({ do: into ? "study" : "unstudy", research: g });
    if ("refused" in did) {
      yardSfx.no();
      toolHooks.said(`${did.why}.`);
    } else yardSfx.plan();
  },
  panel: panelFromCard,
  follow: (ref, from) => {
    // Keep the button's place free as the new card opens. A second press
    // there should not follow a link on the Clock or Shares card.
    const r = from.getBoundingClientRect();
    deck.follow(ref, { x: r.left, y: r.top, w: r.width, h: r.height });
  },
  statusRoom: (x, y) => {
    const picked = S.picked;
    return room.ref === tileRef(picked) && machineAt(S.world, picked) === at(S.world, x, y) ? room.px : 0;
  },
  clock: clockNode,
  shares: sharesNode,
  headquarters: () => void enterHQ(),
  sign: async (s) => {
    const why = await chooseSign(s ? { action: "hang", ...s } : { action: "clear" });
    if (why) said(why);
    else sfx.clank();
  },
  mill: {
    inside: (id, port) => {
      closeCard();
      void enterMill(id, port);
    },
    outside: (port) => {
      closeCard();
      void leaveMill(port);
    },
    rates: (id) => {
      closeCard();
      if (drawn.art) showFactoryRates(drawn.art, id);
    },
    replace: (id) => {
      closeCard();
      showLayouts(id);
    },
  },
  design: {
    inside: (id, from) => void stepInside(id, from),
    place: placeDesign,
    forget: (id) => void forgetDesign(id),
  },
};

/** The art the cards are drawn with, once the page has it (`initCard`). */
const drawn: { art: Art | null } = { art: null };

async function enterHQ() {
  const part = await loadPart(import("../hq/headquarters.ts"), "Headquarters", waitingForLeaf);
  if (!part || S.visiting !== null || S.inInterior) return;
  closeCard();
  setTool(null);
  part.headquarters();
}

async function stepInside(id: number | null, from?: { x: number; y: number }): Promise<void> {
  const part = await loadPart(import("../designs/workshop.ts"), "the Workshop", waitingForLeaf);
  if (!part || S.visiting !== null || !drawn.art || !designsLit(S.world)) return;
  const design = id === null ? null : designsOf(S.world).find((d) => d.id === id);
  if (design === undefined) return;
  closeCard();
  setTool(null);
  part.workshop(drawn.art, design, (place) => (place === undefined ? openDesigns() : placeDesign(place)), from);
}

/** Says what every kind of thing in the yard is: each card drawn from its print, and each row of a list from its print's face. */
export function initCard(art: Art): void {
  activeYard.use((life) =>
    life.hold(() => {
      closeCard();
      unask();
      lastKey = "";
      stilled.at = null;
    }),
  );
  sheetsWhere(SMALL);
  drawn.art = art;
  // A Factory taken up with no design chosen, and a design just saved, show the member's designs.
  toolHooks.designs = () => void openDesigns();
  // A name the player typed may need to wrap in the middle of a word.
  register("blueprint", (name) => ({ name, member: true }));
  register("road", roadCard);
  register("town-help", helpCard);
  register("carts", (id) => cartCard(trip(S.home, Number(id))));
  for (const kind of [
    "item",
    "step",
    "recipe",
    "machine",
    "tile",
    "plot",
    "node",
    "order",
    "tool",
    "perk",
    "tier",
    "gift",
    "clock",
    "shares",
    "designs",
    "signs",
  ]) {
    register(
      kind,
      (id) => {
        const ref = `${kind}:${id}`;
        const p = printOf(ref);
        return p && cardOf(art, p, HANDS, related(ref, p));
      },
      (id): Face | null => {
        const p = facePrint(kind, id);
        return p && rowFace(art, p, HANDS);
      },
    );
  }
}

/** What a tile's dock shows of its route (`dockSays`), read through the card's hands and not its print; nothing for any other card. */
function routeSays(ref: string): string {
  if (ref.startsWith("carts:")) return JSON.stringify(trip(S.home, Number(ref.slice("carts:".length))));
  if (!ref.startsWith("tile:")) return "";
  const i = Number(ref.slice("tile:".length));
  const w = S.world;
  return dockSays(i % w.land.w, Math.floor(i / w.land.w), w.kind[i] === LOADING);
}

/** What the card a reference names prints now, and a dock's route, as one string: the key it is kept by. */
export function cardKey(ref: string | null): string {
  if (!ref) return "";
  const p = printOf(ref);
  return `${ref}|${JSON.stringify(p)}|${JSON.stringify(p && related(ref, p))}|${routeSays(ref)}`;
}

/** A box of tiles in page pixels, at the current zoom. */
function onPage(b: Box): Spot {
  const scale = (TILE * S.view.z) / S.view.dpr;
  return { ...toPage(b.x * TILE, b.y * TILE), w: b.w * scale, h: b.h * scale };
}

export const hud = { clear: yardCardBoxes, preferBeside: true };

/** A yard card keeps clear of the HUD and, first, its own tile and any separate partner. */
export function tileBox(x: number, y: number, ref?: string): Spot {
  const w = S.world;
  const i = ref?.startsWith("tile:") ? at(w, x, y) : -1;
  const box = onPage(i < 0 ? { x, y, w: 1, h: 1 } : pieceBox(w, i));
  if (!ref) return box;
  if (w.kind[i] === LEAPFROG) {
    // A turn must leave Rotate under the pointer. Frame the whole sweep
    // of the longer end, including when a member changes both distances.
    const r = Math.max(...ARM_DISTANCES);
    // If the player zooms in again while the card stays open, keep
    // the base clear in preference to squeezing the card off the page.
    const sweep = onPage({ x: x - r, y: y - r, w: 2 * r + 1, h: 2 * r + 1 });
    return { ...sweep, keep: { ...hud, partner: box } };
  }
  const other = i < 0 ? -1 : partnerOf(w, i);
  // Following a link makes the other mouth a cover. If both ends and the
  // HUD cannot fit, keep Back clear of the HUD before the second mouth.
  const keep = other < 0 ? hud : { ...hud, partner: { ...onPage(pieceBox(w, other)), reserve: true } };
  return { ...box, keep };
}

/**
 * Where the mouse rested over the yard when Escape last put something away (`stillPointer`): its place on
 * the page and the view's own (the camera's, unrounded, and its zoom). From there nothing is pointed at, so
 * no card comes of what it rests on, until the mouse moves or the yard moves under it, by any amount.
 * Escape puts things away; it never opens a card.
 */
const stilled: { at: string | null } = { at: null };
/** A point on the page, or a tile of the yard. */
type At = { readonly x: number; readonly y: number };
const restingAt = (mouse: At): string => `${mouse.x},${mouse.y},${S.cam.x},${S.cam.y},${S.view.z}`;

/** Escape has put something away with the mouse at `mouse` (none: no mouse over the yard). */
export function stillPointer(mouse: At | null): void {
  stilled.at = mouse === null ? null : restingAt(mouse);
}

/**
 * The mouse at `mouse`, over the tile `t`, with nothing in hand (`empty`): it points at what is there (what
 * rides a belt first, then the piece; a plot's land is no card's), its glance and then its card, as ever;
 * at nothing with something in hand, or while it rests where Escape left it.
 */
export function pointTile(mouse: At, t: At, empty: boolean): void {
  if (stilled.at !== null && stilled.at !== restingAt(mouse)) stilled.at = null;
  const ref = empty && stilled.at === null ? (riderAt(t.x, t.y) ?? refAt(t.x, t.y)) : null;
  if (!ref || ref.startsWith("plot:")) return point(null, 0, 0);
  const b = tileBox(t.x, t.y, ref);
  point(ref, b.x, b.y, b.w, b.h, b.keep);
}

/** The tile a card was last asked for on, what it was asked about, and where the tile stood on the page when the card was last placed beside it. */
const asked: { ref: string; x: number; y: number; joining: Box | null; at: Box; hud: number } = {
  ref: "",
  x: 0,
  y: 0,
  joining: null,
  at: { x: 0, y: 0, w: 0, h: 0 },
  hud: -1,
};

/** Where the area Select has marked is on the page, a card beside it keeping clear of the HUD; nothing, with none marked. */
function markBox(): Spot | null {
  const m = S.mark;
  return m && { ...onPage({ x: m.x0, y: m.y0, w: m.x1 - m.x0 + 1, h: m.y1 - m.y0 + 1 }), keep: hud };
}

/** Where what a card was asked about stands on the page now: its tile, or the area marked. */
const askedBox = (): Spot =>
  asked.joining
    ? { ...onPage(asked.joining), keep: hud }
    : ((asked.ref === clockRef("marked") ? markBox() : null) ?? tileBox(asked.x, asked.y, asked.ref));

/** Kept on this device once a card has been asked for from the yard: the line over the dock stops saying how (`dock.ts`). */
const LEARNT = "works.card.v1";
/** Whether a card has been asked for from the yard on this device. */
export const cardLearnt = (): boolean => keptText(LEARNT) !== null;

/**
 * Pins the card for what is on a tile (or puts it away, if it was the one pinned), and gives whether
 * one is up: the one way the yard asks for a card, by a tap, a click or a finger kept on a tile.
 * Asking where nothing has a card puts the card that is up away; a finger kept there (`held`: a pan
 * that paused) leaves it. A finger kept on a belt asks first about what rides it. Asking for a card
 * is kept as learnt on this device.
 */
export function openCard(x: number, y: number, held = false, press?: At): boolean {
  const ref = (held ? riderAt(x, y) : null) ?? refAt(x, y);
  if (!ref) {
    if (!held) close();
    return false;
  }
  if (!cardLearnt()) {
    keepText(LEARNT, "1");
    // Let the books use the space over the tools before the first sheet is placed.
    toolHooks.changed();
    if (lastVia() === "touch" && sheetScreen()) {
      // Only on the first tap on this device. The hint sets the floor, then the
      // new floor decides whether the books take one column or two.
      hudLayout.changed();
      hudLayout.changed();
    }
  }
  const joining = ref.startsWith("tile:") ? joiningBox(S.world, at(S.world, x, y)) : null;
  const b = joining ? { ...onPage(joining), keep: hud } : tileBox(x, y, ref);
  Object.assign(asked, { ref, x, y, joining, at: b, hud: coverVersion() });
  // A sale sign's board extends above and beside its post. Prefer the
  // edge that leaves a thumb's width clear where the press landed.
  if (press && ref.startsWith("plot:") && lastVia() === "touch" && sheetScreen())
    return pick(ref, press.x - 22, press.y - 22, 44, 44, b.keep);
  return pick(ref, b.x, b.y, b.w, b.h, b.keep);
}

/**
 * The card pinned beside a tile stays beside it as the view moves (a drag, a pinch, a zoom, the view
 * carried along with the member), a card followed to from it as well: each frame it is placed again
 * if the tile or HUD has moved on the page. A sheet follows only a piece with two ends.
 */
export function keepCardBeside(): void {
  if (!pinnedBeside(asked.ref)) return;
  let b = askedBox();
  const a = asked.at;
  // Measuring the HUD again isn't a pan. Keep the Arm's original tap
  // clear through the reflow, including subpixel rounding on a resize.
  if (S.world.kind[S.picked] === LEAPFROG && b.h === a.h && Math.abs(b.x - a.x) < 0.5 && Math.abs(b.y - a.y) < 0.5)
    b = a;
  if (b.x === a.x && b.y === a.y && b.w === a.w && b.h === a.h && asked.hud === coverVersion()) return;
  asked.hud = coverVersion();
  asked.at = b;
  moveCard(canvasCard, b);
}

export function closeCard(): void {
  close();
}

/** The same reach controls on the Arm in hand and the Arm on the yard. */
export function openArm(b: HTMLButtonElement): void {
  if (S.tool !== LEAPFROG) return;
  const r = b.getBoundingClientRect();
  const ref = machineRef(LEAPFROG, gradeInHand(LEAPFROG));
  pick(ref, r.x, r.y, r.width, r.height, lastVia() === "touch" && sheetScreen() ? { foot: true } : hud);
}

/**
 * Pins the card of the area Select has marked beside it, a sheet for a finger: what is set on all of
 * it at once, its pieces' clocks (`clocks.ts`). Asked again with the card up, it is put away.
 */
export function openMarked(): boolean {
  const b = markBox();
  if (!b) return false;
  const ref = clockRef("marked");
  Object.assign(asked, { ref, joining: null, at: b, hud: coverVersion() });
  return pick(ref, b.x, b.y, b.w, b.h, lastVia() === "touch" && sheetScreen() ? { foot: true } : b.keep);
}

/**
 * Pins the card of the member's designs: beside the area Select has marked, where one is, else beside the
 * depot; a sheet for a finger.
 */
export function openDesigns(): boolean {
  const [dx, dy] = S.world.land.depot;
  const b = markBox() ?? tileBox(dx, dy);
  Object.assign(asked, { ref: DESIGNS_REF, joining: null, at: b, hud: coverVersion() });
  return pick(DESIGNS_REF, b.x, b.y, b.w, b.h, lastVia() === "touch" && sheetScreen() ? { foot: true } : b.keep);
}

let lastKey = "";
// The click on release can change the print. Read its key when we can draw
// it, or the next change back (such as reopening a crate) looks unchanged.
const refreshPrint = unheld(() => {
  const key = cardKey(shown()?.ref ?? null);
  if (key === lastKey || clockBusy() || sharesBusy()) return;
  if (document.activeElement?.matches(".k-info select:is(:open, :active)")) return;
  lastKey = key;
  keepClock(refresh);
  keepStatusRoom();
});

export function refreshCard(): void {
  feedClock();
  feedShares();
  refreshPrint();
}

type Pan = (dx: number, dy: number) => void;

const sheetTileY = (style: CSSStyleDeclaration) => (Number.parseFloat(style.getPropertyValue("--sheet-top")) || 0) + 16;

/** A route brings the camera as well as a card. Frame the dock where followCards would lift
 * it before showing the sheet. Otherwise its buttons can move under a tap on the way home. */
export function openDockCard(x: number, y: number, pan: Pan): void {
  if (lastVia() === "touch" && sheetScreen())
    pan(0, sheetTileY(getComputedStyle(document.body)) - toPage(x * TILE, y * TILE).y);
  openCard(x, y);
}

type Scale = (z: number) => void;

/** At the first tap, fit both ends clear of the books and the hand. Zoom
 * about the actual touch so a second tap there still builds on that tile.
 * At the edge the player can pan the rest, keeping the tiles big enough to tap. */
export function frameArmAim(x: number, y: number, scale: (z: number, about: At) => void): void {
  if (!S.aim || !sheetScreen()) return;
  const vertical = (S.dir & 1) !== 0;
  const mid = vertical ? y : x;
  const cross = vertical ? x : y;
  let left = 0;
  let right = vertical ? window.innerHeight : window.innerWidth;
  // Fika's question mark extends above the cat and can cover the pickup
  // on a phone once the second column of books is out of the way.
  const boxes = [...yardCardBoxes()];
  if (window.matchMedia(PHONE).matches) {
    const ask = document.querySelector("#cat.new .ask")?.getBoundingClientRect();
    if (ask?.width) boxes.push({ x: ask.left, y: ask.top, w: ask.width, h: ask.height });
  }
  for (const box of boxes) {
    const start = vertical ? box.x : box.y;
    if (cross < start || cross > start + (vertical ? box.w : box.h)) continue;
    const edge = vertical ? box.y : box.x;
    const end = edge + (vertical ? box.h : box.w);
    if (end < mid) left = Math.max(left, end);
    if (edge > mid) right = Math.min(right, edge);
  }
  const base = onPage({ x: S.aim.x, y: S.aim.y, w: 1, h: 1 });
  const a = vertical ? base.y : base.x;
  const back = pickupInHand();
  const drop = reachInHand() + 1;
  const low = a - (S.dir < 2 ? back : drop) * base.w;
  const high = a + (1 + (S.dir < 2 ? drop : back)) * base.w;
  const fit = Math.min((mid - left - 4) / (mid - low), (right - mid - 4) / (high - mid));
  if (fit < 1 && base.w > 24) scale(S.view.z * Math.max(24 / base.w, fit), { x, y });
}

/** A quiet message line is clear ground above the build strip. */
function groundBelow(floor: number): number {
  return document.querySelector("#hand.quiet")
    ? (document.getElementById("dock")?.getBoundingClientRect().top ?? floor)
    : floor;
}

/** Make room once, for both sets of choices. The two distances can then
 * change under a still pointer without moving the card or the yard. */
function frameArm(card: HTMLElement, pan: Pan, scale: Scale): (() => void) | undefined {
  const sheet = card.classList.contains("sheet");
  const frame = card.getBoundingClientRect();
  const style = getComputedStyle(document.body);
  const top = (Number.parseFloat(style.getPropertyValue(sheet ? "--sheet-top" : "--toph")) || 0) + 2 * GAP;
  const floor = window.innerHeight - (Number.parseFloat(style.getPropertyValue("--sheet-floor")) || 0);
  // Limit how far the camera zooms out for a tall sheet. A full-height
  // sheet would otherwise leave the entire Arm only a few pixels wide.
  const bottom = sheet
    ? floor - Math.min(frame.height, window.innerHeight / 3)
    : Number.parseFloat(style.getPropertyValue("--handt")) || floor;
  const first = askedBox();
  // On a phone the side column and Fika stand at opposite ends of the sheet.
  const cat = sheet ? document.getElementById("cat")?.getBoundingClientRect() : undefined;
  const left = sheet ? (cat?.right ?? 0) + GAP / 2 : 2 * GAP;
  const right = sheet ? frame.width - GAP / 2 : window.innerWidth - 2 * GAP;
  const below = bottom - GAP;
  const fits = first.x >= left && first.y >= top && first.x + first.w <= right && first.y + first.h <= below;
  const beside = first.x + first.w <= frame.left || first.x >= frame.right;
  if (fits && (sheet ? first.y + first.h <= frame.top : beside)) return;

  const cam = S.cam;
  const before = { ...cam, z: S.view.z };
  const across = right - left - (sheet ? 0 : frame.width + GAP);
  const ratio = Math.min(1, across / first.w, (below - top) / first.h);
  if (ratio < 1) scale(before.z * ratio);
  const run = askedBox();
  // Keep the base where it was pressed if there is room. At a zoom step
  // the top left of the yard stays fixed, so anchor the base again.
  const cx = first.x + first.w / 2;
  const cy = first.y + first.h / 2;
  const edge = left + (!sheet && cx > window.innerWidth / 2 ? frame.width + GAP : 0);
  const x = Math.max(edge, Math.min(cx - run.w / 2, edge + across - run.w));
  // Keep the side that was clear of the press. In particular a tap near
  // the tools leaves the Arm below a top sheet, not under its buttons.
  const row = card.classList.contains("top")
    ? Math.max(floor - run.h - 2 * GAP, (frame.bottom + groundBelow(floor) - run.h) / 2)
    : top;
  const y = sheet ? row : Math.max(top, Math.min(cy - run.h / 2, below - run.h));
  pan(x - run.x, y - run.y);
  const framed = askedBox();
  let spot = framed;
  if (sheet && first.keep?.partner) {
    // A short sheet can give up one end. Keep the sweep and the tap
    // together as one span so neither disappears behind the controls.
    const tap = first.keep.partner;
    const y = Math.min(tap.y, framed.y);
    const h = Math.max(tap.y + tap.h, framed.y + framed.h) - y;
    const partner = { x: framed.x, y, w: framed.w, h };
    spot = { ...framed, keep: { ...hud, partner } };
  }
  asked.at = spot;
  asked.hud = coverVersion();
  moveCard(canvasCard, spot);
  const { w, h, z, dpr } = S.view;
  const lifted = { ...cam };
  return () => {
    if (cam !== S.cam || cam.x !== lifted.x || cam.y !== lifted.y) return;
    if (z !== S.view.z || dpr !== S.view.dpr || w !== S.view.w || h !== S.view.h) return;
    scale(before.z);
    const k = S.view.z / S.view.dpr;
    pan((cam.x - before.x) * k, (cam.y - before.y) * k);
  };
}

/** Move a covered piece into the space left by the sheet. Keep both
 * ends together when they fit and favour the far end otherwise. */
export function followCards(pan: Pan, scale: Scale): void {
  let was = -1;
  let returnView: (() => void) | undefined;
  const own = scope();
  watch(() => {
    // Pinning a hovered piece adds its buttons without changing its print.
    // Measure that first status before Rotate can replace it with a shorter one.
    keepStatusRoom();
    const now = S.picked;
    if (now === was) return;
    S.cartOrder = null;
    S.dockQueueReceipt = null;
    was = now;
    if (now < 0) returnView?.();
    returnView = undefined;
    if (now < 0) return;
    sfx.tap();
    own.frame(() => {
      if (S.picked !== now) return;
      if (S.world.kind[now] === LEAPFROG) {
        const card = document.querySelector<HTMLElement>(".k-info.pinned");
        if (card) returnView = frameArm(card, pan, scale);
        return;
      }
      const sheet = document.querySelector(".k-info.sheet");
      if (!sheet) return;
      const width = S.world.land.w;
      const box = () =>
        asked.joining && asked.ref === tileRef(now)
          ? askedBox()
          : tileBox(now % width, Math.floor(now / width), tileRef(now));
      const here = box();
      const other = here.keep?.partner;
      const first = Math.min(here.y, other?.y ?? here.y);
      const last = Math.max(here.y + here.h, other ? other.y + other.h : 0);
      const style = getComputedStyle(document.body);
      const top = Number.parseFloat(style.getPropertyValue("--sheet-top")) || 0;
      const floor = window.innerHeight - (Number.parseFloat(style.getPropertyValue("--sheet-floor")) || 0);
      const end = groundBelow(floor);
      const r = sheet.getBoundingClientRect();
      if (first >= top && last <= end && (last <= r.top || first >= r.bottom)) return;
      // Keep the edge chosen for the opening press. If there's no
      // ground above the card, use the quiet strip below it.
      const below = here.y + here.h / 2 >= top + r.height || floor - top - r.height < here.h + GAP;
      const ground = (below ? end : floor) - top - r.height;
      const both = last - first + GAP <= ground;
      const subject = other ?? here;
      const span = both ? last - first : subject.h;
      const inset = Math.min(2 * GAP, (ground - span) / 2);
      const y = below ? end - span - inset : top + inset;
      const cam = S.cam;
      const before = cam.y;
      pan(0, y - (both ? first : subject.y));
      moveCard(canvasCard, box());
      // When the order returns it would cover the piece we just lifted.
      // Put it back unless the player has moved, zoomed or changed yards.
      if (!other && before !== cam.y && style.getPropertyValue("--sheet-top") === style.getPropertyValue("--toph")) {
        const { x, y: lifted } = cam;
        const { z, dpr, w, h } = S.view;
        returnView = () => {
          if (cam !== S.cam || cam.x !== x || cam.y !== lifted) return;
          if (z === S.view.z && dpr === S.view.dpr && w === S.view.w && h === S.view.h)
            pan(0, ((lifted - before) * z) / dpr);
        };
      }
    });
  });
}
