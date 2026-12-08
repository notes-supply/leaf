import { framesOf } from "@sequoia-leaf/figures/sprites.ts";
import {
  canvasCard,
  close,
  deck,
  hold,
  onCard,
  pick as pickCard,
  point,
  show,
  surface,
  type Via,
} from "@sequoia-leaf/kit/card.ts";
import { LONG_PRESS } from "@sequoia-leaf/kit/press.ts";
import { unlock } from "@sequoia-leaf/kit/sound.ts";
import { countOn, isRackItem, type RackItem, type RunView, type Spot } from "@sequoia-leaf/raid";

import { unitUnder } from "./fightview.ts";
import { BENCH_H, BENCH_X, BENCH_Y, GAP } from "./geometry.ts";
import { type Gesture, type HandEvent, handStep, type Held, IDLE, type Marks, marksOf, tapOf } from "./gesture.ts";
import { type Aim, aimKey, commandOf } from "./making.ts";
import { hop, type Pawn, pawnAt, pawns, spotAt, spotOfPawn, spotXY } from "./pawns.ts";
import { boardFull, foeAt, heldUnder } from "./scene.ts";
import { snd } from "./sounds.ts";
import { artPx, boardToPage, toBoard, V } from "./stage.ts";
import { doNow, doOrAsk, onNotes, S } from "./state.ts";
import { dropRef, foeRef, itemRef, pieceRef, unitRef } from "./ui/cards.ts";
import { hearMade, hearRack, paintRack, rackSlot, registerDrop, seenNow } from "./ui/drop.ts";
import { aimShop, fillMeltHint, fillShopHint, hearFed, shopCommand } from "./ui/feedtarget.ts";
import { toggleRack } from "./ui/rackfold.ts";

interface Press {
  held: Held | null;
  x: number;
  y: number;
  touch: boolean;
  moved: boolean;
  asked: boolean;
  timer: number;
}

const presses = new Map<number, Press>();
let gesture: Gesture = IDLE;
let canvas: HTMLCanvasElement | null = null;
let restKey = "";

export const planning = (): boolean =>
  S.screen.at === "plan" && S.run?.stage.phase === "plan" && S.run.stage.picks.length === 0;

const placeOfPawn = (id: number): Spot | null => spotOfPawn(pawns.get(id));
const sameSpot = (a: Spot, b: Spot): boolean => a.on === b.on && a.at === b.at;

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

function pageBox(x: number, y: number, tall: number): Box {
  const top = boardToPage(x - 9, y - tall - 8);
  const px = artPx();
  return { x: top.x, y: top.y, w: 18 * px, h: (tall + 12) * px };
}

function hand(ev: HandEvent): void {
  gesture = handStep(gesture, ev);
  const carried = gesture.at === "dragging" ? gesture : null;
  document.body.classList.toggle("dragging", carried !== null);
  document.body.classList.toggle("selling", carried?.held.what === "pawn");
  document.body.classList.toggle("melting", carried?.held.what === "item");
  document.body.classList.toggle(
    "sell-hot",
    (carried?.held.what === "pawn" || carried?.held.what === "item") && carried.shop,
  );
}

let marked: { g: Gesture; run: RunView | null; seen: string; marks: Marks } | null = null;
export function handMarks(): Marks {
  const held = gesture.at === "idle" ? null : gesture.held;
  if (held?.what === "item" && (!S.run || countOn(S.run.rack, held.item) === 0)) unpick();
  const seen = seenNow(S.run);
  const key = `${aimKey(seen.aim)}|${seen.item ?? ""}`;
  if (marked?.g !== gesture || marked.run !== S.run || marked.seen !== key) {
    marked = { g: gesture, run: S.run, seen: key, marks: marksOf(gesture, S.run, seen) };
    paintRack(S.run, marked.marks);
  }
  return marked.marks;
}

export function unpick(): void {
  const was = gesture.at === "dragging";
  hand({ e: "clear" });
  if (was) {
    show(null);
    hold(false);
  }
  close(canvasCard);
}

const pawnBox = (p: Pawn): Box => pageBox(p.x, p.y, framesOf(p.kind).tall);

function boardBox(): Box {
  const top = boardToPage(BENCH_X, -GAP);
  return { x: top.x, y: top.y, w: window.innerWidth - top.x, h: (BENCH_Y + BENCH_H + GAP) * artPx() };
}

function aimBox(aim: Aim): Box | null {
  if ("piece" in aim) {
    const p = pawns.get(aim.piece);
    return p ? pawnBox(p) : null;
  }
  const r = rackSlot(aim.rack)?.getBoundingClientRect();
  return r ? { x: r.left, y: r.top, w: r.width, h: r.height } : null;
}

function pin(ref: string, box: Box, via: Via, side = false): void {
  if (via !== "key" && !side) pickCard(ref, box.x, box.y, box.w, box.h);
  else deck.press(ref, box, via, canvasCard, side);
}

function pick(held: Held, via: Via = "touch"): void {
  unpick();
  hand({ e: "pick", held });
  if (held.what === "pawn") {
    snd.lift();
    if (via === "mouse") pin(pieceRef(held.id), boardBox(), via);
  } else if (held.what === "item") {
    const box = aimBox({ rack: held.item });
    if (box && via !== "touch") pin(itemRef(held.item, true), box, via, true);
    snd.tap();
  }
}

function aimTip(item: RackItem, aim: Aim, via: Via): void {
  const run = S.run;
  const ref = dropRef(item, aim);
  if (run && deck.pinned() === ref) {
    const command = commandOf(run, item, aim);
    unpick();
    if (command) doOrAsk(command);
    return;
  }
  const box = aimBox(aim);
  if (box) pin(ref, box, via, "rack" in aim);
  snd.tap();
}

function tapItem(held: Extract<Held, { what: "item" }>, via: Via): void {
  const does = tapOf(gesture, handMarks().pairs, { rack: held.item });
  if (does === "down") unpick();
  else if (does === "aim" && gesture.at === "picked" && gesture.held.what === "item")
    aimTip(gesture.held.item, { rack: held.item }, via);
  else pick(held, via);
}

function startDrag(run: RunView, held: Held, pointer: number, at: { x: number; y: number }): void {
  close();
  hold(true);
  if (held.what === "item") {
    toggleRack(false);
    fillMeltHint(held.item);
  } else fillShopHint(run, held.what === "pawn" ? placeOfPawn(held.id) : null);
  hand({ e: "clear" });
  hand({ e: "carry", pointer, held, x: at.x, y: at.y });
  snd.lift();
}

function aimAt(run: RunView, e: PointerEvent): Aim | null {
  const slot = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>("#rack [data-item]");
  if (slot) {
    const rack = slot.dataset.item;
    return isRackItem(rack) && handMarks().pairs.includes(rack) ? { rack } : null;
  }
  const b = toBoard(e.clientX, e.clientY);
  const p = pawnAt(run, b.x, b.y);
  return p ? { piece: p.id } : null;
}

function whileDragging(run: RunView, e: PointerEvent, carried: Extract<Gesture, { at: "dragging" }>): void {
  const b = toBoard(e.clientX, e.clientY);
  const shop = document.elementFromPoint(e.clientX, e.clientY)?.closest("#shop") != null;
  const aim = carried.held.what === "item" && !shop ? aimAt(run, e) : null;
  hand({ e: "move", pointer: carried.pointer, x: b.x, y: b.y, over: shop ? null : spotAt(b.x, b.y), aim, shop });
  aimShop(e, shop);
  if (carried.held.what !== "item" || aimKey(aim) === aimKey(carried.aim)) return;
  const box = aim ? aimBox(aim) : null;
  if (aim && box) show(dropRef(carried.held.item, aim), box.x, box.y, box.w, box.h, "rack" in aim);
  else show(null);
}

function drop(run: RunView, e: PointerEvent, held: Held): void {
  const b = toBoard(e.clientX, e.clientY);
  const under = document.elementFromPoint(e.clientX, e.clientY);
  const overShop = under?.closest("#shop") != null;
  const spot = overShop ? null : spotAt(b.x, b.y);
  if (held.what === "item") {
    dropItem(run, e, held.item, overShop);
    return;
  }
  unpick();
  if (held.what === "pawn") {
    const p = pawns.get(held.id);
    const from = placeOfPawn(held.id);
    if (!p || !from) return;
    p.x = b.x;
    p.y = b.y + 6;
    if (overShop) {
      const done = doNow(shopCommand(from));
      if (!done?.ok) hop(p, spotXY(from), 0.2, 6);
      return;
    }
    const done = spot && !sameSpot(spot, from) ? doNow({ do: "move", from, to: spot }) : undefined;
    if (done?.ok) return;
    if (done && spot?.on === "board") boardFull.at = V.t;
    hop(p, spotXY(from), 0.2, 6);
    if (done !== null) snd.place();
    return;
  }
  if (held.what === "offer") {
    if (!overShop || under?.closest(`[data-offer="${held.at}"]`)) buyTo(held.at, spot);
    return;
  }
}

function dropItem(run: RunView, e: PointerEvent, item: RackItem, overShop: boolean): void {
  const aim = overShop ? null : aimAt(run, e);
  unpick();
  if (overShop) {
    doNow({ do: "melt", item });
    return;
  }
  const command = aim ? commandOf(run, item, aim) : null;
  if (command) doOrAsk(command);
}

function buyTo(offer: number, spot: Spot | null): void {
  const done = doNow({ do: "buy", offer });
  if (!done?.ok || !spot) return;
  const bought = done.notes.find((n) => n.t === "bought");
  const merged = done.notes.some((n) => n.t === "merged");
  if (bought?.t !== "bought" || !bought.to || merged || sameSpot(bought.to, spot)) return;
  const moved = doNow({ do: "move", from: bought.to, to: spot });
  if (moved && !moved.ok && spot.on === "board") boardFull.at = V.t;
}

const viaOf = (e: PointerEvent): Via => (e.pointerType === "mouse" ? "mouse" : "touch");

function tap(run: RunView, held: Held | null, e: PointerEvent): void {
  const b = toBoard(e.clientX, e.clientY);
  const picked = gesture.at === "picked" ? gesture.held : null;
  const via = viaOf(e);
  if (held?.what === "offer") {
    unpick();
    doNow({ do: "buy", offer: held.at });
    return;
  }
  if (held?.what === "item") {
    tapItem(held, via);
    return;
  }
  if (held?.what === "pawn") {
    const here = placeOfPawn(held.id);
    if (!here) return;
    if (picked?.what === "item") {
      aimTip(picked.item, { piece: held.id }, via);
      return;
    }
    const from = picked?.what === "pawn" ? placeOfPawn(picked.id) : null;
    const same = picked?.what === "pawn" && picked.id === held.id;
    unpick();
    if (from && !same && via === "touch") doNow({ do: "move", from, to: here });
    else if (!same) pick(held, via);
    return;
  }
  const spot = spotAt(b.x, b.y);
  if (picked?.what === "pawn" && spot) {
    const from = placeOfPawn(picked.id);
    unpick();
    if (from) {
      const done = doNow({ do: "move", from, to: spot });
      if (done && !done.ok && spot.on === "board") boardFull.at = V.t;
    }
    return;
  }
  unpick();
  if (!showStranger(run, b.x, b.y, true)) close();
}

function showStranger(run: RunView, x: number, y: number, pinned: boolean): boolean {
  const found = strangerAt(run, x, y);
  if (!found) return false;
  if (pinned) pickCard(found.ref, found.box.x, found.box.y, found.box.w, found.box.h);
  else point(found.ref, found.box.x, found.box.y, found.box.w, found.box.h);
  return true;
}

function strangerAt(
  run: RunView,
  x: number,
  y: number,
): { ref: string; box: { x: number; y: number; w: number; h: number } } | null {
  if (S.screen.at === "fight" || S.screen.at === "after") {
    const u = unitUnder(x, y);
    return u ? { ref: unitRef(u.unit.id), box: pageBox(u.x, u.y, framesOf(u.unit.kind).tall) } : null;
  }
  const foe = foeAt(run, x, y);
  if (!foe) return null;
  return {
    ref: foeRef(foe.seat),
    box: { ...boardToPage(x - 9, y - 22), w: 18 * artPx(), h: 30 * artPx() },
  };
}

function cardUnder(
  run: RunView,
  x: number,
  y: number,
): { ref: string; box: { x: number; y: number; w: number; h: number } } | null {
  const held = heldUnder(run, x, y);
  if (held) {
    const top = boardToPage(held.x, held.y);
    const px = artPx();
    return { ref: itemRef(held.item), box: { x: top.x, y: top.y, w: held.w * px, h: held.h * px } };
  }
  const fighting = S.screen.at === "fight" || S.screen.at === "after";
  const own = fighting ? null : pawnAt(run, x, y);
  if (own) return { ref: pieceRef(own.id), box: pawnBox(own) };
  return strangerAt(run, x, y);
}

function rest(run: RunView, e: PointerEvent): void {
  if (e.target !== canvas) {
    if (restKey) {
      restKey = "";
      point(null, 0, 0);
    }
    return;
  }
  const b = toBoard(e.clientX, e.clientY);
  const under = cardUnder(run, b.x, b.y);
  const own = planning() && under?.ref.startsWith("piece:");
  const cursor = own ? "grab" : under ? "help" : "default";
  if (canvas && canvas.style.cursor !== cursor) canvas.style.cursor = cursor;
  const key = under?.ref ?? "";
  if (key === restKey) return;
  restKey = key;
  if (under) point(under.ref, under.box.x, under.box.y, under.box.w, under.box.h);
  else point(null, 0, 0);
}

function down(e: PointerEvent): void {
  unlock();
  if (e.pointerType === "mouse" && e.button !== 0) return;
  const run = S.run;
  const target = e.target instanceof Element ? e.target : null;
  if (!run || !target || onCard(target)) return;
  let held: Held | null = null;
  const offerEl = target.closest<HTMLElement>("[data-offer]");
  const itemEl = target.closest<HTMLElement>("[data-item]");
  if (offerEl && planning()) {
    const at = Number(offerEl.dataset.offer);
    const kind = run.stall[at];
    if (kind) held = { what: "offer", at, kind };
  } else if (itemEl && planning()) {
    const item = itemEl.dataset.item;
    if (isRackItem(item) && countOn(run.rack, item) > 0) held = { what: "item", item };
  } else if (target === canvas) {
    const b = toBoard(e.clientX, e.clientY);
    const p = planning() ? pawnAt(run, b.x, b.y) : null;
    if (p) held = { what: "pawn", id: p.id };
  } else {
    if (gesture.at === "picked" && !target.closest("#shop, #rack")) unpick();
    return;
  }
  const touch = e.pointerType !== "mouse";
  const press: Press = { held, x: e.clientX, y: e.clientY, touch, moved: false, asked: false, timer: 0 };
  presses.set(e.pointerId, press);
  if (touch) {
    const onTable = target === canvas;
    press.timer = window.setTimeout(() => {
      if (presses.get(e.pointerId) !== press || press.moved || !S.run) return;
      press.asked = true;
      if (!onTable) return;
      const b = toBoard(press.x, press.y);
      const under = cardUnder(S.run, b.x, b.y);
      if (under) pickCard(under.ref, under.box.x, under.box.y, under.box.w, under.box.h);
    }, LONG_PRESS);
  }
}

function moveTo(e: PointerEvent): void {
  const run = S.run;
  if (!run) return;
  const press = presses.get(e.pointerId);
  if (press && !press.moved) {
    const far = Math.hypot(e.clientX - press.x, e.clientY - press.y);
    if (far > (press.touch ? 9 : 5)) {
      press.moved = true;
      window.clearTimeout(press.timer);
      if (press.held && !press.asked && gesture.at !== "dragging")
        startDrag(run, press.held, e.pointerId, toBoard(e.clientX, e.clientY));
    }
  }
  if (gesture.at === "dragging") {
    if (gesture.pointer === e.pointerId) whileDragging(run, e, gesture);
  } else if (!press && e.pointerType === "mouse") rest(run, e);
}

function up(e: PointerEvent): void {
  const run = S.run;
  const was = presses.get(e.pointerId);
  presses.delete(e.pointerId);
  if (!was) return;
  window.clearTimeout(was.timer);
  if (was.touch) lifted.at = e.timeStamp;
  if (!run) return;
  if (gesture.at === "dragging") {
    if (gesture.pointer === e.pointerId) drop(run, e, gesture.held);
    return;
  }
  if (was.asked || was.moved) return;
  if (was.held || e.target === canvas) tap(run, was.held, e);
}

const lifted = { at: -1e9 };

function clicked(e: MouseEvent): void {
  if (e.detail !== 0 && e.timeStamp - lifted.at < 400 && onCard(e.target)) {
    e.stopPropagation();
    e.preventDefault();
    return;
  }
  if (e.detail !== 0 || !planning() || !(e.target instanceof Element)) return;
  const offer = e.target.closest<HTMLElement>("[data-offer]");
  if (offer) doNow({ do: "buy", offer: Number(offer.dataset.offer) });
  const item = e.target.closest<HTMLElement>("#rack [data-item]")?.dataset.item;
  if (isRackItem(item) && S.run && countOn(S.run.rack, item) > 0) tapItem({ what: "item", item }, "key");
}

function cancel(id?: number): void {
  for (const [at, press] of presses) {
    if (id !== undefined && id !== at) continue;
    window.clearTimeout(press.timer);
    presses.delete(at);
  }
  const carrying = gesture.at === "dragging" && (id === undefined || gesture.pointer === id);
  if (carrying) unpick();
}

export function letGoHand(): boolean {
  const held = gesture.at !== "idle" || presses.size > 0;
  cancel();
  unpick();
  return held;
}

export const handHooks: { paused: () => boolean } = { paused: () => false };

export function openHand(view: HTMLCanvasElement): void {
  canvas = view;
  // A press on the table is the hand's to read: the cards do not put themselves away for it.
  surface(view);
  window.addEventListener("pointerdown", (e) => {
    if (!handHooks.paused()) down(e);
  });
  window.addEventListener("pointermove", moveTo);
  window.addEventListener("pointerup", up);
  window.addEventListener("pointercancel", (e) => cancel(e.pointerId));
  window.addEventListener("blur", () => cancel());
  window.addEventListener("keydown", () => {
    unlock();
  });
  document.addEventListener("click", clicked, true);
  registerDrop(unpick);
  onNotes(hearMade);
  onNotes(hearRack);
  onNotes(hearFed);
}

export function grab(id: number | null, at?: { x: number; y: number }): void {
  const run = S.run;
  unpick();
  if (!run || id === null) return;
  const where = at ?? { x: 0, y: 0 };
  startDrag(run, { what: "pawn", id }, -1, where);
  if (at) hand({ e: "move", pointer: -1, x: at.x, y: at.y, over: spotAt(at.x, at.y), aim: null, shop: false });
}
export function tapPawn(id: number): void {
  if (S.run) pick({ what: "pawn", id });
}
export function hover(item: RackItem, aim: Aim): void {
  const run = S.run;
  const box = aimBox(aim);
  if (!run || countOn(run.rack, item) === 0 || !box) return;
  unpick();
  const at = toBoard(box.x + box.w / 2, box.y + box.h / 2);
  startDrag(run, { what: "item", item }, -1, at);
  hand({ e: "move", pointer: -1, x: at.x, y: at.y, over: null, aim, shop: false });
  show(dropRef(item, aim), box.x, box.y, box.w, box.h, "rack" in aim);
}
export function overStall(item: RackItem): void {
  const run = S.run;
  const shop = document.getElementById("shop")?.getBoundingClientRect();
  if (!run || countOn(run.rack, item) === 0 || !shop) return;
  unpick();
  const at = toBoard(shop.left + shop.width / 2, shop.top + shop.height / 2);
  startDrag(run, { what: "item", item }, -1, at);
  hand({ e: "move", pointer: -1, x: at.x, y: at.y, over: null, aim: null, shop: true });
}
