import { visitPath } from "@sequoia-leaf/core";
import { PEOPLE } from "@sequoia-leaf/figures/people.ts";
import { shownAs } from "@sequoia-leaf/figures/sprites.ts";
import { type Block, refresh } from "@sequoia-leaf/kit/card.ts";
import { choices } from "@sequoia-leaf/kit/choices.ts";
import { dialog } from "@sequoia-leaf/kit/dialog.ts";
import { el, icon as glyph, lessMotion } from "@sequoia-leaf/kit/dom.ts";
import { keepText, keptText } from "@sequoia-leaf/kit/keep.ts";
import { member } from "@sequoia-leaf/kit/live.ts";
import { ask, isRecord, outside } from "@sequoia-leaf/kit/net.ts";
import { whole } from "@sequoia-leaf/kit/say.ts";
import { type Scope, scope } from "@sequoia-leaf/kit/scope.ts";
import { heard, penta, sfx, tone } from "@sequoia-leaf/kit/sound.ts";
import { type PullsView, RARITIES, type Rarity, SHOWCASE_MOST } from "@sequoia-leaf/pulls";
import { readView } from "@sequoia-leaf/pulls/wire.ts";
import { catalogOf } from "@sequoia-leaf/raid/content/catalog.ts";
import { MEMBER_IDS } from "@sequoia-leaf/raid/content/members.ts";
import { isTraitId } from "@sequoia-leaf/raid/content/traits.ts";

import { TOWN_SOUND } from "./campsfx.ts";
import {
  arranged,
  ASKED,
  type Asked,
  type Entry,
  type Group,
  moved,
  shelfOf,
  type Show,
  type Sort,
  tallyOf,
  toggled,
  traitsOn,
} from "./collect.ts";
import { cardNode, type Geo, geoOf, geoVars, held, lightArt, worn } from "./collectart.ts";
import { type CardHost, openCard, type Opened } from "./collectcard.ts";
import { cardPicture, sharePanel, showcasePicture } from "./collectshare.ts";
import { hooks } from "./game.ts";
import { button } from "./hud.ts";
import { atPulls, type PullsPlay, pullsPlay } from "./pullsplay.ts";

const on: { view: { render(): void } | null; shut: (() => void)[] } = { view: null, shut: [] };
export const collectionOpen = (): boolean => on.view !== null;
// The town rests under the collection, which covers it whole: whoever draws it hears when it may go on.
export const onCollectionShut = (fn: () => void): void => void on.shut.push(fn);
atPulls(collectionOpen);
PEOPLE.onChange(() => on.view?.render());

const SORTS: readonly { id: Sort; name: string }[] = [
  { id: "rarity", name: "Rarity" },
  { id: "newest", name: "Newest" },
  { id: "name", name: "Name" },
];
const SHOWS: readonly { id: Show; name: string }[] = [
  { id: "all", name: "All" },
  { id: "owned", name: "Yours" },
  { id: "missing", name: "Missing" },
];
const KEPT = "collection.asked";
function keptAsked(): Asked {
  try {
    const v: unknown = JSON.parse(keptText(KEPT) ?? "null");
    if (!isRecord(v)) return ASKED;
    return {
      sort: SORTS.find((s) => s.id === v.sort)?.id ?? ASKED.sort,
      show: SHOWS.find((s) => s.id === v.show)?.id ?? ASKED.show,
      trait: isTraitId(v.trait) ? v.trait : null,
    };
  } catch {
    return ASKED;
  }
}

const plate = (rarity: Rarity): HTMLElement => {
  const b = el("b", "cl-rarity", { text: rarity });
  b.style.setProperty("--c", RARITIES[rarity].colour);
  return b;
};
const labelOf = (e: Entry): string =>
  e.owned ? `${e.name}, ${e.rarity}, level ${e.level}${e.fresh ? ", new" : ""}` : `Not yours yet, ${e.rarity}`;

const who = (): string => member()?.name ?? "A guild member";
const wide = (): boolean => window.innerWidth >= 900;
const wornNow = (): string => MEMBER_IDS.map(shownAs).join();
const people = (): ReturnType<typeof PEOPLE.people> => PEOPLE.people();
const keyOf = (v: PullsView): string => JSON.stringify([v.have, v.showcase, v.era, v.first]);
const slotAt = (e: Event): HTMLElement | null =>
  e.target instanceof Element ? e.target.closest<HTMLElement>(".cs") : null;
const pick = <Id extends string>(
  name: string,
  items: readonly { id: Id; name: string }[],
  chosen: Id,
  to: (id: Id) => void,
): HTMLElement => choices(items, { kind: "radio", name, chosen, look: "sm", choose: to }).el;

export function openCollection(): void {
  if (on.view) return;
  void (async () => {
    const play = await pullsPlay();
    if ("trouble" in play) hooks.feed("The collection could not be opened. Try again in a moment.", "coral");
    else on.view ??= makeView(play);
  })();
}

function makeView(play: PullsPlay): { render(): void } {
  const life = scope();
  const looked = play.state.looked;
  const seen = new Set<string>();
  const at = {
    asked: keptAsked(),
    picking: false,
    geo: geoOf(wide() ? 3 : 2),
    k: 0,
    card: null as Opened | null,
    share: null as (() => void) | null,
    shown: "",
    dropped: 0,
    worn: "",
  };
  const mini = geoOf(1);
  const shelf = (): Entry[] => shelfOf(play.state, people(), looked);
  const flat = (): Entry[] => arranged(shelf(), at.asked).flatMap((g) => g.entries);

  const back = button("wood sm", [glyph("back"), "Back"], () => close());
  const counts = el("div", "k-col");
  const cased = el("div", "k-col");
  const asks = el("div", "cl-asks");
  const rail = el(
    "aside",
    "k-panel cl-rail",
    {},
    el("header", "k-head", {}, back, el("h2", "k-title", { id: "collection-title", text: "Collection" })),
    el("div", "k-body k-scroll", {}, counts, cased),
  );
  const light = el("div", "cl-light");
  const rows = el("div");
  const pickBar = el(
    "div",
    "cl-picking",
    { hidden: true },
    el("span", "k-grow", { text: "Pick figures for your showcase." }),
    button("sm", ["Done"], () => picking(false)),
  );
  const shelfEl = el("main", "cl-shelf", { tabindex: "-1" }, light, el("div", "cl-bar", {}, asks, pickBar), rows);
  const root = el("div", "", { id: "collection" }, rail, shelfEl);
  const dress = (): void => void (root.className = `k${at.k}${at.picking ? " picking" : ""}`);

  // ---------- the rail ----------

  function setAsked(change: Partial<Asked>): void {
    at.asked = { ...at.asked, ...change };
    keepText(KEPT, JSON.stringify(at.asked));
    sfx.tap();
    renderShelf();
    shelfEl.scrollTop = 0;
  }
  function renderAsks(): void {
    const trait = el(
      "select",
      "k-select",
      {},
      el("option", "", { value: "", text: "Any trait" }),
      ...traitsOn(play.state, shelf()).map((t) => el("option", "", { value: t.id, text: t.name })),
    );
    trait.value = at.asked.trait ?? "";
    life.on(trait, "change", () => setAsked({ trait: isTraitId(trait.value) ? trait.value : null }));
    const asked = (name: string, control: HTMLElement): HTMLElement =>
      el("div", "", {}, el("span", "k-dim", { text: name }), control);
    asks.replaceChildren(
      asked(
        "Sort",
        pick("Sort", SORTS, at.asked.sort, (sort) => setAsked({ sort })),
      ),
      asked(
        "Show",
        pick("Show", SHOWS, at.asked.show, (show) => setAsked({ show })),
      ),
      el("label", "", {}, el("span", "k-dim", { text: "Trait" }), el("span", "k-select-box", {}, trait, glyph("down"))),
    );
  }
  function renderCounts(): void {
    const tally = tallyOf(shelf());
    const bar = el("i");
    bar.style.setProperty("--v", `${(tally.owned / Math.max(1, tally.of)) * 100}%`);
    counts.replaceChildren(
      el(
        "div",
        "cl-count",
        {},
        el("b", "k-title big k-gold", { text: whole(tally.owned) }),
        el("span", "", { text: `of ${whole(tally.of)} figures` }),
      ),
      el("div", "k-bar", {}, bar),
      el(
        "div",
        "cl-tally",
        {},
        ...tally.by.map((r) => {
          const mark = el("i");
          mark.style.setProperty("--c", RARITIES[r.rarity].colour);
          const count = el("b", r.owned === r.of ? "done" : "", { text: `${whole(r.owned)} of ${whole(r.of)}` });
          return el(
            "button",
            "",
            { type: "button", onclick: () => toGroup(r.rarity) },
            mark,
            el("span", "", { text: r.rarity }),
            count,
          );
        }),
      ),
    );
  }
  function toGroup(rarity: Rarity): void {
    if (at.asked.sort !== "rarity") setAsked({ sort: "rarity" });
    shelfEl.querySelector(`[data-rarity="${rarity}"]`)?.scrollIntoView({ block: "start", behavior: "smooth" });
  }

  // ---------- the showcase ----------

  const showcased = (): Entry[] => {
    const all = shelf();
    return play.state.showcase.flatMap((prize) => all.filter((e) => e.prize === prize));
  };
  function setShowcase(prizes: string[]): void {
    sfx.pop();
    void play.send({ do: "showcase", prizes }, (v) => ({ ...v, showcase: prizes }));
  }
  function renderCase(): void {
    const list = showcased();
    const slots = el("div", "cl-slots");
    slots.style.cssText = geoVars(mini);
    list.forEach((e, n) => {
      const { slot, card } = cardNode(e, mini);
      card.setAttribute("aria-label", `${e.name}, place ${n + 1} of your showcase`);
      slot.dataset.place = String(n);
      slots.append(slot);
    });
    if (list.length < SHOWCASE_MOST) {
      const add = el("button", "cl-slot-empty", { type: "button", "aria-label": "Pick a figure to show", text: "+" });
      life.on(add, "click", () => picking(true));
      slots.append(add);
    }
    const share = button("blue sm", ["Share"], () => shareShowcase());
    if (list.length === 0) share.classList.add("off");
    cased.replaceChildren(
      el(
        "div",
        "cl-case-head",
        {},
        el("span", "k-label k-grow", { text: "Showcase" }),
        el("b", "", { text: `${list.length} of ${SHOWCASE_MOST}` }),
        share,
      ),
      slots,
      el("div", "k-d", {
        text:
          list.length > 1
            ? "Drag one to arrange them. Others see them on your card."
            : "Pick up to 6 figures to show off.",
      }),
    );
    arranging(slots);
  }
  // A slot dragged over another takes its place when it is let go; nothing moves until then but the one in hand.
  function arranging(slots: HTMLElement): void {
    const drag = { id: -1, slot: null as HTMLElement | null, x: 0, y: 0, to: -1, boxes: [] as DOMRect[] };
    const places = (): HTMLElement[] => [...slots.querySelectorAll<HTMLElement>(".cs")];
    life.on(slots, "pointerdown", (e) => {
      const slot = slotAt(e);
      if (!slot) return;
      Object.assign(drag, { id: e.pointerId, slot, x: e.clientX, y: e.clientY, to: -1, boxes: [] });
    });
    life.on(slots, "pointermove", (e) => {
      const { slot } = drag;
      if (e.pointerId !== drag.id || !slot) return;
      const [dx, dy] = [e.clientX - drag.x, e.clientY - drag.y];
      if (drag.boxes.length === 0) {
        if (Math.hypot(dx, dy) < 8) return;
        drag.boxes = places().map((p) => p.getBoundingClientRect());
        held(slot, e.pointerId);
        slot.classList.add("drag", "on");
      }
      slot.style.transform = `translate(${dx}px, ${dy}px)`;
      const near = drag.boxes
        .map((b, n) => [Math.hypot(b.left + b.width / 2 - e.clientX, b.top + b.height / 2 - e.clientY), n] as const)
        .toSorted((a, b) => a[0] - b[0])[0];
      drag.to = near ? near[1] : -1;
      places().forEach((p, n) => p.classList.toggle("drop", n === drag.to && p !== slot));
    });
    const up = (e: PointerEvent): void => {
      const { slot } = drag;
      if (e.pointerId !== drag.id || !slot) return;
      drag.id = -1;
      const from = Number(slot.dataset.place);
      if (drag.boxes.length === 0) return;
      at.dropped = performance.now();
      if (drag.to >= 0 && drag.to !== from) setShowcase(moved(play.state.showcase, from, drag.to));
      renderCase();
    };
    life.on(slots, "pointerup", up);
    life.on(slots, "pointercancel", up);
    life.on(slots, "click", (e) => {
      const slot = slotAt(e);
      // The press that ends a drag is no press on the card.
      if (slot?.dataset.prize && performance.now() - at.dropped > 300) open(slot.dataset.prize);
    });
    life.on(slots, "keydown", (e) => {
      const slot = slotAt(e);
      const step = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0;
      if (!slot || step === 0 || !e.shiftKey) return;
      const from = Number(slot.dataset.place);
      const to = from + step;
      if (to < 0 || to >= play.state.showcase.length) return;
      setShowcase(moved(play.state.showcase, from, to));
      cased.querySelector<HTMLElement>(`[data-place="${to}"] > .cc`)?.focus();
    });
  }
  function picking(now: boolean): void {
    at.picking = now;
    pickBar.hidden = !now;
    dress();
    renderShelf();
    if (!now) return;
    shelfEl.scrollIntoView({ block: "start" });
    shelfEl.focus({ preventScroll: true });
  }

  // ---------- the shelf ----------

  const fresh = new IntersectionObserver(
    (list) => {
      for (const e of list) {
        const slot = e.target;
        if (!e.isIntersecting || !(slot instanceof HTMLElement)) continue;
        fresh.unobserve(slot);
        life.after(1100, () => {
          slot.classList.add("seen");
          seen.add(slot.dataset.prize ?? "");
        });
      }
    },
    { threshold: 0.7 },
  );
  life.hold(() => fresh.disconnect());

  function cardOf(e: Entry, n: number): HTMLElement {
    const { slot, card } = cardNode(e, at.geo);
    slot.classList.add(`p${n % 2}`);
    card.setAttribute("aria-label", labelOf(e));
    if (e.fresh && !seen.has(e.prize)) {
      card.append(el("span", "cc-new", { text: "New" }));
      fresh.observe(slot);
    }
    if (e.shown >= 0) card.append(el("i", "k-i k-i-heart cc-pin"));
    if (at.card?.prize() === e.prize) slot.classList.add("out");
    return slot;
  }
  function groupOf(g: Group): HTMLElement {
    const head =
      g.rarity === null
        ? el("div", "k-label", { text: at.asked.sort === "newest" ? "Newest first" : "By name" })
        : el("div", "k-label", {}, plate(g.rarity), el("span", "", { text: `${whole(g.owned)} of ${whole(g.of)}` }));
    const section = el("section", "cl-group", {}, head, el("div", "cl-grid", {}, ...g.entries.map(cardOf)));
    if (g.rarity) section.dataset.rarity = g.rarity;
    return section;
  }
  function renderShelf(): void {
    fresh.disconnect();
    const groups = arranged(shelf(), at.asked);
    shelfEl.style.cssText = geoVars(at.geo);
    light.className = `cl-light ${worn(`light/${at.geo.s}`, () => lightArt(at.geo))}`;
    rows.replaceChildren(
      ...groups.map(groupOf),
      ...(groups.length === 0 ? [el("div", "cl-none k-dim", { text: "No figure here fits that." })] : []),
    );
  }

  // A card under the pointer leans toward it and its foil slides: written once a frame while the pointer moves, never while it rests.
  const hover = { slot: null as HTMLElement | null, box: null as DOMRect | null, x: 0, y: 0, waits: false, sang: 0 };
  function lean(): void {
    hover.waits = false;
    const { slot, box } = hover;
    const card = slot?.firstElementChild;
    if (!slot || !box || !(card instanceof HTMLElement)) return;
    const px = (hover.x - box.left) / box.width - 0.5;
    const py = (hover.y - box.top) / box.height - 0.5;
    const most = slot.classList.contains("co-card") ? 7 : 13;
    card.style.setProperty("--ry", (px * most * 2).toFixed(2));
    card.style.setProperty("--rx", (-py * most * 1.6).toFixed(2));
    card.style.setProperty("--fo", (0.35 + px * 0.55).toFixed(3));
    if (light.classList.contains("on")) {
      light.style.setProperty("--lx", `${slot.offsetLeft + box.width * (px * 0.5 - 1)}px`);
      light.style.setProperty("--ly", `${slot.offsetTop + box.height / 2 - box.width * 1.5 + box.height * py * 0.4}px`);
    }
  }
  function tilt(slot: HTMLElement | null, e: PointerEvent | null): void {
    if (lessMotion() || (e && e.pointerType !== "mouse")) return;
    if (slot !== hover.slot) {
      const was = hover.slot?.firstElementChild;
      hover.slot?.classList.remove("on");
      if (was instanceof HTMLElement) for (const v of ["--rx", "--ry", "--fo"]) was.style.removeProperty(v);
      hover.slot = slot;
      hover.box = slot?.getBoundingClientRect() ?? null;
      slot?.classList.add("on");
      const foil = slot !== null && slot.querySelector(".cc-foil") !== null && shelfEl.contains(slot);
      light.classList.toggle("on", foil);
      if (slot && shelfEl.contains(slot)) sing(slot);
    }
    if (!slot || !e) return;
    hover.x = e.clientX;
    hover.y = e.clientY;
    if (!hover.waits) {
      hover.waits = true;
      life.frame(lean);
    }
  }
  // Each card along a row is a note up the scale, softly: a sweep across the shelf is a run.
  function sing(slot: HTMLElement): void {
    const now = performance.now();
    if (now - hover.sang < 70 || !heard(TOWN_SOUND.touch)) return;
    hover.sang = now;
    const along = slot.parentElement ? [...slot.parentElement.children].indexOf(slot) : 0;
    tone(penta(along % 10), 0.09, { vol: 0.028, type: "triangle" });
  }
  life.on(shelfEl, "pointermove", (e) => tilt(slotAt(e), e));
  life.on(shelfEl, "pointerleave", () => tilt(null, null));
  life.on(shelfEl, "scroll", () => tilt(null, null), { passive: true });
  life.on(shelfEl, "pointerdown", (e) => {
    if (!slotAt(e)) return;
    sfx.tap();
    navigator.vibrate?.(6);
  });
  life.on(shelfEl, "click", (e) => {
    const prize = slotAt(e)?.dataset.prize;
    const entry = prize === undefined ? undefined : shelf().find((x) => x.prize === prize);
    if (!entry) return;
    if (!at.picking) open(entry.prize);
    else if (entry.owned) setShowcase(toggled(play.state.showcase, entry.prize));
    else sfx.no();
  });

  // ---------- a card opened, and what is shared ----------

  const host: CardHost = {
    view: () => play.state,
    people,
    entries: flat,
    all: shelf,
    slotOf(prize) {
      const slot = shelfEl.querySelector<HTMLElement>(`.cs[data-prize="${CSS.escape(prize)}"]`);
      slot?.scrollIntoView({ block: "nearest" });
      return slot;
    },
    setShowcase,
    share: (entry) => shared(cardPicture(catalogOf(play.state), entry, who()), `${entry.name}.png`),
    tilt,
  };
  function open(prize: string): void {
    if (at.card) return;
    tilt(null, null);
    const under = (inert: boolean): void => void (rail.inert = shelfEl.inert = inert);
    under(true);
    at.card = openCard(host, root, prize, life.child(), () => {
      at.card = null;
      under(false);
    });
    if (!at.card) under(false);
  }
  function shared(picture: HTMLCanvasElement, file: string): void {
    const own: Scope = life.child();
    const shut = (): void => {
      own.close();
      panel.remove();
      at.share = null;
      sfx.close();
    };
    const panel = sharePanel(picture, file.replaceAll(/[^\w.-]+/g, "-"), own, shut);
    at.share = shut;
    root.append(panel);
  }
  function shareShowcase(): void {
    const list = showcased();
    if (list.length > 0) shared(showcasePicture(list, tallyOf(shelf()), who()), "showcase.png");
  }

  // ---------- the view ----------

  function render(): void {
    at.shown = keyOf(play.state);
    at.worn = wornNow();
    renderCounts();
    renderCase();
    renderShelf();
    at.card?.redraw();
  }
  life.hold(
    play.onState((v) => {
      if (keyOf(v) !== at.shown) render();
    }),
  );
  life.on(window, "resize", () => {
    const s = wide() ? 3 : 2;
    if (s === at.geo.s) return;
    at.geo = geoOf(s);
    dress();
    renderShelf();
  });
  // One slow count for everything that breathes: a step every 450 ms, and nothing between.
  life.every(450, () => {
    if (document.hidden || lessMotion()) return;
    at.k = (at.k + 1) % 4;
    // A banner's member is drawn from their own skin once it has come: their cards are drawn again then.
    if (wornNow() !== at.worn) render();
    if (at.card) at.card.beat(at.k === 1 || at.k === 2 ? 1 : 0);
    else dress();
  });

  function back1(): void {
    if (at.share) at.share();
    else if (at.card) at.card.close();
    else if (at.picking) picking(false);
    else close();
  }
  function close(): void {
    done();
    life.close();
    root.remove();
    on.view = null;
    sfx.close();
    for (const fn of on.shut) fn();
  }
  document.body.append(root);
  const done = dialog(root, "Collection", back1, (e) => {
    const step = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0;
    if (!at.card || at.share || step === 0 || e.shiftKey) return false;
    at.card.step(step);
    return true;
  });
  dress();
  renderAsks();
  render();
  sfx.open();
  // What is new is new until this look: Leaf is told of the look once it has begun.
  if (shelf().some((e) => e.owned)) void play.send({ do: "look" });
  return { render };
}

// ---------- somebody's showcase, on their card ----------

const KEPT_MS = 60_000;
const theirs = new Map<string, { at: number; view: PullsView | null }>();
async function askFor(id: string): Promise<void> {
  theirs.set(id, { at: outside.now(), view: theirs.get(id)?.view ?? null });
  const a = await ask(visitPath("pulls", id));
  theirs.set(id, { at: outside.now(), view: a.status === 200 && isRecord(a.body) ? readView(a.body.state) : null });
  refresh();
}
export function showcaseBlocks(id: string): Block[] {
  const had = theirs.get(id);
  if (!had || outside.now() - had.at >= KEPT_MS) void askFor(id);
  const view = had?.view;
  if (!view || view.showcase.length === 0) return [];
  const all = shelfOf(view, PEOPLE.people(), 0);
  const geo: Geo = geoOf(1);
  const strip = el("div", "cl-shown");
  strip.style.cssText = geoVars(geo);
  for (const prize of view.showcase) {
    const e = all.find((x) => x.prize === prize);
    if (!e) continue;
    const { slot } = cardNode(e, geo, "div");
    slot.setAttribute("aria-label", `${e.name}, ${e.rarity}`);
    strip.append(slot);
  }
  return [{ title: "Showcase", body: strip }];
}
