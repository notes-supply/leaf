import { LONG_PRESS } from "@sequoia-leaf/kit/press.ts";
import type { Release, Scope } from "@sequoia-leaf/kit/scope.ts";
import type { Pt } from "@sequoia-leaf/kit/util.ts";

export const CLEAR_MS = 2200;
// In pixels.
const MOVES = 10;

export interface World {
  down(x: number, y: number, finger: boolean): boolean;
  drag(x: number, y: number): void;
  release(x: number, y: number): void;
  cancel(): void;
  asked(x: number, y: number): void;
  cleared(): void;
}

interface Track {
  readonly sx: number;
  readonly sy: number;
  x: number;
  y: number;
  moving: boolean;
}

type Press =
  | { readonly at: "up" }
  | {
      readonly at: "down";
      readonly pointer: number;
      readonly scope: Scope;
      readonly ground: boolean;
      readonly track: Track;
      readonly ask: Release;
    };

const UP: Press = { at: "up" };

export interface WorldPress {
  toward(): Pt | null;
  letGo(): void;
  newPlace(): void;
}

export function worldPress(
  owner: Scope,
  canvas: EventTarget & Pick<HTMLCanvasElement, "setPointerCapture">,
  world: World,
): WorldPress {
  let press: Press = UP;
  let line = owner.child();

  const end = (lifted: Pt | null): void => {
    if (press.at === "up") return;
    press.scope.close();
    press = UP;
    if (lifted) world.release(lifted.x, lifted.y);
    else world.cancel();
  };
  const ours = (e: PointerEvent): boolean => press.at === "down" && e.pointerId === press.pointer;

  owner.on(canvas, "pointerdown", (e) => {
    if (press.at === "down") return;
    const finger = e.pointerType !== "mouse";
    const x = e.clientX;
    const y = e.clientY;
    const ground = world.down(x, y, finger);
    const scope = owner.child();
    const ask =
      finger && !ground
        ? scope.after(LONG_PRESS, () => {
            line.close();
            line = owner.child();
            world.asked(x, y);
            line.after(CLEAR_MS, () => world.cleared());
          })
        : () => undefined;
    press = { at: "down", pointer: e.pointerId, scope, ground, track: { sx: x, sy: y, x, y, moving: false }, ask };
    canvas.setPointerCapture(e.pointerId);
  });
  owner.on(canvas, "pointermove", (e) => {
    if (press.at !== "down" || e.pointerId !== press.pointer) return;
    world.drag(e.clientX, e.clientY);
    const t = press.track;
    t.x = e.clientX;
    t.y = e.clientY;
    if (t.moving || Math.hypot(t.x - t.sx, t.y - t.sy) <= MOVES) return;
    t.moving = true;
    press.ask();
  });
  owner.on(canvas, "pointerup", (e) => {
    if (ours(e)) end({ x: e.clientX, y: e.clientY });
  });
  const gone = (e: PointerEvent): void => {
    if (ours(e)) end(null);
  };
  owner.on(canvas, "pointercancel", gone);
  owner.on(canvas, "lostpointercapture", gone);

  return {
    toward: () =>
      press.at === "down" && press.ground && press.track.moving ? { x: press.track.x, y: press.track.y } : null,
    letGo: () => end(null),
    newPlace() {
      end(null);
      line.close();
    },
  };
}
