import {
  type Building,
  type Damage,
  DECOR,
  type Decor,
  FITTINGS,
  floorBounds,
  furnish,
  gap,
  joints,
  landing,
  LEARN,
  OLD_WINGS,
  openPath,
  type Room,
  ROOM_TIERS,
  roomName,
  type RoomSource,
  sharedWall,
  SHELLS,
  stairs,
  suite,
  type Wing,
  WINGS,
} from "@sequoia-leaf/core/interiors.ts";
import { type Choice, choices } from "@sequoia-leaf/kit/choices.ts";
import { el, icon } from "@sequoia-leaf/kit/dom.ts";
import { GOLD, PAPER, STONE } from "@sequoia-leaf/kit/palette.ts";
import { R } from "@sequoia-leaf/kit/pix.ts";
import { makeCanvas } from "@sequoia-leaf/kit/util.ts";

import { TILE } from "../art/belts.ts";
import { IRON } from "../art/pal.ts";
import { toolSlot } from "../ui/dock.ts";
import { button } from "../ui/parts.ts";
import { fittingSlot } from "./card.ts";
import { DIRECTION, floorLabel } from "./layout.ts";
import { looseBook } from "./loft.ts";
import { roomArt } from "./scene.ts";

export const repairs: Record<Damage, { name: string; action: string; detail: string }> = {
  glass: {
    name: "Broken panes",
    action: "Replace panes",
    detail: "Sweep up the shards and let the afternoon sun back in.",
  },
  roots: { name: "Tangled roots", action: "Clear roots", detail: "Free the flagstones and uncover the flower beds." },
  pump: {
    name: "Leaking pump",
    action: "Fix pump",
    detail: "Mend the handle and get the water running again.",
  },
};

export function catalogue(choose: (d: Decor) => void) {
  const box = el("div", "hq-catalogue");
  const search = el("input", "k-field", {
    type: "search",
    placeholder: "Find furniture",
    "aria-label": "Find furniture",
    autocomplete: "off",
    oninput: filter,
  });
  const none = el("p", "k-dim", { hidden: true }, "No matches.");
  function filter() {
    const term = search.value.toLowerCase().trim();
    let matches = 0;
    for (const b of box.querySelectorAll("button")) {
      b.hidden = !(b.textContent ?? "").toLowerCase().includes(term);
      if (!b.hidden) matches++;
    }
    none.hidden = matches > 0;
  }
  for (const d of DECOR) {
    const info = FITTINGS[d];
    box.append(fittingSlot(d, () => choose(d), el("span", "hq-label", {}, info.name)));
  }
  return el("div", "hq-list", {}, search, box, none);
}

function miniature(room: Room) {
  const { w, h } = room.plot;
  // A thumbnail has no neighbours. A copied room's parent index belongs
  // to the source plan and could point right back to this single entry.
  const { c, g } = makeCanvas(158, 90);
  if (room.seal === "hidden") {
    looseBook(g, c.width / 2, c.height - 8);
    return c;
  }
  const scale = Math.min((c.width - 4) / (w * TILE + 16), c.height / (h * TILE + 96));
  g.translate(Math.round((c.width - w * TILE * scale) / 2), Math.round(c.height - (h * TILE + 8) * scale));
  g.scale(scale, scale);
  roomArt({ rooms: [{ ...room, parent: -1 }] }, 0, 17).draw(g, 0, 0, true);
  return c;
}

export function additions(plan: Building, start: (kind: Wing, source?: RoomSource) => void, tier = Infinity) {
  const box = el("div", "hq-samples");
  type Source = "patterns" | RoomSource["from"];
  const options: Choice<Source>[] = [{ id: "patterns", name: "Patterns" }];
  if (WINGS.some((k) => OLD_WINGS[k] && LEARN[k] <= tier)) options.push({ id: "old", name: "Old wings" });
  if (tier >= ROOM_TIERS.custom) options.push({ id: "copy", name: Number.isFinite(tier) ? "My rooms" : "Our rooms" });
  if (plan.stored?.length) options.push({ id: "stored", name: "Stored" });
  const tabs =
    options.length > 1
      ? choices(options, {
          kind: "tabs",
          name: "Room plans",
          look: "sm",
          chosen: "patterns",
          page: box,
          choose: show,
        }).el
      : null;

  function choice(room: Room, source?: RoomSource) {
    const { w, h } = room.plot;
    const kind = room.kind === "hall" ? "empty" : room.kind;
    const project = source?.from === "old" ? OLD_WINGS[kind] : undefined;
    const name = project?.title ?? roomName(room);
    const size = w + " × " + h;
    const need = LEARN[kind];
    const label =
      need > tier ? "Tier " + need : source?.from === "copy" ? floorLabel(room.plot.level) + " · " + size : size;
    const choose = toolSlot(name, miniature(room), () => start(kind, source), {
      caption: el("span", "hq-label", {}, name, el("small", "", {}, project?.clue ?? label)),
    });
    choose.disabled = need > tier;
    choose.setAttribute(
      "aria-label",
      (!source ? "Build " : project ? "Find " : source.from === "copy" ? "Copy " : "Unpack ") + name,
    );
    box.append(choose);
  }
  function show(from: Source) {
    box.replaceChildren();
    box.scrollTop = 0;
    if (from === "stored") {
      for (const [index, r] of (plan.stored ?? []).entries()) choice(r, { from, index });
    } else if (from === "copy") {
      for (const [index, r] of plan.rooms.entries())
        if (landing(plan, index) === index && !r.damage.length) choice(r, { from, index });
    } else {
      const next = Math.min(...Object.values(LEARN).filter((n) => n > tier));
      const order = tier < ROOM_TIERS.custom ? WINGS.toSorted((a, b) => LEARN[a] - LEARN[b]) : WINGS;
      for (const kind of order) {
        if (LEARN[kind] > next) continue;
        const project = from === "old" ? OLD_WINGS[kind] : undefined;
        if (from === "old" && (!project || LEARN[kind] > tier)) continue;
        const { w, h } = SHELLS[kind];
        const room = suite(kind, -1, "south", { x: 0, y: 0, w, h, level: 0 }, { x: 0, y: h, span: 1 });
        if (project)
          choice(furnish({ rooms: [{ ...room, seal: project.seal, damage: project.damage }] }, 0), { from: "old" });
        else choice(furnish({ rooms: [room] }, 0));
      }
    }
    box.classList.toggle("hq-few", box.childElementCount <= 2);
  }
  show("patterns");
  return el("div", "hq-patterns", {}, tabs, box);
}

interface Navigation {
  walk: (at: number) => void;
  inspect: (at: number) => void;
  add: (at: number) => void;
  shape: (at: number) => void;
  finish: (at: number) => void;
  store: (at: number) => void;
  close: (at: number, hide: boolean) => void;
  join: (at: number, to: number) => void;
  repair: (at: number, d: Damage) => void;
}

function guide(plan: Building, room: Room, index: number) {
  const level = room.plot.level;
  const box = floorBounds(plan, level);
  const { c, g } = makeCanvas(124, 67);
  const scale = Math.min((c.width - 4) / box.w, (c.height - 4) / box.h);
  g.translate((c.width - box.w * scale) / 2 - box.x * scale, (c.height - box.h * scale) / 2 - box.y * scale);
  g.scale(scale, scale);
  for (const [i, r] of plan.rooms.entries()) {
    if (r.plot.level !== level) continue;
    const { x, y, w, h } = r.plot;
    R(g, x, y, w, h, i === index ? GOLD[1] : landing(plan, i) !== i ? IRON[3] : STONE[1]);
  }
  for (const edge of joints(plan)) {
    if (plan.rooms[edge.a]?.plot.level !== level || stairs(edge.door) || !openPath(plan, edge)) continue;
    const { x, y, w, h } = gap(edge);
    R(g, x, y, w, h, PAPER[0]);
  }
  return c;
}

export function roomList(plan: Building, at: number, nav: Navigation, tier = Infinity) {
  const home = plan.rooms[at];
  if (!home) throw Error("Missing room");
  const box = el("div", "hq-map");
  const tools = el("div", "hq-room-tools");
  const list = el("div", "hq-room-list");
  const selects = new Map<number, HTMLButtonElement>();
  function choose(i: number) {
    const room = plan.rooms[i];
    if (!room) return;
    const { w, h } = room.plot;
    const title = el(
      "div",
      "hq-who",
      {},
      el("b", "", {}, roomName(room)),
      el("small", "", {}, w + " × " + h + " · " + floorLabel(room.plot.level)),
    );
    const build = button("sm", ["Add room"], () => nav.add(i));
    const look = button("wood sm", ["Finish"], () => nav.finish(i));
    const shape = button("wood sm", ["Shape"], () => nav.shape(i));
    const hide = button("wood sm", ["Hide"], () => nav.close(i, true));
    const shut = button("wood sm", ["Shut"], () => nav.close(i, false));
    const store = button("wood sm", ["Store"], () => nav.store(i));
    hide.disabled = shut.disabled = store.disabled = i === 0;
    shape.hidden = tier < ROOM_TIERS.custom;
    for (const [n, b] of selects) b.setAttribute("aria-pressed", String(n === i));
    const maintenance = el("div", "hq-lines");
    for (const [j, other] of plan.rooms.entries()) {
      const d = sharedWall(room.plot, other.plot);
      if (tier < ROOM_TIERS.custom || !d || other.parent === i || room.parent === j || landing(plan, j) !== j) continue;
      const link = plan.links?.find((l) => (l.a === i && l.b === j) || (l.a === j && l.b === i));
      maintenance.append(
        button("wood sm", [(link ? "Gap" : "Join") + " · " + DIRECTION[d] + " · " + roomName(other)], () =>
          nav.join(i, j),
        ),
      );
    }
    for (const fault of room.damage)
      maintenance.append(button("wood sm", [icon("hammer"), repairs[fault].name], () => nav.repair(i, fault)));
    tools.replaceChildren(
      el("div", "hq-row", {}, guide(plan, room, i), title, build),
      el("div", "hq-lines", {}, shape, look, shut, hide, store),
      maintenance,
    );
  }
  const numbers = plan.rooms.map((r, i) => ({ r, i })).toSorted((a, b) => a.r.plot.level - b.r.plot.level);
  let currentLevel: number | undefined;
  for (const { r, i } of numbers) {
    if (r.plot.level !== currentLevel) {
      currentLevel = r.plot.level;
      list.append(el("small", "hq-storey", {}, floorLabel(currentLevel)));
    }
    const blocked = landing(plan, i) !== i;
    const title = r.seal === "hidden" ? "Hidden room" : roomName(r);
    const state = blocked
      ? r.seal === "boarded"
        ? "Boarded up"
        : "Shut"
      : i === at
        ? "You are here"
        : r.damage.length
          ? r.damage.length + (r.damage.length === 1 ? " repair" : " repairs")
          : r.plot.w + " × " + r.plot.h;
    const select = button("wood sm", ["Plan"], () => choose(i));
    select.disabled = blocked || home.plot.level !== r.plot.level;
    select.setAttribute("aria-label", "Plan " + title);
    selects.set(i, select);
    const tag = el("div", "hq-who", {}, el("b", "", {}, title), el("small", "", {}, state));
    const action = button("sm", [blocked ? "Look" : "Walk"], () => (blocked ? nav.inspect(i) : nav.walk(i)));
    action.setAttribute("aria-label", (blocked ? "Look at " : "Walk to ") + title);
    list.append(el("div", "hq-row", {}, icon(blocked ? "lock" : "home"), tag, select, action));
  }
  choose(at);
  box.append(tools, list);
  return box;
}
