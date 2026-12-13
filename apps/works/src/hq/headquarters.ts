/** The Depot lends a player the door to each company they've joined.
 * Neither a preview nor an invitation creates a building. */
import {
  type CompanyOrder,
  type Door,
  type Headquarters,
  headquarters as emptyHall,
  landing,
} from "@sequoia-leaf/core/interiors.ts";
import { el } from "@sequoia-leaf/kit/dom.ts";
import { member } from "@sequoia-leaf/kit/live.ts";
import { scope } from "@sequoia-leaf/kit/scope.ts";

import { enter } from "../interiors/visit.ts";
import { yardSfx } from "../sound.ts";
import { S } from "../state.ts";
import { button } from "../ui/parts.ts";
import { office } from "./office.ts";
import { type Directory, keyring } from "./roster.ts";
import { keys, type Neighbour, neighbours, open, type Reply, send, together } from "./server.ts";
import { workfloor } from "./workfloor.ts";

export function headquarters() {
  const who = member();
  if (!who || S.inInterior || S.visiting !== null) return;
  const life = scope(),
    turn = life.turns();
  const root = el("div", "hq", { role: "dialog", "aria-label": "Headquarters", "aria-modal": "true", tabindex: -1 });
  enter(life, root);
  const foyer = el("div", "hq-foyer");
  const content = el("section", "hq-keyring");
  const status = el("div", "hq-hint", { role: "status" });
  const leave = () => life.close();
  const bar = el("header", "hq-head", {}, el("b", "hq-name", {}, "Headquarters"), button("wood sm", ["Leave"], leave));
  foyer.append(workfloor(emptyHall(), 0, 17), content);
  let current: Headquarters | null = null,
    desk: ReturnType<typeof office> | null = null;
  let at = 0,
    busy = false,
    reading = false,
    pending = 0;
  let people: readonly Neighbour[] = [];
  const book: Directory = {
    me: who.id,
    get people() {
      return people;
    },
    act: (order) => void act(order),
    switchCompany: () => void list(false),
    refresh: () => void refresh(),
  };
  function lock(value: boolean) {
    busy = value;
    root.setAttribute("aria-busy", String(value));
  }
  function message(text: string) {
    if (desk) desk.message(text);
    else status.textContent = text;
  }
  function go(index: number, from: Door | "out") {
    if (!current || life.closed) return;
    const room = current.building.rooms[index];
    if (!room) return;
    at = index;
    desk = office(turn({}), root, current, index, room, from, { book, busy: () => busy, leave, go });
    yardSfx.pick();
  }
  function update(hq: Headquarters, order?: CompanyOrder) {
    const arriving = current?.id !== hq.id;
    if (!arriving && current && current.rev > hq.rev) return;
    current = hq;
    if (arriving || !desk) return go(0, "out");
    const floor = landing(hq.building, at);
    if (floor !== at) {
      go(floor, "out");
      message("A colleague shut the door. You’re back on the landing.");
    } else desk.update(hq, order);
  }
  async function refresh() {
    const next = await neighbours();
    if (life.closed) return;
    if (next) {
      people = next;
      desk?.refresh();
    } else message("Can’t reach the neighbourhood. Try again.");
  }
  async function list(direct: boolean, note = "") {
    const id = ++pending;
    const active = turn("foyer");
    current = desk = null;
    lock(false);
    root.replaceChildren(bar, foyer, status);
    root.focus({ preventScroll: true });
    content.replaceChildren(el("b", "", {}, "Looking for your keys…"));
    status.textContent = note;
    const [set, nearby] = await Promise.all([keys(), neighbours()]);
    if (active.closed || pending !== id) return;
    if (nearby) people = nearby;
    if (!set) {
      content.replaceChildren(
        el("span", "", {}, "Couldn’t load your companies."),
        button("sm", ["Try again"], () => void list(false)),
      );
      return;
    }
    const only = set[0];
    if (direct && only && set.length === 1 && only.role !== "invited") return void visit(only.id);
    content.replaceChildren(
      el(
        "div",
        "hq-sheet-head",
        {},
        el("b", "", {}, "Company keys"),
        button("wood sm", ["Refresh"], () => void list(false)),
      ),
      keyring(book, set, (company) => void visit(company)),
    );
  }
  async function handle(reply: Reply, order?: CompanyOrder) {
    if ("code" in reply) {
      yardSfx.no();
      if (reply.code === "no_access" || reply.code === "no_invite") return list(false, reply.message);
      if (reply.code === "stale" && current) {
        const fresh = await open(current.id);
        if (life.closed) return;
        if ("hq" in fresh && fresh.hq) update(fresh.hq);
        else if ("code" in fresh && fresh.code === "no_access") return list(false, fresh.message);
      } else if (!desk && (!order || order.action === "join")) return list(false, reply.message);
      message(reply.message);
      return;
    }
    if (reply.hq) update(reply.hq, order);
    else if (order) return list(false);
  }
  async function visit(id: number) {
    if (busy) return;
    const ticket = ++pending;
    lock(true);
    const reply = await open(id);
    if (life.closed || ticket !== pending) return;
    await handle(reply);
    if (ticket === pending) lock(false);
  }
  async function act(order: CompanyOrder) {
    if (busy) return;
    const ticket = ++pending;
    lock(true);
    const result = await send(order);
    if (life.closed || ticket !== pending) return;
    await handle(result, order);
    if (ticket === pending) lock(false);
  }
  let nextRead = 0;
  async function changes() {
    if (!current || !desk || busy || reading || document.hidden || performance.now() < nextRead) return;
    const shared = current.roster.some((r) => r.joined);
    nextRead = performance.now() + (shared ? 700 : 2000);
    const ticket = pending;
    reading = true;
    const reply = shared
      ? await together(current.id, current.rev, desk.location())
      : await open(current.id, current.rev);
    reading = false;
    if (life.closed || ticket !== pending) return;
    if ("hq" in reply || reply.code === "no_access") await handle(reply);
    if (!life.closed && pending === ticket) desk?.here("hq" in reply ? (reply.here ?? []) : []);
  }
  life.every(400, () => void changes());
  life.on(document, "visibilitychange", () => void changes());
  life.on(
    window,
    "keydown",
    (e) => {
      if (desk) return;
      e.stopImmediatePropagation();
      if (e.key === "Escape") leave();
    },
    { capture: true },
  );
  void list(true);
}
