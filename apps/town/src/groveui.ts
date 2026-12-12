import { type Choice, type Choices, choices } from "@sequoia-leaf/kit/choices.ts";
import {
  amount,
  asking,
  asksAgain,
  el,
  icon as glyph,
  keepingFocus,
  pressedTwice,
  replay,
  type Spend,
  when,
} from "@sequoia-leaf/kit/dom.ts";
import { longPress } from "@sequoia-leaf/kit/press.ts";
import { balance, leafOpen, leafShut } from "@sequoia-leaf/kit/purse.ts";
import { closeLeaf } from "@sequoia-leaf/kit/pursebar.ts";
import { whole } from "@sequoia-leaf/kit/say.ts";
import { type Scope, scope } from "@sequoia-leaf/kit/scope.ts";
import { sfx } from "@sequoia-leaf/kit/sound.ts";
import { tipAt } from "@sequoia-leaf/kit/tip.ts";
import { type Counters, type PullsView, RARITIES, type Rarity, RATES } from "@sequoia-leaf/pulls";
import type { BannerPerson } from "@sequoia-leaf/pulls/wire.ts";
import { catalogOf } from "@sequoia-leaf/raid/content/catalog.ts";
import type { Era } from "@sequoia-leaf/raid/content/releases.ts";

import { openCollection } from "./collection.ts";
import { askButton, closeButton, FAQ_TITLE, makeFaq } from "./grovefaq.ts";
import { bannerHead, rulesFor } from "./grovefeatured.ts";
import { $, button, pic, sheet, slot } from "./hud.ts";
import {
  bookCount,
  cannotPull,
  chances,
  clearing,
  closesOn,
  EVERGREEN,
  FIGURES_PLAY,
  GROVE,
  type GroveState,
  nextFree,
  offers,
  owedLine,
  past,
  percent,
  pityLine,
  prizeBook,
  prizeName,
  pullSpend,
  type Showing,
  viewKey,
} from "./pulls.ts";

interface GroveHost {
  view(): PullsView;
  banners(): readonly BannerPerson[];
  shown(): readonly Showing[];
  banner(): Showing | null;
  pool(): string;
  choose(pool: string): void;
  state(): GroveState;
  // Pulls from a pool (`from`, the one the button was drawn for) if it is still the one on show, from the prizes it was shown with in an era (`era`).
  pull(from: string, n: 1 | 10, paid: "leaf" | "free", era: Era, button: HTMLElement): void;
  exchange(prize: string, button: HTMLElement): void;
  leave(): void;
  done(): void;
  next(): void;
  toEnd(): void;
  picture(prize: string): HTMLCanvasElement;
}

type Tab = "prizes" | "seeds" | "history";
const TABS: readonly Choice<Tab>[] = [
  { id: "prizes", name: "Prizes" },
  { id: "seeds", name: "Seeds" },
  { id: "history", name: "History" },
];

const plate = (rarity: Rarity): HTMLElement => {
  const b = el("b", "grove-rarity", { text: rarity });
  b.style.setProperty("--c", RARITIES[rarity].colour);
  return b;
};

function refused(b: HTMLElement, why: string): void {
  replay(b, "shake");
  const box = b.getBoundingClientRect();
  tipAt({ x: box.left, y: box.top, w: box.width, h: box.height }, why, "", b);
}

function poolChoices(open: readonly Showing[], host: GroveHost): Choices<string> {
  const pools =
    open.length === 0
      ? []
      : [...open.map((b) => ({ id: b.id, name: b.title, sub: closesOn(b.until) })), { id: GROVE, name: EVERGREEN }];
  return choices(pools, {
    kind: "radio",
    name: "Pool",
    chosen: host.pool(),
    look: "sm",
    choose: (id) => host.choose(id),
  });
}

function history(host: GroveHost, body: HTMLElement): void {
  const rows = past(host.view().history, host.banners());
  if (rows.length === 0) body.append(el("div", "k-dim", { text: "No pulls yet." }));
  for (const p of rows)
    body.append(
      el(
        "div",
        "grove-past",
        {},
        plate(p.rarity),
        el("span", "k-grow", { text: prizeName(catalogOf(host.view()), p.prize, host.banners()) }),
        p.top ? el("b", "k-gold", { text: p.top }) : null,
        el("span", "k-read k-dim", { text: `${p.pool}, ${p.when}` }),
      ),
    );
}

function pullButton(host: GroveHost, n: 1 | 10, confirm: (spend: Spend) => boolean): HTMLElement {
  const { era, free: due } = host.view();
  const waiting = due.waiting;
  const free = n === 1 && waiting > 0;
  const pool = host.pool();
  const spend = pullSpend(pool, n);
  const b = free
    ? button(
        "leaf grove-pull",
        [el("span", "", { text: "Free pull" }), el("span", "k-sub", { text: `${waiting} waiting` })],
        (pressed) => {
          host.pull(pool, 1, "free", era, pressed);
        },
      )
    : button(
        `leaf grove-pull${asking(spend) ? " asking" : ""}`,
        [asksAgain(spend, [el("span", "", { text: `Pull ${n}` }), amount("leaf", whole(spend.price))], "Pull?")],
        (pressed) => {
          sfx.tap();
          if (host.pool() === pool && confirm(spend)) host.pull(pool, n, "leaf", era, pressed);
        },
      );
  b.dataset.keep = `pull:${n}`;
  const why = free ? null : cannotPull(n, balance().leaf, leafOpen(), leafShut());
  if (why) closeLeaf(b, "Leaf", why);
  return b;
}

function pullsRow(
  next: string | null,
  shut: string | null,
  atEnd: boolean,
  pull: (n: 1 | 10) => HTMLElement,
): HTMLElement[] {
  return [
    ...(next ? [el("div", "k-read k-over", { text: next })] : []),
    ...(atEnd ? [] : [el("div", "k-row grove-pulls", {}, pull(1), pull(10))]),
    ...(shut ? [el("div", "k-read k-over", { text: shut })] : []),
  ];
}

function collection(): HTMLElement {
  const b = button("blue sm grove-collection", [glyph("star"), "Collection"], () => openCollection());
  b.dataset.keep = "collection";
  return b;
}

export function makeGroveUi(host: GroveHost) {
  const lasting = scope();
  const showing = lasting.turns();
  const seen = (): string => `${host.state()} ${host.pool()} ${host.view().era}`;
  const canvas = el("canvas");
  const pools = el("div", "grove-pools");
  const leaf = el("div", "k-plaque grove-leaf");
  const words = el("div", "grove-words");
  const back = button("wood sm grove-back", [glyph("back"), "Back to town"], () => {
    host.leave();
  });
  const banner = el("div", "grove-banner", {}, back, pools, leaf, words);
  const skip = el("button", "k-btn wood sm grove-skip", { type: "button", text: "Skip", hidden: true });
  const go = button("wood grove-go", ["Next"], () => {
    host.next();
  });
  go.hidden = true;
  const names = el("div", "grove-names", { hidden: true });
  const end = el("div", "grove-end", { hidden: true });
  const panel = el("div", "k-panel grove-panel", { hidden: true });
  const faq = makeFaq(panel, words, host);
  const said = el("div", "k-plaque k-read grove-said", { hidden: true });
  const stage = el("div", "grove-stage", {}, canvas, banner, skip, go, names, end, said, panel);
  const root = $("grove");
  root.append(stage);

  const heldToEnd = longPress(lasting, skip, { starts: (e) => e.button === 0, asked: () => host.toEnd() });
  lasting.on(skip, "click", (e) => {
    if (!heldToEnd(e)) host.next();
  });

  const onBanner = (): Showing | null => host.banner();
  const atEnd = (): boolean => host.state() === "end";
  const nameOf = (prize: string): string => prizeName(catalogOf(host.view()), prize, host.banners());

  let again: 1 | 10 | null = null;

  const pull = (n: 1 | 10): HTMLElement => pullButton(host, n, (spend) => pressedTwice(showing(seen()), spend, render));

  function renderBanner(): void {
    const v = host.view();
    const open = host.shown();
    const b = onBanner();
    pools.hidden = open.length === 0;
    const keyed = pools.contains(document.activeElement);
    const strip = poolChoices(open, host);
    pools.replaceChildren(strip.el);
    if (keyed) strip.focus();
    leaf.replaceChildren(amount("leaf", whole(balance().leaf)));

    const next = nextFree(v.free);
    const shut = v.free.waiting > 0 ? null : cannotPull(1, balance().leaf, leafOpen(), leafShut());
    keepingFocus(words, () =>
      words.replaceChildren(
        ...bannerHead(v, open.length > 0, b),
        pityPlaque(b ? v.counters.banner : v.counters.grove, b, open.length, faq.open),
        el(
          "div",
          "k-row",
          {},
          ...TABS.map(({ id, name }) => {
            const launcher = button(
              "wood sm",
              [name, id === "seeds" ? el("b", "k-leafy", { text: whole(v.seeds) }) : null],
              () => {
                openPanel(id);
              },
            );
            launcher.dataset.book = id;
            launcher.dataset.keep = `book:${id}`;
            return launcher;
          }),
        ),
        collection(),
        ...pullsRow(next, shut, atEnd(), pull),
      ),
    );
    renderEnd();
  }

  function renderEnd(): void {
    const done = button("wood", ["Done"], () => {
      host.done();
    });
    done.dataset.keep = "done";
    keepingFocus(end, () => end.replaceChildren(...(again && atEnd() ? [pull(again)] : []), done));
  }

  let book: { tab: Tab; tabs: Choices<Tab>; page: HTMLElement; life: Scope; from: Tab | null } | null = null;
  let ruled = false;

  function openPanel(to: Tab): void {
    ruled &&= to === book?.tab;
    if (book) {
      if (book.tab !== to) {
        book.life.close();
        book = { ...book, tab: to, life: lasting.child() };
        book.tabs.select(to);
        book.page.scrollTop = 0;
      }
      renderPanel();
      return;
    }
    sfx.open();
    const page = el("div", "k-body k-scroll");
    const tabs = choices(TABS, {
      kind: "tabs",
      name: "Grove",
      chosen: to,
      look: "sm",
      row: "k-grow",
      page,
      choose: openPanel,
    });
    panel.replaceChildren(el("header", "k-head", {}, tabs.el, closeButton(closePanel)), page);
    [panel.hidden, words.inert] = [false, true];
    const at = document.activeElement;
    const from = at instanceof HTMLElement ? (TABS.find((t) => t.id === at.dataset.book)?.id ?? null) : null;
    book = { tab: to, tabs, page, life: lasting.child(), from };
    renderPanel();
    if (from) tabs.focus();
  }

  function closePanel(): void {
    faq.close();
    if (!book) return;
    const { life, from } = book;
    book = null;
    life.close();
    const inside = panel.contains(document.activeElement);
    [panel.hidden, words.inert] = [true, false];
    panel.replaceChildren();
    if (inside && from) words.querySelector<HTMLElement>(`[data-book="${from}"]`)?.focus({ preventScroll: true });
    sfx.close();
  }

  function prizes(body: HTMLElement): void {
    const v = host.view();
    const b = onBanner();
    const shown = chances(b !== null);
    const listed = prizeBook(v, b ? b.id : GROVE);
    body.append(
      el(
        "div",
        "k-row",
        {},
        el("span", "k-grow", { text: bookCount(v, listed) }),
        askButton(
          "grove-rules",
          "Rules",
          "rules",
          () => {
            ruled = !ruled;
            sfx.tap();
            renderPanel();
          },
          { "aria-expanded": String(ruled) },
        ),
      ),
    );
    body.append(el("div", "k-d", { text: FIGURES_PLAY }));
    if (ruled)
      for (const odds of rulesFor(v, b))
        body.append(sheet(odds.head, odds.rows), ...(odds.note ? [el("div", "k-read", { text: odds.note })] : []));
    for (const [rarity, list] of listed.toReversed()) {
      body.append(
        el("div", "k-row", {}, plate(rarity), el("span", "k-dim", { text: percent(shown[rarity]) })),
        el(
          "div",
          "grove-tiles",
          {},
          ...list.map((prize) => {
            const have = v.have[prize] ?? 0;
            return el(
              "div",
              `k-slot k-info-tile${have > 0 ? " lit" : ""}`,
              {},
              el("span", "k-info-tile-pic", {}, pic(host.picture(prize))),
              el("span", "k-info-tile-name k-s", { text: nameOf(prize) }),
              have > 0 ? el("span", "k-info-tagged corner", { text: `x${whole(have)}` }) : null,
            );
          }),
        ),
      );
    }
  }

  // The Seeds' exchange asks twice, while the tab stays on show.
  function seeds(body: HTMLElement, life: Scope): void {
    const v = host.view();
    body.append(el("div", "k-title", {}, "Seeds: ", el("span", "k-leafy", { text: whole(v.seeds) })));
    for (const o of offers(v)) {
      const spend: Spend = { on: `seeds:${o.prize}`, price: o.price };
      const buy = button(
        `green sm${asking(spend) ? " asking" : ""}${o.enough ? "" : " off"}`,
        [asksAgain(spend, [o.enough ? null : glyph("lock"), `${whole(o.price)} Seeds`], "Exchange?")],
        (b) => {
          if (!o.enough) refused(b, "Not enough Seeds.");
          else if (pressedTwice(life, spend, renderPanel)) host.exchange(o.prize, b);
        },
      );
      buy.dataset.keep = `seeds:${o.prize}`;
      body.append(
        el(
          "div",
          "k-card",
          {},
          slot(pic(host.picture(o.prize)), 32),
          el(
            "div",
            "k-grow k-col",
            {},
            el("span", "k-pix", { text: nameOf(o.prize) }),
            el("span", "k-wrap", {}, plate(o.rarity)),
          ),
          o.owned ? el("span", "k-dim", { text: "Yours" }) : buy,
        ),
      );
    }
  }

  function renderPanel(): void {
    if (!book) return;
    const { tab, tabs, page, life } = book;
    keepingFocus(
      page,
      () => {
        page.replaceChildren();
        if (tab === "prizes") prizes(page);
        else if (tab === "seeds") seeds(page, life);
        else history(host, page);
      },
      () => tabs.focus(),
    );
  }

  function render(): void {
    renderBanner();
    renderPanel();
    faq.render();
  }
  const tick = when(() => {
    const v = host.view();
    return JSON.stringify([host.pool(), host.shown(), viewKey(v), balance().leaf, leafOpen(), again, atEnd()]);
  }, render);
  return {
    root,
    canvas,
    banner,
    skip,
    go,
    end,
    names,
    tick,
    closePanel,
    at(state: GroveState): void {
      banner.inert = state !== "banner";
      panel.inert = state !== "banner";
      end.inert = state !== "end";
      showing(`${state} ${host.pool()} ${host.view().era}`);
    },
    said(line: string | null): void {
      said.textContent = line ?? "";
      said.hidden = line === null;
      if (line !== null) render();
    },
    panelOpen: (): boolean => book !== null || faq.isOpen(),
    poolName: (): string => onBanner()?.title ?? EVERGREEN,
    treants: (): readonly string[] => clearing(host.view(), onBanner()),
    fit(w: number, h: number, scale: number, tall: boolean, left: number, top: number): void {
      stage.style.cssText = `left:${left}px;top:${top}px;width:${w * scale}px;height:${h * scale}px;--g:${scale}px;--fx:${left}px;--fy:${top}px`;
      stage.className = `grove-stage ${tall ? "tall" : "desk"}`;
    },
    began(list: readonly { name: string; colour: string; have: number }[], n: 1 | 10 | null): void {
      closePanel();
      again = n;
      names.replaceChildren(
        ...list.map((p) => {
          const tag = el("span", "grove-name", {}, el("i"), p.have > 1 ? `${p.name} x${whole(p.have)}` : p.name);
          tag.style.setProperty("--c", p.colour);
          return tag;
        }),
      );
      renderEnd();
    },
  };
}

export function pityPlaque(c: Counters, b: Showing | null, open: number, ask: () => void): HTMLElement {
  const bar = el("i");
  bar.style.setProperty("--v", `${(c.top / RATES.top.certainAt) * 100}%`);
  const owed = b ? owedLine(c, b.name, open > 1) : null;
  return el(
    "div",
    "k-plaque grove-pity",
    {},
    el("span", "", {}, "Top prize: ", el("b", "", { text: pityLine(c) })),
    el("div", "k-bar", {}, bar),
    askButton("grove-pity-faq", FAQ_TITLE, "faq", ask),
    owed ? el("div", "k-read", { text: owed }) : null,
  );
}
