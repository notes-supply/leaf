/** What stands round the stage of Critters: the party, the sightings, the walk, the bag and the dex. */
import type { Command, CritterView, SightingView } from "@sequoia-leaf/critters";
import { NUMBERS } from "@sequoia-leaf/critters/numbers.ts";
import { type Place, PLACES } from "@sequoia-leaf/critters/places.ts";
import { FOR_SALE, type ForSale, ITEMS } from "@sequoia-leaf/critters/shapes.ts";
import { SPECIES, type Told } from "@sequoia-leaf/critters/species.ts";
import { critterPortrait } from "@sequoia-leaf/figures/critterpics.ts";
import { choices } from "@sequoia-leaf/kit/choices.ts";
import { amount, asksAgain, el, icon as glyph, pic, pressedTwice, shown } from "@sequoia-leaf/kit/dom.ts";
import { keepText, keptText } from "@sequoia-leaf/kit/keep.ts";
import { balance } from "@sequoia-leaf/kit/purse.ts";
import { whole } from "@sequoia-leaf/kit/say.ts";
import type { Scope } from "@sequoia-leaf/kit/scope.ts";
import { RARITIES } from "@sequoia-leaf/pulls";

import { button } from "../hud.ts";
import { dockPic, itemPic } from "./things.ts";
import {
  asSetOff,
  calledOf,
  formNo,
  homeLine,
  ITEM_WORDS,
  kindName,
  kindOf,
  minutesIn,
  placeName,
  placeTitle,
  shareOf,
  stretchTold,
  throwsLeft,
  until,
  walkName,
  xpOf,
} from "./told.ts";
import type { PageNote, PageView } from "./wire.ts";

export interface Host {
  readonly life: Scope;
  view(): PageView;
  /** Leaf's clock. */
  now(): number;
  /** Does a command; the notes it gave, or null when it was refused, which the screen has then said. */
  send(
    command: Command,
    on?: HTMLElement | null,
    coins?: number,
    predict?: (v: PageView) => PageView,
  ): Promise<readonly PageNote[] | null>;
  catching(n: number): void;
  critter(n: number): void;
  render(): void;
}

/** A critter's picture in a small frame: drawn, as a dark shape (seen, not caught), or empty. */
export function framed(
  species: string | null,
  form = 1,
  o: { moonlit?: boolean; dark?: boolean; size?: number } = {},
): HTMLElement {
  const box = el("span", `k-slot cr-pic${o.moonlit ? " moonlit" : ""}`);
  box.style.setProperty("--size", String(o.size ?? 28));
  if (species !== null)
    box.append(shown(critterPortrait(species, form, { moonlit: o.moonlit === true, dark: o.dark === true }), 1));
  return box;
}

export const bar = (share: number, cls = ""): HTMLElement => {
  const fill = el("i");
  fill.style.setProperty("--v", `${Math.round(Math.max(0, Math.min(1, share)) * 100)}%`);
  return el("div", `k-bar ${cls}`.trim(), {}, fill);
};
const head = (title: string, count: string): HTMLElement =>
  el("header", "k-head", {}, el("h2", "k-title", { text: title }), el("b", "cr-count", { text: count }));

// ---------- the party ----------

/** The party, six places: each critter as it set off while a walk is out, with the xp the walk has paid so far. */
export function partyRows(h: Host): HTMLElement[] {
  const v = h.view();
  const out = v.walk;
  const rows = v.party.flatMap((n) => {
    const c = v.hollow.find((x) => x.n === n);
    if (!c) return [];
    const was = out ? asSetOff(c, out) : null;
    const level = was?.level ?? c.level;
    const row = el(
      "button",
      "k-card cr-row",
      { type: "button", "aria-label": `${calledOf(c)}, level ${level}` },
      framed(c.species, was?.form ?? formNo(c.species, c.level), { moonlit: c.moonlit }),
      el(
        "span",
        "k-grow cr-lines",
        {},
        el("b", "cr-name", { text: was && !c.name ? was.name : calledOf(c) }),
        el(
          "span",
          "cr-line",
          {},
          el("span", "cr-level", { text: `Lv ${level}` }),
          out && xpOf(out) > 0
            ? el("span", "cr-tag leafy k-grow", { text: `+${whole(xpOf(out))} xp` })
            : bar(was?.share ?? shareOf(c), "leaf k-grow"),
        ),
      ),
    );
    h.life.on(row, "click", () => h.critter(n));
    return [row];
  });
  const free = NUMBERS.party - rows.length;
  const empty = el(
    "div",
    "cr-empties",
    { "aria-label": free === 1 ? "1 place free" : `${free} places free` },
    ...Array.from({ length: free }, () => el("i")),
  );
  return free > 0 ? [...rows, empty] : rows;
}
export const partyHead = (v: PageView): HTMLElement => head("Party", `${v.party.length} of ${NUMBERS.party}`);

// ---------- the sightings ----------

const pips = (left: number): HTMLElement =>
  el(
    "span",
    "cr-pips",
    { "aria-label": `${left} of ${NUMBERS.throws} throws left` },
    ...Array.from({ length: NUMBERS.throws }, (_, i) => el("i", i < left ? "on" : "")),
  );

function sightingRow(h: Host, s: SightingView, isNew: boolean): HTMLElement {
  const name = kindName(s.species);
  const row = el(
    "button",
    `k-card cr-row${s.moonlit ? " lit" : ""}`,
    { type: "button", "aria-label": `${s.moonlit ? "Moonlit " : ""}${name}, level ${s.level}. Catch it.` },
    framed(s.species, formNo(s.species, s.level), { moonlit: s.moonlit }),
    el(
      "span",
      "k-grow cr-lines",
      {},
      el("b", "cr-name", { text: name }),
      el(
        "span",
        "cr-line",
        {},
        el("span", "cr-level", { text: `Lv ${s.level}` }),
        s.moonlit
          ? el("span", "cr-tag moonlit", { text: "Moonlit" })
          : isNew
            ? el("span", "cr-tag", { text: "New" })
            : null,
        el("span", "k-grow"),
        pips(throwsLeft(s)),
      ),
    ),
  );
  h.life.on(row, "click", () => h.catching(s.n));
  return row;
}

export function sightingRows(h: Host): HTMLElement[] {
  const v = h.view();
  if (v.sightings.length === 0) return [el("div", "k-read k-dim cr-none", { text: "Go for a walk to find critters." })];
  return v.sightings.map((s) => sightingRow(h, s, !v.caught.includes(s.species)));
}
export const sightingsHead = (v: PageView): HTMLElement =>
  head("Sightings", `${v.sightings.length} of ${NUMBERS.sightings}`);

// ---------- the walk ----------

const KEPT = "critters.walk";
interface Plan {
  place: string;
  minutes: number;
  sap: number;
}
function keptPlan(v: PageView): Plan {
  const plan: Plan = { place: PLACES[0]?.id ?? "", minutes: 60, sap: 0 };
  try {
    const was: unknown = JSON.parse(keptText(KEPT) ?? "null");
    if (typeof was === "object" && was !== null) {
      const { place, minutes, sap } = was as Partial<Plan>;
      if (PLACES.some((p) => p.id === place) && typeof place === "string") plan.place = place;
      if (NUMBERS.walk.minutes.some((m) => m === minutes) && typeof minutes === "number") plan.minutes = minutes;
      if (typeof sap === "number" && Number.isInteger(sap) && sap >= 0) plan.sap = sap;
    }
  } catch {}
  plan.sap = Math.min(plan.sap, v.bag.sap, NUMBERS.walk.sap);
  return plan;
}

/** Who lives at a place: those caught drawn, those seen as dark shapes, the rest not yet. */
function dwellers(v: PageView, place: Place): HTMLElement {
  const there = SPECIES.filter((s) => s.lives.includes(place.habitat));
  return el(
    "span",
    "cr-dwellers",
    {},
    ...there.map((s) =>
      v.caught.includes(s.id)
        ? framed(s.id, 1, { size: 16 })
        : v.seen.includes(s.id)
          ? framed(s.id, 1, { dark: true, size: 16 })
          : framed(null, 1, { size: 16 }),
    ),
  );
}

function planner(h: Host): HTMLElement[] {
  const v = h.view();
  const plan = keptPlan(v);
  const keep = (): void => void keepText(KEPT, JSON.stringify(plan));
  const most = Math.min(v.bag.sap, NUMBERS.walk.sap);
  const places = el("div", "cr-places k-scroll");
  const destination = el("span", "k-grow cr-destination");
  const cards = PLACES.map((p) => {
    if (p.id === plan.place) destination.textContent = placeTitle(p);
    const card = el(
      "button",
      "k-card cr-place",
      { type: "button", "aria-pressed": String(p.id === plan.place) },
      el("b", "k-grow cr-name", { text: placeTitle(p) }),
      dwellers(v, p),
      el("span", "cr-level", { text: `Lv ${p.level}` }),
    );
    h.life.on(card, "click", () => {
      plan.place = p.id;
      destination.textContent = placeTitle(p);
      keep();
      for (const [i, c] of cards.entries()) c.setAttribute("aria-pressed", String(PLACES[i]?.id === p.id));
    });
    return card;
  });
  places.append(...cards);
  const lengths = choices(
    NUMBERS.walk.minutes.map((m) => ({ id: String(m), name: m % 60 === 0 ? `${m / 60}h` : `${m}m` })),
    {
      kind: "radio",
      name: "How long",
      row: "cr-lengths",
      chosen: String(plan.minutes),
      choose(id) {
        plan.minutes = Number(id);
        keep();
      },
    },
  );
  const carried = el("output", "cr-sap", { "aria-label": "Sap to carry" });
  const less = button("wood icon", [glyph("down")], () => step(-1));
  const more = button("wood icon", [glyph("up")], () => step(1));
  less.setAttribute("aria-label", "Carry less sap");
  more.setAttribute("aria-label", "Carry more sap");
  function step(by: number): void {
    plan.sap = Math.max(0, Math.min(most, plan.sap + by));
    carried.textContent = `${plan.sap} / ${most}`;
    less.disabled = plan.sap === 0;
    more.disabled = plan.sap === most;
    if (by !== 0) keep();
  }
  step(0);
  const go = button("wide", ["Set off"], (b) => {
    void h.send({ do: "walk", place: plan.place, minutes: plan.minutes, sap: plan.sap }, b);
  });
  go.disabled = v.party.length === 0;
  return [
    places,
    el(
      "div",
      "cr-plan",
      {},
      lengths.el,
      el(
        "div",
        "k-row cr-carry",
        {},
        pic(itemPic("sap")),
        el(
          "div",
          "k-grow cr-lines",
          {},
          el("b", "cr-name", { text: "Sap" }),
          el("span", "k-read k-dim", { text: "1 per loss to keep walking." }),
        ),
        less,
        carried,
        more,
      ),
      el("div", "k-row cr-depart", {}, pic(dockPic("walk")), destination, go),
    ),
  ];
}

/** A walk as it has gone so far, each stretch told in the order it happened. */
export function journal(v: PageView): HTMLElement {
  const walk = v.walk;
  const list = el("ol", "cr-journal");
  if (!walk) return list;
  if (walk.stretches.length === 0) list.append(el("li", "k-read k-dim", { text: "No encounters yet." }));
  for (const s of walk.stretches) {
    const told = stretchTold(s);
    const wild = s.meeting?.wild ?? [];
    list.append(
      el(
        "li",
        told.won === false ? "lost" : told.won ? "won" : "",
        {},
        el("span", "k-label cr-when", { text: minutesIn(s.at, walk.from) }),
        el(
          "span",
          "cr-met",
          {},
          ...wild.map((w) => framed(w.species, formNo(w.species, w.level), { size: 22 })),
          s.found ? el("span", "k-slot cr-pic cr-found", {}, pic(itemPic(s.found), 1)) : null,
        ),
        el("span", "k-read k-grow", { text: told.lines.join(" ") }),
      ),
    );
  }
  return list;
}

function walking(h: Host): HTMLElement[] {
  const v = h.view();
  const walk = v.walk;
  if (!walk) return [];
  const place = PLACES.find((p) => p.id === walk.place);
  const back = walk.home !== null;
  const call = back
    ? button("wide", ["Collect rewards"], (b) => void h.send({ do: "home" }, b))
    : button("wood sm", ["Return early"], (b) => void h.send({ do: "home" }, b));
  const left = el("b", "k-gold cr-left", {
    text: back ? homeLine(walk.home?.why ?? "done") : `${until(walk.until, h.now())} left`,
  });
  left.dataset.until = back ? "" : String(walk.until);
  return [
    el(
      "div",
      "cr-walkhead",
      {},
      el(
        "span",
        "k-grow cr-lines",
        {},
        el("b", "cr-name", { text: place ? placeTitle(place) : placeName(walk.place) }),
        left,
        el("span", "k-dim", { text: `${walkName(walk.minutes)} · ${walk.sap} sap` }),
      ),
      back ? null : call,
    ),
    journal(v),
    back ? call : null,
  ].filter((n) => n !== null);
}

export const walkPanel = (h: Host): HTMLElement[] => (h.view().walk ? walking(h) : planner(h));

// ---------- the bag ----------

const DEAR = 10;

function buying(h: Host, item: ForSale, count: number): HTMLElement {
  const price = NUMBERS.prices[item] * count;
  const spend = { on: `critters:${item}:${count}`, price };
  const b = button("sm", [], (pressed) => {
    if (!pressedTwice(h.life, spend, () => h.render())) return;
    void h.send({ do: "buy", item, count }, pressed, -price);
  });
  b.append(asksAgain(spend, [el("span", "", { text: `Buy ${count}` }), amount("coin", price)], "Buy?"));
  if (balance().coins < price) b.classList.add("off");
  return b;
}

export function bagPanel(h: Host): HTMLElement[] {
  const v = h.view();
  const clay =
    v.clay.next === null
      ? "Fully stocked."
      : `Next jar in ${until(v.clay.next, h.now())}. Refills up to ${v.clay.most}.`;
  return ITEMS.map((item) => {
    const sold = FOR_SALE.find((f) => f === item);
    return el(
      "div",
      "k-card cr-item",
      {},
      el("span", "k-slot cr-pic", {}, pic(itemPic(item), 2)),
      el(
        "span",
        "k-grow cr-lines",
        {},
        el(
          "span",
          "cr-line",
          {},
          el("b", "cr-name", { text: ITEM_WORDS[item].name }),
          el("b", "k-gold", { text: `x${whole(v.bag[item])}` }),
        ),
        el("span", "k-read k-dim", { text: ITEM_WORDS[item].does }),
        item === "clay" ? el("span", "k-read cr-clay", { text: clay }) : null,
      ),
      sold ? el("span", "cr-buys", {}, buying(h, sold, 1), buying(h, sold, DEAR)) : null,
    );
  });
}

// ---------- the dex ----------

export const rarity = (s: Told): HTMLElement => {
  const b = el("b", "cr-rarity", { text: s.rarity });
  b.style.setProperty("--c", RARITIES[s.rarity].colour);
  return b;
};

export function moveLine(s: Told): HTMLElement {
  return el(
    "div",
    "cr-move",
    {},
    el(
      "div",
      "cr-line",
      {},
      el("b", "cr-name k-grow k-gold", { text: s.ability?.name ?? s.name }),
      el("span", "k-dim", { text: s.range > 1 ? "Back row" : "Front row" }),
    ),
    el("div", "k-read", { text: s.quip }),
  );
}

/** The Dex remembers forms even after a trade. A card highlights this individual's current form. */
export function forms(v: PageView, s: Told, current?: CritterView): HTMLElement | null {
  if (s.forms.length < 2) return null;
  const active = current ? formNo(s.id, current.level) : null;
  const held = new Set(v.forms[s.id]);
  for (const c of v.hollow) if (c.species === s.id) held.add(formNo(s.id, c.level));
  return el(
    "div",
    "cr-forms",
    {},
    ...s.forms.map((f, i) => {
      const seen = held.has(i + 1);
      return el(
        "div",
        "cr-form",
        { "aria-current": active === i + 1 ? "step" : null },
        framed(s.id, i + 1, { dark: !seen, moonlit: current?.moonlit ?? false }),
        el("span", "cr-form-name", { text: seen || current ? f.name : "?" }),
        el("span", "k-read k-dim", { text: `Lv ${f.from}` }),
      );
    }),
  );
}

function known(v: PageView, s: Told): HTMLElement {
  const caught = v.caught.includes(s.id);
  const lives = PLACES.filter((p) => s.lives.includes(p.habitat)).map((p) => `${placeTitle(p)} (Lv ${p.level})`);
  return el(
    "div",
    "cr-known",
    {},
    el(
      "div",
      "k-row",
      {},
      el("b", "k-title", { text: s.name }),
      caught ? rarity(s) : el("span", "k-dim", { text: "Uncaught" }),
    ),
    el("div", "k-read k-dim", { text: lives.join(" · ") }),
    caught ? forms(v, s) : null,
    caught ? moveLine(s) : null,
  );
}

export function dexPanel(h: Host, picked: { id: string | null }): HTMLElement[] {
  const v = h.view();
  const about = el("div", "cr-about k-scroll");
  picked.id ??= v.caught[0] ?? v.seen[0] ?? null;
  const cells = SPECIES.map((s, i) => {
    const [caught, seen] = [v.caught.includes(s.id), v.seen.includes(s.id)];
    const label = caught ? s.name : seen ? `${s.name}, seen` : "Not seen yet";
    const cell = el(
      "button",
      `k-card cr-dex${caught ? " caught" : seen ? " seen" : ""}`,
      { type: "button", "aria-label": label, "aria-pressed": String(picked.id === s.id) },
      el("span", "k-label", { text: String(i + 1).padStart(2, "0") }),
      caught || seen ? framed(s.id, 1, { dark: !caught }) : framed(null),
      el("b", "cr-name", { text: caught || seen ? s.name : "?" }),
    );
    if (!caught && !seen) {
      cell.classList.add("off");
      cell.disabled = true;
    }
    h.life.on(cell, "click", () => {
      if (!caught && !seen) return;
      picked.id = s.id;
      for (const c of cells) c.setAttribute("aria-pressed", String(c === cell));
      about.replaceChildren(known(v, s));
      about.scrollTop = 0;
    });
    return cell;
  });
  const first = picked.id === null ? undefined : kindOf(picked.id);
  if (first && (v.caught.includes(first.id) || v.seen.includes(first.id))) about.append(known(v, first));
  else about.append(el("div", "k-read k-dim", { text: "Go for a walk to discover critters." }));
  return [
    el(
      "div",
      "cr-tally",
      {},
      el("b", "k-title big k-gold", { text: String(v.caught.length) }),
      el("span", "", {
        text: `of ${SPECIES.length} caught. ${v.seen.length} seen.`,
      }),
    ),
    el("div", "cr-book", {}, el("div", "cr-dexgrid k-scroll", {}, ...cells), about),
  ];
}
