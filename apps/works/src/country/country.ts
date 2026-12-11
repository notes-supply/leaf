// The country's interface over the map: one status line with Go home and the way back to your yard, and one docked card
// for what is picked. The map draws itself and says what was pressed (`select`); this never measures it. Its look is `country.css`.
import { whole } from "@sequoia-leaf/core";
import { el, icon } from "@sequoia-leaf/kit/dom.ts";

import {
  type Asked,
  type Button,
  type Card,
  cardOf,
  type Country,
  type Does,
  NOTHING_ASKED,
  type Picked,
  type Refusal,
  statusOf,
  type View,
} from "./card.ts";

export interface CountryOut {
  select(p: Picked): void;
  go(node: number): void;
  /** Takes the site, or moves the member's home to it; null once done. */
  claim(site: number): Promise<Refusal | null>;
  giveUp(): Promise<Refusal | null>;
  /** Asks Leaf for the claims again. */
  again(): void;
  /** Back to your yard, close in. */
  yard(): void;
  /** The card put away for now: a built yard on no site played as it is, off the map. */
  later(): void;
  /** A site's land as a yard made there would stand on it, once made (a moment after it is first asked for); till then, or where it has none, what to say instead. */
  land(site: number): HTMLCanvasElement | string;
  /** The board in the capital's hall up. */
  hall(): void;
}
export interface Shown extends Country {
  readonly view: View;
}

/** One line of the map's key: the mark as the map draws it (`country.css`), and what it is. */
const keyLine = (mark: string, words: string): HTMLElement =>
  el("div", "k-row", {}, el("span", `c-mark ${mark}`, { "aria-hidden": "true" }), el("span", "k-read", {}, words));

const TONE: Readonly<Record<Button["tone"], string>> = {
  go: "k-btn",
  yes: "k-btn green",
  no: "k-btn slate",
  plain: "k-btn wood",
};
/** A question asked or a refusal said is for the thing picked when it was: picking another forgets it. */
const keyOf = (p: Picked): string =>
  p === null ? "" : "site" in p ? `s${p.site}` : "town" in p ? `t${p.town}` : "nowhere";

/** The interface in `root`; `draw` shows it as `s` says, as often as the page likes (each second while riding). */
/** A town's order bar: filled as far as all who gave have given, its count beside it. */
function barOf(bar: { readonly done: number; readonly of: number }): HTMLElement {
  const share = bar.of === 0 ? 0 : Math.min(1, bar.done / bar.of);
  const fill = el("span", "c-bar-fill", {});
  fill.style.width = `${(share * 100).toFixed(1)}%`;
  return el(
    "div",
    "c-bar",
    {
      role: "meter",
      "aria-valuemin": "0",
      "aria-valuemax": String(bar.of),
      "aria-valuenow": String(bar.done),
      "aria-label": "The order filled so far",
    },
    el("span", "c-bar-track", {}, fill),
    el("span", "c-bar-n k-d", {}, `${whole(bar.done)} of ${whole(bar.of)}`),
  );
}

export function countryUi(root: HTMLElement, out: CountryOut): { draw(s: Shown): void; clear(): DOMRect[] } {
  const line = el("div", "c-status k-plaque", { role: "status" });
  const body = el("div", "c-body");
  const dock = el("section", "c-dock k-panel", { "aria-label": "Picked on the map" }, body);
  const key = el(
    "aside",
    "c-key k-panel",
    { "aria-label": "Key to the map", hidden: true },
    keyLine("free", "Free"),
    keyLine("small", "Too small for your yard"),
    keyLine("held", "Held"),
    keyLine("home", "Your home"),
    keyLine("trap", "Your trap"),
    keyLine("trap other", "Others' traps"),
  );
  root.append(line, dock, key);
  const state: { shown: Shown | null; asked: Asked; busy: boolean; keyed: boolean } = {
    shown: null,
    asked: NOTHING_ASKED,
    busy: false,
    keyed: false,
  };

  const redraw = (): void => {
    if (state.shown !== null) draw(state.shown);
  };
  const ask = (asked: Asked): void => {
    state.asked = asked;
    redraw();
  };
  const settle = async (site: number, done: Promise<Refusal | null>): Promise<void> => {
    state.busy = true;
    redraw();
    const why = await done.catch((): Refusal => "failed");
    state.busy = false;
    ask({ asking: null, refused: why === null ? null : { site, why } });
    if (why === "taken") out.again();
  };
  const press = (d: Does): void => {
    if ("go" in d) out.go(d.go);
    else if ("claim" in d) void settle(d.claim, out.claim(d.claim));
    else if ("giveUp" in d) void settle(d.giveUp, out.giveUp());
    else if ("askMove" in d) ask({ asking: { move: d.askMove }, refused: null });
    else if ("askGiveUp" in d) ask({ asking: { giveUp: d.askGiveUp }, refused: null });
    else if ("hall" in d) out.hall();
    else if ("later" in d) {
      ask(NOTHING_ASKED);
      out.later();
    } else ask(NOTHING_ASKED);
  };

  const button = (b: Button): HTMLButtonElement =>
    el(
      "button",
      TONE[b.tone],
      { type: "button", disabled: state.busy && !("go" in b.does), onclick: () => press(b.does) },
      b.label,
    );

  const landOf = (site: number): HTMLElement => {
    const picture = out.land(site);
    return typeof picture === "string"
      ? el("p", "k-read k-d c-land", {}, picture)
      : el("figure", "c-land", { "aria-label": "The land your yard would stand on" }, picture);
  };
  const cardBody = (card: Card): Node[] =>
    [
      el(
        "header",
        "c-head",
        {},
        el("div", "k-col", {}, el("h2", "k-title", {}, card.title), el("span", "k-d", {}, card.under)),
        el(
          "button",
          "k-btn icon sm slate",
          { type: "button", "aria-label": "Close", onclick: () => out.select(null) },
          icon("close"),
        ),
      ),
      card.bar === undefined ? null : barOf(card.bar),
      ...card.lines.map((l) => el("p", "k-read", {}, l)),
      card.said === null ? null : el("p", "k-read k-coral", { role: "alert" }, card.said),
      card.land === undefined ? null : landOf(card.land),
      card.question === null ? null : el("p", "k-read c-question", {}, card.question),
      el("div", "k-wrap c-buttons", {}, ...card.buttons.map(button)),
    ].filter((n): n is HTMLElement => n !== null);

  function draw(s: Shown): void {
    if (state.shown !== null && keyOf(state.shown.picked) !== keyOf(s.picked)) state.asked = NOTHING_ASKED;
    state.shown = s;
    const status = statusOf(s);
    const goHome = status.goHome;
    const home =
      goHome === null
        ? []
        : [el("button", "k-btn sm", { type: "button", onclick: () => out.go(goHome) }, icon("home"), "Go home")];
    line.replaceChildren(
      el("span", "k-read c-said", {}, status.text),
      ...home,
      // With no yard yet there is none to go back to.
      ...(s.first === true
        ? []
        : [el("button", "k-btn sm wood", { type: "button", onclick: () => out.yard() }, "Yard")]),
      // On a narrow screen the key opens from here, so that it covers none of the map till asked (`country.css`).
      el(
        "button",
        "k-btn sm slate c-keyed",
        {
          type: "button",
          "aria-expanded": String(state.keyed),
          onclick: () => {
            state.keyed = !state.keyed;
            redraw();
          },
        },
        "Key",
      ),
    );
    const card = cardOf(s, state.asked);
    dock.hidden = card === null;
    key.hidden = s.view !== "map";
    line.hidden = s.view !== "map";
    root.classList.toggle("carded", card !== null);
    // While a card is open the yard's own bars give way to it on a narrow or short screen (`country.css`).
    document.body.classList.toggle("carded", card !== null);
    root.classList.toggle("keyed", state.keyed);
    body.replaceChildren(...(card === null ? [] : cardBody(card)));
  }
  /** What of the page the Map's labels keep clear of: the status line, the card and the key, where shown. */
  const clear = (): DOMRect[] =>
    [line, dock, key]
      .filter((e) => !e.hidden && e.isConnected)
      .map((e) => e.getBoundingClientRect())
      .filter((r) => r.width > 0);
  return { draw, clear };
}
