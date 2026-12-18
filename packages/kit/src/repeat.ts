import { CONTROLS, pressesButtons } from "./keys.ts";
import { madeBy, STILL } from "./press.ts";
import type { Scope } from "./scope.ts";

/** Leave half a second to read a new question, even for a slow double tap. */
export const QUIET_MS = 500;
export const quietLeft = (since: number): number => since + QUIET_MS - performance.now();

const controls =
  CONTROLS + ", input, textarea, label[for], [role=slider], [role=tab], [role=radio], [data-press-surface]";
const reading = new WeakMap<HTMLElement, number>();

/** Hold the kit's dim look, then light the answer in a single step.
 * A redraw owes only the unread part of the original question. */
export function readQuestion(b: HTMLElement, since: number, wait?: Scope): void {
  if (!b.animate || !b.isConnected || quietLeft(since) <= 0 || reading.get(b) === since) return;
  reading.set(b, since);
  b.classList.add("k-reading");
  b.setAttribute("aria-disabled", "true");
  function ready(): void {
    if (reading.get(b) !== since) return;
    reading.delete(b);
    b.classList.remove("k-reading");
    b.removeAttribute("aria-disabled");
  }
  // The animation's clock can run ahead of the press clock by part of a frame.
  // Use it only to wake up. The original press decides when the answer lights.
  function check(): void {
    if (reading.get(b) !== since) return;
    const delay = quietLeft(since);
    if (delay <= 0 || !b.isConnected) return ready();
    const dim = b.animate(null, { delay, duration: 0 });
    void dim.finished.then(check, check);
  }
  wait?.hold(ready);
  check();
}

function button(on: EventTarget | null): HTMLElement | null {
  const b = on instanceof Element ? on.closest<HTMLElement>(controls) : null;
  return b && (reading.has(b) || !b.closest(':disabled,[inert],[aria-disabled="true"]')) ? b : null;
}

/** A control on another card, tool or link is a different target. */
function target(b: HTMLElement | null): string {
  if (!b) return "";
  const d = b.dataset;
  if (d.toggle) return "toggle:" + d.toggle;
  const owner = b.closest<HTMLElement>("[data-kit-card]")?.dataset.kitCard ?? "";
  const id = d.tool ?? d.book ?? d.place ?? d.ref ?? b.getAttribute("href") ?? b.id;
  return JSON.stringify([owner, id, b.classList.contains("asking")]);
}

const label = (b: HTMLElement): string => b.textContent?.trim() || b.getAttribute("aria-label") || b.title;

type Point = Pick<PointerEvent, "clientX" | "clientY">;
interface Last {
  readonly box: Pick<DOMRect, "left" | "top" | "right" | "bottom">;
  readonly key: string;
  readonly name: string;
  readonly button: WeakRef<HTMLElement> | null;
  readonly touch: Point | null;
  readonly sheet?: HTMLElement;
  at: number;
}

function different(b: HTMLElement, last: Last): boolean {
  if (target(b) !== last.key) return true;
  // Fit / Line and Pause / Resume keep the button itself. A redraw
  // needs the same name or an explicit key for the two directions.
  return b !== last.button?.deref() && !b.dataset.toggle && (!last.name || label(b) !== last.name);
}

// Placement can change again as the yard moves the subject into view.
const sheets = new WeakMap<Document, (card: HTMLElement) => void>();
export function guardSheet(card: HTMLElement): void {
  sheets.get(document)?.(card);
}

function area(b: HTMLElement | null, e: Point): Last["box"] {
  const r = b?.hasAttribute("data-press-surface") ? null : b?.getBoundingClientRect();
  const { clientX: x, clientY: y } = e;
  // A canvas press owns only the tap, never the entire yard. A picture
  // that extends outside its button still owns the pixel that was pressed.
  return r
    ? { left: Math.min(r.left, x), right: Math.max(r.right, x), top: Math.min(r.top, y), bottom: Math.max(r.bottom, y) }
    : { left: x - STILL, right: x + STILL, top: y - STILL, bottom: y + STILL };
}

const inside = (b: Last["box"], e: Point): boolean =>
  b.left <= e.clientX && e.clientX <= b.right && b.top <= e.clientY && e.clientY <= b.bottom;

function swallow(e: Event): void {
  e.preventDefault();
  e.stopImmediatePropagation();
}

/** Install before press feedback, long presses and game listeners. A swallowed
 * press never reaches any of them, including the click generated on release. */
export function guardPresses(life: Scope, win: EventTarget, confirming: (on: EventTarget | null) => boolean): void {
  const first = { capture: true };
  let last: Last | null = null;
  const page = document;
  // When the sheet covers the opening tap, leave just that spot on the
  // sheet itself for the next press. The rest of the button (including
  // Back on a short card) is usable immediately, even on a slow frame.
  function cover(card: HTMLElement): void {
    if (!last?.touch || (last.sheet === card && card.classList.contains("k-over-tap"))) return;
    const { clientX: x, clientY: y } = last.touch;
    const b = button(page.elementFromPoint(x, y));
    if (!b || !card.contains(b) || !different(b, last) || b.classList.contains("asking") || reading.has(b)) return;
    last.sheet?.classList.remove("k-over-tap");
    last = { ...last, box: area(null, last.touch), sheet: card };
    card.style.setProperty("--k-tap-at", `${y - STILL}px auto auto ${x - STILL}px`);
    card.style.setProperty("--k-tap-size", `${STILL * 2 + 1}px`);
    card.classList.add("k-over-tap");
  }
  sheets.set(page, cover);
  function forget(): void {
    last?.sheet?.classList.remove("k-over-tap");
    last = null;
  }
  life.hold(() => {
    sheets.delete(page);
    forget();
  });
  life.on(win, "resize", forget);
  life.on(win, "wheel", forget, { capture: true, passive: true });
  let blocked: number | null = null;
  let muted: HTMLElement | null = null;
  // Browsers still apply :hover and :active when a press is swallowed.
  function release(): void {
    muted?.classList.remove("k-guarded");
    muted = null;
  }
  function mute(on: EventTarget | null): void {
    const b = button(on);
    if (b === muted) return;
    release();
    muted = b;
    b?.classList.add("k-guarded");
  }
  // A plain button can ask in place without a spend. Capture its label
  // before the handler, including when Escape invokes it with click().
  const clicks = new WeakMap<Event, { button: HTMLElement; name: string; at: number }>();

  function early(on: EventTarget | null): boolean {
    if (confirming(on)) return true;
    const b = button(on);
    return !!b && reading.has(b);
  }
  function changed(e: PointerEvent): boolean {
    if (!last || quietLeft(last.at) <= 0) return false;
    const b = button(e.target);
    if (!b) return false;
    // The map and a sheet can overlap in either direction. A finger going back
    // to the map owns the same small patch as one coming from it.
    const box = last.touch && b.hasAttribute("data-press-surface") ? area(null, last.touch) : last.box;
    return inside(box, e) && different(b, last);
  }
  function down(e: PointerEvent): void {
    if (!e.isPrimary || e.button !== 0) {
      forget();
      return;
    }
    blocked = null;
    if (last?.sheet && inside(last.box, e) && e.target instanceof Element && last.sheet.contains(e.target)) {
      blocked = e.pointerId;
      forget();
      swallow(e);
      return;
    }
    if (early(e.target) || changed(e)) {
      blocked = e.pointerId;
      mute(e.target);
      swallow(e);
      return;
    }
    release();
    forget();
    const b = button(e.target);
    last = {
      box: area(b, e),
      key: target(b),
      name: b ? label(b) : "",
      button: b ? new WeakRef(b) : null,
      touch: e.pointerType === "touch" ? { clientX: e.clientX, clientY: e.clientY } : null,
      at: performance.now(),
    };
  }
  function over(e: PointerEvent): void {
    if (e.pointerType === "mouse" && (early(e.target) || changed(e))) {
      mute(e.target);
      e.stopImmediatePropagation();
    }
  }
  life.on(win, "pointerover", over, first);
  life.on(win, "pointerenter", over, first);
  life.on(
    win,
    "pointerout",
    (e) => {
      if (e.pointerType !== "mouse") return;
      if (!e.relatedTarget) forget();
      if (muted && blocked === null && button(e.relatedTarget) !== muted) release();
    },
    first,
  );
  life.on(win, "pointerdown", down, first);
  life.on(
    win,
    "pointermove",
    (e) => {
      if (last && !inside(last.box, e)) forget();
      if (blocked === e.pointerId) swallow(e);
      else if (muted && !early(e.target) && !changed(e)) release();
    },
    first,
  );
  life.on(
    win,
    "pointerup",
    (e) => {
      if (blocked === e.pointerId) {
        if (e.pointerType !== "mouse") release();
        return swallow(e);
      }
      if (last && e.isPrimary) last.at = performance.now();
    },
    first,
  );
  life.on(
    win,
    "pointercancel",
    (e) => {
      if (blocked === e.pointerId) {
        release();
        blocked = null;
        swallow(e);
      } else forget();
    },
    first,
  );
  life.on(
    win,
    "click",
    (e) => {
      if (blocked !== null && madeBy(e, blocked)) {
        blocked = null;
        return swallow(e);
      }
      if (early(e.target)) return swallow(e);
      const b = button(e.target);
      if (b) clicks.set(e, { button: b, name: label(b), at: performance.now() });
    },
    first,
  );
  life.on(win, "click", (e) => {
    const clicked = clicks.get(e);
    if (!clicked) return;
    const b = clicked.button;
    if (
      b.isConnected &&
      !b.classList.contains("asking") &&
      b.textContent?.trim().endsWith("?") &&
      label(b) !== clicked.name
    )
      readQuestion(b, clicked.at);
    // Closing a hint can uncover a sheet without placing it again.
    if (last?.touch && !b.isConnected) {
      const sheet = page.querySelector<HTMLElement>(".k-info.sheet");
      if (sheet) cover(sheet);
    }
  });
  life.on(
    win,
    "keydown",
    (e) => {
      if (pressesButtons(e.code) && early(e.target)) return swallow(e);
      forget();
    },
    first,
  );
  life.on(win, "blur", () => {
    release();
    forget();
    blocked = null;
  });
  life.hold(release);
}
