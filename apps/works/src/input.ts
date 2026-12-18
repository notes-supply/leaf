/**
 * Hands on the yard: the mouse, the keys, and fingers. With a mouse, pointing shows what would be
 * built and a click builds it; a drag with the belt lays a run, a drag with Select marks out an
 * area, and a drag with nothing in hand moves the view. With a finger, two fingers zoom and move the
 * view. Drag from your figure to walk, from anywhere else to pan. A buggy can be steered
 * from either side of the screen. So building is never done by accident: a tap aims, and a second tap (or the Build
 * button) builds; an area is marked by tapping two opposite corners.
 *
 * In their own yard the member is somebody (`figure/you.ts`): the walking keys walk them, and Space
 * brings the view back to them; with nothing in hand a tap or a click on the ground walks there (and
 * the view takes hold of them again), and one on a piece, a redwood or land for sale opens its card.
 * Moving the view lets go of them.
 *
 * With the interface put away (`bare.ts`), a press on the yard only moves the view: a tap or a click
 * that does not move it brings the interface back, and only the keys that look about are taken.
 */

import { at, BELT, LEAPFROG } from "@sequoia-leaf/factory";
import { point, shown, surface } from "@sequoia-leaf/kit/card.ts";
import { placeOf } from "@sequoia-leaf/kit/keyboard.ts";
import { forControl, heldAgain, typing } from "@sequoia-leaf/kit/keys.ts";
import { LONG_PRESS } from "@sequoia-leaf/kit/press.ts";
import { type Listen, type Scope, scope } from "@sequoia-leaf/kit/scope.ts";
import { unlock } from "@sequoia-leaf/kit/sound.ts";

import { petAt } from "./art/mill.ts";
import { bareHooks, isBare, toggleBare, unbare } from "./bare.ts";
import { cardScale, fitFloor, holdView, pan, pinchZoom, releaseRide, track, zoom } from "./camera.ts";
import { city } from "./city/state.ts";
import { tickPick } from "./country/pick.ts";
import { countryHome, countryPress, crossGate, mapShown, throughGate, toMap } from "./country/wired.ts";
import { callerAt } from "./events.ts";
import { Finger, type Held } from "./figure/finger.ts";
import { stepOthers } from "./figure/others.ts";
import { callTrap, outside as outOfGate } from "./figure/out.ts";
import { halt, steerYou, stepYou, walkTo, you, youAt } from "./figure/you.ts";
import { aimOf } from "./hand.ts";
import { WORKS_KEYS, type WorksAction } from "./keymap.ts";
import { activeYard } from "./outposts/active.ts";
import { isWhole } from "./plans.ts";
import { askedAt, onYard, pointSign, pressedSign, pressingNow, saleSigns } from "./press.ts";
import { lap, spent } from "./spent.ts";
import { S, tileAt, toPage, toYard } from "./state.ts";
import {
  aimAt,
  cancel,
  clearMark,
  confirm,
  dragEnd,
  dragLost,
  dragOver,
  flip,
  hold,
  keepAim,
  markEnd,
  markOver,
  markStart,
  paintAt,
  pickFrom,
  press,
  rotate,
  running,
  setTool,
  stepGrade,
  stepHistory,
  takeAway,
  tapBelt,
  unaim,
  undo,
} from "./tools.ts";
import { setWayIn } from "./tunnel.ts";
import { closeCard, frameArmAim, openCard, pointTile, stillPointer } from "./ui/card.ts";
import { openTools, refreshDock } from "./ui/dock.ts";
import { toggleBorders } from "./ui/hud.ts";
import { closePanel, togglePanel } from "./ui/panels.ts";
import { beyondYard, foldLadder } from "./ui/rungs.ts";
import { hasViews, toggleView } from "./ui/views.ts";
import { wheelSteps } from "./wheel.ts";

/** What input asks of the rest of the screen. */
export const inputHooks: {
  /** Somebody waiting at the gate was tapped: hand their order over. */
  caller: (order: number) => void;
  /** Escape or Enter while the letter is up. */
  letter: () => boolean;
  /** Whether a letter that must be read is up: it holds every key that acts in the world, and those that move you or the view (`READING`). */
  reading: () => boolean;
  /** Escape with nothing else to put away: the settings menu. */
  settings: () => void;
  /** Whether the settings menu is up: the yard takes no keys while it is. */
  settingsUp: () => boolean;
} = { caller: () => {}, letter: () => false, reading: () => false, settings: () => {}, settingsUp: () => false };

/** The places of the keys held down that walk the member, or move the view (`WORKS_KEYS.isDown`). */
const held = new Set<string>();

/**
 * How many times a walking key has gone down (not its repeats), or a finger begun to steer: a fresh
 * press is told from a key held by it (the trap's road, `figure/reins.ts`), however quickly it was let go
 * and pressed again.
 */
const presses = { n: 0 };
const last = { dx: 0, dy: 0, wheel: false, visitor: null as typeof city.walk };

/** A key that walks the member (or in a visit moves the view), held until it comes up. */
function moveView(e: KeyboardEvent): void {
  held.add(placeOf(e));
  if (!e.repeat) presses.n++;
  e.preventDefault();
}

/** The piece pointed at, or else the one last picked, is the tool in hand. */
function another(): void {
  const on =
    S.hover ?? (S.picked >= 0 ? { x: S.picked % S.world.land.w, y: Math.floor(S.picked / S.world.land.w) } : null);
  if (on) pickFrom(on.x, on.y);
}

/** What each action does: given the key, and which of the action's keys it is. */
const DOES: Readonly<Record<WorksAction, (e: KeyboardEvent, nth: number) => void>> = {
  up: moveView,
  left: moveView,
  down: moveView,
  right: moveView,
  home: (e) => {
    e.preventDefault();
    if (S.world.inside) fitFloor();
    else if (!countryHome()) holdView(true);
  },
  trap: callTrap,
  zoomIn: () => zoom(1),
  zoomOut: () => zoom(-1),
  map: toMap,
  borders: toggleBorders,
  bare: toggleBare,
  tool: (_, nth) => {
    const picked = openTools()[nth];
    if (picked !== undefined) setTool(S.tool === picked ? null : picked);
  },
  rotate,
  // A sorter sends to its other side.
  flip,
  // Through the grades the kind in hand may be built at.
  grade: stepGrade,
  another,
  remove: () => setTool(S.tool === "remove" ? null : "remove"),
  undo: (e) => {
    e.preventDefault();
    undo();
  },
  redo: (e) => {
    e.preventDefault();
    stepHistory("redo");
  },
  select: () => setTool(S.tool === "select" ? null : "select"),
  // With nothing marked, the map, once the yard has one.
  move: () => {
    if (S.mark && !S.group) hold("move");
    else if (hasViews()) toggleView("map");
  },
  paint: () => {
    if (S.mark && !S.group) hold("copy");
    else setTool(S.tool === "paint" ? null : "paint");
  },
  clear: clearMark,
  orders: () => togglePanel("orders"),
  board: () => togglePanel("board"),
  tier: () => togglePanel("tier"),
  research: () => togglePanel("research"),
  depot: () => toggleView("needs"),
  equipment: () => togglePanel("equipment"),
  back: (e) => escape(e, false),
};

/** Looking about: the walking keys (which move the view in a visit), zooming, the borders, and putting the interface away or back. */
const LOOKING: readonly WorksAction[] = [
  "up",
  "left",
  "down",
  "right",
  "zoomIn",
  "zoomOut",
  "map",
  "borders",
  "bare",
  "back",
];
/** What a visitor may do, who changes nothing: look about, and at the top yards. */
const LOOKS: ReadonlySet<WorksAction> = new Set([...LOOKING, "board"]);
/** What may be done with the interface put away (`bare.ts`), out of the gate or beyond the yard's rungs (`ui/rungs.ts`): look about, come back to your figure, call the trap, and bring it back. */
const BARE: ReadonlySet<WorksAction> = new Set([...LOOKING, "home", "trap"]);

/** Whether the yard's own building is to hand: not with the interface put away, out of the gate, or from the Site rung out. */
const building = (): boolean => !city.walk && !isBare() && !outOfGate() && !beyondYard();
/**
 * What may be done while a letter that must be read is up: look about (zoom, the town's rung, the
 * borders), and put it away. No key acts in the world under it: not the trap's, Space, building,
 * Undo or a panel. The walking keys are only noted as held: the way held is nothing while it is up
 * (`wayHeld`), and they move you once it is put away.
 */
const READING: ReadonlySet<WorksAction> = new Set([
  "up",
  "left",
  "down",
  "right",
  "zoomIn",
  "zoomOut",
  "borders",
  "back",
]);
/** Whether a key's action is done: under a letter only looking about; a visitor only looks about, and so does anyone with the building stepped back. */
const takes = (id: WorksAction): boolean =>
  (!inputHooks.reading() || READING.has(id)) &&
  (!S.visiting || LOOKS.has(id)) &&
  (building() ||
    BARE.has(id) ||
    (!!city.walk &&
      (id === "equipment" ||
        id === "depot" ||
        id === "orders" ||
        id === "board" ||
        id === "tier" ||
        id === "research")));

interface Down {
  id: number;
  x: number;
  y: number;
  sx: number;
  sy: number;
  moved: boolean;
  /**
   * What this press is doing: moving the view, taking things away (the spade, or the right button),
   * or whatever the hand holds a drag for (a run of belt, a stroke of the brush, an area being
   * marked: `hand.ts`, which ends with the hand), or nothing yet.
   */
  doing: "pan" | "take" | "hand" | "none";
  finger: boolean;
  last: { x: number; y: number };
  /** A finger's wait to ask what it rests on (`LONG_PRESS`): let go of as the press moves, ends or gives way to another. */
  readonly hold: Scope;
  /** A finger that steers you, as a key held, while it is the only one down (`figure/finger.ts`). */
  steer: Finger | null;
}
/** The presses on the yard, each by its pointer: one is only ever ended by its own pointer's events. */
const downs = new Map<number, Down>();
let pinch: { d: number; cx: number; cy: number } | null = null;

/** Where the mouse is on the page while it is over the yard: what it is over is worked out again as the yard moves under it. */
let mouse: { x: number; y: number } | null = null;
/** The mouse is over a tile, having moved there or had the yard move under it: the hand aims there, and what is there is pointed at. */
function hoverOn(t: { x: number; y: number }): void {
  if (S.hover && S.hover.x === t.x && S.hover.y === t.y) return;
  S.hover = t;
  if (S.hand.is !== "idle" && !running()) {
    aimAt(t.x, t.y);
    refreshDock();
  }
}

/**
 * A tap or click on a tile with nothing in hand: ask about what is there, or with a figure of the
 * member's own, walk to a point of the ground. What the view was brought to with no card is no longer marked.
 */
function ask(tx: number, ty: number, pageX: number, pageY: number): void {
  // On the country's map a press picks a site or a town (`country/wired.ts`), and nothing of the yard.
  if (!S.world.inside && countryPress(pageX, pageY)) return;
  // With the interface put away, a tap or a click brings it back, and does nothing else.
  if (unbare()) return;
  if (city.controls) return city.controls.tap(pageX, pageY);
  S.brought = null;
  const p = toYard(pageX, pageY);
  if (S.world.inside && petAt(S.world.land, p.x, p.y, S.t)) return;
  const who = callerAt(p.x, p.y);
  if (who && !S.visiting) return inputHooks.caller(who.order);
  if (pressedSign(p)) return;
  // What is there is asked about (`press.ts`); ground is walked to, on a yard on its site anywhere you can stand.
  // Beyond the yard's rungs the page is a map: no piece's card (with its Remove), only the walk.
  const asked = beyondYard() ? null : askedAt(S.world, tx, ty, p, pressingNow(), outOfGate());
  if (beyondYard() && !you()) return;
  if (you() && asked === null) {
    closeCard();
    // A walk asked for takes hold of the view again, as the keys do: a phone has no Space.
    if (walkTo(p.x, p.y)) holdView(false);
    return;
  }
  const t = asked ?? { x: tx, y: ty };
  if (at(S.world, t.x, t.y) < 0) {
    closeCard();
    return;
  }
  openCard(t.x, t.y, false, { x: pageX, y: pageY });
}

/** A finger's tap with a tool in hand: aim first, build on the second tap of the same tile. Paint goes on at the first. */
export function fingerTap(tx: number, ty: number): void {
  const h = S.hand;
  if (h.is === "build" && h.buyer) {
    aimAt(tx, ty);
    confirm();
    return;
  }
  if ((h.is === "build" && h.kind === BELT) || h.is === "beltTaps") {
    tapBelt(tx, ty);
    return;
  }
  if (h.is === "paint") {
    paintAt(tx, ty);
    return;
  }
  if (h.is === "select" && h.stage.is !== "holding") {
    // One corner, then the opposite one.
    if (h.stage.is !== "marking") markStart(tx, ty);
    else {
      markOver(tx, ty);
      markEnd();
    }
    return;
  }
  // The tunnel's first tap sets where it goes in.
  if (setWayIn(tx, ty)) {
    refreshDock();
    return;
  }
  // A second tap where it is aimed sets it down; a plan of the whole yard is aimed at the whole yard.
  const a = aimOf(h);
  if (a && ((a.x === tx && a.y === ty) || isWhole(S.group?.as))) {
    confirm();
    return;
  }
  aimAt(tx, ty);
  refreshDock();
}

/**
 * A press is over, lifted (`pointerup`), or cancelled by the browser or its hold on the pointer lost:
 * lifted, a finger that did not move was a tap, and a mouse that was laying a run lays it; a press
 * that ended otherwise does nothing more, and its drag ends without doing anything. A press that is
 * not its pointer's (over already) is nothing.
 */
function lift(e: PointerEvent): void {
  if (city.controls?.up(e)) return;
  const d = downs.get(e.pointerId);
  downs.delete(e.pointerId);
  d?.hold.close();
  if (downs.size < 2) pinch = null;
  if (!d) return;
  const lifted = e.type === "pointerup";
  const t = tileAt(e.clientX, e.clientY);
  if (d.finger) {
    if (d.moved || !lifted) return;
    if (S.hand.is === "idle" || mapShown()) ask(...onYard(e, t), e.clientX, e.clientY);
    else {
      fingerTap(t.x, t.y);
      if (S.tool === LEAPFROG && S.aim?.why === null) frameArmAim(e.clientX, e.clientY, cardScale);
    }
    return;
  }
  if (d.doing === "hand") {
    if (lifted) dragEnd(d.id);
    else dragLost();
  } else if (d.doing === "pan" && !d.moved && lifted && e.button === 0) ask(...onYard(e, t), e.clientX, e.clientY);
}

/** What input uses of the yard's canvas: its events, holding a press, and marking it for the cards. */
export type InputSurface = EventTarget & Pick<HTMLCanvasElement, "setPointerCapture" | "dataset">;

/** A tool can be a member's first touch, before they ever point at the yard. */
function inputBy(finger: boolean): void {
  if (S.finger === finger) return;
  S.finger = finger;
  if (finger) {
    S.hover = null;
    mouse = null;
  }
  refreshDock();
}

/** A press begins on the yard: by a finger, it waits to ask what it rests on, in a scope of its own (`hold`) under `life`. */
function pressed(e: PointerEvent, canvas: InputSurface, life: Scope): void {
  // A new press ends every other's wait to ask.
  for (const o of downs.values()) o.hold.close();
  const finger = e.pointerType !== "mouse";
  inputBy(finger);
  if (city.controls?.down(e)) {
    canvas.setPointerCapture(e.pointerId);
    e.preventDefault();
    return;
  }
  mouse = finger ? null : { x: e.clientX, y: e.clientY };
  const t = tileAt(e.clientX, e.clientY);
  const d: Down = {
    id: e.pointerId,
    x: e.clientX,
    y: e.clientY,
    sx: e.clientX,
    sy: e.clientY,
    moved: false,
    doing: "none",
    finger,
    last: t,
    hold: life.child(),
    steer: null,
  };
  downs.set(e.pointerId, d);
  canvas.setPointerCapture(e.pointerId);
  if (finger) fingerDown(d, t, e.timeStamp);
  else mouseDown(e, d, t);
}

/** An empty hand can pick up the walker by its feet or its head. Leave the rest of the ground free to scroll. */
function steering(d: Down): boolean {
  if (S.hand.is !== "idle" || isBare() || S.visiting || mapShown()) return false;
  if (city.walk?.car?.driving) return true;
  const at = youAt();
  if (!at) return false;
  const feet = toPage(at.x, at.y);
  const height = (16 * S.view.z) / S.view.dpr;
  return Math.hypot(d.x - feet.x, Math.max(0, d.y - feet.y, feet.y - height - d.y)) <= 32;
}

/**
 * The way held this frame: the walking keys', else a finger's on the ground (`figure/finger.ts`), as
 * two keys held go before one. A letter that must be read holds both: they go on once it is put away.
 */
function wayHeld(): Held {
  if (inputHooks.reading()) return { dx: 0, dy: 0 };
  const dx = (WORKS_KEYS.isDown(held, "right") ? 1 : 0) - (WORKS_KEYS.isDown(held, "left") ? 1 : 0);
  const dy = (WORKS_KEYS.isDown(held, "down") ? 1 : 0) - (WORKS_KEYS.isDown(held, "up") ? 1 : 0);
  if (dx !== 0 || dy !== 0) return { dx, dy };
  for (const d of downs.values()) if (d.steer) return d.steer.held;
  return { dx: 0, dy: 0 };
}

/** A finger goes down at the moment `when`: a second begins a pinch (and steers no more), and one alone may steer, and waits to ask what it rests on. */
function fingerDown(d: Down, t: { x: number; y: number }, when: number): void {
  if (downs.size === 2) {
    const [a, b] = [...downs.values()];
    if (a && b) pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2 };
    for (const o of downs.values()) [o.moved, o.steer] = [true, null];
    return;
  }
  if (steering(d)) {
    d.steer = new Finger(d.x, d.y, when);
    presses.n++;
  }
  if (city.walk) return;
  // A finger kept on a thing asks what it is (what rides a belt first): its card, pinned, even with a tool in hand.
  d.hold.after(
    LONG_PRESS,
    () => {
      if (d.moved || downs.get(d.id) !== d || isBare() || beyondYard() || mapShown()) return;
      d.moved = true;
      openCard(...onYard({ clientX: d.x, clientY: d.y }, t), true, d);
    },
    "long press",
  );
}

/** A mouse button goes down: the right takes away, the middle or an empty hand moves the view, else the hand's drag begins. */
function mouseDown(e: PointerEvent, d: Down, t: { x: number; y: number }): void {
  if (city.walk || mapShown()) {
    d.doing = "pan";
    return;
  }
  if (e.button === 2 && !S.visiting && !isBare() && !beyondYard()) {
    // With pieces in hand it lets them go: taking one away would leave the hand holding what is not
    // there. With a tunnel's way in set, it lets that go.
    if (S.group || S.hand.is === "tunnel") cancel();
    else {
      d.doing = "take";
      takeAway(...onYard(e, t), true);
    }
    return;
  }
  if (e.button === 1 || S.hand.is === "idle") {
    d.doing = "pan";
    return;
  }
  if (S.hand.is === "remove") {
    d.doing = "take";
    takeAway(t.x, t.y);
    return;
  }
  d.doing = "hand";
  aimAt(t.x, t.y);
  press(t.x, t.y, e.pointerId);
}

/** A finger moved by `dx`, `dy` at the moment `when`: two zoom and move the view by their middle; one steers you (`figure/finger.ts`), or moves the view. */
function fingerMoved(d: Down, dx: number, dy: number, when: number): void {
  if (pinch && downs.size >= 2) {
    const [a, b] = [...downs.values()];
    if (!a || !b) return;
    const dist = Math.hypot(a.x - b.x, a.y - b.y);
    const cx = (a.x + b.x) / 2;
    const cy = (a.y + b.y) / 2;
    pan(cx - pinch.cx, cy - pinch.cy);
    pinch.cx = cx;
    pinch.cy = cy;
    // The picture goes in whole steps as the fingers spread or close (`camera.ts`).
    pinch.d = pinchZoom(pinch.d, dist, cx, cy);
    return;
  }
  if (d.steer) d.steer.move(d.x, d.y, when);
  else if (d.moved) pan(dx, dy);
}

/** A captured drag keeps receiving events outside the window. */
function mouseAt(e: PointerEvent, d: Down | undefined): { x: number; y: number } | null {
  const outside = e.clientX < 0 || e.clientY < 0 || e.clientX >= window.innerWidth || e.clientY >= window.innerHeight;
  return d && outside ? null : { x: e.clientX, y: e.clientY };
}

export function initInput(canvas: InputSurface): void {
  activeYard.use((yard) =>
    yard.hold(() => {
      letGo();
      mouse = null;
      pointSign(null);
    }),
  );
  const life = scope();
  // A press or a wheel step can run between the browser's frame stamp and our callback.
  function onInput<K extends keyof GlobalEventHandlersEventMap>(
    target: EventTarget,
    kind: K,
    handle: (event: GlobalEventHandlersEventMap[K]) => void,
    options?: Listen,
  ): void {
    const part = kind === "wheel" ? "wheel" : kind.startsWith("pointer") ? "pointer" : "input";
    life.on(
      target,
      kind,
      (event) => {
        const start = performance.now();
        handle(event);
        spent.window?.between(part, start, performance.now());
      },
      options,
    );
  }
  // The interface put away, a press already on the yard (the right button taking pieces away) goes no further.
  bareHooks.hidden = dropPresses;
  onInput(
    document,
    "pointerdown",
    (e) => {
      unlock();
      if (e.target instanceof Element && e.target.closest("#dock")) inputBy(e.pointerType !== "mouse");
    },
    { capture: true },
  );

  // A press on the yard is read here: the cards do not put themselves away for it.
  surface(canvas, true);
  onInput(canvas, "pointerdown", (e) => pressed(e, canvas, life));
  // For a review page: where the plots for sale's signs are, in world tiles (`review/pair.ts` `--sign`).
  Reflect.set(globalThis, "worksSaleSigns", saleSigns);

  onInput(canvas, "pointermove", (e) => {
    const d = downs.get(e.pointerId);
    if (e.pointerType === "mouse") mouse = mouseAt(e, d);
    if (!d) return;
    const t = tileAt(e.clientX, e.clientY);
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    d.x = e.clientX;
    d.y = e.clientY;
    if (!d.moved && Math.hypot(d.x - d.sx, d.y - d.sy) > (d.finger ? 9 : 4)) {
      d.moved = true;
      d.hold.close();
      releaseRide();
    }
    if (d.finger) {
      fingerMoved(d, dx, dy, e.timeStamp);
      return;
    }
    const fresh = t.x !== d.last.x || t.y !== d.last.y;
    if (d.doing === "pan" && d.moved) pan(dx, dy);
    else if (d.doing === "take" && fresh) takeAway(t.x, t.y, true);
    else if (d.doing === "hand" && fresh) dragOver(t.x, t.y, d.id);
    d.last = t;
  });

  onInput(canvas, "pointerup", lift);
  onInput(canvas, "pointercancel", lift);
  // A press whose hold on its pointer is lost (to the browser, or another element) is over, as a cancelled one.
  onInput(canvas, "lostpointercapture", lift);
  // A finger's tap is all told by now. The click a browser makes of it afterwards would land on
  // whatever the tap put under the finger: a button of the card it opened.
  onInput(canvas, "touchend", (e) => e.preventDefault());
  onInput(canvas, "pointerleave", (e) => {
    if (e.pointerType !== "mouse") return;
    mouse = null;
  });
  const wheel = wheelSteps();
  onInput(
    canvas,
    "wheel",
    (e) => {
      e.preventDefault();
      const by = wheel(e);
      if (by) zoom(by, e.clientX, e.clientY);
    },
    { passive: false },
  );

  onInput(window, "keydown", (e) => {
    unlock();
    // Enter or Space on a button is the button's, whatever the player has put on them.
    if (S.inInterior || typing(e) || inputHooks.settingsUp() || forControl(e)) return;
    if (
      !S.panel &&
      !inputHooks.reading() &&
      !e.altKey &&
      !e.ctrlKey &&
      !e.metaKey &&
      !e.defaultPrevented &&
      city.controls?.key(e.key.toLowerCase(), e.repeat)
    ) {
      e.preventDefault();
      return;
    }
    const act = WORKS_KEYS.of(e);
    // Enter, as Escape does, puts away the letter.
    if (act === undefined && e.key === "Enter") escape(e, true);
    // A key held down rotates, removes or picks once: only moving the view, zooming and undoing go on.
    else if (act !== undefined && !act.again && takes(act.id)) DOES[act.id](e, act.nth);
  });
  onInput(window, "keyup", (e) => {
    city.controls?.release(e.key.toLowerCase());
    held.delete(placeOf(e));
  });
  onInput(window, "blur", letGo);
}

/**
 * Escape (or Enter, `enter`) for the yard, once no card took it: what is uppermost put away, the
 * letter, else the card, the panel or the hand, one a press, and a key held down does
 * nothing more; with none of those, Escape opens the settings menu.
 */
function escape(e: KeyboardEvent, enter: boolean): void {
  // The card that was up has taken this Escape.
  if (e.defaultPrevented || heldAgain(e)) return;
  // The interface put away is brought back before anything else is.
  if (!enter && unbare()) {
    e.preventDefault();
    return;
  }
  if (inputHooks.letter()) {
    e.preventDefault();
    return;
  }
  if (enter) return;
  // What it puts away, it puts away: the mouse resting where it is opens no card of what is under it.
  stillPointer(mouse);
  if (foldLadder()) return;
  if (!S.panel && mapShown() && countryHome()) return;
  if (shown()) closeCard();
  else if (S.panel) closePanel();
  else if (S.hand.is !== "idle") cancel();
  else inputHooks.settings();
}

/**
 * Lets go of every key and press held: the window has lost the focus, or the settings menu has come
 * up over the yard. A press lost so does nothing more, and the drag the hand held for one ends.
 */
export function letGo(): void {
  held.clear();
  // A walk asked for by a tap stops too, as the keys held do.
  halt();
  dropPresses();
}

/** Lets go of every press on the yard: each is lost, and does nothing more, and the drag the hand held for one ends. */
function dropPresses(): void {
  for (const d of downs.values()) d.hold.close();
  downs.clear();
  pinch = null;
  // A finger's long press waiting to ask what it is on finds its press gone, and asks nothing.
  dragLost();
}

/**
 * Each frame: the walking keys (or a finger that steers) walk the member, who goes on along any way
 * they were sent, and the view goes with them; in a visit the keys move the view. Stepping on to another plot changes
 * what is in reach, so the hand's aim is worked out again.
 */
export function stepInput(dt: number): void {
  const { dx, dy } = wayHeld();
  const walking = city.walk;
  if (last.visitor !== walking || walking?.connecting || walking?.map)
    Object.assign(last, { visitor: walking, dx: 0, dy: 0, wheel: false });
  if (walking) {
    if (walking.map) {
      if (dx || dy) pan(-dx * dt * 620, -dy * dt * 620);
    } else if (!walking.connecting && !city.controls?.busy && !S.inInterior) {
      const touch = [...downs.values()].some((d) => d.steer && (d.steer.held.dx || d.steer.held.dy));
      city.controls?.move(dx, dy);
      if (dx || dy) holdView(false);
      if (!crossGate(dx, dy)) {
        const wheel = !!walking.car?.driving && !touch;
        if (dx !== last.dx || dy !== last.dy || (wheel !== last.wheel && !!(dx || dy))) {
          walking.input({ kind: wheel ? "wheel" : "steer", x: dx, y: dy });
          Object.assign(last, { dx, dy, wheel });
        }
      }
    }
    city.tick(dt);
    if (city.walk) track(dt);
  } else if (you() && !mapShown()) {
    steerYou(dx, dy, presses.n);
    if (dx !== 0 || dy !== 0) holdView(false);
    if (stepYou(dt)) keepAim(true);
    if (throughGate(dx, dy)) return;
    lap("walk");
    track(dt);
    lap("follow");
  } else {
    if (dx !== 0 || dy !== 0) pan(-dx * dt * 620, -dy * dt * 620);
    lap("input");
  }
  stepOthers(dt);
}

const pointed = { on: false };

/** Hit-test once, after the camera has moved and before any layer of the frame is drawn. */
export function pointInFrame(): void {
  // A loading dock picking a town on the map: the town under the mouse shows its way (`country/pick.ts`).
  tickPick(mouse);
  if (city.controls) {
    const can = city.controls.hover(downs.size || isBare() ? null : mouse);
    const cursor = can ? "pointer" : "";
    const overlay = document.getElementById("words");
    if (overlay && overlay.style.cursor !== cursor) overlay.style.cursor = cursor;
  }
  // With the interface put away, nothing is pointed at: nothing is marked on the yard, and no card glances.
  if (city.walk || !mouse || isBare()) {
    if (!S.hover && !pointed.on) return;
    pointed.on = false;
    if (S.hover && !running() && !S.finger && S.hand.is !== "idle") unaim();
    S.hover = null;
    point(null, 0, 0);
    pointSign(null);
    return;
  }
  pointed.on = true;
  // A plot for sale's sign pointed at outlines the plot (`borders.ts`); beyond the yard's rungs no sign stands.
  pointSign(beyondYard() ? null : toYard(mouse.x, mouse.y));
  const t = tileAt(mouse.x, mouse.y);
  hoverOn(t);
  pointTile(mouse, t, S.tool === null);
}
