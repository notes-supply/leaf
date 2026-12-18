import { BAY, finish, garage } from "@sequoia-leaf/country/city/buggy.ts";
import { type Line, PLACES } from "@sequoia-leaf/country/city/neighbours.ts";
import { above, stepsOfHall, threshold, type Walk } from "@sequoia-leaf/country/city/walk.ts";
import { el } from "@sequoia-leaf/kit/dom.ts";
import type { Scope } from "@sequoia-leaf/kit/scope.ts";
import type { Point } from "@sequoia-leaf/world";

import { button as worksButton } from "../ui/parts.ts";
import { sample } from "./buggy.ts";
import { fieldControls } from "./field.ts";
import type { JournalActions } from "./fieldbook.ts";

interface Actions {
  model: JournalActions["model"];
  byGate: (range?: number) => string | undefined;
  throughGate: () => void;
  tap: (x: number, y: number) => void;
  project: (at: Point) => Point;
  portrait: (who: string) => HTMLCanvasElement | undefined;
  hint: (x: number, y: number) => string;
  pause: () => void;
}

const button = (text: string, go: () => void, cls = "") => worksButton("wood " + cls, [text], go);

/** Only the things you can do here. The Works owns the screen, the map and every key and gesture. */
export function controls(life: Scope, parent: HTMLElement, walk: Walk, actions: Actions) {
  const where = el("div", "city-where k-plaque");
  const area = el("span", "k-s");
  const label = el("strong", "k-name");
  where.append(area, label);
  const links = el("div", "city-links");
  const use = () => (actions.byGate() && !walk.prompt ? actions.throughGate() : walk.input({ kind: "use" }));
  const prompt = worksButton("city-action", [], use);
  prompt.setAttribute("aria-keyshortcuts", "E");
  const meet = el("div", "city-talk k-panel", { "aria-live": "polite" });
  const page = el("div", "k-body");
  meet.append(page);
  const hint = el("div", "city-hint k-tip", { hidden: true });
  const root = el("div", "city-walk", {}, where, links, prompt, meet, hint);
  parent.append(root);
  life.hold(() => root.remove());
  const field = fieldControls(life, root, links, where, walk, actions);
  function key(k: string, repeat: boolean) {
    if (root.inert) return true;
    if (repeat) return field.book.open;
    if (field.press(k)) return true;
    if (walk.map) return false;
    if (walk.conversation && Number(k) > 0) {
      const index = Number(k) - 1;
      if (walk.conversation.replies?.[index]) walk.input({ kind: "reply", index });
    } else if (walk.conversation && (k === "escape" || k === " ")) walk.input({ kind: "close" });
    else if (k === "enter" || k === "e") {
      if (walk.conversation) walk.input({ kind: "close" });
      else use();
    } else return false;
    return true;
  }
  function hover(pt: Point | null) {
    const caption = pt && !walk.map && !walk.conversation && !field.book.open ? actions.hint(pt.x, pt.y) : "";
    if (hint.textContent !== caption) hint.textContent = caption;
    if (hint.hidden !== !caption) hint.hidden = !caption;
    if (pt && caption) {
      hint.style.left = Math.max(100, Math.min(innerWidth - 100, pt.x)) + "px";
      hint.style.top = (pt.y > 56 ? pt.y - 44 : pt.y + 22) + "px";
    }
    return !!caption;
  }
  let before: Line | null = null;
  function refresh() {
    const clearing = field.refresh();
    const hand = walk.map;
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
    page.replaceChildren();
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
    if (face) {
      face.classList.add("portrait");
      page.append(face);
    }
    page.append(el("strong", "k-title", { text: line.who }), el("p", "", { text: line.text }));
    if (services.childElementCount) page.append(services);
    page.append(replies);
  }

  refresh();
  return {
    refresh,
    hover,
    key,
    clear: field.clear,
    move: field.move,
    release: field.release,
    tap: actions.tap,
    get busy() {
      return root.inert || field.book.open;
    },
  };
}
