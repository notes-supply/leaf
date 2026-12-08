/**
 * When a home is offered (`docs/COUNTRY.md` 3.12 and 11, "First time"), while the country is open:
 * to the owner of a yard that still stands on the guild land, a card the first time the Works opens,
 * which they may put off (it comes back a day later, not at every load), and a gold button beside the
 * way back to town that stays until a home is taken; either opens the chooser. To the owner of a yard
 * in its home (it names its land's record), a button to move it, which opens the chooser to move it;
 * where the page can tell a move is not allowed (the yard holds land of its site's own), the button's
 * tip says why, and the chooser says why from Leaf's word in any case (a move less than a day ago).
 *
 * Nothing of it is there for a visitor, a review page's own yard, or anybody while the country is
 * shut. The page knows the country is open from Leaf's hello, which every page asks once as it opens
 * (`countryOpen`): no request is made for any of it until the player opens the chooser.
 */
import { el } from "@sequoia-leaf/kit/dom.ts";
import { keepText, keptText } from "@sequoia-leaf/kit/keep.ts";
import { countryOpen } from "@sequoia-leaf/kit/live.ts";
import { isRecord, outside } from "@sequoia-leaf/kit/net.ts";
import { whole } from "@sequoia-leaf/kit/say.ts";
import { scope } from "@sequoia-leaf/kit/scope.ts";
import { sfx } from "@sequoia-leaf/kit/sound.ts";
import { tip } from "@sequoia-leaf/kit/tip.ts";

import { S } from "../state.ts";
import { $, button, yardIcon } from "../ui/parts.ts";
import { wander } from "../wander.ts";
import { member, saveForHome } from "../yard.ts";
import { Chooser, type Took } from "./chooser.ts";
import { staysWhy } from "./land.ts";

/** Where the time the card was last put off is kept, beside the screen's other settings. */
export const KEPT = "works.home.v1";
/** How long a card put off stays away: a day. */
export const AGAIN_MS = 24 * 60 * 60 * 1000;

/**
 * The chooser the page made, if a home is offered, and the home just taken: a review page reads them
 * (`review/home-handles.ts`); whether the card offering a home is due or up (`card`); and whether the
 * card saying the home just taken is yours is up (`told`).
 */
export const offering: { chooser: Chooser | null; took: Took | null; card: boolean; told: boolean } = {
  chooser: null,
  took: null,
  card: false,
  told: false,
};

/**
 * Whether a home is being asked of the player, or told them: the card offering one due or up, the
 * chooser shown, or the card saying the home just taken is yours up. One thing at a time: the lessons
 * wait meanwhile (`main.ts`), so lesson 1's tip never stands under that card.
 */
export const homeAsked = (): boolean => offering.card || offering.told || offering.chooser?.open === true;

/** Where a home just taken is kept for the page that opens next, in this tab only. */
const TOOK = "works.home.took";

/** A home taken as kept: null for anything else. */
function readTook(text: string): Took | null {
  try {
    const v: unknown = JSON.parse(text);
    if (!isRecord(v) || typeof v.number !== "number" || typeof v.leaf !== "string") return null;
    const name = typeof v.name === "string" && v.name !== "" ? v.name : `Site ${whole(v.number)}`;
    return { number: v.number, name, shown: typeof v.shown === "string" ? v.shown : null, leaf: v.leaf };
  } catch {
    return null;
  }
}

/** What the card says of the yard in the home just taken: moved there, or started there (`fresh`). */
const tookWords = (fresh: boolean): string =>
  fresh ? "Your new yard stands there now." : "Your yard stands there now, with everything in it.";

/** The card over the yard that opened in the home just taken: its name, and one button. */
function tookCard(took: Took, done: () => void, fresh: boolean): HTMLElement {
  return el(
    "div",
    "k-panel home-card",
    { role: "dialog", "aria-labelledby": "home-card-title" },
    el("header", "k-head", {}, el("h2", "k-title", { id: "home-card-title", text: `${took.name} is your home` })),
    el(
      "div",
      "k-body",
      {},
      el("p", "k-read", { text: tookWords(fresh) }),
      el("div", "home-card-acts", {}, button("gold", ["To my yard"], done)),
    ),
  );
}

/**
 * A home just taken: says so in a card, the same whether the chooser took it or it was taken where you
 * stand (`here.ts`), up until its button is pressed (`offering.told`); then `to`, which takes you to your
 * yard where the page is not on it yet. `fresh`, a yard started there.
 */
export function tellTook(took: Took, to: () => void, fresh: boolean): void {
  offering.took = took;
  offering.told = true;
  const shown: HTMLElement = tookCard(
    took,
    () => {
      sfx.close();
      shown.remove();
      offering.told = false;
      to();
    },
    fresh,
  );
  document.body.append(shown);
  sfx.open();
}

/** On the page that opened on a yard in the home just taken: says so, once, in a card. */
function sayTook(): void {
  const kept = keptText(TOOK, "tab");
  if (kept === null) return;
  keepText(TOOK, null, "tab");
  const took = readTook(kept);
  if (took === null || S.home.land.id !== took.leaf) return;
  tellTook(took, () => {}, false);
}

/** What decides whether a home is offered. */
export interface Offering {
  readonly open: boolean;
  readonly visiting: boolean;
  readonly alone: boolean;
  /** The id of the yard's land record; none for a yard on the guild land. */
  readonly landId: string | undefined;
}

/** What is offered: choosing a home (a yard on the guild land), moving it (a yard in its home), or nothing. */
export type Offer = "choose" | "move" | null;

/** What is offered for the country open and the player's own yard: by whether that yard names a land record of its own. */
export const offered = (o: Offering): Offer =>
  !o.open || o.visiting || o.alone ? null : o.landId === undefined ? "choose" : "move";

/**
 * Whether the page was opened to choose a home (`?home=choose`): by Guild Town's gate's card, or by the
 * Works' building on the capital's square (`square-press.ts`), for a member with no home. The chooser
 * opens at once, with no card first.
 */
export const chooseAsked = (href: string): boolean =>
  new URL(href, "http://page/").searchParams.get("home") === "choose";

/** Whether the card is shown as the page opens: never put off, or put off a day ago or more. */
export function cardDue(kept: string | null, now: number): boolean {
  const at = kept === null ? Number.NaN : Number(kept);
  return !Number.isFinite(at) || now - at >= AGAIN_MS || now < at;
}

/** The card over the yard: what this is, and the two ways out of it. */
function card(choose: () => void, later: () => void): HTMLElement {
  return el(
    "div",
    "k-panel home-card",
    { role: "dialog", "aria-labelledby": "home-card-title" },
    el("header", "k-head", {}, el("h2", "k-title", { id: "home-card-title", text: "Choose your home" })),
    el(
      "div",
      "k-body",
      {},
      el("p", "k-read", {
        text: "The country is open. Your yard will stand on a site of its own beside Guild Town, with everything in it, and anybody passing can see it run.",
      }),
      el("p", "k-read", { text: "Choose where it stands. You can look before you choose." }),
      el("div", "home-card-acts", {}, button("gold", ["Choose a site"], choose), button("wood", ["Later"], later)),
    ),
  );
}

/** Whether the letter of what the yard did while its owner was away is up, or is still to come. */
const reading = (): boolean => S.world.away !== null || !$("letter").hidden;

/** Offers a home where one is offered: the button now, and the card once the letter, if any, is put away. With no yard here, a home is offered where you stand instead (`here.ts`). */
export function offerHome(): void {
  sayTook();
  if (wander.yardless) return;
  const offer = offered({
    open: countryOpen(),
    visiting: S.visiting !== null,
    alone: S.alone,
    landId: S.home.land.id,
  });
  if (offer === null) return;
  const life = scope();
  const parts: { card: HTMLElement | null } = { card: null };
  const putAway = (): void => {
    parts.card?.remove();
    parts.card = null;
    offering.card = false;
  };
  const chooser = new Chooser({
    yard: () => S.home,
    member,
    save: saveForHome,
    housed: (took) => {
      homeButton.remove();
      putAway();
      if (took !== null) keepText(TOOK, JSON.stringify(took), "tab");
    },
  });
  offering.chooser = chooser;
  const choose = (): void => {
    putAway();
    chooser.show();
  };
  const words = offer === "move" ? "Move your home" : "Choose your home";
  const homeButton = button(
    offer === "move" ? "wood home-out" : "gold home-out",
    [yardIcon("home"), el("span", "words", { text: words })],
    choose,
  );
  homeButton.setAttribute("aria-label", words);
  tip(homeButton, words, () =>
    offer === "move"
      ? (staysWhy(S.home) ?? "Move your yard to another site, with everything in it. You can move once a day.")
      : "Choose the site in the country your yard will stand on.",
  );
  $("corner").prepend(homeButton);
  const asked = offer === "choose" && chooseAsked(outside.href());
  if (offer === "move" || !(asked || cardDue(keptText(KEPT), outside.now()))) return;
  offering.card = true;
  const show = (): void => {
    if (reading()) {
      life.after(500, show);
      return;
    }
    if (asked) {
      chooser.show();
      offering.card = false;
      return;
    }
    parts.card = card(choose, () => {
      keepText(KEPT, String(outside.now()));
      sfx.close();
      putAway();
    });
    document.body.append(parts.card);
    sfx.open();
  };
  show();
}
