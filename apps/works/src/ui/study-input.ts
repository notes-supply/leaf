/** Keep the paper under the mouse, one finger or the middle of two fingers.
 * Take capture only after a drag so a tap still belongs to the study. */
import type { Scope } from "@sequoia-leaf/kit/scope.ts";
import { tipOff } from "@sequoia-leaf/kit/tip.ts";

import type { Point } from "./study-space.ts";

interface Moves {
  move(from: Point, to: Point, factor: number): void;
  zoom(factor: number): void;
  fit(): void;
  home(): void;
}

export function studyInput(view: HTMLElement, chart: HTMLElement, life: Scope, moves: Moves): void {
  const held = new Map<number, Point>();
  let dragging = false;
  let origin = { x: 0, y: 0 };
  const local = (e: MouseEvent): Point => ({ x: e.clientX - origin.x, y: e.clientY - origin.y });
  function grip() {
    const [a, b] = held.values();
    if (!a) return null;
    if (!b) return { at: a, span: 1 };
    return {
      at: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
      span: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
    };
  }
  function grab(): void {
    dragging = true;
    tipOff();
    view.classList.add("dragging");
    for (const id of held.keys()) view.setPointerCapture(id);
  }
  life.on(view, "pointerdown", (e) => {
    if (e.button !== 0 || held.size >= 2) return;
    if (!held.size) {
      origin = chart.getBoundingClientRect();
      dragging = false;
    }
    held.set(e.pointerId, local(e));
    if (held.size === 2) grab();
  });
  life.on(view, "pointermove", (e) => {
    if (!held.has(e.pointerId)) return;
    if (!(e.buttons & 1)) return end(e);
    const from = grip();
    if (!from) return;
    const at = local(e);
    if (!dragging) {
      if (Math.hypot(at.x - from.at.x, at.y - from.at.y) < 4) return;
      grab();
    }
    held.set(e.pointerId, at);
    const to = grip();
    if (to) moves.move(from.at, to.at, to.span / from.span);
  });
  function end(e: PointerEvent): void {
    held.delete(e.pointerId);
    if (!held.size) view.classList.remove("dragging");
  }
  life.on(view, "pointerup", end);
  life.on(view, "pointercancel", end);
  life.on(view, "lostpointercapture", (e) => {
    if (e.target === view) end(e);
  });
  life.on(
    view,
    "click",
    (e) => {
      if (dragging && e.detail) {
        e.preventDefault();
        e.stopPropagation();
      }
    },
    { capture: true },
  );
  life.on(
    view,
    "wheel",
    (e) => {
      e.preventDefault();
      e.stopPropagation();
      tipOff();
      origin = chart.getBoundingClientRect();
      const at = local(e);
      const unit =
        e.deltaMode === WheelEvent.DOM_DELTA_LINE
          ? 16
          : e.deltaMode === WheelEvent.DOM_DELTA_PAGE
            ? view.clientHeight
            : 1;
      // Trackpads send a two-finger pinch as a series of small Ctrl-wheel events.
      moves.move(at, at, Math.exp(-e.deltaY * unit * (e.ctrlKey ? 0.01 : 0.002)));
    },
    { passive: false },
  );
  life.on(view, "keydown", (e) => {
    if (e.key === "Home") moves.home();
    else if (e.key === "0") moves.fit();
    else if (e.key === "+" || e.key === "=") moves.zoom(1.5);
    else if (e.key === "-") moves.zoom(1 / 1.5);
    else if (e.key.startsWith("Arrow")) {
      const x = e.key === "ArrowLeft" ? 80 : e.key === "ArrowRight" ? -80 : 0;
      const y = e.key === "ArrowUp" ? 80 : e.key === "ArrowDown" ? -80 : 0;
      moves.move({ x: 0, y: 0 }, { x, y }, 1);
    } else return;
    e.preventDefault();
    e.stopPropagation();
  });
}
