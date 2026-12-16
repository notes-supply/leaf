import { el } from "@sequoia-leaf/kit/dom.ts";
import type { Scope } from "@sequoia-leaf/kit/scope.ts";
import type { Point } from "@sequoia-leaf/world";

import { type Line, PLACES } from "./neighbours.ts";
import type { Walk } from "./walk.ts";

interface Actions {
  home?: string;
  goHome?: () => void;
  out?: () => void;
  zoom: (by: number) => void;
  at: (u: number, v: number) => Point;
}

const button = (text: string, go: () => void, cls = "") => el("button", cls, { type: "button", text, onclick: go });
const direction: Readonly<Record<string, readonly [number, number]>> = {
  w: [0, -1],
  a: [-1, 0],
  s: [0, 1],
  d: [1, 0],
  arrowup: [0, -1],
  arrowleft: [-1, 0],
  arrowright: [1, 0],
  arrowdown: [0, 1],
};

/** A tap walks there. Drag anywhere to steer and lift to stop. Buttons and keys use the very same walk. */
export function controls(life: Scope, parent: HTMLElement, walk: Walk, actions: Actions) {
  const where = el("div", "city-where");
  const area = el("span");
  const label = el("strong");
  where.append(area, label);
  const links = el("div", "city-links");
  if (actions.goHome) links.append(button(actions.home ?? "My yard", actions.goHome, "city-home"));
  if (actions.out) links.append(button("Lobby", actions.out));
  const prompt = button("", () => walk.act(), "city-action");
  const meet = el("div", "city-talk", { "aria-live": "polite" });
  const root = el("div", "city-walk", { tabindex: "-1" }, where, links, prompt, meet);
  parent.append(root);
  life.hold(() => root.remove());
  const keys = new Set<string>();
  const move = () => {
    let dx = 0,
      dy = 0;
    for (const key of keys) {
      const d = direction[key];
      if (d) {
        dx += d[0];
        dy += d[1];
      }
    }
    walk.steer(dx, dy);
  };
  const hush = (e: Event) => {
    e.stopImmediatePropagation();
    e.preventDefault();
  };
  const keydown = (e: KeyboardEvent) => {
    if (e.altKey || e.ctrlKey || e.metaKey || e.key === "Tab") return;
    const k = e.key.toLowerCase();
    if (
      (k === " " || k === "enter") &&
      e.target instanceof HTMLButtonElement &&
      root.contains(e.target) &&
      e.target.matches(":focus-visible")
    )
      return;
    hush(e);
    if (e.repeat) return;
    if (direction[k]) {
      keys.add(k);
      move();
    } else if (k === "escape") {
      if (walk.conversation) walk.conversation = null;
      else actions.goHome?.();
    } else if (k === "+" || k === "=") actions.zoom(1);
    else if (k === "-") actions.zoom(-1);
    else if (walk.conversation && Number(k) > 0) {
      const reply = walk.conversation.replies?.[Number(k) - 1];
      if (reply) walk.conversation = reply[1]();
    } else if (k === " " || k === "enter" || k === "e") {
      if (walk.conversation) walk.conversation = null;
      else walk.act();
    }
  };
  life.on(window, "keydown", keydown, { capture: true });
  life.on(
    window,
    "keyup",
    (e) => {
      if (!keys.delete(e.key.toLowerCase())) return;
      hush(e);
      move();
    },
    { capture: true },
  );
  let press: { x: number; y: number; id: number; drag: boolean } | null = null;
  const clear = () => {
    press = null;
    keys.clear();
    walk.stop();
  };
  life.on(window, "blur", clear);
  life.on(
    root,
    "wheel",
    (e) => {
      hush(e);
      if (e.deltaY) actions.zoom(-Math.sign(e.deltaY));
    },
    { passive: false },
  );
  life.on(root, "pointerdown", (e) => {
    if (press || e.button !== 0 || e.target !== root) return;
    root.focus({ preventScroll: true });
    root.setPointerCapture(e.pointerId);
    press = { id: e.pointerId, x: e.clientX, y: e.clientY, drag: false };
  });
  life.on(root, "pointermove", (e) => {
    if (press?.id !== e.pointerId) return;
    const dx = e.clientX - press.x,
      dy = e.clientY - press.y;
    if (Math.hypot(dx, dy) < 8) {
      if (press.drag) walk.steer(0, 0);
      return;
    }
    press.drag = true;
    walk.steer(dx, dy);
  });
  life.on(root, "pointercancel", clear);
  life.on(root, "pointerup", (e) => {
    if (press?.id !== e.pointerId) return;
    if (press.drag) move();
    else {
      const box = root.getBoundingClientRect();
      const p = actions.at((e.clientX - box.x) / box.width, (e.clientY - box.y) / box.height);
      walk.tap(p.x, p.y);
    }
    press = null;
  });
  let before: Line | null = null;
  function refresh() {
    const at = walk.district;
    const floor = walk.floor;
    const district = walk.room
      ? floor === 0
        ? "Ground floor"
        : floor === 1
          ? PLACES[walk.room.use].upstairs
          : "The rafters"
      : "Guild City";
    if (label.textContent !== at) label.textContent = at;
    if (area.textContent !== district) area.textContent = district;
    const action = walk.prompt;
    const text = action?.label ?? "";
    if (prompt.textContent !== text) prompt.textContent = text;
    prompt.hidden = !text || walk.body.going;
    const line = walk.conversation;
    meet.hidden = !line;
    if (line === before) return;
    before = line;
    meet.replaceChildren();
    if (!line) return;
    const replies = el("div", "city-replies");
    for (const [text, reply] of line.replies ?? [])
      replies.append(
        button(text, () => {
          walk.conversation = reply();
        }),
      );
    replies.append(
      button(line.replies ? "See you" : "Close", () => {
        walk.conversation = null;
      }),
    );
    meet.append(el("strong", "", { text: line.who }), el("p", "", { text: line.text }), replies);
  }
  refresh();
  return refresh;
}
