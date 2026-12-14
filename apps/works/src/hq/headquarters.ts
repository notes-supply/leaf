/** The Depot opens your own building. Company keys lead to separate offices.
 * Only shared rooms send visits or ask for updates from other players. */
import { type CompanyOrder, type Headquarters } from "@sequoia-leaf/core/interiors.ts";
import { el, icon } from "@sequoia-leaf/kit/dom.ts";
import { member } from "@sequoia-leaf/kit/live.ts";
import { scope } from "@sequoia-leaf/kit/scope.ts";

import { unbare } from "../bare.ts";
import { inputHooks } from "../input.ts";
import { enter } from "../interiors/visit.ts";
import { yardSfx } from "../sound.ts";
import { S } from "../state.ts";
import { borrowDock } from "../ui/dock.ts";
import { closePanel, presentPanel } from "../ui/panels.ts";
import { $, button } from "../ui/parts.ts";
import { office } from "./office.ts";
import { type Directory, keyring } from "./roster.ts";
import { keys, type Neighbour, neighbours, onPlot, open, type Reply, send, together } from "./server.ts";

export function headquarters() {
  const who = member();
  if (!who || S.inInterior || S.visiting !== null) return;
  const life = scope(),
    turn = life.turns();
  const root = el("div", "hq", { role: "region", "aria-label": "Headquarters", tabindex: -1 });
  closePanel();
  enter(life, root, [
    ...document.querySelectorAll<HTMLElement>("#top, #visit, #feed, #hand, #dock, #panel, .k-settings-scrim"),
  ]);
  borrowDock(life);
  const leave = () => life.close();
  life.hold(() => {
    closePanel();
    document.body.classList.remove("in-hq");
    unbare();
  });
  const status = el("span", "", { role: "status" }, "Opening your office…");
  const retry = el("div", "hq-lines");
  const loading = el("section", "k-tip hq-opening", {}, status, retry, button("wood sm", ["Leave"], leave));
  function wait() {
    const opening = turn("opening");
    current = desk = null;
    status.textContent = "Opening your office…";
    retry.replaceChildren();
    // Fast replies should go straight to the floor. Keep the shelf measured
    // while no scene owns it, with nothing from the last scene pressable.
    document.body.classList.remove("in-hq");
    document.body.classList.add("hq-pending");
    $("top").inert = true;
    opening.hold(() => {
      $("top").inert = false;
      document.body.classList.remove("hq-pending");
    });
    root.replaceChildren();
    opening.after(220, () => root.append(loading));
  }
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
      closePanel();
      document.body.classList.add("in-hq");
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
    if (busy) return;
    const id = ++pending;
    const content = el("div", "hq-list", {}, "Looking for your keys…");
    presentPanel("hq-keys", "Company keys", icon("visit"), false, (body) => {
      body.append(el("div", "hq-sheet", {}, note ? el("p", "k-dim", {}, note) : null, content));
      return () => {};
    });
    const [set, nearby] = await Promise.all([keys(), neighbours()]);
    if (life.closed || pending !== id || !content.isConnected) return;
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
        "hq-lines",
        {},
        button("wood sm", ["Refresh"], () => void list()),
        ...(offices.length > 1
          ? offices.map((key) => button("wood sm", ["My HQ " + key], () => void home(key)))
          : [button("wood sm", ["My headquarters"], () => void home())]),
      ),
      keyring(book, set, (company) => void visit(company)),
    );
  }
  async function returnToKeys(note = "") {
    lock(false);
    if (!current?.personal) {
      wait();
      await home();
      if (life.closed) return;
    }
    await list(note);
  }
  async function handle(reply: Reply, order?: CompanyOrder) {
    if ("code" in reply) {
      yardSfx.no();
      if (reply.code === "no_access" || reply.code === "no_invite") return returnToKeys(reply.message);
      if (reply.code === "stale" && current) {
        const fresh = current.personal ? await onPlot({ action: "enter", id: current.id }) : await open(current.id);
        if (life.closed) return;
        if ("hq" in fresh && fresh.hq) update(fresh.hq);
        else if ("code" in fresh && fresh.code === "no_access") return returnToKeys(fresh.message);
      } else if (!desk || order?.action === "join" || order?.action === "found") return returnToKeys(reply.message);
      message(reply.message);
      return;
    }
    if (reply.hq) {
      if (S.panel === "hq-keys") closePanel();
      update(reply.hq, order);
    } else if (order) return returnToKeys();
  }
  async function home(id?: number) {
    if (busy) return;
    const ticket = ++pending;
    lock(true);
    const reply = await onPlot({ action: "enter", ...(id !== undefined ? { id } : {}) });
    if (life.closed || ticket !== pending) return;
    if ("code" in reply) {
      lock(false);
      if (desk) {
        closePanel();
        message(reply.message);
        return;
      }
      status.textContent = reply.message;
      retry.replaceChildren(
        button("sm", ["Try again"], () => void home(id)),
        button("wood sm", ["Companies"], book.switchCompany),
      );
      return;
    }
    if (S.panel === "hq-keys") closePanel();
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
    if (
      !current ||
      !desk ||
      busy ||
      reading ||
      S.panel === "hq-keys" ||
      document.hidden ||
      performance.now() < nextRead
    )
      return;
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
  life.on(window, "keydown", (e) => {
    if (e.defaultPrevented || e.key !== "Escape" || e.isComposing || e.repeat || inputHooks.settingsUp()) return;
    if (S.panel) {
      e.preventDefault();
      closePanel();
    } else if (!desk) leave();
  });
  wait();
  void home();
}
