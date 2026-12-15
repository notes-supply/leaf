import type { Scope } from "./scope.ts";

export const LONG_PRESS = 450;
// In pixels.
export const STILL = 9;

type Press =
  | { readonly at: "idle" }
  | { readonly at: "held"; readonly pointer: number; readonly scope: Scope }
  | { readonly at: "asked"; readonly pointer: number };

const IDLE: Press = { at: "idle" };

// One from the keyboard or a script has `detail` 0 in every browser; one from a pointer names it (`pointerId`) where the browser's click is a PointerEvent, and does not where it is still a MouseEvent (Safari).
export interface Click {
  readonly detail: number;
  readonly pointerId?: number;
}

export const madeBy = (click: Click, pointer: number): boolean =>
  click.detail > 0 && (click.pointerId === undefined || click.pointerId === pointer);

export type Pressable = EventTarget & {
  readonly isConnected: boolean;
  readonly ownerDocument?: EventTarget;
  getBoundingClientRect(): {
    readonly left: number;
    readonly top: number;
    readonly right: number;
    readonly bottom: number;
  };
};

function over(target: Pressable, e: PointerEvent): boolean {
  const r = target.getBoundingClientRect();
  return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
}

export interface PressOpts {
  starts(e: PointerEvent): boolean;
  asked(): void;
}

export function longPress(owner: Scope, target: Pressable, opts: PressOpts): (click: Click) => boolean {
  let press: Press = IDLE;
  const to = (now: Press): void => {
    const was = press;
    press = now;
    if (was.at === "held" && now !== was) was.scope.close();
    if (was.at === "held" && now.at === "asked") opts.asked();
  };
  const ours = (e: PointerEvent): boolean => press.at === "held" && e.pointerId === press.pointer;
  const lift = (e: PointerEvent): void => {
    if (ours(e)) to(IDLE);
  };
  const hold = (e: PointerEvent): Press => {
    const scope = owner.child();
    const [x, y] = [e.clientX, e.clientY];
    // A pinch can start on two different buttons. Once their parent takes
    // capture the button no longer sees the moves or the release.
    const page = target.ownerDocument;
    if (page) {
      scope.on(page, "pointerdown", () => to(IDLE), { capture: true });
      scope.on(
        page,
        "gotpointercapture",
        (m) => {
          if (!m.composedPath().includes(target)) lift(m);
        },
        { capture: true },
      );
    }
    scope.on(target, "pointermove", (m) => {
      if (ours(m) && (Math.hypot(m.clientX - x, m.clientY - y) > STILL || !over(target, m))) to(IDLE);
    });
    scope.on(target, "pointerup", lift);
    scope.on(target, "pointercancel", lift);
    scope.on(target, "pointerleave", lift);
    scope.after(LONG_PRESS, () => to(target.isConnected ? { at: "asked", pointer: e.pointerId } : IDLE), "long press");
    return { at: "held", pointer: e.pointerId, scope };
  };
  owner.on(target, "pointerdown", (e) => to(e.isPrimary && opts.starts(e) ? hold(e) : IDLE));
  return (click) => {
    const itsOwn = press.at === "asked" && madeBy(click, press.pointer);
    if (itsOwn) to(IDLE);
    return itsOwn;
  };
}
