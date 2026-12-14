/** A selection belongs to a single revision, so a response from another
 * window or a colleague can never turn an old item index into a new target. */
import {
  absolute,
  arrange,
  type Change,
  type Colleague,
  type CompanyOrder,
  CONFLICTS,
  type Damage,
  type Decor,
  entrance,
  FITTINGS,
  footprint,
  gap,
  type Headquarters,
  landing,
  local,
  obstruction,
  occupant,
  OLD_WINGS,
  openPath,
  type Rect,
  REPAIRS,
  ROOM_TIERS,
  roomAt,
  roomName,
  stairs,
  type Tile,
} from "@sequoia-leaf/core/interiors.ts";
import { type Action, close, type Description, lastVia, refresh, shown } from "@sequoia-leaf/kit/card.ts";
import { el, icon, replay } from "@sequoia-leaf/kit/dom.ts";
import type { Scope } from "@sequoia-leaf/kit/scope.ts";

import { TILE } from "../art/belts.ts";
import { isBare, toggleBare, unbare } from "../bare.ts";
import { inputHooks } from "../input.ts";
import { turns, WORKS_KEYS } from "../keymap.ts";
import { yardSfx } from "../sound.ts";
import { S } from "../state.ts";
import { panelFromCard } from "../ui/card.ts";
import { endButtons, handStrip, idleLine, rotateButton } from "../ui/dock.ts";
import { fingerLine } from "../ui/finger.ts";
import { closePanel, presentPanel, togglePanel } from "../ui/panels.ts";
import { button, yardIcon } from "../ui/parts.ts";
import { researchOpen } from "../ui/standing.ts";
import { construction, type Tools } from "./builder.ts";
import { fittingFace, roomCards } from "./card.ts";
import { controls } from "./controls.ts";
import { pixels } from "./doors.ts";
import { paintRoom, shortcut } from "./finishes.ts";
import { canContinue, floorLabel } from "./layout.ts";
import { additions, catalogue, repairs, roomList } from "./panels.ts";
import { company, type Directory, nameOf } from "./roster.ts";
import { drop, hit, type InHand } from "./targets.ts";
import { walk } from "./walk.ts";

type Sheet = "Rooms" | "Decorate" | "Company" | "Build" | "Repair" | "Shut";

interface Host {
  book: Directory;
  busy(): boolean;
  leave(): void;
}

function canTurn(kind: Decor) {
  const { w, h } = FITTINGS[kind];
  return w !== h || kind === "chair";
}

export function office(life: Scope, root: HTMLElement, first: Headquarters, host: Host) {
  const { book } = host;
  let hq = first,
    subject = 0;
  let hand: InHand | null = null,
    selected = -1,
    sheet: Sheet | null = null,
    designing = false;
  let draft: { change: () => Change; paint: () => void; undo?: (() => void) | undefined } | null = null;
  let roster: ReturnType<typeof company> | null = null;
  const drawer = el("div", "hq-sheet");
  let removing = false,
    touch = S.finger;
  let aim: { tile: Tile; change: Change; why: string | null } | null = null;
  let pointed: { at: number; index: number } | null = null;
  const hint = el("span", "say hq-hint", { role: "status" });
  const stage = el("div", "ws-stage hq-stage");
  root.replaceChildren(stage);
  root.focus({ preventScroll: true });
  const ui = controls(life, !!first.personal, {
    leave: () => host.leave(),
    back: goBack,
    fit: fitFloor,
    company() {
      if (!first.personal) switchPanel("Company");
      else if (S.panel === "hq-keys") closePanel();
      else {
        clear();
        view.stop();
        book.switchCompany();
      }
    },
    choose(id) {
      if (host.busy() || designing) return;
      if (id === "Rooms" || id === "Build" || id === "Decorate") switchPanel(id);
      else if (id === "Paint") paintRoom(tools("Paint"), view.at);
      else if (id === "Remove") removeTool();
      else if (hand?.kind === id && hand.index < 0) dismiss();
      else hold(view.at, { kind: id, turned: false, index: -1 });
    },
  });
  const { title, owner: whose, back } = ui;
  const view = walk(life, stage, hq, {
    arrive() {
      heading();
      if (canWalk()) say(welcome());
    },
    tap,
    hover,
    key: press,
    canWalk,
    dismiss() {
      if (unbare()) return true;
      if (!S.panel) return false;
      closePanel();
      return true;
    },
    remove(tile, pixel) {
      if (host.busy() || designing) return;
      if (hand && hand.index >= 0) return dismiss();
      const item = itemAt(tile, pixel);
      if (item) edit({ action: "remove", room: item.at, index: item.index });
    },
    moved: () => ui.fit(view.fitting),
    follow: (moved) => cards.follow(moved),
  });
  const cards = roomCards(life, view.box, () => {
    if (selected < 0) return;
    selected = -1;
    view.tool(view.at, null);
  });
  function fitFloor() {
    view.stop();
    ui.fit(view.toggle());
  }
  function canWalk() {
    return !S.panel && !inputHooks.settingsUp() && !hand && !removing && !cards.open && !designing && !host.busy();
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
    return idleLine(S.finger).text;
  }
  function say(text: string, bad = false) {
    hint.classList.remove("hq-notice");
    hint.classList.toggle("bad", bad);
    hint.textContent = text;
    if (!hand && !removing && !designing) handStrip(hint);
  }
  function message(text: string) {
    say(text);
    replay(hint, "hq-notice");
  }
  function heading() {
    const r = hq.building.rooms[view.at];
    if (!r) return;
    const owner = hq.personal
      ? "Tier " + hq.personal.tier
      : hq.founder === book.me
        ? "Your company"
        : nameOf(book, hq.founder);
    title.textContent = roomName(r);
    whose.replaceChildren(floorLabel(r.plot.level), el("span", "", {}, " · " + owner));
    whose.title = floorLabel(r.plot.level) + " · " + owner;
    back.dataset.hall = String(r.parent < 0);
    back.disabled = designing || r.parent < 0;
    title.title = floorLabel(r.plot.level) + " · " + roomName(r);
  }
  function clear(note = welcome()) {
    if (S.panel) closePanel();
    cards.clear();
    pointed = null;
    hand = aim = null;
    removing = false;
    selected = -1;
    view.tool(view.at, null);
    if (designing) {
      designing = false;
      draft = null;
      view.show(null);
    }
    stage.classList.remove("hq-place");
    ui.mark(null, false);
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
    if (sheet === tag && S.panel && drawer.isConnected) {
      const top = drawer.parentElement?.scrollTop ?? 0;
      drawer.replaceChildren(node);
      if (drawer.parentElement) drawer.parentElement.scrollTop = top;
      return;
    }
    clear(note || welcome());
    view.stop();
    sheet = tag;
    ui.mark(tag, false);
    const art =
      tag === "Company"
        ? icon("visit")
        : tag === "Build" || tag === "Repair"
          ? icon("hammer")
          : tag === "Shut"
            ? icon("lock")
            : tag === "Decorate"
              ? yardIcon("print")
              : icon("home");
    presentPanel(
      "hq-" + tag,
      label,
      art,
      tag === "Build" || tag === "Decorate" || tag === "Rooms" || tag === "Company",
      (body, page) => {
        drawer.replaceChildren(node);
        body.append(drawer);
        page.hold(() => {
          roster = null;
          sheet = null;
          ui.mark(null, false);
          say(welcome());
        });
        return () => {};
      },
    );
  }
  function tools(tool: "Build" | "Paint" = "Build"): Tools {
    clear();
    view.stop();
    designing = true;
    ui.mark(tool, true);
    stage.classList.add("hq-place");
    return {
      latest: () => hq,
      follow(change, paint, undo) {
        draft = { change, paint, undo };
      },
      view,
      layout(row, rail, end, label) {
        handStrip(el("div", "say naming", {}, label, hint), row, end, rail, true);
      },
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
      "Add a room",
      additions(hq.building, (kind, source) => construction(tools(), at, kind, source), hq.personal?.tier),
      hq.personal && hq.personal.tier < ROOM_TIERS.first
        ? "The first room plans open at tier " + ROOM_TIERS.first + "."
        : hq.personal && hq.personal.tier < ROOM_TIERS.custom
          ? "Choose a plan. You can change every piece inside."
          : "Start empty, try a pattern or copy one of your rooms.",
    );
  }
  function panel(name: "Company" | "Rooms" | "Decorate" | "Build") {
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
            finish: (at) => paintRoom(tools("Paint"), at),
            join: (at, to) => shortcut(tools(), at, to),
            store: (at) => edit({ action: "store", room: at }),
            close: (at, hide) =>
              edit(hide ? { action: "conceal", room: at } : { action: "door", room: at, shut: true }),
          },
          hq.personal?.tier,
        ),
      );
    if (name === "Company") {
      const current = company(book, () => hq);
      show(name, name, current.el);
      roster = current;
      return;
    }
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
  function showAction(
    tag: "Repair" | "Shut",
    label: string,
    detail: string,
    action: string,
    change: Exclude<Change, { action: "build" }>,
    rect: Rect,
    picture: () => Node,
  ) {
    const apply = () => edit(change);
    if (sheet === "Rooms") {
      show(tag, label, el("div", "hq-intro", {}, el("span", "", {}, detail), button("", [picture(), action], apply)));
      return;
    }
    view.stop();
    cards.pin({
      id: tag + "/" + change.room + "/" + action,
      rect,
      describe: () => ({ name: label, icon: picture(), glance: detail, actions: [{ label: action, on: apply }] }),
    });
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
    showAction("Shut", label, detail, action, change, gap(room), () =>
      icon(hidden ? "home" : boarded ? "hammer" : "lock"),
    );
  }
  function repair(at: number, fault: Damage) {
    const room = hq.building.rooms[at];
    if (!room) return;
    const detail = repairs[fault];
    const rect = { ...absolute(room.plot, REPAIRS[fault]), w: 1, h: 1 };
    showAction("Repair", detail.name, detail.detail, detail.action, { action: "repair", room: at, fault }, rect, () =>
      icon("hammer"),
    );
  }
  function itemAt(tile: Tile, pixel: Tile) {
    const at = roomAt(hq.building, view.floor.level, tile);
    const room = hq.building.rooms[at];
    if (!room || landing(hq.building, at) !== at) return null;
    const index = hit(room, local(room.plot, tile), local(pixels(room.plot), pixel));
    return index < 0 ? null : { at, index };
  }

  function hover(tile: Tile | null, pixel?: Tile) {
    pointed = null;
    if (hand || removing) {
      view.point(aim?.tile ?? (pixel ? tile : null));
      return;
    }
    if (!tile || !pixel || S.panel || designing || isBare()) return cards.point(null);
    pointed = itemAt(tile, pixel);
    cards.point(pointed ? furnishing(pointed.at, pointed.index) : null);
  }

  function inHand(done = false) {
    if (!hand && !removing) return;
    const tool = hand;
    const rotating = tool && canTurn(tool.kind);
    const name = tool ? FITTINGS[tool.kind].name : "Remove";
    const line = touch
      ? fingerLine(removing, name, !!aim, done)
      : removing
        ? "Click a piece to remove it."
        : name + " · Click to place." + (rotating ? turns() : "");
    say(aim?.why ?? (done && tool ? name + " placed." + (touch ? " Tap where the next goes." : "") : line));
    hint.classList.toggle("bad", !!aim?.why);
    const buttons = endButtons(
      {
        cancel: true,
        away: touch && !aim,
        go: aim ? { label: removing ? "Remove" : "Build", bad: !!aim.why } : null,
      },
      cancel,
      confirm,
    );
    const groups = rotating ? [el("div", "acts tools", {}, rotateButton(turn))] : [];
    handStrip(hint, groups, buttons, null, !removing);
  }
  function cancel() {
    if (!aim) return dismiss();
    aim = null;
    view.point(null);
    view.tool(subject, hand, hand?.index);
    inHand();
  }
  function hold(at: number, tool: InHand) {
    clear();
    subject = at;
    hand = tool;
    touch = lastVia() === "touch";
    view.stop();
    view.tool(at, hand, tool.index);
    stage.classList.add("hq-place");
    ui.mark(tool.kind, false);
    inHand();
  }
  function removeTool() {
    if (removing) return dismiss();
    clear();
    view.stop();
    touch = lastVia() === "touch";
    removing = true;
    stage.classList.add("hq-place");
    ui.mark("Remove", false);
    inHand();
  }
  function place(tile: Tile, pixel: Tile, finger: boolean) {
    const plan = hq.building;
    const at = roomAt(plan, view.floor.level, tile);
    const room = plan.rooms[at];
    const target = removing ? itemAt(tile, pixel) : null;
    const change: Change | null = target
      ? { action: "remove", room: target.at, index: target.index }
      : hand && room
        ? drop(subject, hand, local(room.plot, tile), at)
        : null;
    touch = finger;
    if (!change) {
      aim = null;
      view.tool(subject, hand, hand?.index);
      inHand();
      message(removing ? "Tap a piece to remove it." : "Choose a space inside an open room.");
      return;
    }
    if (!finger) return edit(change);
    if (aim && aim.tile.x === tile.x && aim.tile.y === tile.y) return confirm();
    const result = arrange(plan, change, hq.personal?.tier);
    aim = { tile, change, why: typeof result === "string" ? CONFLICTS[result] : null };
    if (target) view.tool(target.at, null, target.index);
    else view.point(tile);
    inHand();
  }
  function confirm() {
    if (aim) edit(aim.change);
  }
  function turn() {
    if (!hand) {
      const area = pointed ?? (selected >= 0 ? { at: subject, index: selected } : null);
      if (!area) return;
      const item = hq.building.rooms[area.at]?.items[area.index];
      if (!item || !canTurn(item.kind)) return;
      edit(drop(area.at, { kind: item.kind, turned: !item.turned, index: area.index }, item));
      return;
    }
    if (!canTurn(hand.kind)) return;
    yardSfx.turn();
    hand = { ...hand, turned: !hand.turned };
    view.tool(subject, hand, hand.index);
    if (aim) {
      const tile = aim.tile;
      aim = null;
      place(tile, tile, true);
    } else inHand();
  }
  function furnishing(at: number, index: number) {
    const item = hq.building.rooms[at]?.items[index],
      room = hq.building.rooms[at];
    if (!item || !room) return null;
    return {
      id: "piece/" + at + "/" + index,
      rect: { ...absolute(room.plot, item), ...footprint(item) },
      describe: () => describe(at, index),
    };
  }
  function describe(at: number, index: number): Description | null {
    const room = hq.building.rooms[at],
      item = room?.items[index];
    if (!room || !item) return null;
    const info = FITTINGS[item.kind];
    const actions: Action[] = [];
    if (item.kind === "terminal") {
      actions.push({ label: "Orders", look: "wood", on: (b) => panelFromCard("orders", undefined, b) });
      if (researchOpen())
        actions.push({ label: "Research", look: "wood", on: (b) => panelFromCard("research", undefined, b) });
    }
    if (info.use) {
      actions.push({
        label: info.use[item.on ? 1 : 0],
        toggle: "use",
        on: () => edit({ action: "use", room: at, index }),
      });
    }
    const lift = (i: number) => hold(at, { kind: item.kind, turned: item.turned, index: i });
    actions.push(
      { label: "Move", look: "wood", on: () => lift(index) },
      { label: "Copy", look: "wood", on: () => lift(-1) },
    );
    const below = occupant(room, item, true);
    if (below >= 0 && below !== index)
      actions.push({ label: "Underneath", look: "wood", on: () => inspect(at, below) });
    actions.push({ label: "Remove", look: "coral", on: () => edit({ action: "remove", room: at, index }) });
    return { ...fittingFace(item.kind), actions };
  }
  function inspect(at: number, index: number) {
    const target = furnishing(at, index);
    if (!target) return;
    view.stop();
    if (cards.pin(target)) {
      subject = at;
      selected = index;
      view.tool(at, null, index);
    }
  }
  function tap(tile: Tile, pixel: Tile, finger: boolean) {
    if (host.busy() || S.panel) return true;
    if (hand || removing) {
      place(tile, pixel, finger);
      return true;
    }
    const { floor } = view;
    const plan = hq.building;
    const edge = floor.pathAt(tile);
    const at = roomAt(plan, floor.level, tile);
    const room = plan.rooms[at];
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
  function press(e: KeyboardEvent, last: Tile | null) {
    const key = WORKS_KEYS.of(e);
    if (!key || key.again || e.isComposing) return;
    const { id, nth } = key;
    if (id === "back") {
      e.preventDefault();
      if (unbare()) return;
      if (S.panel) return closePanel();
      if (cards.open || shown()) return close();
      if (hand || removing) return cancel();
      if (designing) return dismiss();
      return inputHooks.settings();
    }
    if (id === "home") {
      e.preventDefault();
      if (!designing) view.focus(view.at);
    } else if (id === "map") fitFloor();
    else if (id === "zoomIn" || id === "zoomOut") view.zoomBy(id === "zoomIn" ? 1 : -1);
    else if (id === "bare") toggleBare();
    else if (isBare()) return;
    else if (id === "orders" || id === "tier" || id === "research" || id === "board") {
      cards.clear();
      togglePanel(id);
    } else if (host.busy() || S.panel) return;
    else if (id === "undo" && designing) {
      e.preventDefault();
      draft?.undo?.();
    } else if (designing) return;
    else if (id === "tool") ui.pick(nth);
    else if (id === "rotate") {
      turn();
      if (hand && last) view.point(last);
    } else if (id === "remove") removeTool();
    else if (id === "paint") paintRoom(tools("Paint"), view.at);
    else if (id === "select") switchPanel("Rooms");
    else if (id === "another" || id === "move") {
      const area = pointed ?? (selected >= 0 ? { at: subject, index: selected } : null);
      const item = area && hq.building.rooms[area.at]?.items[area.index];
      if (area && item) {
        hold(area.at, { kind: item.kind, index: id === "move" ? area.index : -1, turned: item.turned });
        view.point(last);
      }
    }
  }
  function saved(change: Change) {
    view.celebrate(change);
    if (change.action === "use") {
      const item = hq.building.rooms[change.room]?.items[change.index];
      if (item && selected === change.index) refresh();
      if (item?.kind === "gramophone" && item.on) yardSfx.record();
      else yardSfx.turn();
      return;
    }
    if (change.action === "remove" && hand?.index === -1) {
      // As in the yard, taking a piece away with the right button keeps
      // the tool held in the left. A move was cancelled before it got here.
      aim = null;
      view.tool(subject, hand);
      inHand();
      yardSfx.take();
      return;
    }
    if ((change.action === "place" && hand?.index === -1) || (change.action === "remove" && removing)) {
      aim = null;
      view.tool(subject, hand);
      inHand(true);
      if (removing) yardSfx.take();
      else yardSfx.place();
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
    if (change.action === "reshape" && view.at !== change.room) view.focus(change.room);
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
  ui.fit(view.fitting);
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
      roster?.refresh();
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
        roster?.refresh();
        message(order.action === "invite" ? "Invitation sent." : "Roster updated.");
      } else if (sheet === "Company") roster?.refresh();
      else if (sheet === "Rooms") panel(sheet);
      else if (rev !== hq.rev && draft && previous === view.at && canContinue(before, hq.building, draft.change())) {
        draft.paint();
      } else if (
        rev !== hq.rev &&
        previous === view.at &&
        (hand || selected >= 0) &&
        canContinue(before, hq.building, { action: "use", room: subject, index: selected })
      ) {
        aim = null;
        view.tool(subject, hand, selected);
        if (cards.open) refresh();
        if (hand) inHand();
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
