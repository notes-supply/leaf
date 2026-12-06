/**
 * The country's review page's input and words. Keys as in a yard (`WORKS_KEYS`' walking keys, where
 * the player has them): they walk you, or drive the trap. V calls the trap or gets down, and so does
 * the button in the corner, for a phone; + and - zoom; 1 to 9 and 0 put you at a place, N and P at the
 * next and the one before. A tap or a click
 * on the ground goes there; a press that moves before it lets go is no tap. A finger drawn over the
 * ground steers you as the keys do (`finger.ts`), as on a phone in the game, and a ring where it
 * steers from and a dot under it show the drag. The name plates
 * (`crowd.plates`) are written on a canvas of the screen's own pixels over the picture, written
 * again only when one of them moves.
 */
import { placeOf } from "@sequoia-leaf/kit/keyboard.ts";
import type { Scope } from "@sequoia-leaf/kit/scope.ts";
import { must } from "@sequoia-leaf/kit/util.ts";

import type { Plate } from "../src/figure/crowd.ts";
import { Finger } from "../src/figure/finger.ts";
import { writePlate } from "../src/figure/plate.ts";
import type { Box } from "../src/ground-source.ts";
import { WORKS_KEYS } from "../src/keymap.ts";
import type { Input } from "./country-handles.ts";

/** What the page does for what is asked. */
export interface Asked {
  tap(x: number, y: number): void;
  call(): void;
  zoom(by: number): void;
  /** To the nth place (1 to 10, 0 the tenth). */
  jump(n: number): void;
  /** To the next place (1) or the one before (-1). */
  step(by: number): void;
  halt(): void;
}

/** How far a press may move, in CSS pixels, and still be a tap. */
const TAP_MOST = 8;

/** Listens for the keys, the pointer and the trap's button, for as long as `sc` lasts. */
export function listen(sc: Scope, canvas: HTMLCanvasElement, input: Input, asked: Asked): void {
  const held = new Set<string>();
  const on = (way: "left" | "right" | "up" | "down"): number => (WORKS_KEYS.isDown(held, way) ? 1 : 0);
  const steer = (): void => {
    [input.dx, input.dy] = [on("right") - on("left"), on("down") - on("up")];
  };
  sc.on(window, "keydown", (e) => {
    if (e.repeat) return;
    held.add(placeOf(e));
    steer();
    const n = e.key === "0" ? 10 : Number(e.key);
    if (e.code === "KeyV") asked.call();
    else if (e.key === "+" || e.key === "=") asked.zoom(1);
    else if (e.key === "-") asked.zoom(-1);
    else if (e.key === "n" || e.key === "p") asked.step(e.key === "n" ? 1 : -1);
    else if (n >= 1 && n <= 10) asked.jump(n);
  });
  sc.on(window, "keyup", (e) => {
    held.delete(placeOf(e));
    steer();
  });
  sc.on(window, "blur", () => {
    held.clear();
    steer();
    asked.halt();
  });
  const down = { x: 0, y: 0, on: false, finger: -1 };
  sc.on(canvas, "pointerdown", (e) => {
    Object.assign(down, { x: e.clientX, y: e.clientY, on: true });
    // One finger steers; a second puts it out of the way.
    if (e.pointerType === "mouse") return;
    input.finger = down.finger < 0 ? new Finger(e.clientX, e.clientY, e.timeStamp) : null;
    down.finger = e.pointerId;
  });
  sc.on(canvas, "pointermove", (e) => {
    input.pointer = { x: e.clientX, y: e.clientY };
    if (e.pointerId === down.finger) input.finger?.move(e.clientX, e.clientY, e.timeStamp);
    if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > TAP_MOST) down.on = false;
  });
  const lift = (e: PointerEvent): void => {
    if (down.on && e.type === "pointerup") asked.tap(e.clientX, e.clientY);
    down.on = false;
    if (e.pointerId !== down.finger) return;
    input.finger = null;
    down.finger = -1;
  };
  sc.on(canvas, "pointerup", lift);
  sc.on(canvas, "pointercancel", lift);
  const button = document.createElement("button");
  button.textContent = "Trap (V)";
  button.style.cssText =
    "position:fixed;right:12px;bottom:12px;padding:10px 14px;font:14px monospace;color:#fff3cf;background:#3b1f19;border:2px solid #1a0f1e";
  sc.on(button, "click", () => asked.call());
  document.body.append(button);
}

/** The finger's ring and dot (`listen`), made once. */
const marks: { ring: HTMLDivElement | null; dot: HTMLDivElement | null } = { ring: null, dot: null };

/** A round mark of `size` CSS pixels, hidden. */
function mark(size: number, look: string): HTMLDivElement {
  const m = document.createElement("div");
  m.style.cssText = `position:fixed;left:0;top:0;width:${size}px;height:${size}px;margin:${-size / 2}px 0 0 ${-size / 2}px;border-radius:50%;pointer-events:none;display:none;${look}`;
  document.body.append(m);
  return m;
}

/** Shows where a finger steers from and where it is, while one is down (for a clip of steering by touch). */
export function showFinger(f: Finger | null): void {
  marks.ring ??= mark(64, "border:2px solid rgba(255,243,207,0.5)");
  marks.dot ??= mark(28, "background:rgba(255,243,207,0.45)");
  for (const [m, at] of [
    [marks.ring, f?.seen.from],
    [marks.dot, f?.seen.at],
  ] as const) {
    m.style.display = at ? "block" : "none";
    if (at) m.style.transform = `translate(${at.x}px, ${at.y}px)`;
  }
}

/** What the plates' canvas shows: a line naming each plate where it is, so it is written again only when that changes. */
const shown = { key: "" };

/** Writes the plates over the picture: each over its person's head, at the screen's own pixels. */
export function writePlates(words: HTMLCanvasElement, plates: readonly Plate[], v: Box, z: number): void {
  const dpr = devicePixelRatio;
  const [w, h] = [Math.round(innerWidth * dpr), Math.round(innerHeight * dpr)];
  const px = Math.max(1, Math.round(dpr * 1.5));
  const places = plates.map((pl) => {
    const lift = pl.mode === "trap" ? 32 : 24;
    return { pl, hx: Math.round((pl.x - v.x) * z), hy: Math.round((pl.y - v.y - lift) * z) - 2 * px };
  });
  const key = `${w},${h}|${places.map((q) => `${q.pl.name},${q.hx},${q.hy},${Math.round(q.pl.alpha * 20)}`).join("|")}`;
  if (key === shown.key) return;
  shown.key = key;
  if (words.width !== w || words.height !== h) {
    [words.width, words.height] = [w, h];
    words.style.transform = `scale(${1 / dpr})`;
  }
  const g = must(words.getContext("2d"), "the plates' canvas");
  g.clearRect(0, 0, w, h);
  for (const q of places) writePlate(g, q.pl.name, q.hx, q.hy, q.pl.alpha, px);
}
