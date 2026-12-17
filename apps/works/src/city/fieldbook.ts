import {
  arms,
  type Beast,
  beasts,
  type Bench,
  boots,
  canMake,
  coats,
  experience,
  type FieldBook,
  isCoat,
  isWeapon,
  lining,
  makers,
  type Outfit,
  patterns,
  type Piece,
  pieces,
  rankOf,
  ranks,
  type Slot,
  slotOf,
  specimens,
  stride,
  weapons,
} from "@sequoia-leaf/core/field.ts";
import { garage } from "@sequoia-leaf/country/city/buggy.ts";
import { apart } from "@sequoia-leaf/country/city/combat.ts";
import { PLACES } from "@sequoia-leaf/country/city/neighbours.ts";
import { hints } from "@sequoia-leaf/country/city/range.ts";
import { trailTo, type Walk } from "@sequoia-leaf/country/city/walk.ts";
import { el, keepingFocus, lessMotion, pic } from "@sequoia-leaf/kit/dom.ts";
import { guardSheet } from "@sequoia-leaf/kit/repeat.ts";
import type { Scope } from "@sequoia-leaf/kit/scope.ts";
import { sfx } from "@sequoia-leaf/kit/sound.ts";

import { specimen } from "./clearing.ts";
import { equipmentIcon } from "./equipment.ts";
import { animal, study } from "./fauna.ts";

const sections = [
  ["weapon", "Arms"],
  ["coat", "Coats"],
  ["boots", "Boots"],
  ["trails", "Trails"],
  ["places", "Stops"],
] as const;
type Page = (typeof sections)[number][0];
const fitting: Partial<Record<Piece, string>> = {
  hook: "See that little barb? I left it on. Try it on a Lamp moth. Ida can stitch the silk into shoes.",
  pike: "A touch of silk keeps the point lit. Stand a few steps back when the hart lowers its head.",
  hammer: "Hear that little hum? Catch a Bellwether mid-chime and you can stop the ring.",
  shell: "I put the plates on the outside this time. Leave a breath between swings.",
  silk: "Hold still, there's a wing caught in the collar. There. Try a few quick swings.",
  mantle: "Feel the warmth? That's both hearts ticking in the lining. One in each pocket.",
  reed: "Step lightly. You can dance right out of a moth's light in these.",
  spur: "Sparks on cobbles. Give yourself room when you dodge.",
  spring: "Left and right are wound against each other. You can dodge twice in a heartbeat.",
};
const rack = { weapon: weapons, coat: coats, boots };
const subtitle = (text: string) => el("span", "fb-note", { text });
const btn = (label: string, go: () => void, cls = "") =>
  el("button", cls, { type: "button", text: label, onclick: go, "data-keep": label });
const row = (...kids: Node[]) => el("div", "fb-row", {}, ...kids);
const seconds = (ms: number) => (ms / 1000).toFixed(2).replace(/0$/, "") + "s";

const stat = (title: string, value: string | number, changed: number, lower = false) =>
  el(
    "div",
    changed === 0 ? "" : changed < 0 === lower ? "fb-up" : "fb-down",
    {},
    el("strong", "", {}, value, changed !== 0 && el("small", "", {}, changed > 0 ? " ↑" : " ↓")),
    subtitle(title),
  );
function stats(p: Piece, book: FieldBook) {
  const worn = book.outfit;
  if (isWeapon(p)) {
    const a = arms[p],
      w = arms[worn.weapon];
    const cycle = (v: typeof a) => v.wind + v.recover;
    return row(
      stat("Power", a.power, a.power - w.power),
      stat("Reach", a.reach, a.reach - w.reach),
      stat("Swing", seconds(cycle(a)), cycle(a) - cycle(w), true),
      stat("Cost", a.cost, a.cost - w.cost, true),
    );
  }
  if (isCoat(p)) {
    const a = lining[p],
      w = lining[worn.coat];
    return row(stat("Health", a.life, a.life - w.life), stat("Stamina / sec", a.recovery, a.recovery - w.recovery));
  }
  const a = stride[p],
    w = stride[worn.boots];
  return row(
    stat("Dodge", a.distance, a.distance - w.distance),
    stat("Recovery", seconds(a.cooldown), a.cooldown - w.cooldown, true),
    stat("Cost", a.cost, a.cost - w.cost, true),
  );
}
function rankLine(book: FieldBook) {
  const level = rankOf(book),
    rank = ranks[level],
    next = ranks[level + 1];
  const xp = experience(book);
  const gain = next ? xp / next.xp : 1;
  return el(
    "div",
    "fb-rank",
    {},
    el(
      "div",
      "fb-title",
      {},
      el("strong", "", { text: rank?.title }),
      subtitle(xp + (next ? " / " + next.xp : "") + " XP"),
    ),
    el("div", "fb-rule", {}, el("div", "", { style: "width:" + gain * 100 + "%" })),
    subtitle(next ? "Next rank · " + next.title : "Top rank · +8 power on hunts"),
  );
}
export interface JournalActions {
  pause: () => void;
  portrait: (who: string) => HTMLCanvasElement | undefined;
  model: (gear: Outfit, pose: number) => HTMLCanvasElement | undefined;
}

/** All entries are a view of Leaf's last field book. Jobs and routes are
 * presses, just like asking for a room or taking the stairs. */
export function journal(life: Scope, root: HTMLElement, w: Walk, actions: JournalActions) {
  const panel = el("section", "field-book", {
    role: "dialog",
    "aria-label": "Field book",
    "aria-modal": "true",
    tabindex: -1,
  });
  const shade = el("div", "k-scrim field-shade", { hidden: true }, panel);
  root.append(shade);
  function open(on: boolean) {
    for (const node of root.children) if (node instanceof HTMLElement && node !== shade) node.inert = on;
    shade.hidden = !on;
    if (on) {
      panel.focus({ preventScroll: true });
      void Promise.allSettled(panel.getAnimations().map((a) => a.finished)).then(() =>
        shade.hidden ? undefined : guardSheet(shade),
      );
    }
  }
  let changing: { piece: Piece; make: boolean } | undefined;
  const pages = el("div", "fb-pages");
  const cover = el("div", "fb-cover");
  const tabs = el("div", "fb-tabs");
  panel.append(cover, tabs, pages);
  let page: Page = "weapon",
    pick: Piece = "mallet",
    kind: Beast = "burr";
  let before: FieldBook | null = null;
  let bench: Bench | undefined;
  let thumb: HTMLElement | null = null,
    last = -1;

  let glimpse: Outfit = w.book.outfit;
  let preview: ReturnType<typeof study> | undefined;
  let opened = 0;
  const close = () => {
    if (shade.hidden) return;
    open(false);
    root.focus({ preventScroll: true });
    sfx.rustle();
  };
  life.on(shade, "click", (e) => {
    if (e.target === shade) close();
  });
  life.on(panel, "keydown", (e) => {
    if (e.key !== "Tab") return;
    const buttons = panel.querySelectorAll("button:not(:disabled)");
    const first = buttons[0],
      end = buttons[buttons.length - 1];
    if (e.shiftKey && (e.target === first || e.target === panel) && end instanceof HTMLElement) {
      e.preventDefault();
      end.focus();
    }
    if (!e.shiftKey && e.target === end && first instanceof HTMLElement) {
      e.preventDefault();
      first.focus();
    }
  });
  const choose = (to: Page, p?: Piece) => {
    changing = undefined;
    page = to;
    if (to !== "trails" && to !== "places") pick = p ?? w.book.outfit[to];
    sfx.tap();
    draw();
    pages.scrollTop = 0;
  };
  const discover = (b: Beast) => {
    kind = b;
    choose("trails");
  };
  const locked = () => (w.car?.driving ? "Park the buggy first" : w.floor ? "Head downstairs first" : "");
  let order: Piece | undefined;
  const visit = (piece: Piece) => {
    const maker = patterns[piece].bench;
    if (!maker || locked()) return;
    order = piece;
    close();
    w.input({ kind: "track", index: trailTo[maker] });
  };
  const trip = (name: string, index: number, gate = false) => {
    const button = btn(
      name,
      () => {
        close();
        w.input({ kind: gate ? "gate" : "track", index });
      },
      "fb-go",
    );
    button.disabled = !!locked();
    return button;
  };
  function trails() {
    const sample = specimens[kind];
    const find = beasts.map((b) => {
      const button = btn(specimens[b].name, () => discover(b), "fb-swatch");
      const icon = pic(animal(b, 1).c);
      if (kind === b) {
        preview = study(b, icon);
        opened = performance.now();
        preview(0, lessMotion());
      }
      button.prepend(icon);
      button.setAttribute("aria-pressed", String(kind === b));
      return button;
    });
    const signposts = w.streets.places
      .filter((p) => p.beast === kind)
      .toSorted((a, b) => Number(a.danger) - Number(b.danger) || apart(w.body, a) - apart(w.body, b));
    pages.append(
      el("div", "fb-rack fb-beasts", {}, ...find),
      el(
        "div",
        "fb-detail",
        {},
        el(
          "div",
          "fb-title",
          {},
          el("strong", "fb-find", {}, pic(specimen(kind).c), sample.sample + " × " + w.book.samples[kind]),
          subtitle("+" + sample.xp + " XP"),
        ),
        el("p", "", { text: hints[kind] }),
      ),
      subtitle(locked() || "Read the sign at the flags. Tap Dodge when it lights up."),
    );
    for (const p of signposts) {
      const tiles = Math.round(apart(p.post, w.body) / 16);
      const b = trip(p.name, p.id);
      b.classList.toggle("fb-danger", p.danger);
      b.append(subtitle((p.danger ? "Open PvP" : "Hunt") + " · " + tiles + " tiles"));
      pages.append(b);
    }
    pages.append(
      el("p", "fb-note", {
        text: "Dodge just as a blow lands to get your stamina back. Red flags mean other travellers can hit you. Elsewhere in the wilds, a duel takes two yeses. You keep everything if you fall.",
      }),
    );
  }
  function places() {
    pages.append(subtitle(locked() || "Walk the cart roads. Steer to leave the path."));
    const line = (name: string, description: string, index: number, gate = false) => {
      const b = trip(name, index, gate);
      b.append(subtitle(description));
      pages.append(b);
    };
    if (w.car) line("My buggy", "Parked", trailTo.car);
    for (const g of w.gates) line(g.name, "Yard gate", g.site, true);
    line("Guild City", "West Gate", trailTo.city);
    line(garage, "Winnie · Tools & buggies", trailTo.garage);
    line(PLACES.tailor.name, "Ida · Coats & boots", trailTo.tailor);
    line(PLACES.clock.name, "Bram · Clockwork", trailTo.clock);
    line(PLACES.inn.name, "Nell · Rest", trailTo.inn);
    line(PLACES.kitchen.name, "Pip · Supper", trailTo.kitchen);
  }
  function gear(slot: Slot) {
    const p = pick,
      book = w.book;
    const worn = book.outfit[slot] === p;
    const owned = book.made.includes(p);
    const recipe = patterns[p],
      maker = recipe.bench;
    const piecesHere = rack[slot].map((id) => {
      const has = book.made.includes(id),
        fitted = book.outfit[slot] === id;
      const b = btn("", () => choose(slot, id), "fb-swatch");
      b.dataset.keep = id;
      b.setAttribute("aria-label", patterns[id].name);
      b.setAttribute("aria-pressed", String(id === p));
      const state = fitted ? "Worn" : has ? "Made" : canMake(book, id) ? "Ready" : "Pattern";
      b.classList.toggle("fb-ready", state === "Ready" || fitted);
      b.append(pic(equipmentIcon(id), 2), subtitle(state));
      return b;
    });
    pages.append(
      el("div", "fb-rack", {}, ...piecesHere),
      el(
        "div",
        "fb-detail",
        {},
        el(
          "div",
          "fb-title",
          {},
          el("strong", "", { text: recipe.name }),
          subtitle(worn ? "Equipped" : owned ? "In your kit" : "Preview"),
        ),
        el("p", "", { text: recipe.detail }),
        stats(p, book),
      ),
    );
    const submit = (make: boolean) => {
      changing = { piece: p, make };
      w.input({ kind: make ? "make" : "wear", index: pieces.indexOf(p) });
    };
    if (!owned && maker) {
      const rank = recipe.rank ?? 0;
      const level = rankOf(book);
      const needs = beasts.filter((b) => recipe.needs?.[b]);
      const missing = needs.find((b) => book.samples[b] < (recipe.needs?.[b] ?? 0));
      const need = el(
        "div",
        "fb-needs",
        {},
        el("span", level >= rank ? "fb-have" : "", { text: ranks[rank]?.title }),
        ...needs.map((b) =>
          el("span", book.samples[b] >= (recipe.needs?.[b] ?? 0) ? "fb-have" : "", {
            text: specimens[b].sample + " " + book.samples[b] + "/" + recipe.needs?.[b],
          }),
        ),
      );
      pages.append(need, subtitle(makers[maker] + " · You keep the samples"));
      if (missing || rank > level) {
        const to = missing ?? needs[0] ?? "burr";
        pages.append(
          btn(missing ? "Find " + specimens[to].sample.toLowerCase() : "Earn more XP", () => discover(to), "fb-go"),
        );
      } else if (bench === maker) pages.append(btn("Make and equip", () => submit(true), "fb-go"));
      else {
        const toMaker = btn(locked() || "Visit " + makers[maker], () => visit(p), "fb-go");
        toMaker.disabled = !!locked();
        pages.append(toMaker);
      }
    } else if (!worn) {
      const b = btn(w.car?.driving ? "Park to change" : "Equip " + recipe.name, () => submit(false), "fb-go");
      b.disabled = !!w.car?.driving;
      pages.append(b);
    } else {
      if (changing?.piece === p) {
        const who = changing.make && w.conversation?.who;
        const reply = el(
          "div",
          "fb-made",
          { role: "status" },
          el("div", "fb-gift", {}, pic(equipmentIcon(p))),
          recipe.name + " equipped",
        );
        if (who && fitting[p]) {
          const face = actions.portrait(who);
          reply.append(el("p", "", {}, face ?? "", el("strong", "", { text: who + " " }), fitting[p]));
        }
        pages.append(reply);
        return;
      }
      const first = pieces.find((id) => canMake(book, id));
      if (first) pages.append(btn(patterns[first].name + " ready", () => choose(slotOf(first), first), "fb-go"));
      else if (!rankOf(book)) pages.append(btn("Find your first Burrback", () => discover("burr"), "fb-go"));
      else pages.append(btn("Choose a trail", () => discover(kind), "fb-go"));
      if (slot === "weapon" && rankOf(book))
        pages.append(subtitle("Rank adds " + rankOf(book) * 2 + " power on hunts. Duels use base power."));
      else if (!rankOf(book)) pages.append(subtitle("Bring a burr shell to Winnie at West Gate Garage."));
    }
  }
  function model() {
    if (!thumb) return;
    const still = lessMotion(),
      now = performance.now();
    preview?.(now - opened, still);
    const beat = still ? 0 : Math.floor(now / 220) % 16;
    const pose = beat === 14 ? 8 : beat >= 7 && beat < 11 ? 7 : 0;
    if (pose === last) return;
    last = pose;
    const c = actions.model(glimpse, pose);
    if (c) thumb.replaceChildren(c);
  }
  function draw() {
    before = w.book;
    preview = undefined;
    bench = w.conversation?.bench;
    glimpse = page === "places" || page === "trails" ? before.outfit : { ...before.outfit, [page]: pick };
    thumb = el("div", "fb-thumb");
    last = -1;
    model();
    keepingFocus(
      panel,
      () => {
        cover.replaceChildren(thumb ?? "", rankLine(w.book), btn("Close", close, "fb-close"));
        tabs.replaceChildren(
          ...sections.map(([k, label]) => {
            const t = btn(label, () => choose(k));
            t.setAttribute("aria-pressed", String(k === page));
            return t;
          }),
        );
        pages.replaceChildren();
        if (page === "trails") trails();
        else if (page === "places") places();
        else gear(page);
      },
      () => panel.focus({ preventScroll: true }),
    );
  }
  const show = (at?: Bench | "trails", beast?: Beast) => {
    if (w.connecting || !w.field || w.field.place !== undefined || w.field.challenge?.kind === "spar") return;
    if (!shade.hidden) return close();
    actions.pause();
    changing = undefined;

    if (at === "trails") {
      kind = beast ?? kind;
      page = "trails";
    } else if (at) {
      const options = pieces.filter((p) => patterns[p].bench === at);
      pick =
        options.find((p) => p === order && canMake(w.book, p)) ??
        options.find((p) => canMake(w.book, p)) ??
        options.find((p) => !w.book.made.includes(p)) ??
        options[0] ??
        "mallet";
      page = slotOf(pick);
    } else if (page !== "places" && page !== "trails") pick = w.book.outfit[page];
    draw();
    open(true);
    pages.scrollTop = 0;
    sfx.paper();
  };
  function refresh() {
    if (shade.hidden) return;
    if (w.connecting || w.field?.place !== undefined || w.field?.challenge?.kind === "spar") return close();
    if (before !== w.book || bench !== w.conversation?.bench) {
      draw();
    }
    model();
  }
  return {
    show,
    visit,
    close,
    refresh,
    get open() {
      return !shade.hidden;
    },
  };
}
