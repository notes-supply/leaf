/** A selection belongs to a single revision, so a response from another
 * window or a colleague can never turn an old item index into a new target. */
import {
  arrange,
  type Change,
  type Colleague,
  type CompanyOrder,
  CONFLICTS,
  type Damage,
  entrance,
  FITTINGS,
  footprint,
  type Headquarters,
  landing,
  local,
  obstruction,
  occupant,
  OLD_WINGS,
  openPath,
  REPAIRS,
  ROOM_TIERS,
  roomAt,
  roomName,
  stairs,
  type Tile,
} from "@sequoia-leaf/core/interiors.ts";
import { el, icon, replay } from "@sequoia-leaf/kit/dom.ts";
import type { Scope } from "@sequoia-leaf/kit/scope.ts";

import { TILE } from "../art/belts.ts";
import { yardSfx } from "../sound.ts";
import { S } from "../state.ts";
import { openPanel } from "../ui/panels.ts";
import { button } from "../ui/parts.ts";
import { researchOpen } from "../ui/standing.ts";
import { construction, type Tools } from "./builder.ts";
import { pixels } from "./doors.ts";
import { paintRoom, shortcut } from "./finishes.ts";
import { icon as sample } from "./furniture.ts";
import { canContinue, floorLabel } from "./layout.ts";
import { additions, catalogue, repairs, roomList } from "./panels.ts";
import { type Directory, invitees, nameOf, roster } from "./roster.ts";
import { drop, hit, type InHand } from "./targets.ts";
import { walk } from "./walk.ts";

type Sheet = "Rooms" | "Decorate" | "Company" | "Invite" | "Build" | "Repair" | "Shut";

interface Host {
  book: Directory;
  busy(): boolean;
  leave(): void;
}

function captions(pair: readonly [string, string]) {
  return pair.map((label) => el("span", "", {}, label));
}

export function office(life: Scope, root: HTMLElement, first: Headquarters, host: Host) {
  const { book } = host;
  let hq = first,
    subject = 0;
  let hand: InHand | null = null,
    selected = -1,
    sheet: Sheet | null = null,
    designing = false;
  let draft: { change: () => Change; paint: () => void } | null = null;
  const title = el("b", "hq-name");
  const whose = el("small", "hq-owner");
  const hint = el("div", "hq-hint", { role: "status" });
  const stage = el("div", "ws-stage hq-stage");
  const drawer = el("section", "hq-sheet", { hidden: true });
  const actions = el("div", "hq-actions");
  const read = el("div", "hq-options");
  const board = el("div", "hq-board", {}, stage, drawer);
  const back = button("wood sm", [icon("back"), el("span", "", {}, "Back")], goBack);
  const leave = button("wood sm", [icon("close"), el("span", "", {}, "Leave")], () => host.leave());
  back.setAttribute("aria-label", "Back");
  leave.setAttribute("aria-label", "Leave");
  const head = el(
    "header",
    "hq-head",
    {},
    el("div", "hq-nav", {}, back, leave),
    el("div", "hq-who", {}, title, whose),
    first.personal
      ? button("wood sm", [icon("visit"), "Companies"], book.switchCompany)
      : button("wood sm", [icon("visit"), "Company"], () => switchPanel("Company")),
  );
  const fit = button("wood sm hq-toggle", captions(["Close up", "Fit"]), () => {
    fit.classList.toggle("on", !view.toggle());
  });
  fit.classList.add("on");
  const use = button("sm hq-toggle", [], () => edit({ action: "use", room: subject, index: selected }));
  const zoom = el(
    "div",
    "hq-zoom",
    {},
    button("wood sm", ["−"], () => view.zoomBy(-1)),
    fit,
    button("wood sm", ["+"], () => view.zoomBy(1)),
  );
  const rooms = button("wood sm", [icon("home"), "Rooms"], () => switchPanel("Rooms"));
  const build = button("wood sm", [icon("hammer"), "Build"], () => switchPanel("Build"));
  const decorate = button("sm", ["Decorate"], () => switchPanel("Decorate"));
  const dock = el("div", "hq-dock", {}, actions, read, el("div", "hq-controls", {}, rooms, build, decorate, zoom));
  root.replaceChildren(head, board, hint, dock);
  root.focus({ preventScroll: true });
  const view = walk(life, stage, hq, {
    arrive() {
      heading();
      if (canWalk()) say(welcome());
    },
    tap,
    key: press,
    canWalk,
    moved: () => fit.classList.add("on"),
  });
  function canWalk() {
    return !S.panel && !sheet && !hand && selected === -1 && !designing && !host.busy();
  }
  function welcome() {
    const room = hq.building.rooms[view.at];
    if (room?.damage.length)
      return (
        room.damage.length + " " + (room.damage.length === 1 ? "repair" : "repairs") + " left · Tap a marker to help."
      );
    if (room?.wall === "glass" && room.items.some((p) => p.kind === "roses" || p.kind === "citrus"))
      return "Watch for butterflies.";
    if (hq.building.rooms.some((r) => r.parent === view.at && r.seal === "hidden"))
      return "One of these books is a little further out than the others.";
    if (hq.personal && room?.items.some((p) => p.kind === "terminal"))
      return "Tap the desk for your orders" + (researchOpen() ? " and research." : ".");
    return "Tap to walk · Drag to look around · Try the furniture";
  }
  function say(text: string) {
    hint.classList.remove("hq-notice");
    hint.textContent = text;
  }
  function message(text: string) {
    say(text);
    replay(hint, "hq-notice");
  }
  function heading() {
    const r = hq.building.rooms[view.at];
    if (!r) return;
    const owner = hq.personal
      ? "Your plot · Tier " + hq.personal.tier
      : hq.founder === book.me
        ? "Your company"
        : nameOf(book, hq.founder) + "’s company";
    title.textContent = roomName(r);
    whose.textContent = floorLabel(r.plot.level) + " · " + owner;
    back.disabled = r.parent < 0;
    title.title = floorLabel(r.plot.level) + " · " + roomName(r);
  }
  function clear(note = welcome()) {
    hand = null;
    selected = -1;
    sheet = null;
    view.tool(view.at, null);
    if (designing) {
      designing = false;
      draft = null;
      view.show(null);
      view.focus(view.at);
    }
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
    const updated = arrange(hq.building, change, hq.personal?.tier);
    if (typeof updated === "string") {
      yardSfx.no();
      message(CONFLICTS[updated]);
      return;
    }
    book.act({ action: "edit", id: hq.id, rev: hq.rev, change });
  }
  function go(to: number) {
    dismiss();
    view.go(to);
  }
  function goBack() {
    if (host.busy()) return;
    const r = hq.building.rooms[view.at];
    if (!r || r.parent < 0) return host.leave();
    go(r.parent);
  }
  function show(tag: Sheet, label: string, node: HTMLElement, note = "") {
    clear(note);
    view.stop();
    sheet = tag;
    const close = button("wood sm", ["Done"], dismiss);
    drawer.replaceChildren(el("div", "hq-sheet-head", {}, el("b", "", {}, label), close), node);
    drawer.hidden = false;
    drawer.scrollTop = 0;
  }
  function tools(): Tools {
    clear();
    designing = true;
    stage.classList.add("hq-place");
    return {
      latest: () => hq,
      follow(change, paint) {
        draft = { change, paint };
      },
      view,
      slot: actions,
      note: say,
      save: edit,
      cancel: dismiss,
    };
  }
  function add(at: number) {
    const room = hq.building.rooms[at];
    if (!room) return;
    show(
      "Build",
      "Build from " + roomName(room),
      additions(hq.building, (kind, source) => construction(tools(), at, kind, source), hq.personal?.tier),
      hq.personal && hq.personal.tier < ROOM_TIERS.first
        ? "The first room plans open at tier " + ROOM_TIERS.first + "."
        : hq.personal && hq.personal.tier < ROOM_TIERS.custom
          ? "Choose a plan. You can change every piece inside."
          : "Start empty, try a pattern or copy one of your rooms.",
    );
  }
  function panel(name: "Company" | "Rooms" | "Decorate" | "Invite" | "Build") {
    if (name === "Build") return add(view.at);
    if (name === "Rooms")
      return show(
        name,
        name,
        roomList(
          hq.building,
          view.at,
          {
            walk: go,
            inspect: barrier,
            add,
            repair,
            shape: (at) => construction(tools(), at),
            finish: (at) => paintRoom(tools(), at),
            join: (at, to) => shortcut(tools(), at, to),
            store: (at) => edit({ action: "store", room: at }),
            close: (at, hide) =>
              edit(hide ? { action: "conceal", room: at } : { action: "door", room: at, shut: true }),
          },
          hq.personal?.tier,
        ),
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
      catalogue((kind) => hold(view.at, { kind, index: -1, turned: false })),
      "Choose something to place on this floor.",
    );
  }
  function switchPanel(tag: "Company" | "Rooms" | "Decorate" | "Build") {
    if (sheet === tag) dismiss();
    else panel(tag);
  }
  function barrier(i: number) {
    const plan = hq.building;
    let at = i,
      room = plan.rooms[at];
    if (!room) return;
    while (room && room.parent >= 0 && landing(plan, room.parent) !== room.parent) {
      at = room.parent;
      room = plan.rooms[at];
    }
    if (!room || !room.shut) return;
    const hidden = room.seal === "hidden",
      boarded = room.seal === "boarded";
    const label = hidden ? "A loose book" : roomName(room);
    const action = hidden ? "Pull the book" : boarded ? "Clear boards" : "Open " + label;
    const detail = hidden
      ? "There’s a draught between the pages. A spine of red leather sticks out."
      : boarded
        ? room.damage.length
          ? "Vines curl around the boards. You can hear water dripping on stone."
          : "A sliver of light shines between two loose boards."
        : hq.personal
          ? "This wing is shut. Your furniture is still inside."
          : "This wing is shut. Opening it lets everyone on the roster in.";
    const change: Change = room.seal ? { action: "discover", room: at } : { action: "door", room: at, shut: false };
    show(
      "Shut",
      label,
      el(
        "div",
        "hq-intro",
        {},
        el("span", "", {}, detail),
        button("", [icon(hidden ? "home" : boarded ? "hammer" : "lock"), action], () => edit(change)),
      ),
    );
  }
  function repair(at: number, fault: Damage) {
    const detail = repairs[fault];
    show(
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
  function hold(at: number, tool: InHand) {
    if (tool.index < 0) clear();
    else actions.replaceChildren();
    subject = at;
    hand = tool;
    stage.classList.add("hq-place");
    const { w, h } = footprint({ ...tool, x: 0, y: 0, on: false });
    if (tool.index < 0) view.focus(at);
    view.tool(at, hand, tool.index);
    const info = FITTINGS[tool.kind];
    say("Choose a spot for the " + info.name.toLowerCase() + " · " + w + " × " + h);
    if (info.w !== info.h || tool.kind === "chair") actions.append(button("wood sm", [icon("turn"), "Turn"], turn));
    if (tool.index < 0) actions.append(button("wood sm", ["Cancel"], dismiss));
  }
  function turn() {
    if (!hand) return;
    yardSfx.turn();
    hold(subject, { ...hand, turned: !hand.turned });
  }
  function inspect(at: number, index: number) {
    const room = hq.building.rooms[at],
      item = room?.items[index];
    if (!room || !item) return;
    clear();
    subject = at;
    selected = index;
    view.tool(at, null, index);
    const info = FITTINGS[item.kind];
    say(info.name);
    read.append(sample(item.kind));
    if (item.kind === "terminal") {
      read.append(button("sm", ["Orders"], () => openPanel("orders")));
      if (researchOpen()) read.append(button("sm", ["Research"], () => openPanel("research")));
    }
    if (info.use) {
      use.disabled = false;
      use.replaceChildren(...captions(info.use));
      use.classList.toggle("on", item.on);
      read.append(use);
    }
    const move = button("wood sm hq-toggle", captions(["Move", "Cancel"]), () => {
      if (hand) {
        hand = null;
        actions.replaceChildren();
        stage.classList.remove("hq-place");
        view.tool(at, null, index);
        say(info.name);
      } else hold(at, { kind: item.kind, turned: item.turned, index });
      move.classList.toggle("on", !!hand);
      for (const other of read.querySelectorAll("button")) other.disabled = !!hand && other !== move;
    });
    read.append(move);
    const below = occupant(room, item, true);
    if (below !== -1 && below !== index) read.append(button("wood sm", ["Underneath"], () => inspect(at, below)));
    read.append(
      button("wood sm", ["Put away"], () => edit({ action: "remove", room: at, index })),
      button("wood sm", ["Done"], dismiss),
    );
  }
  function tap(tile: Tile, pixel: Tile) {
    if (host.busy() || S.panel) return true;
    if (sheet) {
      dismiss();
      return true;
    }
    const { floor } = view;
    const plan = hq.building;
    const edge = floor.pathAt(tile);
    const at = roomAt(plan, floor.level, tile);
    const room = plan.rooms[at];
    if (hand) {
      if (!room) message("Choose a space inside an open room.");
      else edit(drop(subject, hand, local(room.plot, tile), at));
      return true;
    }
    if (edge) {
      clear();
      if (!openPath(plan, edge)) {
        barrier(landing(plan, edge.b) !== edge.b ? edge.b : edge.a);
        return true;
      }
      if (stairs(edge.door)) {
        view.climb(edge);
        return true;
      }
      return false;
    }
    if (!room) {
      const hall = plan.rooms[0];
      if (hall && floor.level === 0) {
        const exit = entrance(hall);
        if (tile.x === exit.x && tile.y === exit.y + 1) {
          host.leave();
          return true;
        }
      }
      const wall = floor.rooms.find(
        ({ room: r }) =>
          tile.x >= r.plot.x && tile.x < r.plot.x + r.plot.w && tile.y < r.plot.y && tile.y >= r.plot.y - 5,
      );
      if (wall && !wall.open) barrier(wall.at);
      else clear();
      return true;
    }
    if (landing(plan, at) !== at) {
      barrier(at);
      return true;
    }
    const p = local(room.plot, tile),
      pos = local(pixels(room.plot), pixel);
    const fault =
      obstruction(room, p) ??
      room.damage.find((f) => {
        const a = REPAIRS[f];
        return Math.abs(pos.x - a.x * TILE) < 10 && Math.abs(pos.y - a.y * TILE + 23) < 11;
      });
    if (fault) {
      repair(at, fault);
      return true;
    }
    const index = hit(room, p, pos);
    if (index >= 0) {
      inspect(at, index);
      return true;
    }
    clear();
    return false;
  }
  function press(key: string, p: Tile) {
    if (key === "escape") {
      if (sheet || hand || selected !== -1 || designing) dismiss();
      else goBack();
    }
    if (key === "r") turn();
    if (key === "e") tap(p, { x: p.x * TILE + 8, y: p.y * TILE + 8 });
    if (key === "b") switchPanel("Decorate");
  }
  function saved(change: Change) {
    view.celebrate(change);
    if (change.action === "use") {
      const item = hq.building.rooms[change.room]?.items[change.index];
      if (item && selected === change.index) use.classList.toggle("on", item.on);
      if (item?.kind === "gramophone" && item.on) yardSfx.record();
      else yardSfx.turn();
      return;
    }
    clear();
    if (change.action === "repair") {
      const count = hq.building.rooms[change.room]?.damage.length;
      message(count ? count + (count === 1 ? " repair left." : " repairs left.") : "The glasshouse is blooming again.");
      if (count) yardSfx.place();
      else yardSfx.ready();
      replay(stage, "hq-bloom");
      return;
    }
    if (change.action === "door" || change.action === "discover" || change.action === "conceal") {
      const r = hq.building.rooms[change.room];
      if (!r?.shut) {
        yardSfx.ready();
        view.go(change.room);
        return;
      }
      yardSfx.turn();
      if (r.seal === "boarded") {
        view.reveal(change.room);
        message("The shelves slid back. Tap the boards to look inside.");
      } else
        message(
          r.seal
            ? "The shelves slide into place. Look for the red book."
            : "Wing shut. Everything inside stays where it is.",
        );
      return;
    }
    if (change.action === "build") {
      yardSfx.ready();
      const last = hq.building.rooms.length - 1;
      const project = change.source?.from === "old" ? OLD_WINGS[change.kind] : undefined;
      if (project) {
        view.reveal(last);
        message(project.clue);
      } else view.go(last);
      return;
    }
    if (change.action === "store") {
      yardSfx.take();
      message("Room packed with its furniture. Open Build → Stored to place it again.");
      return;
    }
    if (change.action === "place" || change.action === "move" || change.action === "remove") {
      if (change.action === "remove") yardSfx.take();
      else yardSfx.place();
      say(
        change.action === "place"
          ? FITTINGS[change.kind].name + " placed."
          : change.action === "move"
            ? "Moved."
            : "Put away. Pick another from Decorate.",
      );
      return;
    }
    yardSfx.place();
    view.focus(change.room);
    say(
      change.action === "finish"
        ? "Room updated."
        : change.action === "reshape"
          ? "New layout saved."
          : change.action === "wall"
            ? "Gap filled."
            : "Rooms joined.",
    );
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
        row.textContent = now ? roomName(now) : (row.dataset.role ?? "");
      }
    },
    refresh() {
      heading();
      if (sheet === "Invite" || sheet === "Company") panel(sheet);
    },
    update(next: Headquarters, order?: CompanyOrder) {
      const before = hq.building;
      const rev = hq.rev,
        previous = view.at;
      hq = next;
      if (rev !== hq.rev) view.update(hq);
      heading();
      if (order?.action === "edit") saved(order.change);
      else if (order?.action === "invite" || order?.action === "dismiss") {
        panel("Company");
        message(order.action === "invite" ? "Invitation sent." : "Roster updated.");
      } else if (sheet === "Company" || sheet === "Invite" || sheet === "Rooms") panel(sheet);
      else if (rev !== hq.rev && draft && previous === view.at && canContinue(before, hq.building, draft.change())) {
        draft.paint();
      } else if (
        rev !== hq.rev &&
        previous === view.at &&
        (hand || selected >= 0) &&
        canContinue(before, hq.building, { action: "use", room: subject, index: selected })
      ) {
        view.tool(subject, hand, selected);
      } else if (rev !== hq.rev)
        clear(
          next.personal
            ? "This office changed in another window."
            : previous === view.at
              ? "A colleague updated the building."
              : "A colleague shut this wing. You’re back on the landing.",
        );
    },
  };
}
