/**
 * How the chooser's map is moved: a drag pans it (a finger or the mouse), two fingers pinch it about
 * their middle, the wheel zooms about the pointer, and a press that hardly moved is a tap on a site.
 * Every pointer is the canvas's own while it is down (`setPointerCapture`), so a drag that leaves the
 * map still moves it; one cancelled or let go of is lifted with no tap. All of it goes through the
 * view's steps (`view.ts`). (The yard's sheet's map, `ui/mappress.ts`, is one pointer's and has no
 * pinch: this map is moved by two fingers too.)
 */
import type { Scope } from "@sequoia-leaf/kit/scope.ts";

/** CSS pixels a press may move and still be a tap. */
const TAP_SLOP = 8;

/** What moving the map asks of its owner. */
export interface Moving {
  /** Moved by a drag, in CSS pixels. */
  pan(dx: number, dy: number): void;
  /** Zoomed by `by` about a point of the canvas, in CSS pixels from its corner. */
  zoom(by: number, sx: number, sy: number): void;
  /** A tap at a point of the canvas. */
  tap(sx: number, sy: number): void;
}

/** What moving a map needs of its canvas: its events, its place on the screen, and holding a pointer. */
export type MapSurface = EventTarget & {
  setPointerCapture(pointerId: number): void;
  getBoundingClientRect(): { readonly left: number; readonly top: number };
};

export function moveMap(sc: Scope, el: MapSurface, m: Moving): void {
  const down = new Map<number, { x: number; y: number }>();
  const press = { x: 0, y: 0, moved: 0 };
  const local = (e: MouseEvent): { x: number; y: number } => {
    const r = el.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const pair = (): { mid: { x: number; y: number }; apart: number } | null => {
    const [a, b] = [...down.values()];
    if (a === undefined || b === undefined) return null;
    return { mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, apart: Math.hypot(a.x - b.x, a.y - b.y) };
  };
  sc.on(el, "pointerdown", (e) => {
    el.setPointerCapture(e.pointerId);
    const at = local(e);
    down.set(e.pointerId, at);
    if (down.size === 1) Object.assign(press, { x: at.x, y: at.y, moved: 0 });
  });
  sc.on(el, "pointermove", (e) => {
    const was = down.get(e.pointerId);
    if (was === undefined) return;
    const before = pair();
    const at = local(e);
    down.set(e.pointerId, at);
    press.moved = Math.max(press.moved, Math.hypot(at.x - press.x, at.y - press.y));
    const now = pair();
    if (before !== null && now !== null) {
      m.pan(now.mid.x - before.mid.x, now.mid.y - before.mid.y);
      if (before.apart > 0) m.zoom(now.apart / before.apart, now.mid.x, now.mid.y);
      press.moved = TAP_SLOP + 1;
    } else if (down.size === 1) m.pan(at.x - was.x, at.y - was.y);
  });
  const up = (e: PointerEvent): void => {
    if (!down.delete(e.pointerId)) return;
    if (down.size === 0 && press.moved <= TAP_SLOP && e.type === "pointerup") m.tap(press.x, press.y);
    if (down.size > 0) press.moved = TAP_SLOP + 1;
  };
  sc.on(el, "pointerup", up);
  sc.on(el, "pointercancel", up);
  sc.on(el, "lostpointercapture", up);
  sc.on(
    el,
    "wheel",
    (e) => {
      e.preventDefault();
      const at = local(e);
      // A notch of a mouse wheel is about 100 pixels; a touchpad's pinch comes as many small steps.
      m.zoom(Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0018)), at.x, at.y);
    },
    { passive: false },
  );
}
