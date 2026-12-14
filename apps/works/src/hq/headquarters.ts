/** The Depot opens your own building. Company keys lead to separate offices.
 * Only shared rooms send visits or ask for updates from other players. */
import { type CompanyOrder, type Headquarters, headquarters as emptyHall } from "@sequoia-leaf/core/interiors.ts";
import { el } from "@sequoia-leaf/kit/dom.ts";
import { member } from "@sequoia-leaf/kit/live.ts";
import { scope } from "@sequoia-leaf/kit/scope.ts";

import { enter } from "../interiors/visit.ts";
import { yardSfx } from "../sound.ts";
import { S } from "../state.ts";
import { closePanel } from "../ui/panels.ts";
import { button } from "../ui/parts.ts";
import { office } from "./office.ts";
import { type Directory, keyring } from "./roster.ts";
import { keys, type Neighbour, neighbours, onPlot, open, type Reply, send, together } from "./server.ts";
import { workfloor } from "./workfloor.ts";

export function headquarters() {
  const who = member();
  if (!who || S.inInterior || S.visiting !== null) return;
  const life = scope(),
    turn = life.turns();
  const root = el("div", "hq", { role: "dialog", "aria-label": "Headquarters", "aria-modal": "true", tabindex: -1 });
  closePanel();
  enter(life, root);
  // Lend the real yard panel to the terminal. It keeps its commands, access
  // checks and refresh cycle. enter() restores the outside page on exit.
  const panel = document.getElementById("panel");
  if (panel) panel.inert = false;
  life.hold(closePanel);
  life.on(root, "click", (e) => {
    if (e.target === root && S.panel) closePanel();
  });
  life.on(
    window,
    "keydown",
    (e) => {
      if (!S.panel) return;
      if (e.key === "Escape") closePanel();
      e.stopImmediatePropagation();
    },
    { capture: true },
  );
  const foyer = el("div", "hq-foyer");
  const content = el("section", "hq-keyring");
  const status = el("div", "hq-hint", { role: "status" });
  const leave = () => life.close();
  const bar = el("header", "hq-head", {}, button("wood sm", ["Leave"], leave), el("b", "hq-name", {}, "Headquarters"));
  foyer.append(workfloor(emptyHall(), 0, 17), content);
  let current: Headquarters | null = null,
    desk: ReturnType<typeof office> | null = null;
  let busy = false,
    reading = false,
    pending = 0;
  let offices: readonly number[] = [];
  let people: readonly Neighbour[] = [];
  const book: Directory = {
    me: who.id,
    get people() {
      return people;
    },
    act: (order) => void act(order),
    switchCompany: () => void list(),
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
  function update(hq: Headquarters, order?: CompanyOrder) {
    const arriving = current?.id !== hq.id || !!current.personal !== !!hq.personal;
    if (hq.personal) offices = hq.personal.offices;
    if (!arriving && current && current.rev > hq.rev) return;
    current = hq;
    if (arriving || !desk) {
      desk = office(turn({}), root, hq, { book, busy: () => busy, leave });
      yardSfx.pick();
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
  async function list(note = "") {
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
        button("sm", ["Try again"], () => void list()),
      );
      return;
    }

    content.replaceChildren(
      el(
        "div",
        "hq-sheet-head",
        {},
        el("b", "", {}, "Company keys"),
        button("wood sm", ["Refresh"], () => void list()),
      ),
      el(
        "div",
        "hq-lines",
        {},
        ...(offices.length > 1
          ? offices.map((key) => button("wood sm", ["My HQ " + key], () => void home(key)))
          : [button("wood sm", ["My headquarters"], () => void home())]),
      ),
      keyring(book, set, (company) => void visit(company)),
    );
  }
  async function handle(reply: Reply, order?: CompanyOrder) {
    if ("code" in reply) {
      yardSfx.no();
      if (reply.code === "no_access" || reply.code === "no_invite") return list(reply.message);
      if (reply.code === "stale" && current) {
        const fresh = current.personal ? await onPlot({ action: "enter", id: current.id }) : await open(current.id);
        if (life.closed) return;
        if ("hq" in fresh && fresh.hq) update(fresh.hq);
        else if ("code" in fresh && fresh.code === "no_access") return list(fresh.message);
      } else if (!desk && (!order || order.action === "join")) return list(reply.message);
      message(reply.message);
      return;
    }
    if (reply.hq) update(reply.hq, order);
    else if (order) return list();
  }
  async function home(id?: number) {
    if (busy) return;
    const ticket = ++pending;
    lock(true);
    const reply = await onPlot({ action: "enter", ...(id !== undefined ? { id } : {}) });
    if (life.closed || ticket !== pending) return;
    if ("code" in reply) {
      lock(false);
      root.replaceChildren(bar, foyer, status);
      status.textContent = reply.message;
      content.replaceChildren(
        button("sm", ["Try again"], () => void home(id)),
        button("wood sm", ["Companies"], book.switchCompany),
      );
      return;
    }
    await handle(reply);
    if (ticket === pending) lock(false);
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
    const result = current?.personal && order.action === "edit" ? await onPlot(order) : await send(order);
    if (life.closed || ticket !== pending) return;
    await handle(result, order);
    if (ticket === pending) lock(false);
  }
  let nextRead = 0,
    seenTier = S.world.open.tier;
  async function changes() {
    if (!current || !desk || busy || reading || document.hidden || performance.now() < nextRead) return;
    // A commission can finish at the desk. Ask for the new room plans
    // only when the yard advances, without polling a private building.
    const tier = S.world.open.tier;
    if (current.personal && seenTier === tier) return;
    const shared = current.roster.some((r) => r.joined);
    nextRead = performance.now() + (shared ? 700 : 2000);
    const ticket = pending;
    reading = true;
    const reply = current.personal
      ? await onPlot({ action: "enter", id: current.id })
      : shared
        ? await together(current.id, current.rev, desk.location())
        : await open(current.id, current.rev);
    reading = false;
    if (life.closed || ticket !== pending) return;
    if ("hq" in reply && reply.hq?.personal) seenTier = tier;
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
  root.replaceChildren(bar, foyer, status);
  content.textContent = "Opening your office…";
  void home();
}
