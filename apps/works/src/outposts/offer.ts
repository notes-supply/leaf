/**
 * Taking an outpost (`docs/COUNTRY.md` 10; the owner's call 3: the offer is built once). A free home
 * site of a town open for outposts has a sign at its gate, "Outpost site" (`outpostSigns`, drawn with
 * the claimed sites' signs, `figure/out-draw.ts`); a press on it opens the site's offer, and the map's
 * builder opens the same offer from the Town rung (`offerOutpost`). The offer is the home offer's card
 * (`offerCard`, `home/here.ts`): whether the site is free, what its land is rich in (its town's two
 * things, `OUTPOST_SHARE` times a home's share of each, counted on the land Leaf made for it where the
 * page holds it), what the next outpost costs, and where one may not be taken now, Leaf's own words why.
 * Its gold button takes it: one Leaf call, asked again while Leaf makes the land; taken, Leaf's yard is
 * read again (`again`), and the outpost is yours where it stands.
 *
 * Giving one up is on its house's card (`kinds/house.ts`, `giveUpHere`): the rules' own refusal first
 * where it may not be (anything but its house standing on it), else Leaf's call, its refusal in its words.
 */
import { type DepositName, OUTPOST_SHARE, OUTPOST_THINGS, townNames } from "@sequoia-leaf/country";
import { giveUpRefusal, item, ITEM_INFO, type Land, type Place } from "@sequoia-leaf/factory";
import { layer } from "@sequoia-leaf/kit/dialog.ts";
import { el } from "@sequoia-leaf/kit/dom.ts";
import { coinsText, whole } from "@sequoia-leaf/kit/say.ts";
import { scope } from "@sequoia-leaf/kit/scope.ts";
import { sfx } from "@sequoia-leaf/kit/sound.ts";
import type { Plan } from "@sequoia-leaf/land";

import { gateSign } from "../art/gate-sign.ts";
import { countryside } from "../countryside.ts";
import { offerCard, offerOnPage } from "../home/here.ts";
import { fromCountry } from "../origin.ts";
import { S } from "../state.ts";
import { freesShown } from "../stills/drawn.ts";
import { feed } from "../ui/notes.ts";
import { again } from "../yard.ts";
import { type OutpostChoices, type Outposts, outpostsOn } from "./leaf.ts";

/** What a free outpost site's sign says. */
export const SIGN_WORDS = "Outpost site";
/** How far beside its gate a site's sign stands, in pixels, as a claimed site's does (`out-draw.ts`). */
const SIGN_BESIDE = 14;
/** What is said where Leaf could not be asked. */
const UNASKED = "Leaf could not be asked. Try again in a moment.";

/** The two things an outpost in a town is rich in; none for a town that takes no outposts (the capital). */
export const thingsOf = (layout: Plan, town: number): readonly [DepositName, DepositName] | null => {
  const t = layout.towns[town];
  return t === undefined ? null : OUTPOST_THINGS[t.kind];
};

/** A thing that lies in the ground, small, as a sentence names it: "ore", "star crystal". */
const thingName = (d: DepositName): string => (ITEM_INFO[item(d)]?.name ?? d).toLowerCase();

/** How many tiles of a land hold a thing. */
const tilesOf = (land: Land, d: DepositName): number => {
  const k = item(d);
  return land.deposit.reduce((n, v) => n + (v === k ? 1 : 0), 0);
};

/** What an outpost site's card is drawn from. */
export interface OutpostShown {
  readonly town: string;
  /** Its town's two things, and how many tiles of each its land holds where the page holds it. */
  readonly things: readonly [DepositName, DepositName] | null;
  readonly tiles: readonly [number, number] | null;
  /** Leaf's word on the town's sites as outposts, for this site: none until it has answered. */
  readonly choices: OutpostChoices | null;
  readonly site: number;
  readonly taking: boolean;
  /** What a take came to that was not a take: Leaf's refusal in its words, or that Leaf could not be asked. */
  readonly said: string | null;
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

/** What its land is rich in, against a home, with the tiles of each its land holds where the page holds it. */
function landLine(s: OutpostShown): HTMLElement | null {
  if (s.things === null) return null;
  const [a, b] = s.things.map(thingName);
  const rich = `Rich in ${a} and ${b}: ${OUTPOST_SHARE} times a home's share of each.`;
  const counted =
    s.tiles === null ? "" : ` Its land has ${whole(s.tiles[0])} tiles of ${a} and ${whole(s.tiles[1])} of ${b}.`;
  return el("p", "", {}, el("span", "k-dim", { text: "Land: " }), rich + counted);
}

/** The card's buttons: the gold one that takes the site, offered only where Leaf says it may be taken now, and Back. */
function buttons(may: boolean, taking: boolean, acts: OutpostActs): HTMLElement {
  const take = el("button", "k-btn gold wide choose-take", {
    type: "button",
    disabled: !may,
    onClick: () => acts.take(),
    text: taking ? "Taking it..." : "Take it as an outpost",
  });
  const back = el("button", "k-btn wood", { type: "button", onClick: () => acts.close(), text: "Back" });
  return el("div", "choose-acts", {}, take, back);
}

/** What Leaf's word on the town says of the site: whether it is free, the price, why not (Leaf's words, or what a take came to), and whether it may be taken now. */
function leafSays(s: OutpostShown): { free: boolean; price: number | null; why: string | null; may: boolean } {
  const c = s.choices?.is === "chosen" ? s.choices : null;
  if (c === null) return { free: false, price: null, why: s.said, may: false };
  const free = c.sites.find((x) => x.site === s.site)?.free ?? false;
  const why = s.said ?? (c.refused === null ? null : `${c.refused.message}.`);
  return { free, price: c.price, why, may: free && c.refused === null && !s.taking };
}

/** The card's words: whether it is free, what its land is rich in and its price; under them Leaf's word why not, and the buttons. */
export function outpostBody(s: OutpostShown, acts: OutpostActs): { body: HTMLElement[]; foot: HTMLElement[] } {
  const { free, price, why, may } = leafSays(s);
  const body: HTMLElement[] = [el("p", free ? "k-leafy" : "k-dim", { text: markOf(s) })];
  const land = landLine(s);
  if (land !== null) body.push(land);
  if (price !== null) body.push(el("p", "", {}, el("span", "k-dim", { text: "Price: " }), coinsText(price)));
  const foot: HTMLElement[] = why === null ? [] : [el("p", "k-coral choose-said", { text: why })];
  foot.push(buttons(may, s.taking, acts));
  return { body, foot };
}

/** An outpost site's card, on the page as the home offer's is. */
export function outpostCard(s: OutpostShown & { readonly acts: OutpostActs }): HTMLElement {
  const { body, foot } = outpostBody(s, s.acts);
  return offerCard(`A site in ${s.town}`, body, foot);
}

/** The offer of an outpost site: what is shown of it, asked of Leaf, and taken. One a page. */
export class OutpostOffer {
  #shown: OutpostShown | null = null;
  #town = 0;
  #asked = 0;
  #layered: (() => void) | null = null;
  readonly #leaf: Outposts;
  readonly #page = offerOnPage(outpostCard);
  readonly #life = scope().child();

  constructor(leaf: Outposts) {
    this.#leaf = leaf;
  }

  /** The site whose card is up, if any. */
  get site(): number | null {
    return this.#shown?.site ?? null;
  }

  /** Opens a site's offer: what is known of it now (`facts`, of the town numbered `town`), and Leaf asked about its town. */
  open(facts: Pick<OutpostShown, "site" | "town" | "things" | "tiles">, town: number): void {
    this.#shown = { ...facts, choices: null, taking: false, said: null };
    this.#town = town;
    this.#layered ??= layer(this.#page.at, () => this.close());
    sfx.open();
    this.#redraw();
    void this.#ask(town);
  }

  /** Puts the card away, but while a take is under way. */
  close(): void {
    if (this.#shown === null || this.#shown.taking) return;
    this.#shown = null;
    this.#layered?.();
    this.#layered = null;
    this.#page.draw(null);
  }

  /** Leaf asked about the town's sites; asked again in the seconds it says while it works them out. */
  async #ask(town: number): Promise<void> {
    const asking = ++this.#asked;
    const choices = await this.#leaf.choices(town);
    if (asking !== this.#asked || this.#shown === null) return;
    this.#shown = { ...this.#shown, choices };
    this.#redraw();
    if (choices.is === "coming") this.#life.after(choices.seconds * 1000, () => void this.#ask(town));
  }

  /** Leaf asked to take the site, and asked again after the seconds it says while it makes the land. */
  async #taking(site: number): Promise<Awaited<ReturnType<Outposts["take"]>>> {
    const answer = await this.#leaf.take(site);
    if (answer.is !== "coming") return answer;
    await new Promise<void>((go) => this.#life.after(answer.seconds * 1000, go));
    return this.#taking(site);
  }

  /** Takes the site: one press; taken, Leaf's yard read again; else Leaf's word why under the button. */
  async take(): Promise<void> {
    const s = this.#shown;
    if (s === null || s.taking) return;
    this.#shown = { ...s, taking: true, said: null };
    this.#redraw();
    const answer = await this.#taking(s.site);
    this.#shown = { ...s, taking: false };
    if (answer.is === "taken") {
      this.close();
      sfx.close();
      feed(`An outpost in ${s.town} is yours.`, "gold");
      await again();
      return;
    }
    const said =
      answer.is === "refused" ? `${answer.message}.` : answer.is === "shut" ? "The country is shut." : UNASKED;
    this.#shown = { ...this.#shown, said };
    this.#redraw();
    // The price and why not, as Leaf says them now.
    void this.#ask(this.#town);
  }

  #redraw(): void {
    const s = this.#shown;
    this.#page.draw(s === null ? null : { ...s, acts: { take: () => void this.take(), close: () => this.close() } });
  }
}

/** The page's offer, made the first time a site is offered. */
const page: { offer: OutpostOffer | null; leaf: Outposts } = { offer: null, leaf: outpostsOn() };

/**
 * Opens the offer of an outpost site: from its sign, and from the map's Town rung (the map's builder's).
 * What is known of it now: its town, its town's two things, and how many tiles of each its land holds,
 * where the page holds its land (`freesShown`).
 */
export function offerOutpost(site: number): void {
  const layout = countryside()?.region.region.layout;
  const p = layout?.siteKnown(site);
  if (layout === undefined || p === undefined) return;
  const things = thingsOf(layout, p.town);
  const land = freesShown().find((d) => d.tag === `free-${site}`)?.land;
  const tiles =
    things !== null && land !== undefined ? ([tilesOf(land, things[0]), tilesOf(land, things[1])] as const) : null;
  const town = townNames(layout.towns).get(p.town) ?? "the country";
  page.offer ??= new OutpostOffer(page.leaf);
  page.offer.open({ site, town, things, tiles }, p.town);
}

/** A free outpost site's sign: its site, and the foot of its post in the page's pixels. */
export interface OutpostSign {
  readonly site: number;
  readonly foot: Place;
}

/** The signs of the free outpost sites the page holds near the view (`freesShown`): home sites of towns that take outposts. */
export function outpostSigns(): readonly OutpostSign[] {
  const c = countryside();
  if (c === null || S.visiting !== null || S.alone) return [];
  const { layout } = c.region.region;
  return freesShown().flatMap((d): OutpostSign[] => {
    const n = Number(d.tag.slice("free-".length));
    const p = layout.siteKnown(n);
    if (p === undefined || p.gate === null || thingsOf(layout, p.town) === null) return [];
    return [{ site: n, foot: fromCountry(p.gate.x * 16 + 8 + SIGN_BESIDE, p.gate.y * 16 + 8 + 4) }];
  });
}

/** A press (`at`, the page's pixels) on a free outpost site's sign opens its offer: gives whether it was on one. */
export function pressedOffer(at: Place): boolean {
  const signs = outpostSigns();
  if (signs.length === 0) return false;
  const s = gateSign(SIGN_WORDS);
  const on = signs.find(
    (g) =>
      at.x >= g.foot.x - s.ax && at.x < g.foot.x - s.ax + s.c.width && at.y >= g.foot.y - s.ay && at.y < g.foot.y + 2,
  );
  if (on === undefined) return false;
  offerOutpost(on.site);
  return true;
}

/**
 * Gives up the outpost you stand in (its house's card, its second press): the rules' own refusal first,
 * said where it may not be given up (`giveUpRefusal`: anything but its house standing on it); else
 * Leaf's call, its refusal in its words; given up, Leaf's yard read again.
 */
export async function giveUpHere(say: (words: string) => void): Promise<void> {
  const site = S.world.site;
  if (site === null) return;
  const no = giveUpRefusal(S.home, site);
  if (no !== null) return say(`${no}.`);
  const answer = await page.leaf.giveUp(site);
  if (answer.is === "given") {
    feed("Your outpost is given up. Its land is free again.", "gold");
    await again();
    return;
  }
  say(answer.is === "refused" ? `${answer.message}.` : answer.is === "shut" ? "The country is shut." : UNASKED);
}
