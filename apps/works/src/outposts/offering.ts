import { layer } from "@sequoia-leaf/kit/dialog.ts";
/**
 * The offer of an outpost site (`offer.ts` opens it from a sign and from the map's Town rung): which
 * site's card is up, what Leaf is asked about its town, and the one take waiting on Leaf. One a page.
 *
 * Its phases, and what each event does in each, are one table (`MOVES`); nothing else moves it.
 *
 * - none: no card is up and nothing is being taken.
 * - card: a site's card is up and nothing is being taken.
 * - taking: a take waits on Leaf (asked again while Leaf makes the land) with its own site's card up.
 *   Its button says "Taking it..."; pressed again, it starts nothing.
 * - taking, another card: a take waits with another site's card up. That card says a site is being
 *   taken, and its button is not offered: one take at a time, from any sign or card.
 * - taking, no card: a take waits and no card is up. Putting a card away during a take says in the
 *   feed that it is being taken and that Leaf's answer will be said there.
 *
 * A take carries the price its card showed, and Leaf refuses one that has moved since, saying what it
 * is now: a price shown is a price asked. A card with no price from Leaf takes nothing (`press
 * unpriced`). A take's answer is said when it comes, whatever is open by then. On its own site's card,
 * a refusal stays under the button. Otherwise the feed says it. Any answer makes the choices the card
 * up holds nothing, its button not offered, until its town is asked again, because a take moves the
 * price; so does an outpost given up (`anew`).
 *
 * Every ask of Leaf about the card's town has a number of its own (`#ask` hands them out), and the
 * card holds the number of the one ask whose answer it will take: a card opened, choices let go after
 * a take or an outpost given up, or a retry, each asks anew, and every earlier answer is nothing from
 * then on (`#answered` is the one place that compares). A retry belongs to its ask (its own scope,
 * `turns`): a newer ask, or the card put away, lets it go.
 */
import { type Scope, scope } from "@sequoia-leaf/kit/scope.ts";
import { sfx } from "@sequoia-leaf/kit/sound.ts";

import { offerOnPage } from "../home/here.ts";
import { feed } from "../ui/notes.ts";
import { again } from "../yard.ts";
import { outpostCard, type OutpostShown, type Taking, UNASKED } from "./card.ts";
import type { OutpostChoices, Outposts, OutpostTaking } from "./leaf.ts";

/** The offer's phases. */
export type Phase = "none" | "card" | "taking" | "taking, another card" | "taking, no card";
/**
 * What happens to it: a site's offer opened (`open its`, the site being taken), the card put away,
 * its gold button pressed (`press unpriced`, with no price from Leaf on the card), and the take's answer.
 */
export type OfferEvent = "open" | "open its" | "close" | "press" | "press unpriced" | "taken" | "not taken";
/**
 * What an event does besides moving the phase:
 * - show: the new card up, its town asked; the card before let go.
 * - let go: the card put away, its asks with it.
 * - let go, tell: the same, and the feed says a site is being taken.
 * - take: Leaf asked to take the card's site.
 * - yours here: the take's card put away; the feed says the outpost is yours; Leaf's yard read again.
 * - yours: the feed says the outpost is yours; Leaf's yard read again; a card up asks its town again.
 * - said here: Leaf's words under the take's card's button, and its town asked again.
 * - said: the feed says Leaf's words; a card up asks its town again.
 */
export type OfferAct =
  "show" | "let go" | "let go, tell" | "take" | "yours here" | "yours" | "said here" | "said" | "none";
type Moves = Readonly<Record<OfferEvent, readonly [Phase, OfferAct]>>;

/** The offer's phases, and what each event does in each. */
export const MOVES: Readonly<Record<Phase, Moves>> = {
  none: {
    open: ["card", "show"],
    // Nothing is being taken: no site is "its".
    "open its": ["card", "show"],
    close: ["none", "none"],
    press: ["none", "none"],
    "press unpriced": ["none", "none"],
    taken: ["none", "none"],
    "not taken": ["none", "none"],
  },
  card: {
    open: ["card", "show"],
    "open its": ["card", "show"],
    close: ["none", "let go"],
    press: ["taking", "take"],
    // No price from Leaf on the card, nothing to take it at: its button is not offered.
    "press unpriced": ["card", "none"],
    taken: ["card", "none"],
    "not taken": ["card", "none"],
  },
  taking: {
    open: ["taking, another card", "show"],
    "open its": ["taking", "show"],
    close: ["taking, no card", "let go, tell"],
    press: ["taking", "none"],
    "press unpriced": ["taking", "none"],
    taken: ["none", "yours here"],
    "not taken": ["card", "said here"],
  },
  "taking, another card": {
    open: ["taking, another card", "show"],
    "open its": ["taking", "show"],
    close: ["taking, no card", "let go, tell"],
    press: ["taking, another card", "none"],
    "press unpriced": ["taking, another card", "none"],
    taken: ["card", "yours"],
    "not taken": ["card", "said"],
  },
  "taking, no card": {
    open: ["taking, another card", "show"],
    "open its": ["taking", "show"],
    close: ["taking, no card", "none"],
    press: ["taking, no card", "none"],
    "press unpriced": ["taking, no card", "none"],
    taken: ["none", "yours"],
    "not taken": ["none", "said"],
  },
};

/** What is known of a site when its offer opens. */
export type SiteFacts = Pick<OutpostShown, "site" | "town" | "things" | "tiles">;

/** A site's offer opened: what is known of it, and its town's number. */
interface Opened {
  readonly facts: SiteFacts;
  readonly town: number;
}

/** What an event comes with: the site opened, the take under way as it came, and Leaf's words on a take. */
interface Told {
  readonly opened: Opened | null;
  readonly take: Taking | null;
  readonly words: string;
}

/** A card up: its site and its town's number, the number of the ask whose answer it takes, Leaf's word on that town, and what a take of it came to. */
interface Card {
  readonly opened: Opened;
  asking: number;
  choices: OutpostChoices | null;
  said: string | null;
}

/** What a take that was not taken came to, in Leaf's words. */
const notTaken = (a: OutpostTaking): string =>
  a.is === "refused" ? `${a.message}.` : a.is === "shut" ? "The country is shut." : UNASKED;

/** The offer of an outpost site: the card up, what is asked of Leaf, and the one take. One a page. */
export class OutpostOffer {
  #phase: Phase = "none";
  #card: Card | null = null;
  #take: Taking | null = null;
  #asks = 0;
  #layered: (() => void) | null = null;
  readonly #leaf: Outposts;
  readonly #page = offerOnPage(outpostCard);
  readonly #life = scope().child();
  /** The newest ask's scope, for its retry: closed by a newer ask or the card put away. */
  readonly #askLife = this.#life.turns();

  /** What each act does (`OfferAct`); a take's gives its end. */
  readonly #acts: Readonly<Record<OfferAct, (t: Told) => Promise<void> | null>> = {
    show: (t) => {
      if (t.opened !== null) this.#show(t.opened);
      return null;
    },
    "let go": () => {
      this.#letGo();
      return null;
    },
    "let go, tell": (t) => {
      this.#letGo();
      if (t.take !== null) feed(`A site in ${t.take.town} is being taken. Leaf's answer will be said here.`, "leaf");
      return null;
    },
    take: () => {
      const price = this.#price();
      return this.#card === null || price === null ? null : this.#taking(this.#card.opened.facts, price);
    },
    "yours here": (t) => this.#yours(t.take, true),
    yours: (t) => this.#yours(t.take, false),
    "said here": (t) => this.#said(t, true),
    said: (t) => this.#said(t, false),
    none: () => null,
  };

  constructor(leaf: Outposts) {
    this.#leaf = leaf;
  }

  /** Where the offer stands. */
  get phase(): Phase {
    return this.#phase;
  }

  /** The site whose card is up, if any. */
  get site(): number | null {
    return this.#card?.opened.facts.site ?? null;
  }

  /** What the card up shows, with its town's number; null with none up. */
  get shown(): (OutpostShown & { readonly townNumber: number }) | null {
    const c = this.#card;
    if (c === null) return null;
    return { ...c.opened.facts, townNumber: c.opened.town, choices: c.choices, said: c.said, taking: this.#take };
  }

  /** Opens a site's offer: what is known of it now (`facts`, of the town numbered `town`), and Leaf asked about its town. */
  open(facts: SiteFacts, town: number): void {
    void this.#go(this.#take?.site === facts.site ? "open its" : "open", { facts, town });
  }

  /** Puts the card away; a take under way goes on, and its answer is said in the feed. */
  close(): void {
    void this.#go("close");
  }

  /** The card's gold button: takes its site at the price it shows, one press, unless a take is under way. Gives the take's end, for tests. */
  take(): Promise<void> {
    return this.#go(this.#price() === null ? "press unpriced" : "press") ?? Promise.resolve();
  }

  /** An outpost given up: the price moved, so the choices held are nothing until its town is asked again. */
  anew(): void {
    this.#forget();
  }

  /** The price the card up shows, as Leaf last said it; none while it has said none. */
  #price(): number | null {
    const c = this.#card?.choices;
    return c?.is === "chosen" ? c.price : null;
  }

  /** The card up holds no choices until its town is asked again: its button not offered meanwhile. */
  #forget(): void {
    const card = this.#card;
    if (card === null) return;
    card.choices = null;
    this.#redraw();
    this.#ask();
  }

  /** An event: the phase it moves to, and what it does (`MOVES`). */
  #go(e: OfferEvent, opened: Opened | null = null, words = ""): Promise<void> | null {
    const [next, act] = MOVES[this.#phase][e];
    this.#phase = next;
    return this.#acts[act]({ opened, take: this.#take, words });
  }

  /** A new card up, its town asked; the card before let go, and its asks with it. */
  #show(opened: Opened): void {
    this.#card = { opened, asking: 0, choices: null, said: null };
    this.#layered ??= layer(this.#page.at, () => this.close());
    sfx.open();
    this.#redraw();
    this.#ask();
  }

  /** The card put away, its asks and their retries with it. */
  #letGo(): void {
    this.#card = null;
    this.#askLife(null).close();
    this.#layered?.();
    this.#layered = null;
    this.#page.draw(null);
  }

  /** Asks Leaf about the card up's town, as the one ask whose answer it takes: a number of its own, every earlier ask's answer and retry nothing from now. */
  #ask(): void {
    const card = this.#card;
    if (card === null) return;
    const n = ++this.#asks;
    card.asking = n;
    const life = this.#askLife(n);
    void this.#leaf.choices(card.opened.town).then((choices) => this.#answered(n, life, choices));
  }

  /** Ask `n`'s answer: taken only while it is the card up's newest ask; while Leaf works the town out, asked anew in the seconds it says. */
  #answered(n: number, life: Scope, choices: OutpostChoices): void {
    const card = this.#card;
    if (card === null || card.asking !== n) return;
    card.choices = choices;
    this.#redraw();
    if (choices.is === "coming") life.after(choices.seconds * 1000, () => this.#ask());
  }

  /** The one take, at the price its card showed: Leaf asked to take the site, again while it makes the land; its answer an event. */
  async #taking(facts: SiteFacts, price: number): Promise<void> {
    this.#take = { site: facts.site, town: facts.town };
    if (this.#card !== null) this.#card.said = null;
    this.#redraw();
    const answer = await this.#answer(facts.site, price);
    const taken = answer.is === "taken";
    await (this.#go(taken ? "taken" : "not taken", null, taken ? "" : notTaken(answer)) ?? Promise.resolve());
  }

  /** Leaf's answer to a take, asked again (at the same price) after the seconds it says while it makes the land. */
  async #answer(site: number, price: number): Promise<OutpostTaking> {
    const answer = await this.#leaf.take(site, price);
    if (answer.is !== "coming") return answer;
    await new Promise<void>((go) => this.#life.after(answer.seconds * 1000, go));
    return this.#answer(site, price);
  }

  /** Taken: its card put away where it is up, said in the feed; a card still up asks its town again (the price moved); Leaf's yard read again. */
  async #yours(take: Taking | null, here: boolean): Promise<void> {
    this.#take = null;
    if (here) {
      this.#letGo();
      sfx.close();
    }
    if (take !== null) feed(`An outpost in ${take.town} is yours.`, "gold");
    this.#redraw();
    this.#forget();
    await again();
  }

  /** Not taken: Leaf's words under its card's button where it is up, else in the feed; the card up's town asked again. */
  #said(t: Told, here: boolean): null {
    this.#take = null;
    if (here && this.#card !== null) this.#card.said = t.words;
    else if (t.take !== null) feed(`A site in ${t.take.town} was not taken. ${t.words}`, "coral");
    this.#redraw();
    this.#forget();
    return null;
  }

  #redraw(): void {
    const s = this.shown;
    this.#page.draw(s === null ? null : { ...s, acts: { take: () => void this.take(), close: () => this.close() } });
  }
}
