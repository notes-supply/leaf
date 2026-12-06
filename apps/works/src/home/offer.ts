/**
 * When a home is offered (`docs/COUNTRY.md` 3.12 and 11, "First time"): to the owner of a yard that
 * still stands on the guild land, while the country is open. They are shown a card the first time
 * the Works opens, which they may put off (it comes back a day later, not at every load), and a gold
 * button beside the way back to town that stays until a home is taken; either opens the chooser.
 *
 * Nothing of it is there for a yard with a home (it names its land's record), for a visitor, for a
 * review page's yard, or for anybody while the country is shut. The page knows the country is open
 * from Leaf's hello, which every page asks once as it opens (`countryOpen`): no request is made for
 * any of it until the player opens the chooser.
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
import { feed } from "../ui/notes.ts";
import { $, button, yardIcon } from "../ui/parts.ts";
import { Chooser, type Took } from "./chooser.ts";

/** Where the time the card was last put off is kept, beside the screen's other settings. */
export const KEPT = "works.home.v1";
/** How long a card put off stays away: a day. */
export const AGAIN_MS = 24 * 60 * 60 * 1000;

/** The chooser the page made, if a home is offered, and the home just taken: a review page reads them (`review/home-handles.ts`). */
export const offering: { chooser: Chooser | null; took: Took | null } = { chooser: null, took: null };

/** Where a home just taken is kept for the page that opens next, in this tab only. */
const TOOK = "works.home.took";

/** A home taken as kept: null for anything else. */
function readTook(text: string): Took | null {
  try {
    const v: unknown = JSON.parse(text);
    if (!isRecord(v) || typeof v.number !== "number" || typeof v.leaf !== "string") return null;
    return { number: v.number, shown: typeof v.shown === "string" ? v.shown : null, leaf: v.leaf };
  } catch {
    return null;
  }
}

/** On the page that opened on a yard in the home just taken: says so, once. */
function sayTook(): void {
  const kept = keptText(TOOK, "tab");
  if (kept === null) return;
  keepText(TOOK, null, "tab");
  const took = readTook(kept);
  if (took === null || S.world.land.id !== took.leaf) return;
  offering.took = took;
  feed(`Site ${whole(took.number)} is your home now.`);
}

/** What decides whether a home is offered. */
export interface Offering {
  readonly open: boolean;
  readonly visiting: boolean;
  readonly alone: boolean;
  /** The id of the yard's land record; none for a yard on the guild land. */
  readonly landId: string | undefined;
}

/** Whether a home is offered: the country open, the player's own yard, and that yard on the guild land (no record of its own). */
export const offered = (o: Offering): boolean => o.open && !o.visiting && !o.alone && o.landId === undefined;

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

/** Offers a home where one is offered: the button now, and the card once the letter, if any, is put away. */
export function offerHome(): void {
  sayTook();
  if (!offered({ open: countryOpen(), visiting: S.visiting !== null, alone: S.alone, landId: S.world.land.id })) return;
  const life = scope();
  const parts: { card: HTMLElement | null } = { card: null };
  const chooser = new Chooser({
    yard: () => S.world,
    housed: (took) => {
      homeButton.remove();
      parts.card?.remove();
      if (took !== null) keepText(TOOK, JSON.stringify(took), "tab");
    },
  });
  offering.chooser = chooser;
  const putAway = (): void => {
    parts.card?.remove();
    parts.card = null;
  };
  const choose = (): void => {
    putAway();
    chooser.show();
  };
  const homeButton = button(
    "gold home-out",
    [yardIcon("home"), el("span", "words", { text: "Choose your home" })],
    choose,
  );
  homeButton.setAttribute("aria-label", "Choose your home");
  tip(homeButton, "Choose your home", () => "Choose the site in the country your yard will stand on.");
  $("corner").prepend(homeButton);
  if (!cardDue(keptText(KEPT), outside.now())) return;
  const show = (): void => {
    if (reading()) {
      life.after(500, show);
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
