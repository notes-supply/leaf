/** The Hollow shelf, party editor and individual critter cards. */
import type { CritterView } from "@sequoia-leaf/critters";
import { NUMBERS } from "@sequoia-leaf/critters/numbers.ts";
import { SPECIES } from "@sequoia-leaf/critters/species.ts";
import { critterFrames, drawCritter } from "@sequoia-leaf/figures/critterpics.ts";
import { choices } from "@sequoia-leaf/kit/choices.ts";
import { dialog, giveBack } from "@sequoia-leaf/kit/dialog.ts";
import { asksAgain, el, pressedTwice } from "@sequoia-leaf/kit/dom.ts";
import { member } from "@sequoia-leaf/kit/live.ts";
import { whole } from "@sequoia-leaf/kit/say.ts";
import type { Scope } from "@sequoia-leaf/kit/scope.ts";
import { sfx } from "@sequoia-leaf/kit/sound.ts";

import { makeTilt } from "../cardfeel.ts";
import { geoOf, geoVars, held } from "../collectart.ts";
import { type Opened, openView } from "../collectcard.ts";
import { button } from "../hud.ts";
import { dayAndTime } from "../pulls.ts";
import { cardFor } from "./card.ts";
import { bar, forms, framed, type Host, moveLine, rarity } from "./panels.ts";
import { calledOf, formNo, kindOf, placeName, shareOf } from "./told.ts";

export interface HollowUi {
  panel(): HTMLElement[];
  open(n: number): void;
}

type Sort = "level" | "newest" | "kind";
const SORTS: readonly { id: Sort; name: string }[] = [
  { id: "level", name: "Level" },
  { id: "newest", name: "Newest" },
  { id: "kind", name: "Kind" },
];
const slotAt = (e: Event): HTMLElement | null =>
  e.target instanceof Element ? e.target.closest<HTMLElement>(".cs, .cr-seat") : null;

function metLine(c: CritterView): string {
  const when = dayAndTime(c.met.at);
  const how = c.met.place === "start" ? "Starter" : `Caught at ${placeName(c.met.place)}`;
  return `${how} · ${when}${c.met.by === member()?.id ? "" : " · Traded"}`;
}

export function makeHollow(h: Host, root: HTMLElement, of: { show(): void; walking(): boolean }): HollowUi {
  const life: Scope = h.life;
  const at = {
    sort: "level" as Sort,
    card: null as Opened | null,
    k: 0,
    dropped: 0,
    shown: "",
    editing: false,
    profile: "",
  };
  const tray = el("div", "cr-tray");
  const search = el("input", "k-field k-grow", {
    type: "search",
    placeholder: "Find a critter",
    "aria-label": "Find a critter",
    autocomplete: "off",
  });
  search.dataset.keep = "find-critter";
  const count = el("span", "k-dim cr-total");
  const grid = el("div", "cr-grid k0");
  const shelf = el("div", "cr-shelf", {}, grid);
  const tilt = makeTilt(life, shelf, null);
  const hollow = (): readonly CritterView[] => h.view().hollow;
  const sorted = (): CritterView[] => {
    const order = SPECIES.map((s) => s.id);
    const by: Record<Sort, (a: CritterView, b: CritterView) => number> = {
      level: (a, b) => b.xp - a.xp || a.n - b.n,
      newest: (a, b) => b.n - a.n,
      kind: (a, b) => order.indexOf(a.species) - order.indexOf(b.species) || b.xp - a.xp,
    };
    const q = search.value.trim().toLowerCase();
    return hollow()
      .filter((c) => {
        if (!q) return true;
        const kind = kindOf(c.species);
        return [calledOf(c), c.form, kind?.name, kind?.rarity, kind?.ability?.name, c.moonlit ? "moonlit" : ""].some(
          (name) => name?.toLowerCase().includes(q),
        );
      })
      .toSorted(by[at.sort]);
  };

  // ---------- party ----------

  function setParty(ns: readonly number[]): void {
    if (of.walking() || ns.length === 0 || ns.join() === h.view().party.join()) return;
    sfx.pop();
    void h.send({ do: "party", ns }, null, 0, (v) => ({ ...v, party: ns }));
  }
  /** Reorder a party member, or replace the occupant when dragging in from the shelf. */
  function placed(n: number, seat: number): number[] {
    const party = [...h.view().party];
    const from = party.indexOf(n);
    if (from >= 0) {
      party.splice(from, 1);
      party.splice(Math.min(seat, party.length), 0, n);
    } else if (seat < party.length) party[seat] = n;
    else if (party.length < NUMBERS.party) party.push(n);
    return party;
  }

  function carrying(): void {
    const drag = {
      id: -1,
      slot: null as HTMLElement | null,
      ghost: null as HTMLElement | null,
      x: 0,
      y: 0,
      seat: -1,
    };
    const seats = (): HTMLElement[] => [...tray.querySelectorAll<HTMLElement>(".cr-seat")];
    const begin = (e: PointerEvent): void => {
      const slot = drag.slot;
      if (!slot || drag.ghost) return;
      const c = hollow().find((x) => String(x.n) === slot.dataset.card);
      if (!c || of.walking()) return;
      const box = slot.getBoundingClientRect();
      const geo = geoOf(tray.contains(slot) ? 1 : 2);
      const ghost = cardFor(c, geo, "div").slot;
      ghost.classList.add("cr-ghost");
      ghost.style.cssText = `left:${box.left + box.width / 2}px;top:${box.top + box.height / 2}px;${geoVars(geo)}`;
      ghost.style.transform = "translate(-50%, -50%)";
      root.append(ghost);
      held(slot, e.pointerId);
      slot.classList.add("out");
      drag.ghost = ghost;
      navigator.vibrate?.(8);
    };
    const down = (e: PointerEvent): void => {
      const slot = slotAt(e);
      if (!slot?.dataset.card || of.walking() || !e.isPrimary || e.button !== 0) return;
      Object.assign(drag, { id: e.pointerId, slot, ghost: null, x: e.clientX, y: e.clientY, seat: -1 });
      // A finger carries a card only once it has rested on it: before that it is scrolling the shelf.
      if (e.pointerType === "touch") {
        const id = e.pointerId;
        life.after(320, () => {
          if (drag.id === id && !drag.ghost && drag.slot === slot) begin(e);
        });
      }
    };
    const move = (e: PointerEvent): void => {
      if (e.pointerId !== drag.id || !drag.slot) return;
      const [dx, dy] = [e.clientX - drag.x, e.clientY - drag.y];
      if (!drag.ghost) {
        if (Math.hypot(dx, dy) < 8) return;
        if (e.pointerType === "touch") {
          drag.id = -1;
          return;
        }
        begin(e);
      }
      if (!drag.ghost) return;
      drag.ghost.style.transform = `translate(-50%, -50%) translate(${dx}px, ${dy}px)`;
      const all = seats();
      drag.seat = all.findIndex((s) => {
        const b = s.getBoundingClientRect();
        return (
          e.clientX >= b.left - 4 && e.clientX <= b.right + 4 && e.clientY >= b.top - 12 && e.clientY <= b.bottom + 12
        );
      });
      all.forEach((s, i) => s.classList.toggle("drop", i === drag.seat));
    };
    const up = (e: PointerEvent): void => {
      if (e.pointerId !== drag.id) return;
      drag.id = -1;
      const { slot, ghost } = drag;
      drag.slot = null;
      if (!slot || !ghost) return;
      ghost.remove();
      drag.ghost = null;
      slot.classList.remove("out");
      for (const s of seats()) s.classList.remove("drop");
      at.dropped = performance.now();
      const n = Number(slot.dataset.card);
      if (e.type === "pointercancel") return;
      if (drag.seat >= 0) setParty(placed(n, drag.seat));
      else if (tray.contains(slot) && shelf.contains(document.elementFromPoint(e.clientX, e.clientY))) {
        if (h.view().party.length > 1) setParty(h.view().party.filter((p) => p !== n));
        else sfx.no();
      }
    };
    // A card is picked up on the shelf or the tray, and carried and let go anywhere over the screen.
    life.on(root, "pointermove", move);
    life.on(root, "pointerup", up);
    life.on(root, "pointercancel", up);
    for (const area of [tray, grid]) {
      life.on(area, "pointerdown", down);
      life.on(area, "touchmove", (e) => (drag.ghost ? e.preventDefault() : undefined), { passive: false });
      life.on(area, "click", (e) => {
        const slot = slotAt(e);
        if (!slot || (e.detail && performance.now() - at.dropped < 300)) return;
        const key = slot.dataset.card;
        if (!key) {
          edit(true);
          return;
        }
        const n = Number(key);
        if (!at.editing || of.walking()) return open(n, tray.contains(slot));
        const party = h.view().party;
        if (party.includes(n)) {
          if (party.length > 1) setParty(party.filter((p) => p !== n));
          else sfx.no();
        } else if (party.length < NUMBERS.party) setParty([...party, n]);
        else open(n);
      });
      if (area === grid) life.on(area, "pointermove", (e) => tilt(slotAt(e), e));
      life.on(area, "pointerleave", () => tilt(null, null));
    }
    life.on(shelf, "scroll", () => tilt(null, null), { passive: true });
  }
  carrying();

  function edit(on: boolean): void {
    at.editing = on;
    sfx.tap();
    h.render();
  }

  function renderTray(): void {
    const v = h.view();
    tray.replaceChildren(
      ...Array.from({ length: NUMBERS.party }, (_, i) => {
        const c = hollow().find((x) => x.n === v.party[i]);
        const seat = el("button", "cr-seat", {
          type: "button",
          "aria-label": c ? `${at.editing ? "Remove " : ""}${calledOf(c)}, level ${c.level}` : "Add a critter",
          disabled: !c && (of.walking() || at.editing),
        });
        if (c) {
          seat.dataset.card = String(c.n);
          seat.dataset.keep = `seat-${i}`;
          seat.append(
            framed(c.species, formNo(c.species, c.level), { moonlit: c.moonlit }),
            el("span", "cr-name", { text: calledOf(c) }),
          );
        } else seat.textContent = "+";
        return seat;
      }),
    );
  }

  function renderGrid(): void {
    const v = h.view();
    const geo = geoOf(2);
    const entries = sorted();
    count.textContent = search.value.trim() ? `${entries.length} found` : `${entries.length}/${NUMBERS.hollow}`;
    grid.style.cssText = geoVars(geo);
    grid.replaceChildren(
      ...entries.map((c, i) => {
        const { slot, card } = cardFor(c, geo, "button");
        const inParty = v.party.includes(c.n);
        card.dataset.keep = `critter-${c.n}`;
        slot.classList.add(`p${i % 2}`);
        card.setAttribute("aria-label", `${calledOf(c)}, level ${c.level}${inParty ? ", in the party" : ""}`);
        if (at.editing) card.setAttribute("aria-pressed", String(inParty));
        if (inParty) card.append(el("i", "k-i k-i-paw cc-pin"));
        if (at.card?.prize() === String(c.n)) slot.classList.add("out");
        return slot;
      }),
    );
    if (!entries.length) grid.append(el("div", "k-dim cr-missing", { text: "No matches" }));
  }

  function find(): void {
    renderGrid();
    shelf.scrollTop = 0;
  }
  life.on(search, "input", find);
  life.on(search, "keydown", (e) => e.stopPropagation());

  function panel(): HTMLElement[] {
    const v = h.view();
    const walking = of.walking();
    if (walking || !tray.isConnected) at.editing = false;
    const key = JSON.stringify([
      v.hollow.map((c) => [c.n, c.xp, c.name?.text]),
      v.party,
      at.sort,
      walking,
      at.editing,
      at.card?.prize(),
    ]);
    if (key !== at.shown) {
      at.shown = key;
      renderTray();
      renderGrid();
    }
    const sort = choices(SORTS, {
      kind: "radio",
      name: "Sort",
      chosen: at.sort,
      look: "sm",
      choose(id) {
        at.sort = id;
        sfx.tap();
        find();
      },
    });
    const toggle = button(at.editing ? "sm" : "wood sm", [at.editing ? "Done" : "Edit party"], () => edit(!at.editing));
    toggle.dataset.keep = "edit-party";
    const hint = walking ? "On a walk" : at.editing ? "Tap to add or remove" : "";
    return [
      el(
        "div",
        "k-row cr-trayhead",
        {},
        el("b", "cr-name k-grow", { text: `Party ${v.party.length}/${NUMBERS.party}` }),
        walking ? null : toggle,
      ),
      ...(hint ? [el("span", "k-read k-dim", { text: hint })] : []),
      tray,
      el("div", "k-row cr-sortbar", {}, search, count, sort.el),
      shelf,
    ];
  }

  // ---------- one critter ----------

  function manage(c: CritterView): HTMLElement {
    const field = el("input", "k-field k-grow", {
      type: "text",
      maxlength: String(NUMBERS.name),
      value: c.name?.text ?? "",
      placeholder: c.form,
      "aria-label": "Private nickname",
      autocomplete: "off",
      spellcheck: "false",
      onkeydown(e) {
        e.stopPropagation();
        if (e instanceof KeyboardEvent && e.key === "Enter") save.click();
      },
    });
    const save = button("sm", ["Save"], (b) => void h.send({ do: "name", n: c.n, name: field.value }, b));
    const freeing = { on: `critters:free:${c.n}`, price: 0 };
    const updateFree = (): void => free.replaceChildren(asksAgain(freeing, ["Release"], "Release forever?"));
    const free = button("coral sm", [], (b) => {
      if (!pressedTwice(life, freeing, updateFree)) return;
      void (async () => {
        if ((await h.send({ do: "free", n: c.n }, b)) && at.card?.prize() === String(c.n)) at.card.close();
      })();
    });
    updateFree();
    const canFree = hollow().length > 1 && !(of.walking() && h.view().party.includes(c.n));
    return el(
      "details",
      "cr-manage",
      {},
      el("summary", "k-dim", { text: canFree ? "Nickname & release" : "Nickname" }),
      el("div", "k-wrap", {}, field, save),
      el("span", "k-read k-dim", { text: "Only you see this nickname." }),
      canFree ? free : null,
    );
  }

  function partyAction(c: CritterView): HTMLElement {
    const v = h.view();
    const inParty = v.party.includes(c.n);
    if (of.walking() || (inParty && v.party.length === 1))
      return el("div", "k-leafy", {
        text: of.walking() ? (inParty ? "On a walk" : "Party out walking") : "In your party",
      });
    if (inParty) return button("wood wide", ["Leave party"], () => setParty(v.party.filter((n) => n !== c.n)));
    if (v.party.length < NUMBERS.party) return button("wide", ["Join party"], () => setParty([...v.party, c.n]));
    return el(
      "details",
      "cr-swap-in",
      {},
      el("summary", "k-btn wide", { text: "Swap into party" }),
      el(
        "div",
        "cr-options",
        {},
        ...v.party.flatMap((n, i) => {
          const was = hollow().find((x) => x.n === n);
          if (!was) return [];
          const pick = button("wood sm", [calledOf(was)], () => setParty(placed(c.n, i)));
          pick.setAttribute("aria-label", `Replace ${calledOf(was)}, level ${was.level}`);
          return [pick];
        }),
      ),
    );
  }

  const profileKey = (c: CritterView): string =>
    JSON.stringify([c, h.view().party, of.walking(), h.view().forms[c.species]]);

  function said(c: CritterView): HTMLElement[] {
    at.profile = profileKey(c);
    const kind = kindOf(c.species);
    const progress = c.toNext === null ? "Max level" : `${whole(c.toNext)} xp to level ${c.level + 1}`;
    return [
      el(
        "div",
        "k-panel cr-profile",
        {},
        el("div", "k-head", {}, el("b", "k-title", { text: c.form }), kind ? rarity(kind) : null),
        el(
          "div",
          "k-body",
          {},
          el(
            "div",
            "k-row cr-stats",
            {},
            el("b", "cr-level", { text: `Lv ${c.level}` }),
            el("span", "k-grow k-read k-dim", { text: progress }),
            c.moonlit ? el("span", "cr-tag moonlit", { text: "Moonlit" }) : null,
          ),
          bar(shareOf(c), "leaf"),
          kind ? forms(h.view(), kind, c) : null,
          kind ? moveLine(kind) : null,
          el("div", "k-read k-dim", { text: metLine(c) }),
          partyAction(c),
          manage(c),
        ),
      ),
    ];
  }

  function open(n: number, fromTray = false): void {
    if (at.card || !hollow().some((c) => c.n === n)) return;
    if (search.value && !sorted().some((c) => c.n === n)) {
      search.value = "";
      find();
    }
    of.show();
    tilt(null, null);
    const own = life.child();
    at.card = openView<CritterView>(
      {
        entries: sorted,
        all: hollow,
        keyOf: (c) => String(c.n),
        slotOf(key) {
          // A party portrait can be many rows away from its card. Leave the shelf where it was.
          if (fromTray && key === String(n)) return null;
          const slot = grid.querySelector<HTMLElement>(`.cs[data-card="${CSS.escape(key)}"]`);
          slot?.scrollIntoView({ block: "nearest" });
          return slot;
        },
        tilt,
        card: (c, geo, stage) => cardFor(c, geo, "div", stage).slot,
        toy: (c) => {
          const form = formNo(c.species, c.level);
          return {
            frames: critterFrames(c.species, form, c.moonlit),
            owned: true,
            draw: (g, x, y, o) =>
              drawCritter(g, c.species, form, x, y, {
                moonlit: c.moonlit,
                ...(o.pose ? { pose: o.pose } : {}),
                ...(o.beat === undefined ? {} : { beat: o.beat }),
                ...(o.left === undefined ? {} : { left: o.left }),
                ...(o.bend ? { bend: o.bend } : {}),
              }),
          };
        },
        said,
        hint: () => "Tap to play · Drag to turn",
        label: (c) => `${calledOf(c)}. Tap to play. Drag to turn.`,
      },
      root,
      String(n),
      own,
      () => {
        at.card = null;
        own.close();
        if (life.closed) return;
        renderGrid();
        const origin = fromTray ? tray : grid;
        const back = origin.querySelector<HTMLElement>(`[data-card="${n}"]`);
        giveBack(back?.querySelector("button") ?? back ?? root);
      },
    );
    const viewer = root.querySelector<HTMLElement>(".co");
    if (!at.card || !viewer) own.close();
    else {
      const card = at.card;
      own.hold(
        dialog(
          viewer,
          "Critter card",
          () => card.close(),
          (e) => {
            const step = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0;
            if (!step || e.shiftKey || e.target instanceof HTMLInputElement) return false;
            e.preventDefault();
            card.step(step);
            return true;
          },
        ),
      );
      const under = [...root.children].filter((e): e is HTMLElement => e instanceof HTMLElement && e !== viewer);
      for (const node of under) node.inert = true;
      own.hold(() => {
        for (const node of under) node.inert = false;
      });
    }
  }

  // The shelf and the open card share an idle animation.
  life.every(450, () => {
    if (document.hidden || !grid.isConnected) return;
    at.k = (at.k + 1) % 4;
    grid.className = `cr-grid k${at.k}`;
    at.card?.beat(at.k === 1 || at.k === 2 ? 1 : 0);
  });
  life.hold(() => at.card?.close());

  return {
    panel() {
      const typing = document.activeElement instanceof HTMLInputElement && root.contains(document.activeElement);
      const current = hollow().find((c) => String(c.n) === at.card?.prize());
      if (at.card && current) {
        if (!typing && profileKey(current) !== at.profile) at.card.redraw();
        const plate = root.querySelector(".co-card .cc-name");
        if (plate) {
          plate.textContent = calledOf(current);
          plate.classList.toggle("long", calledOf(current).length > 9);
        }
      }
      return panel();
    },
    open,
  };
}
