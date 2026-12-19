/** The same ink, lettering, bubbles and wood signs that Town uses.
 * All geometry here is in the Works words canvas's device pixels. */
import { clamp } from "@sequoia-leaf/core";
import { el } from "@sequoia-leaf/kit/dom.ts";
import { CREAM, GOLD, INK } from "@sequoia-leaf/kit/palette.ts";
import { STILL } from "@sequoia-leaf/kit/press.ts";
import { quietLeft } from "@sequoia-leaf/kit/repeat.ts";
import type { Scope } from "@sequoia-leaf/kit/scope.ts";
import { prompt, promptSize } from "@sequoia-leaf/kit/signs.ts";
import { write } from "@sequoia-leaf/kit/text.ts";
import type { Ctx } from "@sequoia-leaf/kit/util.ts";
import type { Point } from "@sequoia-leaf/world";

import { inset } from "../camera.ts";
import { S } from "../state.ts";
import { type Box, promptCentre } from "./position.ts";

export interface Action {
  label: string;
  key?: string;
  caption?: string;
  press: () => void;
  hold?: (down: boolean) => void;
  cooling?: number;
  glow?: string;
  icon?: HTMLCanvasElement;
}
type Hit = Box & { action: Action };
const covers = (b: Box, p: Point) => p.x >= b.x && p.x < b.x + b.w && p.y >= b.y && p.y < b.y + b.h;
export class Targets {
  readonly hits: Hit[] = [];
  readonly #down = new Map<number, { action: Action; x: number; y: number }>();
  readonly #fallback = el("div", "", { "aria-live": "polite" });
  #last?: { key: string | undefined; label: string; at: number; x: number; y: number };
  #stamp = "";
  #focus = -1;
  pointer: Point | null = null;
  spoken = "";
  constructor(life: Scope, canvas: HTMLCanvasElement) {
    // Native canvas fallback exposes the very same choices to readers and
    // keyboard focus. There is no visible or positioned DOM over the picture.
    canvas.append(this.#fallback);
    life.hold(() => {
      this.clear();
      this.#fallback.remove();
    });
  }
  clear() {
    for (const { action } of this.#down.values()) action.hold?.(false);
    this.#down.clear();
    this.hits.length = 0;
  }
  begin(g: Ctx) {
    this.hits.length = 0;
    this.spoken = "";
    g.clearRect(0, 0, g.canvas.width, g.canvas.height);
  }
  dismiss() {
    this.clear();
    this.spoken = "";
    this.pointer = null;
    this.publish();
  }
  hover(pt: Point | null) {
    this.pointer = pt ? { x: pt.x * S.view.dpr, y: pt.y * S.view.dpr } : null;
    return !!(pt && this.at(pt.x, pt.y));
  }
  at(x: number, y: number) {
    const p = { x: x * S.view.dpr, y: y * S.view.dpr };
    return this.hits.find((b) => covers(b, p))?.action;
  }
  press(key: string) {
    const target = this.hits.find(({ action }) => action.key?.toLowerCase() === key);
    if (!target || target.action.hold) return false;
    target.action.press();
    return true;
  }
  down(e: Pick<PointerEvent, "button" | "pointerId" | "clientX" | "clientY">) {
    const a = this.at(e.clientX, e.clientY);
    if (!a || e.button !== 0) return false;
    const was = this.#last;
    if (
      was &&
      quietLeft(was.at) > 0 &&
      (was.key !== a.key || was.label !== a.label) &&
      Math.hypot(was.x - e.clientX, was.y - e.clientY) <= STILL
    )
      return true;
    this.#down.set(e.pointerId, { action: a, x: e.clientX, y: e.clientY });
    a.hold?.(true);
    return true;
  }
  up(e: Pick<PointerEvent, "type" | "pointerId" | "clientX" | "clientY">) {
    const down = this.#down.get(e.pointerId);
    if (!down) return false;
    this.#down.delete(e.pointerId);
    const a = down.action;
    if (a.hold) a.hold(false);
    else if (e.type === "pointerup") {
      const current = this.at(e.clientX, e.clientY);
      const same = (choice: Action) => choice.key === a.key && choice.label === a.label;
      const target =
        current ??
        (Math.hypot(e.clientX - down.x, e.clientY - down.y) < 6
          ? this.hits.find((hit) => same(hit.action))?.action
          : undefined);
      if (target && same(target)) {
        this.#last = { key: a.key, label: a.label, x: e.clientX, y: e.clientY, at: performance.now() };
        target.press();
      }
    }
    return true;
  }
  add(action: Action, box: Box) {
    const index = this.hits.length;
    this.hits.push({ ...box, action });
    return index === this.#focus || !!(this.pointer && covers(box, this.pointer));
  }
  publish() {
    const stamp = this.spoken + "|" + this.hits.map(({ action: a }) => a.label).join("|");
    if (stamp === this.#stamp) return;
    this.#stamp = stamp;
    this.#focus = -1;
    this.#fallback.replaceChildren(
      this.spoken,
      ...this.hits.map(({ action: a }, i) =>
        el("button", "", {
          type: "button",
          text: a.label,
          ...(a.key ? { "aria-keyshortcuts": a.key } : {}),
          onfocus: () => {
            this.#focus = i;
          },
          onblur: () => {
            this.#focus = -1;
          },
          onclick: () => this.hits[i]?.action.press(),
        }),
      ),
    );
  }
}

export class Words {
  readonly g: Ctx;
  readonly px: number;
  readonly targets: Targets;
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly width: number;
  readonly height: number;
  readonly centre: number;
  readonly step: number;
  readonly #project: (at: Point) => Point;
  constructor(g: Ctx, px: number, targets: Targets, project: (at: Point) => Point) {
    const ratio = S.view.dpr;
    this.g = g;
    this.px = px;
    this.targets = targets;
    this.#project = project;
    this.left = Math.ceil(inset.left * ratio) + 4 * px;
    this.right = g.canvas.width - Math.ceil(inset.right * ratio) - 4 * px;
    this.top = Math.ceil(inset.top * ratio) + 4 * px;
    this.bottom = g.canvas.height - Math.ceil(inset.bottom * ratio) - 5 * px;
    this.width = this.right - this.left;
    this.height = this.bottom - this.top;
    this.centre = Math.round((this.left + this.right) / 2);
    this.step = Math.max(21 * px, S.finger ? Math.ceil(43 * ratio) : 0);
    g.imageSmoothingEnabled = false;
  }
  project(at: Point): Point {
    const p = this.#project(at),
      k = S.view.dpr;
    return { x: Math.round(p.x * k), y: Math.round(p.y * k) };
  }
  inside(p: Point, margin = 0) {
    return (
      p.x >= this.left - margin && p.x <= this.right + margin && p.y >= this.top - margin && p.y <= this.bottom + margin
    );
  }
  x(x: number, wide: number) {
    return Math.round(clamp(x - wide / 2, this.left, Math.max(this.left, this.right - wide)));
  }
  caption(text: string, x: number, y: number, colour = CREAM, bold = true) {
    write(this.g, text, Math.round(x), Math.round(y), { px: this.px, bold, colour, align: "center", edge: INK });
  }
  sign(a: Action, anchor: Point, player: Point, bob: number, alpha: number) {
    const size = this.measure(a);
    const head = this.project({ x: player.x - 9, y: player.y - 25 });
    const foot = this.project({ x: player.x + 9, y: player.y + 3 });
    const pos = promptCentre(
      { x: this.left, y: this.top, w: this.width, h: this.height },
      anchor,
      { w: size.w, h: this.step },
      { x: head.x, y: head.y, w: foot.x - head.x, h: foot.y - head.y },
      2 * this.px,
    );
    const y = pos.y + bob;
    this.g.globalAlpha = alpha;
    this.button(a, pos.x, y, true);
    this.g.globalAlpha = 1;
    return y;
  }
  measure(a: Action) {
    const key = S.finger ? "" : (a.key ?? "");
    const text = a.caption ?? a.label;
    const size = promptSize(this.g, key, text, this.px);
    const icon = a.icon;
    return { key, text, ...size, w: size.w + (icon ? Math.round((icon.width * 15) / icon.height + 3) * this.px : 0) };
  }
  /** Centre the touch area around a sign. Hit areas never overlap the next row. */
  button(a: Action, x: number, y: number, name = false) {
    const { g, px } = this;
    const { w, h, key, text } = this.measure(a);
    const left = this.x(x, w),
      top = Math.round(y - h / 2);
    const x0 = left + (a.icon ? w - promptSize(g, key, text, px).w : 0);
    const dy = Math.floor((this.step - h) / 2);
    const active = this.targets.add(a, { x: left - 2 * px, y: top - dy, w: w + 4 * px, h: this.step });
    const lit = a.glow ?? (active ? GOLD[2] : undefined);
    if (lit && !name) {
      g.fillStyle = lit;
      g.fillRect(x0 - px, top - px, w - (x0 - left) + 2 * px, h + 2 * px);
    }
    if (a.cooling && a.cooling > 0) g.globalAlpha = 0.71;
    prompt(g, key, text, x0, top, px, name ? (active ? GOLD[2] : CREAM) : undefined);
    g.globalAlpha = 1;
    if (a.icon) g.drawImage(a.icon, left, top + px, x0 - left - px, Math.round(15 * px));
    if (a.cooling !== undefined) {
      g.fillStyle = lit ?? GOLD[1];
      g.fillRect(x0 + 2 * px, top + h - px, Math.round((left + w - x0 - 4 * px) * (1 - clamp(a.cooling, 0, 1))), px);
    }
  }
  /** Fold replies as a group around their owner, even as the camera moves. */
  rows(actions: readonly Action[], limit = this.width) {
    const rows: { width: number; items: { action: Action; w: number }[] }[] = [];
    for (const action of actions) {
      const { w } = this.measure(action);
      let row = rows.at(-1);
      if (!row || row.width + w + 5 * this.px > limit) {
        row = { width: 0, items: [] };
        rows.push(row);
      }
      if (row.items.length) row.width += 5 * this.px;
      row.items.push({ action, w });
      row.width += w;
    }
    return rows;
  }
  row(row: ReturnType<Words["rows"]>[number], x: number, y: number) {
    let left = this.x(x, row.width);
    for (const i of row.items) {
      this.button(i.action, left + i.w / 2, y);
      left += i.w + 5 * this.px;
    }
  }
}
