import { layer } from "@sequoia-leaf/kit/dialog.ts";
/**
 * Taking a home where you stand. Out in the country with no
 * yard there (`wander.ts`), standing on a free home site of the capital's that holds your yard, the
 * country's bar offers it (`ui/abroad.ts`): "Make Fox Meadow your home", or with no yard at all "Start
 * your yard here". The offer opens the site's card, which is the chooser's own (`panel.ts`'s
 * `siteBody`): what it says of the site, the rule about moving, and its gold button. The take is the
 * chooser's too (`take.ts`, `choosing.ts`): the same Leaf call, the same refusals in the same words. A
 * member with no yard has their first started on the site by that call. Once it is taken, the page
 * becomes a yard on its site where you stand (`settled`).
 *
 * The chooser stays the other way in, for a yard on the guild land opened in the Works (`offer.ts`).
 */
import { el } from "@sequoia-leaf/kit/dom.ts";
import { outside } from "@sequoia-leaf/kit/net.ts";
import type { Scope } from "@sequoia-leaf/kit/scope.ts";
import { sfx } from "@sequoia-leaf/kit/sound.ts";
import type { Parcel } from "@sequoia-leaf/land";

import { type CountryRegion, fetchPart, type PartsNet } from "../country.ts";
import type { Took } from "./chooser.ts";
import { type Choosing, type Event, STARTING, step, takeable } from "./choosing.ts";
import { type Acts, type Shown, siteBody, siteName } from "./panel.ts";
import { CAPITAL, type Homes } from "./routes.ts";
import { type Mark, marksOf, type SiteFacts, type TownMap } from "./sites.ts";
import { takeSite } from "./take.ts";
import { factsOf, shownSites, townMapOf } from "./town.ts";

/** What the bar offers where you stand: the site, the words of its button, and whether a take of it is under way. */
export interface Offered {
  readonly site: SiteFacts;
  readonly words: string;
  readonly taking: boolean;
}

/** The offer's words: making the site your home, or with no yard at all starting one there. */
export const offerWords = (name: string, yard: boolean): string =>
  yard ? `Make ${name} your home` : "Start your yard here";

/** What the offer where you stand needs: Leaf's routes, the country, the page's life, and what the page does once a site is taken. */
export interface HereHooks {
  readonly homes: Homes;
  readonly country: CountryRegion;
  readonly life: Scope;
  /**
   * The site is taken (its number and name, and its land record `leaf`; `fresh`, a first yard started
   * there), or Leaf says you have a home already (`null`).
   */
  settled(took: Took | null, fresh: boolean): void;
  /** The site's card as it now stands, or none (put away): the page draws it (`hereCard`). */
  card(card: HereCard | null): void;
  /** The card's element while it is up: what Tab goes round in (`layer`, the kit's). */
  readonly cardAt?: () => HTMLElement | null;
}

/** The site's card: the site, what the chooser's card is shown from, and what its presses do. */
export interface HereCard {
  readonly site: SiteFacts;
  readonly shown: Shown;
  readonly acts: Acts;
}

/**
 * A site offered on the page, as a card: its name over what is said of it and its buttons. The one card
 * for every site offered, a home's (`hereCard`) and an outpost's (`outposts/offer.ts`).
 */
export function offerCard(title: string, body: readonly HTMLElement[], foot: readonly HTMLElement[]): HTMLElement {
  return el(
    "div",
    "k-panel home-card here-card",
    { role: "dialog", "aria-labelledby": "here-card-title" },
    el("header", "k-head", {}, el("h2", "k-title", { id: "here-card-title", text: title })),
    el("div", "k-body k-scroll", {}, ...body),
    el("footer", "here-foot", {}, ...foot),
  );
}

/** The site's card on the page: the chooser's words for the site under its name (`siteBody`). */
export function hereCard(c: HereCard): HTMLElement {
  const { body, foot } = siteBody(c.site, c.shown, c.acts);
  return offerCard(siteName(c.site), body, foot);
}

/** Draws the site's card on the page as it changes, and puts it away: the page's `card` hook. */
export const cardOnPage = (): { draw: (card: HereCard | null) => void; at: () => HTMLElement | null } =>
  offerOnPage(hereCard);

/** Draws a site's offer on the page as it changes (made by `make`), and puts it away. */
export function offerOnPage<C>(make: (c: C) => HTMLElement): {
  draw: (card: C | null) => void;
  at: () => HTMLElement | null;
} {
  const up: { el: HTMLElement | null } = { el: null };
  const draw = (card: C | null): void => {
    if (card === null) {
      if (up.el !== null) sfx.close();
      up.el?.remove();
      up.el = null;
      return;
    }
    const made = make(card);
    if (up.el === null) {
      sfx.open();
      document.body.append(made);
    } else up.el.replaceWith(made);
    up.el = made;
  };
  return { draw, at: () => up.el };
}

export class Here {
  #c: Choosing = STARTING;
  /** The capital's far map, once asked (null where it did not come), and the sites' facts once its part has come. */
  #map: TownMap | null | undefined = undefined;
  #facts: { readonly larger: number; readonly byId: ReadonlyMap<number, SiteFacts> } | null = null;
  /** Whether you have a yard at all, as Leaf last said (none until it has): taking moves it, where with none it starts one. */
  #yard: boolean | null = null;
  /** How many times Leaf has been asked: an answer to an older asking than the newest is let go. */
  #asked = 0;
  /** Puts the card's layer away (the kit's `layer`: Escape puts the newest away); none while the card is down. */
  #layered: (() => void) | null = null;
  /** Whether the site's card is up. */
  #up = false;
  readonly #hooks: HereHooks;

  constructor(hooks: HereHooks) {
    this.#hooks = hooks;
  }

  /** The state as the chooser's own steps move it (`choosing.ts`). */
  get choosing(): Choosing {
    return this.#c;
  }

  /** Asks Leaf which sites you may take and who has which, and fetches the capital's far map for the sites' names. */
  async open(net: PartsNet): Promise<void> {
    const capital = this.#hooks.country.region.layout.towns[CAPITAL];
    const bytes = capital === undefined ? null : await fetchPart(net, "map-town");
    this.#map = capital === undefined ? null : townMapOf(capital, bytes);
    await this.#ask();
  }

  /** Asks Leaf again: as it opens, after a refusal, and when it says to while it works the sites out. */
  async #ask(): Promise<void> {
    const { homes, life } = this.#hooks;
    const asking = ++this.#asked;
    const [choices, claims] = await Promise.all([homes.choices(CAPITAL), homes.claims(CAPITAL)]);
    // Asked again meanwhile: the newer answer is the one to go by, whichever comes back first.
    if (asking !== this.#asked) return;
    if (choices.is === "chosen") this.#yard = choices.yard;
    this.#do({ do: "claims", claims });
    this.#do({ do: "choices", answer: choices, now: outside.now() });
    const again = this.#c.again;
    if (again !== null) life.after(again * 1000, () => void this.#ask());
  }

  #do(e: Event): void {
    const was = this.#c;
    this.#c = step(this.#c, e);
    if (this.#c === was) return;
    if (this.#c.ask && !was.ask) {
      this.#c = step(this.#c, { do: "asked" });
      void this.#ask();
    }
    // Leaf says you have a home already (taken on another page): the page opens again, by the square.
    if (this.#c.stage.is === "home" && was.stage.is !== "home") this.#hooks.settled(null, false);
    this.#redraw();
  }

  /**
   * What the plan says of the sites the chooser shows this player (`shownSites`): the capital's home
   * sites, and the larger ones Leaf offers a yard few home sites hold, each once its part is known.
   * Worked out again when more of them are.
   */
  #factsNow(): ReadonlyMap<number, SiteFacts> | null {
    const { country } = this.#hooks;
    const { layout } = country.region;
    if (this.#map === undefined || layout.townPartKnown(CAPITAL) === undefined) return null;
    const known = (n: number): Parcel | undefined => layout.siteKnown(n);
    const larger = (this.#c.choices ?? []).filter((c) => c.kind === "second" && known(c.site) !== undefined).length;
    if (this.#facts !== null && this.#facts.larger === larger) return this.#facts.byId;
    const sites = shownSites(layout.homes(CAPITAL), this.#c.choices, known);
    this.#facts = { larger, byId: factsOf(country, this.#map, sites).byId };
    return this.#facts.byId;
  }

  /**
   * What the bar offers on a tile of the country: the free home site of the capital's under it that
   * holds your yard (or the one being taken), with its button's words; null for none. Stepping off the
   * site puts its card away.
   */
  offerAt(tx: number, ty: number): Offered | null {
    const p = this.#hooks.country.region.layout.siteAt(tx, ty);
    const f = p === undefined ? undefined : this.#factsNow()?.get(p.n);
    const taking = f !== undefined && this.#c.stage.is === "taking" && this.#c.stage.site === f.site;
    if (f === undefined || !(taking || takeable(this.#c, f.site))) {
      // Off the site its card is about, the card goes; on it, it stays with what it says (a refusal, say).
      if (this.#c.stage.is === "looking" && p?.n !== this.#c.picked) this.close();
      return null;
    }
    return { site: f, words: offerWords(siteName(f), this.#yard === true), taking };
  }

  /** Opens the site's card: the chooser's words for it, and its gold button. */
  show(site: number): void {
    this.#up = true;
    this.#layered ??= layer(this.#hooks.cardAt ?? (() => null), () => this.close());
    this.#do({ do: "pick", site });
    this.#redraw();
  }

  /** Puts the card away, while nothing is under way. */
  close(): void {
    if (!this.#up || this.#c.stage.is === "taking") return;
    this.#down();
    this.#do({ do: "pick", site: null });
  }

  /** The card and its layer put away. */
  #down(): void {
    this.#up = false;
    this.#layered?.();
    this.#layered = null;
    this.#hooks.card(null);
  }

  /** The card as the state stands, while it is up. */
  #redraw(): void {
    const facts = this.#factsNow();
    const f = this.#c.picked === null ? undefined : facts?.get(this.#c.picked);
    if (!this.#up || facts === null || f === undefined) return;
    this.#hooks.card({
      site: f,
      shown: this.#shown(facts),
      acts: {
        pick: (site) => (site === null ? this.close() : this.#do({ do: "pick", site })),
        take: () => void this.take(),
      },
    });
  }

  /** The marks of the sites: no yard of yours is on this page, so a site that does not hold it is not offered here, and what is said of one is never read. */
  #marks(facts: ReadonlyMap<number, SiteFacts>): Map<number, Mark> {
    return marksOf([...facts.values()], this.#c.choices, this.#c.claims, { w: 0, h: 0 });
  }

  /** The capital's sites and their marks for the signpost on the square (`signpost.ts`): none known yet, or no marks while Leaf works them out. */
  homes(): { readonly facts: readonly SiteFacts[]; readonly marks: ReadonlyMap<number, Mark> | null } {
    const facts = this.#factsNow();
    if (facts === null) return { facts: [], marks: null };
    return { facts: [...facts.values()], marks: this.#c.choices === null ? null : this.#marks(facts) };
  }

  /** What the chooser's card is shown from: its state, the sites and their marks; no land drawn, as no yard of yours is on this page. */
  #shown(facts: ReadonlyMap<number, SiteFacts>): Shown {
    const c = this.#c;
    return {
      c,
      facts,
      marks: this.#marks(facts),
      suggestions: [],
      friend: { typed: "", found: null },
      preview: null,
      picture: null,
      now: outside.now(),
      owned: 0,
      stays: null,
      // Only a site's card is shown here, never the list that says where else homes are taken.
      others: [],
    };
  }

  /** Takes the site pressed (the card's gold button), as the chooser does (`take.ts`): no yard of yours is on this page, so there is none to save first. */
  async take(): Promise<void> {
    const { homes, life } = this.#hooks;
    await takeSite({
      save: async () => ({ saved: true, letGo: () => {} }),
      take: (site) => homes.take(site),
      wait: (seconds) => new Promise<void>((go) => life.after(seconds * 1000, go)),
      now: () => this.#c,
      do: (e) => this.#do(e),
    });
    const { stage } = this.#c;
    if (stage.is !== "taken") return;
    this.#down();
    const f = this.#facts?.byId.get(stage.site);
    const took = { number: f?.number ?? 0, name: f?.name ?? "The site", shown: null, leaf: stage.land };
    this.#hooks.settled(took, this.#yard === false);
  }
}
