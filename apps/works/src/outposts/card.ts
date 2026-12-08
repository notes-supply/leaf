/**
 * An outpost site's card (`offering.ts` keeps what it shows): the home offer's card (`offerCard`,
 * `home/here.ts`) with whether the site is free, what its land would bring you, in the rules' own
 * lines, one for each of its town's two things (`offerLines`: `outpostWords`, in your own numbers, on
 * the land Leaf made for it; "Looking at the land…" while the page gets that land, and where it truly
 * cannot, the thing and that how much is not known), what the next outpost costs, and where one may not
 * be taken now, why: Leaf's own words, or
 * another site being taken (one is taken at a time). Its gold button says the price it takes it for.
 */
import { type DepositName, OUTPOST_THINGS } from "@sequoia-leaf/country";
import { item, ITEM_INFO, type Land, outpostWords, type Yard } from "@sequoia-leaf/factory";
import { el } from "@sequoia-leaf/kit/dom.ts";
import { coinsText, whole } from "@sequoia-leaf/kit/say.ts";
import type { Plan } from "@sequoia-leaf/land";

import { offerCard } from "../home/here.ts";
import { fromHomeWords } from "../places.ts";
import type { OutpostChoices } from "./leaf.ts";

/** What is said where Leaf could not be asked. */
export const UNASKED = "Leaf could not be asked. Try again in a moment.";

/** The two things an outpost in a town is rich in; none for a town that takes no outposts (the capital). */
export const thingsOf = (layout: Plan, town: number): readonly [DepositName, DepositName] | null => {
  const t = layout.towns[town];
  return t === undefined ? null : OUTPOST_THINGS[t.kind];
};

/** Said in place of an offer's lines while the page gets the site's land (`offer.ts`). */
export const LOOKING = "Looking at the land…";

/** A thing's line where the site's land cannot be had: the thing, and that how much is not known. */
export const notKnown = (d: DepositName): string =>
  `${ITEM_INFO[item(d)]?.name ?? d}: how much this land holds is not known.`;

/**
 * What an outpost site's land would bring `home`, one line for each of its town's two things, in the
 * rules' own words, in your own numbers on its land (`outpostWords`): `looking` while the page gets
 * that land, and where it cannot (`null`), each thing and that how much is not known.
 */
export const offerLines = (
  home: Yard,
  land: Land | null | "looking",
  things: readonly DepositName[],
): readonly string[] =>
  land === "looking" ? [LOOKING] : land === null ? things.map(notKnown) : outpostWords(home, land, things);

/** What an outpost site's card is drawn from. */
export interface OutpostShown {
  readonly town: string;
  /** What its land would bring you, in the rules' own lines (`offerLines`): none for a town that takes no outposts. */
  readonly lines: readonly string[];
  /** Leaf's word on the town's sites as outposts, for this site: none until it has answered. */
  readonly choices: OutpostChoices | null;
  readonly site: number;
  /** The take waiting on Leaf, if any: this site's or another's (one is taken at a time). */
  readonly taking: Taking | null;
  /** What a take came to that was not a take: Leaf's refusal in its words, or that Leaf could not be asked. */
  readonly said: string | null;
}

/** A take waiting on Leaf: its site, and its town's name. */
export interface Taking {
  readonly site: number;
  readonly town: string;
}

/** What an outpost site's card's presses do. */
export interface OutpostActs {
  take(): void;
  close(): void;
}

/** Whether the site is free, yours or somebody's, as Leaf's list says; or that Leaf is being asked. */
function markOf(s: OutpostShown): string {
  const c = s.choices;
  if (c === null) return "Asking Leaf about this site.";
  if (c.is === "coming") return "Leaf is working this town's sites out. It is asked again in a moment.";
  if (c.is !== "chosen") return UNASKED;
  const mine = c.sites.find((x) => x.site === s.site);
  return mine === undefined || mine.free ? "Free" : mine.yours ? "Your outpost" : "Somebody's outpost or home";
}

/** The card's buttons: the gold one that takes the site and says its price, offered only where Leaf says it may be taken now, and Back. */
function buttons(may: boolean, taking: boolean, price: number | null, acts: OutpostActs): HTMLElement {
  const words = price === null ? "Take it as an outpost" : `Take it for ${whole(price)} Coins`;
  const take = el("button", "k-btn gold wide choose-take", {
    type: "button",
    disabled: !may,
    onClick: () => acts.take(),
    text: taking ? "Taking it..." : words,
  });
  const back = el("button", "k-btn wood", { type: "button", onClick: () => acts.close(), text: "Back" });
  return el("div", "choose-acts", {}, take, back);
}

/** Why the site may not be taken now: what a take of it came to, another site being taken, or Leaf's words. */
function whyNot(s: OutpostShown, refused: { readonly message: string } | null): string | null {
  if (s.said !== null) return s.said;
  if (s.taking !== null && s.taking.site !== s.site)
    return `A site in ${s.taking.town} is being taken. One is taken at a time.`;
  return refused === null ? null : `${refused.message}.`;
}

/** What Leaf's word on the town says of the site: whether it is free, the price, why not, and whether it may be taken now. */
function leafSays(s: OutpostShown): { free: boolean; price: number | null; why: string | null; may: boolean } {
  const c = s.choices?.is === "chosen" ? s.choices : null;
  if (c === null) return { free: false, price: null, why: whyNot(s, null), may: false };
  const free = c.sites.find((x) => x.site === s.site)?.free ?? false;
  return { free, price: c.price, why: whyNot(s, c.refused), may: free && c.refused === null && s.taking === null };
}

/** How long the drive to the site is from your home, as Leaf measured it (`fromHomeWords`): "About 10 minutes' drive from your home."; none where Leaf gave none. */
export function driveLine(s: Pick<OutpostShown, "choices" | "site">): string | null {
  const c = s.choices?.is === "chosen" ? s.choices : null;
  const drive = c?.sites.find((x) => x.site === s.site)?.drive ?? null;
  return drive === null ? null : fromHomeWords(drive);
}

/** The card's words: under the town's name how long the drive from your home is; whether it is free, what its land is rich in and its price; under them Leaf's word why not, and the buttons. */
export function outpostBody(s: OutpostShown, acts: OutpostActs): { body: HTMLElement[]; foot: HTMLElement[] } {
  const { free, price, why, may } = leafSays(s);
  const drive = driveLine(s);
  const body: HTMLElement[] = [
    ...(drive === null ? [] : [el("p", "k-dim", { text: drive })]),
    el("p", free ? "k-leafy" : "k-dim", { text: markOf(s) }),
  ];
  for (const line of s.lines) body.push(el("p", "", { text: line }));
  if (price !== null) body.push(el("p", "", {}, el("span", "k-dim", { text: "Price: " }), coinsText(price)));
  const foot: HTMLElement[] = why === null ? [] : [el("p", "k-coral choose-said", { text: why })];
  foot.push(buttons(may, s.taking?.site === s.site, price, acts));
  return { body, foot };
}

/** An outpost site's card, on the page as the home offer's is. */
export function outpostCard(s: OutpostShown & { readonly acts: OutpostActs }): HTMLElement {
  const { body, foot } = outpostBody(s, s.acts);
  return offerCard(`A site in ${s.town}`, body, foot);
}
