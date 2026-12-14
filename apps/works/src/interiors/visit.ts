/** Entering a building lends the keyboard and the camera to its room.
 * Yard simulation and the server connection continue while the door is shut. */
import type { Solid } from "@sequoia-leaf/factory";
import { placeOf } from "@sequoia-leaf/kit/keyboard.ts";
import { forControl, typing } from "@sequoia-leaf/kit/keys.ts";
import type { Scope } from "@sequoia-leaf/kit/scope.ts";
import { clamp, type Pt } from "@sequoia-leaf/kit/util.ts";

import { TILE } from "../art/belts.ts";
import { Character } from "../figure/character.ts";
import { squaresOf } from "../figure/way.ts";
import { inputHooks, letGo } from "../input.ts";
import { WORKS_KEYS } from "../keymap.ts";
import { S } from "../state.ts";
import { camera } from "./camera.ts";

export function enter(life: Scope, root: HTMLElement, keep: readonly HTMLElement[] = []) {
  letGo();
  S.inInterior = true;
  const before = document.activeElement;
  const outside = [...document.body.children].filter(
    (n): n is HTMLElement => n instanceof HTMLElement && !n.inert && !keep.includes(n),
  );
  for (const n of outside) n.inert = true;
  document.body.append(root);
  root.focus();
  life.hold(() => {
    root.remove();
    S.inInterior = false;
    for (const n of outside) n.inert = false;
    if (before instanceof HTMLElement && before.isConnected) before.focus({ preventScroll: true });
  });
}

const idle = () => undefined;
export function walker(x: number, y: number) {
  return new Character(x, y, idle, { step: idle, pullUp: idle, bump: idle, aside: idle });
}

interface Room {
  readonly w: number;
  readonly h: number;
  readonly stage: HTMLElement;
  readonly canvas: HTMLCanvasElement;
  readonly focus: { w: number; h: number };
  readonly person: Character;
  readonly lens?: ReturnType<typeof camera>;
  canWalk?(): boolean;
  dragTo?(start: Pt, point: Pt): void;
  solid(): Solid;
  key(key: string, e: KeyboardEvent, last: Pt | null): void;
  tap(tile: Pt, pixel: Pt, finger: boolean): void;
  hover(tile: Pt | null, start?: Pt, pixel?: Pt): void;
  remove?(tile: Pt, pixel: Pt): void;
  /** A tool can take a drag instead of the camera, e.g. to lay a run of belts. */
  drag?(tile: Pt): boolean;
  run?(start: Pt, end: Pt): void;
  dismiss?(): boolean;
  moved(): void;
  draw(now: number, dt: number): void;
}

export function visit(life: Scope, room: Room) {
  const { stage, canvas, person } = room;
  const lens = room.lens ?? camera(life, stage, canvas, room.focus);
  const area = squaresOf(room.w, room.h);
  let down: { x: number; y: number; start: Pt; id: number; drag: boolean; tool: boolean } | null = null;
  let last: Pt | null = null;
  const fingers = new Map<number, Pt>();
  let pinch = 0;
  function distance() {
    const [a, b] = fingers.values();
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  }
  function clear() {
    down = last = null;
    room.hover(null);
  }
  function zoomBy(n: number, anchor?: Pt) {
    lens.zoomBy(n, anchor);
    room.moved();
    clear();
  }
  if (room.remove) {
    life.on(stage, "contextmenu", (e) => e.preventDefault());
    // A touch was already handled on pointerup. Don't also send a click to
    // a button that might just have opened under that finger.
    life.on(stage, "touchend", (e) => e.preventDefault(), { passive: false });
  }
  life.on(stage, "pointerdown", (e) => {
    if (e.button === 2 && e.pointerType === "mouse" && room.remove) {
      if (!room.dismiss?.()) room.remove(lens.tile(e), lens.point(e));
      return;
    }
    if (e.button !== 0 || room.dismiss?.()) return;
    stage.setPointerCapture(e.pointerId);
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (fingers.size > 1) {
      pinch = distance();
      clear();
      return;
    }
    const start = lens.tile(e);
    down = { x: e.clientX, y: e.clientY, start, id: e.pointerId, drag: false, tool: !!room.drag?.(start) };
    last = null;
  });
  life.on(stage, "pointermove", (e) => {
    if (fingers.has(e.pointerId)) fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (fingers.size > 1) {
      const current = distance();
      if (Math.abs(current - pinch) > 40) {
        const [a, b] = fingers.values();
        if (a && b)
          zoomBy(Math.sign(current - pinch), lens.point({ clientX: (a.x + b.x) / 2, clientY: (a.y + b.y) / 2 }));
        pinch = current;
      }
      return;
    }
    if (down && e.pointerId === down.id) {
      const dx = e.clientX - down.x,
        dy = e.clientY - down.y;
      if (Math.hypot(dx, dy) > 6) down.drag = true;
      if (down.drag && !down.tool) {
        lens.pan(dx, dy);
        down.x = e.clientX;
        down.y = e.clientY;
        room.moved();
        room.hover(null);
        return;
      }
    }
    const p = lens.tile(e);
    if (last && last.x === p.x && last.y === p.y) return;
    last = p;
    if (down?.drag && down.tool && room.dragTo) room.dragTo(down.start, p);
    else
      room.hover(
        p,
        down?.drag && down.tool ? down.start : undefined,
        e.pointerType === "mouse" ? lens.point(e) : undefined,
      );
  });
  life.on(stage, "pointerup", (e) => {
    fingers.delete(e.pointerId);
    if (e.pointerId !== down?.id) return;
    const tile = lens.tile(e);
    if (down.drag && down.tool && (down.start.x !== tile.x || down.start.y !== tile.y)) room.run?.(down.start, tile);
    else if (!down.drag || down.tool) room.tap(tile, lens.point(e), e.pointerType === "touch");
    clear();
  });
  life.on(stage, "lostpointercapture", (e) => {
    fingers.delete(e.pointerId);
    if (down?.id === e.pointerId) clear();
  });
  life.on(stage, "pointerleave", () => {
    if (!down) clear();
  });
  life.on(
    stage,
    "wheel",
    (e) => {
      e.preventDefault();
      zoomBy(-Math.sign(e.deltaY), lens.point(e));
    },
    { passive: false },
  );

  const keys = new Set<string>();
  const on = (id: "up" | "down" | "left" | "right") => Number(WORKS_KEYS.isDown(keys, id));
  const steer = () => person.steer(on("right") - on("left"), on("down") - on("up"));
  // The card, tabs and text fields get the key first, as in the yard.
  life.on(window, "keydown", (e) => {
    if (
      e.defaultPrevented ||
      inputHooks.settingsUp() ||
      typing(e) ||
      forControl(e) ||
      e.target instanceof HTMLSelectElement
    )
      return;
    const key = e.key.toLowerCase();
    if (!e.metaKey && !e.ctrlKey && !e.altKey && room.canWalk?.() !== false) {
      keys.add(placeOf(e));
      steer();
      if (key.startsWith("arrow")) e.preventDefault();
    }
    if (!e.repeat || WORKS_KEYS.of(e)?.again === false) room.key(key, e, last);
  });
  life.on(window, "keyup", (e) => {
    keys.delete(placeOf(e));
    steer();
  });
  life.on(window, "blur", () => {
    fingers.clear();
    clear();
    keys.clear();
    steer();
  });
  let previous = performance.now();
  function frame(now: number) {
    const dt = clamp(now - previous, 0, 100);
    previous = now;
    if (room.canWalk?.() === false) person.halt();
    person.step(dt / 1000, room.solid());
    if (person.moving) lens.follow(person.drawX, person.drawY);
    room.draw(now, dt);
    life.frame(frame);
  }
  life.frame(frame);
  return {
    zoomBy,
    toggle: (near?: Pt) => lens.toggle(near),
    walk(x: number, y: number) {
      person.goTo(room.solid(), x * TILE + 8, y * TILE + 10, area);
    },
  };
}
