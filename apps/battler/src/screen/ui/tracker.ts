import { link } from "@sequoia-leaf/kit/card.ts";
import { el } from "@sequoia-leaf/kit/dom.ts";

import { pic } from "./cards.ts";

export interface Slot {
  pic: HTMLCanvasElement;
  cls: string;
  label: string;
  ref: string;
  press?: () => void;
  stop?: boolean;
}

export interface Clock {
  label: string;
  seconds: number | null;
  left: number;
  full: number;
}

export interface Track {
  where: readonly [string, string] | null;
  slots: readonly Slot[] | (() => readonly Slot[]);
  key: string;
  clock: Clock | null;
}

const DRAIN: { box: HTMLElement | null; end: number; from: number; anim: Animation | null } = {
  box: null,
  end: 0,
  from: 0,
  anim: null,
};

function fullNow(): number {
  const { anim, from } = DRAIN;
  const t = anim?.currentTime;
  const ms = anim?.effect?.getTiming().duration;
  return typeof t === "number" && typeof ms === "number" && ms > 0 ? from * Math.max(0, 1 - t / ms) : 0;
}

function drain(box: HTMLElement, clock: Clock | null): void {
  const fill = box.querySelector<HTMLElement>(".drain > i");
  if (!fill || !clock) {
    DRAIN.anim?.cancel();
    DRAIN.anim = null;
    DRAIN.end = 0;
    return;
  }
  const end = performance.now() + clock.left;
  if (DRAIN.box === box && DRAIN.anim && Math.abs(end - DRAIN.end) < 300) return;
  const share = clock.full > 0 ? Math.min(1, Math.max(0, clock.left / clock.full)) : 0;
  const now = DRAIN.box === box ? fullNow() : 0;
  DRAIN.box = box;
  DRAIN.end = end;
  DRAIN.from = share < now ? now : share;
  DRAIN.anim?.cancel();
  DRAIN.anim = fill.animate([{ transform: `scaleX(${DRAIN.from})` }, { transform: "scaleX(0)" }], {
    duration: Math.max(1, clock.left),
    easing: "linear",
    fill: "forwards",
  });
}

function slotOf(slot: Slot): HTMLElement {
  const button = el(
    "button",
    `k-slot pip ${slot.cls}`.trim(),
    { type: "button", "aria-label": slot.label, onclick: slot.press ?? null },
    pic(slot.pic),
  );
  button.tabIndex = slot.stop ? 0 : -1;
  link(button, slot.ref, { acts: slot.press !== undefined });
  return button;
}

function clockParts(box: HTMLElement): void {
  if (box.querySelector(".when")) return;
  box.append(
    el("span", "when", { role: "timer", "aria-live": "off" }, el("span", "stage"), el("b", "secs")),
    el("i", "drain", { "aria-hidden": "true" }, el("i")),
  );
}

export function drawTrack(box: HTMLElement, track: Track): void {
  box.classList.toggle("timed", track.clock !== null);
  if (box.dataset.key !== track.key) {
    box.dataset.key = track.key;
    const kept = [...box.querySelectorAll(":scope > .when, :scope > .drain")];
    const slots = typeof track.slots === "function" ? track.slots() : track.slots;
    box.replaceChildren(...whereOf(track.where), ...slots.map(slotOf), ...kept);
  }
  drawClock(box, track.clock);
}

function whereOf(where: Track["where"]): HTMLElement[] {
  if (!where) return [];
  const [word, number] = where;
  return [el("b", "where k-gold", {}, word ? el("span", "wide-only", { text: word }) : null, number)];
}

function drawClock(box: HTMLElement, clock: Clock | null): void {
  if (!clock) {
    for (const part of box.querySelectorAll(":scope > .when, :scope > .drain")) part.remove();
    drain(box, null);
    return;
  }
  clockParts(box);
  const { label, seconds } = clock;
  const when = box.querySelector(".when");
  const stage = box.querySelector(".when .stage");
  const secs = box.querySelector(".when .secs");
  const text = seconds === null ? "" : String(seconds);
  if (stage && stage.textContent !== label) stage.textContent = label;
  if (secs && secs.textContent !== text) secs.textContent = text;
  when?.classList.toggle("short", seconds !== null && seconds <= 5);
  when?.setAttribute("aria-label", seconds === null ? label : `${label}, ${seconds} seconds left`);
  drain(box, clock);
}
