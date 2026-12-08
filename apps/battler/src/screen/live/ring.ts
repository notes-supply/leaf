import { beatAt, drawStanding, framesOf, hoverAt, nameOf } from "@sequoia-leaf/figures/sprites.ts";
import { link } from "@sequoia-leaf/kit/card.ts";
import { el } from "@sequoia-leaf/kit/dom.ts";
import { type Ctx, makeCanvas } from "@sequoia-leaf/kit/util.ts";
import { catalogOf, pieces, rackName, type RunView } from "@sequoia-leaf/raid";
import type { FigureId } from "@sequoia-leaf/raid/content/figures.ts";
import type { Offer, RingItem } from "@sequoia-leaf/raid/sitting/sitting.ts";
import type { SittingView } from "@sequoia-leaf/raid/sitting/view.ts";

import { heldPic } from "../art/icons.ts";
import { fly } from "../fx.ts";
import { BOARD_W, type Pt } from "../geometry.ts";
import { drawHeld, heldRow, heldTop } from "../held.ts";
import { hop, pawns, spotOfPawn, spotXY } from "../pawns.ts";
import { fadePawns, standAlso } from "../scene.ts";
import { snd } from "../sounds.ts";
import { artPx, boardSpot, boardToPage, type Standing, toBoard, V } from "../stage.ts";
import { figureRef } from "../ui/refs.ts";
import { closeUp, figureBox, focusAfter, ringMoves, stacking, turnOf } from "./reads.ts";

const RING = { x: BOARD_W / 2, y: 40, rx: 76, ry: 30, turn: (2 * Math.PI) / 60, forward: false };
const FRONT = 60;
const DEEPEST = 30;
const SHALLOWEST = 18;
const DIMMED = 0.45;
const HEADROOM = 30;
const CLOSE = 5;
const ARRIVE = 0.45;

const R: {
  box: HTMLElement | null;
  take: ((offer: number) => void) | null;
  view: () => SittingView | null;
  now: () => number;
  up: () => boolean;
  room: number | null;
  at: number[];
  came: number;
  was: readonly Offer[];
  buttons: HTMLButtonElement[];
  lastT: number;
  turned: number;
  held: number | null;
} = {
  box: null,
  take: null,
  view: () => null,
  now: () => 0,
  up: () => false,
  room: null,
  at: [],
  came: -9,
  was: [],
  buttons: [],
  lastT: 0,
  turned: 0,
  held: null,
};

const standing = (ring: readonly Offer[]): number[] => ring.flatMap((o, i) => (o.by === null ? [i] : []));
function spotOf(i: number): { x: number; y: number; left: boolean } {
  const a = R.turned + (R.at[i] ?? 0);
  return { x: RING.x + Math.cos(a) * RING.rx, y: RING.y + Math.sin(a) * RING.ry, left: Math.sin(a) > 0 };
}
function spotsAround(ring: readonly Offer[]): Map<number, number> {
  const left = standing(ring);
  return new Map(left.map((i, k) => [i, -Math.PI / 2 + (2 * Math.PI * k) / Math.max(1, left.length)]));
}

const flyers = new Map<string, { pic: HTMLCanvasElement; feet: number }>();
function flyerOf(kind: FigureId, item: RingItem): { pic: HTMLCanvasElement; feet: number } {
  const key = `${kind}:${item}`;
  const had = flyers.get(key);
  if (had) return had;
  const f = framesOf(kind);
  const held = heldPic(item);
  const feet = f.ay + 2;
  const { c, g } = makeCanvas(Math.max(f.w, held.width), heldTop(feet, false) + held.height, true);
  g.drawImage(f.idle[0], Math.round(c.width / 2) - f.ax, feet - 2 - f.ay);
  drawHeld(g, heldRow([item], c.width / 2, heldTop(feet, false)), 0, 0);
  const made = { pic: c, feet };
  flyers.set(key, made);
  return made;
}

export function buildRing(asks: {
  take: (offer: number) => void;
  view: () => SittingView | null;
  now: () => number;
  up: () => boolean;
}): void {
  R.box = el("div", "", { id: "live-ring", hidden: true, role: "group", "aria-label": "The carousel" });
  R.take = asks.take;
  R.view = asks.view;
  R.now = asks.now;
  R.up = asks.up;
  document.body.append(R.box);
  standAlso(drawRing);
  fadePawns(() => (RING.forward && R.room !== null && R.up() ? DIMMED : 1));
}

function fit(): void {
  const left = boardToPage(0, 0).x;
  const right = boardToPage(BOARD_W, 0).x;
  let top = 0;
  for (const id of ["hud", "live-players"]) {
    const r = document.getElementById(id)?.getBoundingClientRect();
    if (r && r.height > 0 && r.left < right && r.right > left) top = Math.max(top, r.bottom);
  }
  const back = Math.max(FRONT - 2 * DEEPEST, toBoard(0, top).y + HEADROOM);
  const front = Math.max(FRONT, back + 2 * SHALLOWEST);
  RING.ry = (front - back) / 2;
  RING.y = back + RING.ry;
  RING.forward = front > FRONT;
}

function layOut(view: SittingView, ring: readonly Offer[]): void {
  fit();
  const spots = spotsAround(ring);
  R.at = ring.map((_, i) => spots.get(i) ?? 0);
  R.came = V.t;
  R.was = ring;
  R.held = null;
  R.buttons = ring.map((offer, i) => {
    const button = el("button", "ring-offer", {
      type: "button",
      "data-ring": i,
      "aria-label": `${nameOf(catalogOf(view), offer.kind)}, holding ${rackName(catalogOf(view), offer.item)}`,
      onclick: () => {
        if (mineNow()) R.take?.(i);
      },
      onpointerenter: (e: Event) => {
        if (e instanceof PointerEvent && e.pointerType === "mouse") R.held = i;
      },
      onpointerleave: () => {
        if (R.held === i) R.held = null;
      },
    });
    link(button, figureRef(offer.kind), { acts: true });
    button.hidden = offer.by !== null;
    return button;
  });
  R.box?.replaceChildren(...R.buttons);
}

function mineNow(): boolean {
  const view = R.view();
  return view !== null && turnOf(view, R.now()).at === "choosing";
}

export function ringHeard(view: SittingView, was: SittingView | null): void {
  const box = R.box;
  if (!box) return;
  const { stage } = view;
  if (stage.at !== "carousel") {
    box.hidden = true;
    R.room = null;
    return;
  }
  box.hidden = false;
  fit();
  const moves = ringMoves(R.room, R.was, view.room, stage.ring);
  if (moves === "lay") {
    R.room = view.room;
    layOut(view, stage.ring);
    return;
  }
  for (const i of moves) {
    const offer = stage.ring[i];
    if (offer) flyOff(view, was?.run ?? null, offer, i);
    if (R.held === i) R.held = null;
  }
  const had = R.buttons.findIndex((b) => b === document.activeElement);
  R.was = stage.ring;
  R.buttons.forEach((b, i) => (b.hidden = stage.ring[i]?.by !== null));
  const keep = had < 0 ? null : focusAfter(stage.ring, had);
  if (keep !== null && keep !== had) R.buttons[keep]?.focus({ preventScroll: true });
}

function flyOff(view: SittingView, before: RunView | null, offer: Offer, i: number): void {
  const at = spotOf(i);
  if (offer.by === view.you && view.run) {
    const had = new Set(before ? pieces(before).map((p) => p.id) : []);
    const piece = pieces(view.run).find((p) => !had.has(p.id) && p.kind === offer.kind);
    const pawn = piece ? pawns.get(piece.id) : undefined;
    const spot = spotOfPawn(pawn);
    if (pawn && spot) {
      pawn.x = at.x;
      pawn.y = at.y;
      hop(pawn, spotXY(spot), 0.55, 26, true);
      snd.place();
      return;
    }
  }
  const row = offer.by === null ? null : document.querySelector(`#live-players [data-seat="${offer.by}"]`);
  const to = boardSpot(row) ?? { x: at.x, y: -20 };
  const { pic, feet } = flyerOf(offer.kind, offer.item);
  fly(pic, { x: at.x, y: at.y - feet + pic.height / 2 }, to, { dur: 0.7, arc: 28 });
}

export const ringMiddle = (): Pt => ({ x: RING.x, y: RING.y });

export function hideRing(): void {
  if (R.box) R.box.hidden = true;
  R.room = null;
}

const buttonBox = new WeakMap<HTMLButtonElement, { tx: number; ty: number; w: number; h: number; z: number }>();
const ringStyle = { mine: false };

function cachedButtonBox(button: HTMLButtonElement): { tx: number; ty: number; w: number; h: number; z: number } {
  let prev = buttonBox.get(button);
  if (!prev) {
    prev = { tx: Number.NaN, ty: Number.NaN, w: -1, h: -1, z: -1 };
    buttonBox.set(button, prev);
  }
  return prev;
}

function setButtonZ(button: HTMLButtonElement | undefined, z: number): void {
  if (!button) return;
  const prev = cachedButtonBox(button);
  if (prev.z === z) return;
  prev.z = z;
  button.style.zIndex = String(z);
}

function drawRing(g: Ctx): Standing[] {
  const view = R.view();
  const stage = view?.stage;
  if (!view || stage?.at !== "carousel" || !R.up() || R.room !== view.room) return [];
  const dt = Math.max(0, Math.min(0.1, V.t - R.lastT));
  R.lastT = V.t;
  const held = R.held !== null;
  if (!held) R.turned += dt * RING.turn;
  const spots = spotsAround(stage.ring);
  R.at = closeUp(R.at, spots, dt, held, CLOSE);
  const mine = turnOf(view, R.now()).at === "choosing";
  if (ringStyle.mine !== mine) {
    ringStyle.mine = mine;
    R.box?.classList.toggle("mine", mine);
  }
  const places = [...spots.keys()];
  const stack = stacking(places.map((i) => spotOf(i)));
  const out: Standing[] = [];
  for (let k = 0; k < places.length; k++) {
    const i = places[k];
    if (i === undefined) continue;
    setButtonZ(R.buttons[i], stack[k] ?? 0);
    const offer = stage.ring[i];
    if (offer) figureAt(g, view, offer, i, mine, out);
  }
  return out;
}

function figureAt(g: Ctx, view: SittingView, offer: Offer, i: number, mine: boolean, out: Standing[]): void {
  const s = spotOf(i);
  const k = Math.min(1, Math.max(0, (V.t - R.came - i * 0.04) / ARRIVE));
  const lift = (1 - k * k) * 30 + (mine ? Math.abs(Math.sin(V.t * 5 + i)) * 2 : 0);
  const hover = hoverAt(offer.kind, V.t, i / 9);
  placeButton(R.buttons[i], figureBox(s, framesOf(offer.kind).tall + hover, lift), artPx());
  if (k <= 0) return;
  const draw = (): void => {
    const shown = { hover, beat: beatAt(V.t, i / 9), left: s.left, lit: mine };
    drawStanding(g, catalogOf(view), offer.kind, V.bx + s.x, V.by + s.y - lift, "plain", shown);
    drawHeld(g, heldRow([offer.item], s.x, heldTop(s.y - lift, false)), V.bx, V.by);
  };
  out.push({ x: s.x, y: s.y, draw, top: () => {} });
}

function placeButton(button: HTMLButtonElement | undefined, box: ReturnType<typeof figureBox>, px: number): void {
  if (!button) return;
  const top = boardToPage(box.x, box.y);
  const tx = Math.round(top.x);
  const ty = Math.round(top.y);
  const w = Math.round(box.w * px);
  const h = Math.round(box.h * px);
  const prev = cachedButtonBox(button);
  if (prev.tx !== tx || prev.ty !== ty) {
    prev.tx = tx;
    prev.ty = ty;
    button.style.translate = `${tx}px ${ty}px`;
  }
  if (prev.w !== w) {
    prev.w = w;
    button.style.width = `${w}px`;
  }
  if (prev.h !== h) {
    prev.h = h;
    button.style.height = `${h}px`;
  }
}
