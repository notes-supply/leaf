/** Editing is shared. A selection belongs to a single revision, so a response
 * from a colleague can never turn an old item index into a new target. */
import {
  arrange,
  type Change,
  type Colleague,
  type CompanyOrder,
  CONFLICTS,
  type Damage,
  type Door,
  FITTINGS,
  footprint,
  type Headquarters,
  obstruction,
  occupant,
  REPAIRS,
  type Room,
  SHELLS,
  through,
  type Tile,
} from "@sequoia-leaf/core/interiors.ts";
import { el, icon, replay } from "@sequoia-leaf/kit/dom.ts";
import type { Scope } from "@sequoia-leaf/kit/scope.ts";

import { TILE } from "../art/belts.ts";
import { yardSfx } from "../sound.ts";
import { button } from "../ui/parts.ts";
import { doorAt } from "./doors.ts";
import { icon as sample } from "./furniture.ts";
import { additions, catalogue, repairs, roomList } from "./panels.ts";
import { type Directory, invitees, nameOf, roster } from "./roster.ts";
import { drop, hit, type InHand } from "./targets.ts";
import { walk } from "./walk.ts";

type Sheet = "Rooms" | "Decorate" | "Company" | "Invite" | "New wing" | "Repair" | "Shut";

interface Host {
  book: Directory;
  busy(): boolean;
  leave(): void;
  go(at: number, from: Door | "out"): void;
}

// Size the button to both captions so its neighbours stay put when the label changes.
function captions(pair: readonly [string, string]) {
  return pair.map((label) => el("span", "", {}, label));
}

export function office(
  life: Scope,
  root: HTMLElement,
  first: Headquarters,
  at: number,
  firstRoom: Room,
  from: Door | "out",
  host: Host,
) {
  const { book } = host;
  let hq = first,
    room = firstRoom;
  let hand: InHand | null = null,
    selected = -1,
    sheet: Sheet | null = null;
  const title = el("b", "hq-name", {}, SHELLS[room.kind].name);
  const whose = el("small", "hq-owner");
  const hint = el("div", "hq-hint", { role: "status" });
  const stage = el("div", "ws-stage hq-stage");
  const drawer = el("section", "hq-sheet", { hidden: true });
  const actions = el("div", "hq-actions");
  const read = el("div", "hq-options");
  const board = el("div", "hq-board", {}, stage, drawer);
  const back = button("wood sm", [icon("back"), el("span", "", {}, "Back")], () => go("out"));
  const leave = button("wood sm", [icon("close"), el("span", "", {}, "Leave")], () => go("out"));
  back.disabled = room.parent < 0;
  leave.disabled = !back.disabled;
  back.setAttribute("aria-label", "Back");
  leave.setAttribute("aria-label", "Leave");
  const head = el(
    "header",
    "hq-head",
    {},
    el("div", "hq-nav", {}, back, leave),
    el("div", "hq-who", {}, title, whose),
    button("wood sm", [icon("visit"), "Company"], () => switchPanel("Company")),
  );
  const fit = button("wood sm hq-toggle", captions(["Close up", "Fit"]), () => {
    fit.classList.toggle("on", !view.toggle());
  });
  const use = button("sm hq-toggle", [], () => edit({ action: "use", room: at, index: selected }));
  const zoom = el(
    "div",
    "hq-zoom",
    {},
    button("wood sm", ["−"], () => view.zoomBy(-1)),
    fit,
    button("wood sm", ["+"], () => view.zoomBy(1)),
  );
  const rooms = button("wood sm", [icon("home"), "Rooms"], () => switchPanel("Rooms"));
  const decorate = button("sm", [icon("hammer"), "Decorate"], () => switchPanel("Decorate"));
  const dock = el("div", "hq-dock", {}, actions, read, el("div", "hq-controls", {}, rooms, decorate, zoom));
  root.replaceChildren(head, board, hint, dock);
  root.focus({ preventScroll: true });
  const view = walk(life, stage, hq, at, room, from, {
    door: go,
    tap,
    key: press,
    canWalk: () => !sheet && !hand && selected === -1 && !host.busy(),
    moved: () => {
      fit.classList.add("on");
    },
  });
  const welcome = () => {
    if (room.damage.length)
      return (
        room.damage.length + " " + (room.damage.length === 1 ? "repair" : "repairs") + " left · Tap a marker to help."
      );
    if (room.kind === "glasshouse") return "The water’s running. Watch for butterflies.";
    return "Tap to walk, try the furniture or step through a door.";
  };
  function say(text: string) {
    hint.classList.remove("hq-notice");
    hint.textContent = text;
  }
  function message(text: string) {
    say(text);
    replay(hint, "hq-notice");
  }
  function heading() {
    whose.textContent = hq.founder === book.me ? "Your headquarters" : nameOf(book, hq.founder) + "’s company";
    rooms.textContent = "";
    rooms.append(icon("home"), "Rooms" + (room.damage.length ? " · " + room.damage.length : ""));
  }
  function clear(note = welcome()) {
    hand = null;
    selected = -1;
    sheet = null;
    view.tool(null);
    drawer.replaceChildren();
    drawer.hidden = true;
    read.replaceChildren();
    actions.replaceChildren();
    stage.classList.remove("hq-place");
    say(note);
  }
  function dismiss() {
    clear();
    root.focus({ preventScroll: true });
  }
  function edit(change: Change) {
    if (host.busy()) return;
    const updated = arrange(hq.building, change);
    if (typeof updated === "string") {
      yardSfx.no();
      message(CONFLICTS[updated]);
      return;
    }
    book.act({ action: "edit", id: hq.id, rev: hq.rev, change });
  }
  function go(d: Door | "out") {
    if (host.busy()) return;
    if (d === "out") {
      if (room.parent < 0) return host.leave();
      return host.go(room.parent, room.door);
    }
    const index = through(hq.building, at, d);
    const child = hq.building.rooms[index];
    if (!child)
      return show("New wing", "Build a room", additions(at, d, edit), "A new room opens here for the whole company.");
    if (child.shut) {
      const name = SHELLS[child.kind].name;
      show(
        "Shut",
        name,
        el(
          "div",
          "hq-intro",
          {},
          el("span", "", {}, "The door is shut. Opening it lets everyone on the roster in."),
          button("", [icon("lock"), "Open " + name], () => edit({ action: "door", room: index, shut: false })),
        ),
      );
      return;
    }
    host.go(index, "out");
  }
  function show(tag: Sheet, label: string, node: HTMLElement, note = "") {
    clear(note);
    sheet = tag;
    const close = button("wood sm", ["Done"], dismiss);
    const bar = el("div", "hq-sheet-head", {}, el("b", "", {}, label), close);
    drawer.replaceChildren(bar, node);
    drawer.hidden = false;
    drawer.scrollTop = 0;
  }
  function panel(name: "Company" | "Rooms" | "Decorate" | "Invite") {
    if (name === "Rooms")
      return show(
        name,
        name,
        roomList(hq.building, room, at, go, edit, repair, () => go("out")),
      );
    if (name === "Company")
      return show(
        name,
        "Company",
        roster(book, hq, () => panel("Invite")),
      );
    if (name === "Invite")
      return show(
        name,
        "Invite a neighbour",
        invitees(book, hq, () => panel("Company")),
      );
    show(
      name,
      "Decorate",
      catalogue((kind) => hold({ kind, index: -1, turned: false })),
      "Choose something to place in this room.",
    );
  }
  function switchPanel(tag: "Company" | "Rooms" | "Decorate") {
    if (tag === sheet) dismiss();
    else panel(tag);
  }
  function repair(fault: Damage) {
    const detail = repairs[fault];
    return show(
      "Repair",
      detail.name,
      el(
        "div",
        "hq-intro",
        {},
        el("span", "", {}, detail.detail),
        button("", [icon("hammer"), detail.action], () => edit({ action: "repair", room: at, fault })),
      ),
    );
  }
  function hold(tool: InHand) {
    clear();
    hand = tool;
    stage.classList.add("hq-place");
    const { w, h } = footprint({ ...tool, x: 0, y: 0, on: false });
    view.tool(hand, tool.index);
    const info = FITTINGS[tool.kind];
    say("Choose a spot for the " + info.name.toLowerCase() + " · " + w + " × " + h);
    if (info.w !== info.h || tool.kind === "chair") actions.append(button("wood sm", [icon("turn"), "Turn"], turn));
    actions.append(button("wood sm", ["Cancel"], dismiss));
  }
  function turn() {
    if (!hand) return;
    yardSfx.turn();
    hold({ ...hand, turned: !hand.turned });
  }
  function inspect(index: number) {
    const item = room.items[index];
    if (!item) return;
    clear();
    selected = index;
    view.tool(null, index);
    const info = FITTINGS[item.kind];
    say(info.name);
    read.append(sample(item.kind));
    if (info.use) {
      use.replaceChildren(...captions(info.use));
      use.classList.toggle("on", item.on);
      read.append(use);
    }
    read.append(button("wood sm", ["Move"], () => hold({ kind: item.kind, turned: item.turned, index })));
    const below = occupant(room, item, true);
    if (below !== -1 && below !== index) read.append(button("wood sm", ["Underneath"], () => inspect(below)));
    read.append(
      button("wood sm", ["Put away"], () => edit({ action: "remove", room: at, index })),
      button("wood sm", ["Done"], dismiss),
    );
  }
  function tap(tile: Tile, pixel: Tile) {
    if (host.busy()) return true;
    if (sheet) {
      dismiss();
      return true;
    }
    if (hand) {
      edit(drop(at, hand, tile));
      return true;
    }
    const fault =
      obstruction(room, tile) ??
      room.damage.find((f) => {
        const p = REPAIRS[f];
        return Math.abs(pixel.x - p.x * TILE) < 10 && Math.abs(pixel.y - p.y * TILE + 23) < 11;
      });
    if (fault) {
      repair(fault);
      return true;
    }
    const door = doorAt(hq.building, at, tile);
    const index = hit(room, tile, pixel);
    if (door && (index < 0 || tile.y < 0 || tile.y >= SHELLS[room.kind].h)) {
      go(door);
      return true;
    }
    if (index >= 0) {
      inspect(index);
      return true;
    }
    clear();
    return false;
  }
  function press(key: string, p: Tile) {
    if (key === "escape") {
      if (sheet || hand || selected !== -1) dismiss();
      else go("out");
    }
    if (key === "r") turn();
    if (key === "e") tap(p, { x: p.x * TILE + 8, y: p.y * TILE + 8 });
    if (key === "b") switchPanel("Decorate");
  }
  heading();
  clear();
  return {
    message,
    location: view.location,
    here(people: readonly Colleague[]) {
      view.here(people, (id) => nameOf(book, id));
      for (const row of drawer.querySelectorAll<HTMLElement>("[data-employee]")) {
        const peer = people.find((p) => p.player === row.dataset.employee);
        const now = peer ? hq.building.rooms[peer.room] : undefined;
        row.textContent = now ? SHELLS[now.kind].name : (row.dataset.role ?? "");
      }
    },
    refresh() {
      heading();
      if (sheet === "Invite" || sheet === "Company") panel(sheet);
    },
    update(next: Headquarters, order?: CompanyOrder) {
      const current = next.building.rooms[at];
      if (!current) return;
      const previous = room;
      hq = next;
      room = current;
      heading();
      view.update(hq);
      if (order?.action === "edit") {
        const { change } = order;
        const moved = change.action === "place" || change.action === "move";
        if (change.action === "door" && !change.shut) return host.go(change.room, "out");
        if (change.action === "build") return host.go(through(next.building, at, change.door), "out");
        view.celebrate(change);
        if (change.action === "door") {
          panel("Rooms");
          message("Door shut. Everything inside stays where it is.");
        } else if (change.action === "use") {
          const item = room.items[change.index];
          if (item && selected === change.index) use.classList.toggle("on", item.on);
          if (item?.kind === "gramophone" && item.on) yardSfx.record();
          else yardSfx.turn();
        } else if (change.action === "repair") {
          clear();
          message(current.damage.length ? welcome() : "The glasshouse is blooming again.");
          if (current.damage.length) yardSfx.place();
          else yardSfx.ready();
          replay(stage, "hq-bloom");
        } else {
          const label = change.action === "place" ? FITTINGS[change.kind].name : "";
          clear(moved ? (label ? label + " placed." : "Moved.") : "Put away. Pick another from Decorate.");
          if (moved) yardSfx.place();
          else yardSfx.take();
        }
      } else if (order?.action === "invite" || order?.action === "dismiss") {
        panel("Company");
        message(order.action === "invite" ? "Invitation sent." : "Roster updated.");
      } else if (sheet === "Company" || sheet === "Invite" || sheet === "Rooms") {
        panel(sheet);
      } else if (JSON.stringify(previous) !== JSON.stringify(current) || sheet === "Shut" || sheet === "New wing") {
        clear("A colleague updated this room.");
      }
    },
  };
}
