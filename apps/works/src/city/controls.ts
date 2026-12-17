import { BAY, finish, garage } from "@sequoia-leaf/country/city/buggy.ts";
import { type Line, PLACES } from "@sequoia-leaf/country/city/neighbours.ts";
import { above, stepsOfHall, threshold, type Walk } from "@sequoia-leaf/country/city/walk.ts";
import { el } from "@sequoia-leaf/kit/dom.ts";
import { placeOf } from "@sequoia-leaf/kit/keyboard.ts";
import type { Scope } from "@sequoia-leaf/kit/scope.ts";
import type { Point } from "@sequoia-leaf/world";

import { WORKS_KEYS } from "../keymap.ts";
import { sample } from "./buggy.ts";
import { fieldControls } from "./field.ts";
import type { JournalActions } from "./fieldbook.ts";

interface Actions {
  held?: ReadonlySet<string> | undefined;
  model?: JournalActions["model"];
  home?: string;
  goHome?: () => void;
  byGate?: (range?: number) => string | undefined;
  throughGate?: () => void;
  out?: () => void;
  zoom: (by: number, x?: number, y?: number) => void;
  overview: (open: boolean, keep: boolean) => void;
  pan: (dx: number, dy: number) => void;
  far: () => boolean;
  at: (u: number, v: number) => Point;
  tap: (x: number, y: number) => void;
  project: (at: Point) => Point;
  portrait: (who: string) => HTMLCanvasElement | undefined;
  hint: (x: number, y: number) => string;
}

const button = (text: string, go: () => void, cls = "") => el("button", cls, { type: "button", text, onclick: go });
function hush(e: Event) {
  e.stopImmediatePropagation();
  e.preventDefault();
}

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
  const keys = new Set(actions.held);
  let joining = walk.connecting;
  const toggleMap = (keep = false) => {
    if (walk.room) return;
    if (!walk.map) {
      walk.input({ kind: "stop" });
    }
    keys.clear();
    walk.map = !walk.map;
    actions.overview(walk.map, keep);
  };
  const map = button("Map", () => toggleMap(), "city-atlas");
  map.setAttribute("aria-keyshortcuts", "M");
  links.append(zoom, map);
  const use = () => (actions.byGate?.() && !walk.prompt ? actions.throughGate?.() : walk.input({ kind: "use" }));
  const prompt = button("", use, "city-action");
  prompt.setAttribute("aria-keyshortcuts", "E");
  const meet = el("div", "city-talk", { "aria-live": "polite" });
  const hint = el("div", "city-hint", { hidden: true });
  const root = el("div", "city-walk", { tabindex: "-1" }, where, links, prompt, meet, hint);
  parent.append(root);
  life.hold(() => root.remove());
  const field = fieldControls(life, root, links, where, walk, {
    portrait: actions.portrait,
    model: (gear, pose) => actions.model?.(gear, pose),
    pause: () => {
      if (walk.map) toggleMap();
      hover = null;
      keys.clear();
      touches.clear();
      press = null;
      field.move(0, 0);
      if (!walk.conversation && !walk.seat) walk.input({ kind: "stop" });
    },
  });
  const move = (dt = 0) => {
    const dx = +WORKS_KEYS.isDown(keys, "right") - +WORKS_KEYS.isDown(keys, "left");
    const dy = +WORKS_KEYS.isDown(keys, "down") - +WORKS_KEYS.isDown(keys, "up");
    field.move(dx, dy);
    if (!walk.map) walk.input({ kind: walk.car?.driving ? "wheel" : "steer", x: dx, y: dy });
    else if (dt && (dx || dy)) {
      const by = (dt * -520) / Math.hypot(dx, dy);
      actions.pan(dx * by, dy * by);
    }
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
    const act = WORKS_KEYS.of(e)?.id;
    if (!field.book.open && (act === "up" || act === "down" || act === "left" || act === "right")) {
      keys.add(placeOf(e));
      move();
      return;
    }
    if (field.press(k)) return;
    if (k === "m" || (k === "escape" && walk.map)) toggleMap();
    else if (k === "escape") {
      if (walk.conversation) walk.input({ kind: "close" });
      else actions.goHome?.();
    } else if (k === "+" || k === "=") actions.zoom(1);
    else if (k === "-") actions.zoom(-1);
    else if (walk.conversation && Number(k) > 0) {
      const reply = walk.conversation.replies?.[Number(k) - 1];
      if (reply) walk.input({ kind: "reply", index: Number(k) - 1 });
    } else if (k === " " || k === "enter" || k === "e") {
      if (walk.map) return toggleMap();
      if (walk.conversation) walk.input({ kind: "close" });
      else use();
    }
  };
  life.on(window, "keydown", keydown, { capture: true });
  life.on(
    window,
    "keyup",
    (e) => {
      field.release(e.key.toLowerCase());
      if (!keys.delete(placeOf(e))) return;
      hush(e);
      move();
    },
    { capture: true },
  );
  let press: { x: number; y: number; id: number; drag: boolean } | null = null;
  const touches = new Map<number, { x: number; y: number }>();
  let hover: Point | null = null;
  let span = 0;
  let wheel = 0,
    lastWheel = 0;
  const clear = () => {
    hover = null;
    touches.clear();
    span = 0;
    press = null;
    keys.clear();
    field.clear();
    field.move(0, 0);
    if (field.book.open && walk.conversation) return;
    walk.input({ kind: "stop" });
  };
  life.on(window, "blur", clear);
  life.on(
    root,
    "wheel",
    (e) => {
      if (field.book.open || (e.target instanceof Node && meet.contains(e.target))) return;
      hush(e);
      if (e.timeStamp - lastWheel > 160 || e.deltaY * wheel < 0) wheel = 0;
      lastWheel = e.timeStamp;
      wheel += e.deltaY * (e.deltaMode ? 30 : e.ctrlKey ? 5 : 1);
      if (Math.abs(wheel) >= 44) {
        actions.zoom(-Math.sign(wheel), e.clientX, e.clientY);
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
    hover = null;
    if (!pt) {
      if (e.target === root && e.pointerType !== "touch") {
        const box = root.getBoundingClientRect();
        const x = e.clientX - box.x,
          y = e.clientY - box.y;
        hover = { x: x / box.width, y: y / box.height };
        hint.style.left = Math.max(100, Math.min(box.width - 100, x)) + "px";
        hint.style.top = (y > 56 ? y - 44 : y + 22) + "px";
      }
      return;
    }
    const mx = e.clientX - pt.x,
      my = e.clientY - pt.y;
    pt.x = e.clientX;
    pt.y = e.clientY;
    if (touches.size === 2) {
      const [a, b] = touches.values();
      if (!a || !b) return;
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      if (walk.map) actions.pan(mx / 2, my / 2);
      if (span > 0 && (dist > span * 1.28 || dist < span * 0.78)) {
        actions.zoom(dist > span ? 1 : -1, (a.x + b.x) / 2, (a.y + b.y) / 2);
        span = dist;
      }
      return;
    }
    if (press?.id !== e.pointerId) return;
    const dx = e.clientX - press.x,
      dy = e.clientY - press.y;
    const moved = Math.hypot(dx, dy) >= 8;
    if (!press.drag && !moved) return;
    if (!walk.car?.driving && !walk.room && !walk.map && actions.far()) toggleMap(true);
    if (walk.map) actions.pan(press.drag ? mx : dx, press.drag ? my : dy);
    else {
      field.move(moved ? dx : 0, moved ? dy : 0);
      walk.input({ kind: "steer", x: moved ? dx : 0, y: moved ? dy : 0 });
    }
    press.drag = true;
  });
  life.on(root, "pointerleave", () => {
    hover = null;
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
  function refresh(dt = 0) {
    const clearing = field.refresh();
    if (keys.size && (walk.map || (joining && !walk.connecting))) move(dt);
    joining = walk.connecting;
    const point = hover && !press && !walk.conversation ? actions.at(hover.x, hover.y) : null;
    const caption = point ? actions.hint(point.x, point.y) : "";
    if (hint.textContent !== caption) hint.textContent = caption;
    if (hint.hidden !== !caption) hint.hidden = !caption;
    const hand = walk.map || (!walk.room && actions.far());
    const cursor = caption ? "pointer" : hand ? (press?.drag ? "grabbing" : "grab") : "crosshair";
    if (root.style.cursor !== cursor) root.style.cursor = cursor;
    const mapText = walk.map ? "Back" : "Map";
    if (map.textContent !== mapText) map.textContent = mapText;
    if (map.hidden !== !!walk.reveal) map.hidden = !!walk.reveal;
    const gate = actions.byGate?.(112);
    const at = walk.connecting
      ? "Joining the street…"
      : walk.map
        ? "Drag to explore"
        : walk.destination || clearing || gate || walk.district;
    const floor = walk.floor;
    const district = walk.car?.driving
      ? walk.car.speed < 0
        ? "Buggy · Reverse"
        : "Buggy"
      : walk.destination
        ? "Walking to"
        : walk.room
          ? floor === 0
            ? "Ground floor"
            : floor === 1
              ? PLACES[walk.room.use].upstairs
              : "The rafters"
          : gate
            ? "My gate"
            : clearing || at === "Open country" || walk.roadside
              ? "The Works"
              : "Guild City";
    if (label.textContent !== at) label.textContent = at;
    if (area.textContent !== district) area.textContent = district;
    const action = walk.connecting || walk.map || walk.body.going ? null : walk.prompt;
    const text =
      action?.label ??
      (!walk.connecting && !walk.map && !walk.body.going && !walk.conversation && actions.byGate?.()
        ? "Through my gate"
        : "");
    if (!action && text) {
      prompt.classList.remove("city-anchor");
      prompt.style.left = "";
      prompt.style.bottom = "";
    }
    if (prompt.textContent !== text) prompt.textContent = text;
    const hide = !text;
    if (prompt.hidden !== hide) prompt.hidden = hide;
    if (action) {
      // Keep the action on the object while walking outside. In a room the stair, counter and
      // exit are a few steps apart, so leave a clear view of the floor.
      const pin = !hand && !walk.room && action.action !== "park" ? actions.project(above(action)) : null;
      const anchored =
        pin &&
        pin.y > 112 &&
        pin.y < innerHeight - 8 &&
        pin.x > 0 &&
        pin.x < innerWidth &&
        (pin.y > 282 || pin.x < innerWidth - 244);
      const left = anchored ? Math.round(Math.max(120, Math.min(innerWidth - 120, pin.x))) + "px" : "";
      const bottom = anchored ? innerHeight - Math.round(pin.y) + "px" : "";
      if (prompt.style.left !== left) {
        prompt.style.left = left;
        prompt.classList.toggle("city-anchor", !!anchored);
      }
      if (prompt.style.bottom !== bottom) prompt.style.bottom = bottom;
    }
    const line = walk.conversation;
    if (meet.hidden !== !line) meet.hidden = !line;
    if (line === before) return;
    before = line;
    meet.replaceChildren();
    if (!line) return;
    const replies = el("div", line.paints ? "city-replies city-swatches" : "city-replies");
    // Keep dialogue and dismissal in their usual row. A new service must
    // never move the next reply under the press that opened it.
    const services = el("div", "city-replies");
    meet.classList.toggle("city-directions", !!line.routes);
    const route = (name: string, target: Point, go: () => void) => {
      const item = button(name, go, "city-route");
      const angle = Math.atan2(target.y - walk.body.y, target.x - walk.body.x);
      item.style.setProperty("--bearing", Math.round((angle * 4) / Math.PI) * 45 + "deg");
      replies.append(item);
    };
    for (const [index, store] of (line.routes ?? []).entries()) {
      const lot = walk.streets.shops.find((s) => s.use === store);
      if (lot) route(PLACES[store].name, threshold(lot), () => walk.input({ kind: "route", index }));
    }
    if (line.ride) replies.append(button("Drive buggy", () => walk.input({ kind: "route", index: 0 })));
    if (line.garage) route(garage, BAY, () => walk.input({ kind: "route", index: line.routes?.length ?? 0 }));
    const bench = line.bench;
    const trail = line.trail === undefined ? undefined : walk.streets.places[line.trail];
    if (trail)
      replies.append(
        button(trail.danger ? "Enter open PvP" : "Enter clearing", () => walk.input({ kind: "route", index: 0 })),
      );
    if (bench && walk.field && !line.paints) services.append(button("Make gear", () => field.book.show(bench)));
    if (walk.field && (line.routes || line.counter !== undefined || line.who === PLACES.inn.host || trail))
      services.append(button("Hunting trails", () => field.book.show("trails", trail?.beast)));
    const counter = line.counter;
    if (counter !== undefined && walk.streets.counter) {
      const box = line.box;
      if (box && walk.streets.letter && walk.streets.destination === counter)
        replies.append(button("Post the letter", () => walk.streets.letter?.(counter, box)));
      replies.append(button("Open the counter", () => walk.streets.counter?.(counter)));
    }
    if (line.hall)
      route(line.routes ? "Guild hall" : "Walk to Guild hall", stepsOfHall, () => walk.input({ kind: "hall" }));
    if (line.place)
      replies.append(
        button((line.who === PLACES[line.place].name ? "Enter " : "Walk to ") + PLACES[line.place].name, () =>
          walk.input({ kind: "route", index: 0 }),
        ),
      );
    for (const [index, [answer]] of (line.replies ?? []).entries()) {
      const choice = button(answer, () => walk.input({ kind: "reply", index }));
      if (line.paints && finish(answer)) {
        choice.classList.add("city-paint");
        choice.prepend(sample(answer));
      }
      replies.append(choice);
    }
    replies.append(
      button(line.replies && !line.routes && !line.object ? "See you" : "Close", () => {
        walk.input({ kind: "close" });
      }),
    );
    const face = !line.object && actions.portrait(line.who);
    if (face) meet.append(face);
    meet.append(el("strong", "", { text: line.who }), el("p", "", { text: line.text }));
    if (services.childElementCount) meet.append(services);
    meet.append(replies);
  }
  refresh();
  return refresh;
}
