/**
 * The offer of an outpost site (`offer.ts` opens it from a sign and from the map's Town rung): the
 * offers' machine (`offers/machine.ts`) on a site, Leaf's word on its town (`choices`), and a take at
 * the price its card showed, which Leaf refuses once it has moved (a price shown is a price asked).
 * Its button says "Taking it..." while its take waits; another site's card says a site is being taken.
 * Taken with its card up, what opened it shows the site again, now yours (`Opened.taken`: the map's card,
 * "Your outpost", with Drive there).
 * Any take's answer, and an outpost given up (`anew`), leave the card up holding no choices until its
 * town is asked again: a take moves the price.
 */
import { offerOnPage } from "../home/here.ts";
import { MOVES as OFFER_MOVES, Offer, type OfferKind, type Phase, type Shown } from "../offers/machine.ts";
import { again } from "../yard.ts";
import { outpostCard, type OutpostShown, UNASKED } from "./card.ts";
import type { OutpostChoices, Outposts, OutpostTaking } from "./leaf.ts";

export { OFFER_MOVES as MOVES, type Phase };

/** What is known of a site when its offer opens. */
export type SiteFacts = Pick<OutpostShown, "site" | "town" | "lines">;

/** A site's offer opened: what is known of it, its town's number, and what follows its take done with its card up (`taken`: the map's card of the site, back, now yours). */
interface Opened {
  readonly facts: SiteFacts;
  readonly town: number;
  readonly taken: (() => void) | null;
}

/** What a take that was not taken came to, in Leaf's words. */
const notTaken = (a: OutpostTaking): string =>
  a.is === "refused" ? `${a.message}.` : a.is === "shut" ? "The country is shut." : UNASKED;

/** An outpost site's offer as a kind of offer: its town asked, a take at a price, and the feed's words. */
const outpostKind = (leaf: Outposts): OfferKind<Opened, OutpostChoices, number, OutpostTaking> => ({
  same: (a, b) => a.facts.site === b.facts.site,
  ask: (s) => leaf.choices(s.town),
  askAgain: (a) => (a.is === "coming" ? a.seconds : null),
  act: (s, price) => leaf.take(s.facts.site, price),
  actAgain: (r) => (r.is === "coming" ? r.seconds : null),
  failed: (r) => (r.is === "taken" ? null : notTaken(r)),
  underWay: (s) => `A site in ${s.facts.town} is being taken. Leaf's answer will be said here.`,
  done: (s) => `An outpost in ${s.facts.town} is yours.`,
  notDone: (s, words) => `A site in ${s.facts.town} was not taken. ${words}`,
  // Taken with its card up: once Leaf's yard is read again, what opened the offer shows the site, now yours.
  after: async (s, here) => {
    await again();
    if (here) s?.taken?.();
  },
});

/** What an outpost site's card shows, from the machine's: its site, its town's number, Leaf's choices, and the take under way. */
const outpostShown = (s: Shown<Opened, OutpostChoices>): OutpostShown & { readonly townNumber: number } => ({
  ...s.subject.facts,
  townNumber: s.subject.town,
  choices: s.answer,
  said: s.said,
  taking: s.busy === null ? null : { site: s.busy.facts.site, town: s.busy.facts.town },
});

/** The offer of an outpost site: the card up, what is asked of Leaf, and the one take. One a page. */
export class OutpostOffer {
  readonly #offer: Offer<Opened, OutpostChoices, number, OutpostTaking>;

  constructor(leaf: Outposts) {
    const page = offerOnPage(outpostCard);
    const acts = { take: () => void this.take(), close: () => this.close() };
    this.#offer = new Offer(outpostKind(leaf), {
      at: page.at,
      draw: (s) => page.draw(s === null ? null : { ...outpostShown(s), acts }),
    });
  }

  /** Where the offer stands. */
  get phase(): Phase {
    return this.#offer.phase;
  }

  /** The site whose card is up, if any. */
  get site(): number | null {
    return this.#offer.shown?.subject.facts.site ?? null;
  }

  /** What the card up shows, with its town's number; null with none up. */
  get shown(): (OutpostShown & { readonly townNumber: number }) | null {
    const s = this.#offer.shown;
    return s === null ? null : outpostShown(s);
  }

  /**
   * Opens a site's offer: what is known of it now (`facts`, of the town numbered `town`), and Leaf asked
   * about its town; `taken`, what follows its take done with its card up (the map's card of the site).
   */
  open(facts: SiteFacts, town: number, taken: (() => void) | null = null): void {
    this.#offer.open({ facts, town, taken });
  }

  /** Puts the card away; a take under way goes on, and its answer is said in the feed. */
  close(): void {
    this.#offer.close();
  }

  /** The card up drawn again, with what its site's facts say now (its land's lines came). */
  redraw(): void {
    this.#offer.redraw();
  }

  /** The card's gold button: takes its site at the price it shows, one press, unless a take is under way. Gives the take's end, for tests. */
  take(): Promise<void> {
    const c = this.#offer.shown?.answer;
    return this.#offer.press(c?.is === "chosen" ? c.price : null);
  }

  /** An outpost given up: the price moved, so the choices held are nothing until its town is asked again. */
  anew(): void {
    this.#offer.anew();
  }
}
