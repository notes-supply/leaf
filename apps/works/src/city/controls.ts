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
  overview: (open: boolean) => void;
  at: (u: number, v: number) => Point;
  tap: (x: number, y: number) => void;
}

const button = (text: string, go: () => void, cls = "") => el("button", cls, { type: "button", text, onclick: go });
function hush(e: Event) {
  e.stopImmediatePropagation();
  e.preventDefault();
}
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
  if (actions.out) links.append(button("Lobby", actions.out));
  if (actions.goHome) links.append(button(actions.home ?? "My yard", actions.goHome, "city-home"));
  const zoom = el("div", "city-zoom");
  for (const by of [1, -1]) {
    const b = button(by > 0 ? "+" : "−", () => actions.zoom(by));
    b.setAttribute("aria-label", by > 0 ? "Zoom in" : "Zoom out");
    zoom.append(b);
  }
  const toggleMap = () => {
    if (walk.room) return;
    if (!walk.map) {
      walk.stop();
      walk.conversation = null;
    }
    walk.map = !walk.map;
    actions.overview(walk.map);
  };
  const map = button("Map", toggleMap, "city-atlas");
  map.setAttribute("aria-keyshortcuts", "M");
  links.append(zoom, map);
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
  const keydown = (e: KeyboardEvent) => {
    if (root.inert || e.target instanceof HTMLSelectElement || e.altKey || e.ctrlKey || e.metaKey || e.key === "Tab")
      return;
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
    if (k === "m" || (k === "escape" && walk.map)) toggleMap();
    else if (direction[k]) {
      if (walk.map) toggleMap();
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
      if (walk.map) return toggleMap();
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
  const touches = new Map<number, { x: number; y: number }>();
  let span = 0;
  let wheel = 0,
    lastWheel = 0;
  const clear = () => {
    touches.clear();
    span = 0;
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
      if (e.timeStamp - lastWheel > 160 || e.deltaY * wheel < 0) wheel = 0;
      lastWheel = e.timeStamp;
      wheel += e.deltaY * (e.deltaMode ? 30 : e.ctrlKey ? 5 : 1);
      if (Math.abs(wheel) >= 44) {
        actions.zoom(-Math.sign(wheel));
        wheel = 0;
      }
    },
    { passive: false },
  );
  life.on(root, "pointerdown", (e) => {
    if (e.button !== 0 || e.target !== root) return;
    root.focus({ preventScroll: true });
    root.setPointerCapture(e.pointerId);
    touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (touches.size > 1) {
      if (press?.drag) move();
      press = null;
      const first = touches.values().next().value;
      span = first ? Math.hypot(first.x - e.clientX, first.y - e.clientY) : 0;
      return;
    }
    press = { id: e.pointerId, x: e.clientX, y: e.clientY, drag: false };
  });
  life.on(root, "pointermove", (e) => {
    const pt = touches.get(e.pointerId);
    if (!pt) return;
    pt.x = e.clientX;
    pt.y = e.clientY;
    if (touches.size === 2) {
      const [a, b] = touches.values();
      if (!a || !b) return;
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      if (span > 0 && (dist > span * 1.28 || dist < span * 0.78)) {
        actions.zoom(dist > span ? 1 : -1);
        span = dist;
      }
      return;
    }
    if (press?.id !== e.pointerId) return;
    const dx = e.clientX - press.x,
      dy = e.clientY - press.y;
    if (Math.hypot(dx, dy) < 8) {
      if (press.drag) walk.steer(0, 0);
      return;
    }
    if (walk.map) toggleMap();
    press.drag = true;
    walk.steer(dx, dy);
  });
  life.on(root, "pointercancel", clear);
  life.on(root, "pointerup", (e) => {
    touches.delete(e.pointerId);
    if (press?.id !== e.pointerId) return;
    if (press.drag) move();
    else {
      const box = root.getBoundingClientRect();
      const p = actions.at((e.clientX - box.x) / box.width, (e.clientY - box.y) / box.height);
      actions.tap(p.x, p.y);
      if (walk.map) toggleMap();
    }
    press = null;
  });
  let before: Line | null = null;
  function refresh() {
    const mapText = walk.map ? "Back" : "Map";
    if (map.textContent !== mapText) map.textContent = mapText;
    if (map.hidden !== !!walk.reveal) map.hidden = !!walk.reveal;
    const at = walk.map ? "Pick a street" : walk.destination || walk.district;
    const floor = walk.floor;
    const district = walk.destination
      ? "Walking to"
      : walk.room
        ? floor === 0
          ? "Ground floor"
          : floor === 1
            ? PLACES[walk.room.use].upstairs
            : "The rafters"
        : at === "Open country"
          ? "The Works"
          : "Guild City";
    if (label.textContent !== at) label.textContent = at;
    if (area.textContent !== district) area.textContent = district;
    const action = walk.map || walk.body.going ? null : walk.prompt;
    const text = action?.label ?? "";
    if (prompt.textContent !== text) prompt.textContent = text;
    const hide = !text;
    if (prompt.hidden !== hide) prompt.hidden = hide;
    const line = walk.conversation;
    if (meet.hidden !== !line) meet.hidden = !line;
    if (line === before) return;
    before = line;
    meet.replaceChildren();
    if (!line) return;
    const replies = el("div", "city-replies");
    if (line.hall) replies.append(button("Walk to Guild hall", () => walk.toHall()));
    if (line.place) replies.append(button("Walk to " + PLACES[line.place].name, () => walk.follow()));
    for (const [answer, reply] of line.replies ?? [])
      replies.append(
        button(answer, () => {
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
