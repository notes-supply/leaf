/**
 * The hollow: every critter a card, as the collection's figures are and made of the same parts (`collectart.ts`,
 * `collectcard.ts`, `cardfeel.ts`). The party is six places along the top, set by hand: a card is carried to a
 * place and let go. A card pressed opens the critter's own view.
 */
import type { CritterView } from "@sequoia-leaf/critters";
import { NUMBERS } from "@sequoia-leaf/critters/numbers.ts";
import { SPECIES } from "@sequoia-leaf/critters/species.ts";
import { critterFrames, drawCritter } from "@sequoia-leaf/figures/critterpics.ts";
import { choices } from "@sequoia-leaf/kit/choices.ts";
import { asksAgain, el, pressedTwice } from "@sequoia-leaf/kit/dom.ts";
import { member } from "@sequoia-leaf/kit/live.ts";
import type { Scope } from "@sequoia-leaf/kit/scope.ts";
import { sfx } from "@sequoia-leaf/kit/sound.ts";
import { RARITIES } from "@sequoia-leaf/pulls";

import { makeTilt } from "../cardfeel.ts";
import { geoOf, geoVars, held } from "../collectart.ts";
import { type Opened, openView } from "../collectcard.ts";
import { button } from "../hud.ts";
import { dayAndTime } from "../pulls.ts";
import { cardFor } from "./card.ts";
import type { Host } from "./panels.ts";
import { calledOf, formNo, kindOf, levelLine, nextForm, placeName } from "./told.ts";

export interface HollowUi {
  panel(): HTMLElement[];
  open(n: number): void;
  /** Steps back out of whatever of the hollow is open; false if nothing was. */
  back(): boolean;
  /** Goes to the critter before or after the one whose view is open; false if none is. */
  step(by: number): boolean;
}

type Sort = "level" | "newest" | "kind";
const SORTS: readonly { id: Sort; name: string }[] = [
  { id: "level", name: "Level" },
  { id: "newest", name: "Newest" },
  { id: "kind", name: "Kind" },
];
const narrow = (): boolean => window.innerWidth < 900;
const slotAt = (e: Event): HTMLElement | null =>
  e.target instanceof Element ? e.target.closest<HTMLElement>(".cs") : null;

export function makeHollow(h: Host, root: HTMLElement, of: { show(): void; walking(): boolean }): HollowUi {
  const life: Scope = h.life;
  const at = {
    sort: "level" as Sort,
    card: null as Opened | null,
    k: 0,
    dropped: 0,
    shown: "",
    names: new Map<string, string>(),
  };
  const tray = el("div", "cr-tray");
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
    return hollow().toSorted(by[at.sort]);
  };

  // ---------- the party, set by hand ----------

  function setParty(ns: readonly number[]): void {
    if (ns.length === 0 || ns.join() === h.view().party.join()) return;
    sfx.pop();
    void h.send({ do: "party", ns }, null, 0, (v) => ({ ...v, party: ns }));
  }
  /** The party with a critter put at a place: moved there if it walks already, in the place of whoever has it otherwise. */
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
      held: 0,
    };
    const seats = (): HTMLElement[] => [...tray.querySelectorAll<HTMLElement>(".cr-seat")];
    const begin = (e: PointerEvent): void => {
      const slot = drag.slot;
      if (!slot || drag.ghost) return;
      if (of.walking()) {
        drag.id = -1;
        sfx.no();
        void h.send({ do: "party", ns: h.view().party });
        return;
      }
      const box = slot.getBoundingClientRect();
      const ghost = slot.cloneNode(true);
      if (!(ghost instanceof HTMLElement)) return;
      ghost.classList.add("cr-ghost", "on");
      ghost.style.cssText = `${slot.style.cssText};left:${box.left}px;top:${box.top}px;${geoVars(geoOf(slot.closest(".cr-tray") && (narrow() || window.innerHeight < 900) ? 1 : 2))}`;
      root.append(ghost);
      held(slot, e.pointerId);
      slot.classList.add("out");
      drag.ghost = ghost;
      navigator.vibrate?.(8);
    };
    const down = (e: PointerEvent): void => {
      const slot = slotAt(e);
      if (!slot?.dataset.card) return;
      Object.assign(drag, { id: e.pointerId, slot, ghost: null, x: e.clientX, y: e.clientY, seat: -1 });
      // A finger carries a card only once it has rested on it: before that it is scrolling the shelf.
      if (e.pointerType === "touch") {
        const id = e.pointerId;
        drag.held = performance.now();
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
      drag.ghost.style.transform = `translate(${dx}px, ${dy}px)`;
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
      const fromTray = slot.closest(".cr-tray") !== null;
      if (e.type === "pointercancel") return;
      if (drag.seat >= 0) setParty(placed(n, drag.seat));
      else if (fromTray) {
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
      // A card being carried by a finger is not a scroll.
      life.on(area, "touchmove", (e) => (drag.ghost ? e.preventDefault() : undefined), { passive: false });
      life.on(area, "click", (e) => {
        const key = slotAt(e)?.dataset.card;
        if (key && performance.now() - at.dropped > 300) open(Number(key));
      });
      life.on(area, "pointermove", (e) => tilt(slotAt(e), e));
      life.on(area, "pointerleave", () => tilt(null, null));
    }
    life.on(shelf, "scroll", () => tilt(null, null), { passive: true });
  }
  carrying();

  function renderTray(): void {
    const v = h.view();
    const geo = geoOf(narrow() || window.innerHeight < 900 ? 1 : 2);
    tray.style.cssText = geoVars(geo);
    tray.classList.toggle("locked", of.walking());
    const seats = Array.from({ length: NUMBERS.party }, (_, i) => {
      const c = hollow().find((x) => x.n === v.party[i]);
      const seat = el("div", "cr-seat", {
        "aria-label": c ? `Place ${i + 1}: ${calledOf(c)}` : `Place ${i + 1}, empty`,
      });
      if (c) seat.append(cardFor(c, geo, "button").slot);
      return seat;
    });
    tray.replaceChildren(...seats);
  }

  function renderGrid(): void {
    const v = h.view();
    const geo = geoOf(2);
    grid.style.cssText = geoVars(geo);
    grid.replaceChildren(
      ...sorted().map((c, i) => {
        const { slot, card } = cardFor(c, geo, "button");
        slot.classList.add(`p${i % 2}`);
        card.setAttribute(
          "aria-label",
          `${calledOf(c)}, level ${c.level}${v.party.includes(c.n) ? ", in the party" : ""}`,
        );
        if (v.party.includes(c.n)) card.append(el("i", "k-i k-i-paw cc-pin"));
        if (at.card?.prize() === String(c.n)) slot.classList.add("out");
        return slot;
      }),
    );
  }

  function panel(): HTMLElement[] {
    const v = h.view();
    // The shelf is laid out again only when what it shows has changed: a card under a hand stays that card.
    const key = JSON.stringify([
      v.hollow.map((c) => [c.n, c.xp, c.name?.text]),
      v.party,
      at.sort,
      of.walking(),
      at.card?.prize(),
      narrow(),
      window.innerHeight < 900,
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
        renderGrid();
      },
    });
    const walking = of.walking();
    return [
      el(
        "div",
        "cr-trayhead",
        {},
        el("span", "k-label k-grow", { text: `Party, ${v.party.length} of ${NUMBERS.party}` }),
        el("span", "k-read k-dim", {
          text: walking ? "Out on a walk." : "Carry a card to a place to set the party.",
        }),
      ),
      tray,
      el(
        "div",
        "cr-sortbar",
        {},
        el("span", "k-label k-grow", { text: `${v.hollow.length} of ${NUMBERS.hollow} critters` }),
        el("div", "k-tabs", {}, sort.el),
      ),
      shelf,
    ];
  }

  // ---------- one critter ----------

  function metLine(c: CritterView): string {
    const when = dayAndTime(c.met.at);
    if (c.met.place === "start") return `Yours from the start: ${when}.`;
    const mine = c.met.by === member()?.id;
    const who = mine ? "you" : (at.names.get(c.met.by) ?? "another player");
    return `Met ${when} at ${placeName(c.met.place)}, by ${who}.`;
  }

  function naming(c: CritterView): HTMLElement {
    const field = el("input", "k-field k-grow", {
      type: "text",
      maxlength: String(NUMBERS.name),
      value: c.name?.text ?? "",
      placeholder: c.form,
      "aria-label": "Name",
      autocomplete: "off",
      spellcheck: "false",
    });
    field.dataset.keep = "name";
    const save = button("sm", ["Name it"], (b) => void h.send({ do: "name", n: c.n, name: field.value }, b));
    life.on(field, "keydown", (e) => {
      e.stopPropagation();
      if (e.key === "Enter") save.click();
    });
    return el("div", "k-row", {}, field, save);
  }

  function said(c: CritterView): (HTMLElement | null)[] {
    const v = h.view();
    const kind = kindOf(c.species);
    const plate = el("b", "cl-rarity", { text: kind?.rarity ?? "" });
    if (kind) plate.style.setProperty("--c", RARITIES[kind.rarity].colour);
    const next = nextForm(c.species, c.level);
    const inParty = v.party.includes(c.n);
    const walking = of.walking();
    const freeing = { on: `critters:free:${c.n}`, price: 0 };
    const free = button("coral sm", [], (b) => {
      if (!pressedTwice(life, freeing, () => at.card?.redraw())) return;
      void (async () => {
        if (await h.send({ do: "free", n: c.n }, b)) at.card?.close();
      })();
    });
    free.append(asksAgain(freeing, ["Free it"], "Free for good?"));
    const join = inParty
      ? button("wood sm", ["Leave the party"], () => setParty(v.party.filter((p) => p !== c.n)))
      : button("sm", ["Join the party"], () => setParty([...v.party, c.n].slice(-NUMBERS.party)));
    if (walking || (inParty && v.party.length === 1)) join.classList.add("off");
    return [
      el(
        "div",
        "k-row",
        {},
        kind ? plate : null,
        el("b", "co-level", { text: `Level ${c.level} of ${NUMBERS.levels.most}` }),
        c.moonlit ? el("span", "k-chip lit", { text: "Moonlit" }) : null,
      ),
      kind ? el("div", "k-read", { text: kind.is }) : null,
      kind ? el("div", "k-d", { text: kind.quip }) : null,
      el("div", "k-label", { text: "Growing" }),
      el("div", "k-read", { text: levelLine(c) }),
      next ? el("div", "k-read", { text: `Becomes ${next.name} at level ${next.from}.` }) : null,
      el("div", "k-label", { text: "Met" }),
      el("div", "k-read", { text: metLine(c) }),
      el("div", "k-label", { text: "Name" }),
      naming(c),
      el("div", "k-d", { text: "Only you see this name." }),
      el(
        "div",
        "k-row co-acts",
        {},
        join,
        walking ? el("span", "k-dim", { text: "Out on a walk." }) : null,
        el("span", "k-grow"),
        free,
      ),
    ];
  }

  function open(n: number): void {
    if (at.card || !hollow().some((c) => c.n === n)) return;
    of.show();
    tilt(null, null);
    const own = life.child();
    at.card = openView<CritterView>(
      {
        entries: sorted,
        all: hollow,
        keyOf: (c) => String(c.n),
        slotOf(key) {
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
        hint: () => "Drag to turn it. Tap it.",
        label: (c) => `${calledOf(c)}. Drag to turn it, tap it.`,
      },
      root,
      String(n),
      own,
      () => {
        at.card = null;
        own.close();
        renderGrid();
      },
    );
    if (!at.card) own.close();
  }

  // One slow count for everything that breathes on the shelf, as the collection has.
  life.every(450, () => {
    if (document.hidden || !grid.isConnected) return;
    at.k = (at.k + 1) % 4;
    grid.className = `cr-grid k${at.k}`;
    tray.classList.remove("k0", "k1", "k2", "k3");
    tray.classList.add(`k${at.k}`);
    at.card?.beat(at.k === 1 || at.k === 2 ? 1 : 0);
  });
  life.hold(() => at.card?.close());

  return {
    panel() {
      const typing = document.activeElement instanceof HTMLInputElement && root.contains(document.activeElement);
      if (at.card && !typing) at.card.redraw();
      // A name given shows on the card that is open, too.
      const open1 = hollow().find((c) => String(c.n) === at.card?.prize());
      const plate = root.querySelector(".co-card .cc-name");
      if (open1 && plate) plate.textContent = calledOf(open1);
      return panel();
    },
    open,
    back() {
      if (!at.card) return false;
      at.card.close();
      return true;
    },
    step(by) {
      at.card?.step(by);
      return at.card !== null;
    },
  };
}
