import { lessMotion } from "@sequoia-leaf/kit/dom.ts";
import type { Scope } from "@sequoia-leaf/kit/scope.ts";
import { heard, penta, tone } from "@sequoia-leaf/kit/sound.ts";
import { clamp } from "@sequoia-leaf/kit/util.ts";

import { TOWN_SOUND } from "./campsfx.ts";

/**
 * How a card answers a hand, for any shelf of cards (the collection's, the hollow's): a card under the pointer
 * leans toward it and its foil slides, written once a frame while the pointer moves, never while it rests. `light`
 * is what a foil card throws on its neighbours, where a shelf has one.
 */
export function makeTilt(
  life: Scope,
  shelf: HTMLElement,
  light: HTMLElement | null,
): (slot: HTMLElement | null, e: PointerEvent | null) => void {
  const hover = { slot: null as HTMLElement | null, box: null as DOMRect | null, x: 0, y: 0, waits: false, sang: 0 };
  function lean(): void {
    hover.waits = false;
    const { slot } = hover;
    if (!slot) return;
    // The open card moves from its shelf into place, sometimes under a pointer it has already captured.
    const opened = slot.classList.contains("co-card");
    const box = opened ? slot.getBoundingClientRect() : hover.box;
    const card = slot.firstElementChild;
    if (!box || !(card instanceof HTMLElement)) return;
    if (!box.width || !box.height) return;
    const px = clamp((hover.x - box.left) / box.width, 0, 1) - 0.5;
    const py = clamp((hover.y - box.top) / box.height, 0, 1) - 0.5;
    const most = opened ? 4 : 13;
    card.style.setProperty("--ry", (px * most * 2).toFixed(2));
    card.style.setProperty("--rx", (-py * most * 1.6).toFixed(2));
    card.style.setProperty("--fo", (0.35 + px * 0.55).toFixed(3));
    if (light?.classList.contains("on")) {
      light.style.setProperty("--lx", `${slot.offsetLeft + box.width * (px * 0.5 - 1)}px`);
      light.style.setProperty("--ly", `${slot.offsetTop + box.height / 2 - box.width * 1.5 + box.height * py * 0.4}px`);
    }
  }
  // Each card along a row is a note up the scale, softly: a sweep across the shelf is a run.
  function sing(slot: HTMLElement): void {
    const now = performance.now();
    if (now - hover.sang < 70 || !heard(TOWN_SOUND.touch)) return;
    hover.sang = now;
    const along = slot.parentElement ? [...slot.parentElement.children].indexOf(slot) : 0;
    tone(penta(along % 10), 0.09, { vol: 0.028, type: "triangle" });
  }
  return function tilt(slot, e) {
    if (e && (lessMotion() || e.pointerType !== "mouse")) return;
    if (!e) slot = null;
    if (slot !== hover.slot) {
      const was = hover.slot?.firstElementChild;
      hover.slot?.classList.remove("on");
      if (was instanceof HTMLElement) for (const v of ["--rx", "--ry", "--fo"]) was.style.removeProperty(v);
      hover.slot = slot;
      hover.box = slot?.getBoundingClientRect() ?? null;
      slot?.classList.add("on");
      const foil = slot !== null && slot.querySelector(".cc-foil") !== null && shelf.contains(slot);
      light?.classList.toggle("on", foil);
      if (slot && shelf.contains(slot)) sing(slot);
    }
    if (!slot || !e) return;
    hover.x = e.clientX;
    hover.y = e.clientY;
    if (!hover.waits) {
      hover.waits = true;
      life.frame(lean);
    }
  };
}
