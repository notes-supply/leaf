/** Catching, beside the stage: the jars with their counts and chances, honey, the throw, and what came of it. */
import type { CritterView, SightingView } from "@sequoia-leaf/critters";
import { NUMBERS } from "@sequoia-leaf/critters/numbers.ts";
import { type Jar, JARS } from "@sequoia-leaf/critters/shapes.ts";
import { SPECIES } from "@sequoia-leaf/critters/species.ts";
import { asksAgain, el, pic, pressedTwice } from "@sequoia-leaf/kit/dom.ts";

import { geoOf, geoVars } from "../collectart.ts";
import { button } from "../hud.ts";
import { cardFor } from "./card.ts";
import type { Host } from "./panels.ts";
import { itemPic } from "./things.ts";
import type { Feel } from "./throw.ts";
import { anItem, chanceOf, ITEM_WORDS, kindName, kindOf, percent, placeName, throwsLeft } from "./told.ts";

export type Came =
  | { readonly is: "caught"; readonly critter: CritterView; readonly feel: Feel; readonly caught: number }
  | { readonly is: "slipped"; readonly left: number }
  | { readonly is: "gone"; readonly name: string };

export interface Catch {
  /** The sighting thrown at, as it was when it was opened: it stays on the stage while its end plays. */
  readonly sighting: SightingView;
  jar: Jar;
  honey: boolean;
  busy: boolean;
  came: Came | null;
}

export interface CatchActs {
  throw(): void;
  leave(on: HTMLElement): void;
  back(): void;
  next(): void;
  see(n: number): void;
  bag(): void;
}

/** The jar a throw would use: the one chosen while any is held, else the first kind held. */
export function jarHeld(c: Catch, bag: Readonly<Record<Jar, number>>): Jar | null {
  if (bag[c.jar] > 0) return c.jar;
  return JARS.find((j) => bag[j] > 0) ?? null;
}

const pips = (left: number): HTMLElement =>
  el("span", "cr-pips", {}, ...Array.from({ length: NUMBERS.throws }, (_, i) => el("i", i < left ? "on" : "")));

function controls(h: Host, c: Catch, s: SightingView, acts: CatchActs): HTMLElement[] {
  const v = h.view();
  const jar = jarHeld(c, v.bag);
  const honey = c.honey && v.bag.honey > 0;
  const jars = JARS.map((j) => {
    const b = el(
      "button",
      `k-card cr-jar${v.bag[j] > 0 ? "" : " off"}`,
      { type: "button", "aria-pressed": String(j === jar), "aria-label": `${ITEM_WORDS[j].name}, ${v.bag[j]} held` },
      pic(itemPic(j), 2),
      el(
        "span",
        "cr-lines",
        {},
        el("b", "cr-chance", { text: percent(chanceOf(s, j, honey)) }),
        el("span", "k-label", { text: `${ITEM_WORDS[j].name} x${v.bag[j]}` }),
      ),
    );
    h.life.on(b, "click", () => {
      if (v.bag[j] < 1 || c.busy) return;
      c.jar = j;
      h.render();
    });
    return b;
  });
  const lure = el(
    "button",
    `k-card cr-jar cr-honey${v.bag.honey > 0 ? "" : " off"}`,
    { type: "button", "aria-pressed": String(honey), "aria-label": `Honey, ${v.bag.honey} held` },
    pic(itemPic("honey"), 2),
    el(
      "span",
      "cr-lines",
      {},
      el("b", "cr-chance", { text: `+${NUMBERS.catch.honey}%` }),
      el("span", "k-label", { text: `Honey x${v.bag.honey}` }),
    ),
  );
  h.life.on(lure, "click", () => {
    if (v.bag.honey < 1 || c.busy) return;
    c.honey = !honey;
    h.render();
  });
  const leaving = { on: `critters:leave:${s.n}`, price: 0 };
  const leave = button("wood sm", [], (b) => {
    if (!c.busy && pressedTwice(h.life, leaving, () => h.render())) acts.leave(b);
  });
  leave.append(asksAgain(leaving, ["Leave it"], "Let it go?"));
  const go =
    jar === null
      ? button("blue", ["Bag"], () => acts.bag())
      : button(
          "cr-throw",
          [el("span", "", { text: "Throw" }), el("b", "", { text: percent(chanceOf(s, jar, honey)) })],
          () => {
            if (!c.busy) acts.throw();
          },
        );
  go.dataset.keep = "throw";
  if (c.busy) for (const b of [go, leave, lure, ...jars]) b.classList.add("off");
  const said =
    c.came?.is === "slipped"
      ? `It slipped out. ${c.came.left === 1 ? "1 throw" : `${c.came.left} throws`} left.`
      : jar === null
        ? "You have no jars. Clay jars come back by themselves."
        : `${percent(chanceOf(s, jar, honey))} to catch with ${honey ? "honey and " : ""}${anItem(jar)}. Met at ${placeName(s.place)}.`;
  return [
    el("div", "cr-jars", {}, ...jars, lure),
    el("div", `k-read cr-said${c.came?.is === "slipped" ? " k-coral" : ""}`, { role: "status", text: said }),
    el(
      "div",
      "k-row cr-acts",
      {},
      button("wood sm", ["Back"], () => acts.back()),
      leave,
      el("span", "k-grow"),
      go,
    ),
  ];
}

function over(h: Host, came: Exclude<Came, { is: "slipped" }>, acts: CatchActs): HTMLElement[] {
  const more = h.view().sightings.length > 0;
  const onward = more ? button("", ["Next sighting"], () => acts.next()) : button("", ["Done"], () => acts.back());
  onward.dataset.keep = "onward";
  if (came.is === "gone")
    return [
      el("div", "k-title cr-end", { text: `${came.name} got away.` }),
      el(
        "div",
        "k-row cr-acts",
        {},
        more ? button("wood sm", ["Back"], () => acts.back()) : null,
        el("span", "k-grow"),
        onward,
      ),
    ];
  const c = came.critter;
  const kind = kindOf(c.species);
  const title =
    came.feel === "moonlit" ? `A moonlit ${c.form}.` : came.feel === "new" ? `New: ${c.form}.` : `Caught ${c.form}.`;
  const more2 =
    came.feel === "moonlit"
      ? `1 sighting in ${Math.round(1 / NUMBERS.catch.moonlit)} is moonlit.`
      : came.feel === "new"
        ? `${came.caught} of ${SPECIES.length} caught.`
        : null;
  const { slot } = cardFor(c, geoOf(2), "div");
  slot.classList.add("p0");
  const words = [
    el("div", `k-title big cr-end ${came.feel}`, { text: title }),
    more2 ? el("div", "k-gold", { text: more2 }) : null,
    kind && came.feel !== "catch" ? el("div", "k-read", { text: kind.is }) : null,
    el("div", "k-read k-dim", { text: `Level ${c.level}, from ${placeName(c.met.place)}. It is in your hollow.` }),
    el(
      "div",
      "k-row cr-acts",
      {},
      button("blue sm", ["See it"], () => acts.see(c.n)),
      more ? button("wood sm", ["Back"], () => acts.back()) : null,
      el("span", "k-grow"),
      onward,
    ),
  ].filter((n) => n !== null);
  const shown = el("div", "cr-caught k1", {}, slot, el("div", "cr-lines k-grow", {}, ...words));
  shown.style.cssText = geoVars(geoOf(2));
  return [shown];
}

/** The catch beside the stage: who stands there, then the jars and the throw, or how it ended. */
export function catchSheet(h: Host, c: Catch, acts: CatchActs): HTMLElement[] {
  const live = h.view().sightings.find((x) => x.n === c.sighting.n) ?? c.sighting;
  const isNew = !h.view().caught.includes(live.species) && c.came?.is !== "caught";
  const who = el(
    "div",
    "cr-who",
    {},
    el("b", "k-title", { text: kindName(live.species) }),
    el("span", "cr-level", { text: `Lv ${live.level}` }),
    live.moonlit ? el("span", "k-chip lit", { text: "Moonlit" }) : null,
    isNew ? el("span", "k-chip", { text: "New" }) : null,
    el("span", "k-grow"),
    c.came && c.came.is !== "slipped" ? null : pips(throwsLeft(live)),
  );
  if (c.came?.is === "caught") return over(h, c.came, acts);
  if (c.came?.is === "gone") return [who, ...over(h, c.came, acts)];
  return [who, ...controls(h, c, live, acts)];
}
