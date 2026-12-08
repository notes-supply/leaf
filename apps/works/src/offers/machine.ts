/**
 * An offer on a card: the one machine behind every card that shows Leaf's word on something and does
 * one thing through Leaf at a time. An outpost site's offer (`outposts/offering.ts`: Leaf's word on its
 * town, a take) and a loading dock's "Send to…" (`sends/offering.ts`: where it may send, a route
 * joined) are each a kind of it (`OfferKind`): what is asked, what is done, and the words said.
 *
 * Its phases, and what each event does in each, are one table (`MOVES`); nothing else moves it.
 *
 * - none: no card is up and nothing is under way.
 * - card: a card is up and nothing is under way.
 * - busy: an act waits on Leaf (asked again while Leaf works it out) with its own card up. Pressed
 *   again, it starts nothing.
 * - busy, another card: an act waits with another card up. That card says something is under way, and
 *   offers nothing: one act at a time, from any card.
 * - busy, no card: an act waits and no card is up. Putting a card away during an act says in the feed
 *   that it is under way and that Leaf's answer will be said there.
 *
 * An act carries what its card showed (a price, the ends of a route), and Leaf refuses one whose terms
 * have moved since: what is shown is what is asked. A card with nothing from Leaf to act on does
 * nothing (`press unpriced`). An act's answer is said when it comes, whatever is open by then: on its
 * own card, a refusal stays under its buttons; otherwise the feed says it. Any answer makes what the
 * card up holds nothing, its buttons not offered, until it is asked again, because an act moves what
 * Leaf would say; so does a change from elsewhere (`anew`).
 *
 * Every ask of Leaf has a number of its own (`#ask` hands them out), and the card holds the number of
 * the one ask whose answer it will take: a card opened, what it holds let go, or a retry, each asks
 * anew, and every earlier answer is nothing from then on (`#answered` is the one place that compares).
 * A retry belongs to its ask (its own scope, `turns`): a newer ask, or the card put away, lets it go.
 */
import { layer } from "@sequoia-leaf/kit/dialog.ts";
import { type Scope, scope } from "@sequoia-leaf/kit/scope.ts";
import { sfx } from "@sequoia-leaf/kit/sound.ts";

import { feed } from "../ui/notes.ts";

/** The offer's phases. */
export type Phase = "none" | "card" | "busy" | "busy, another card" | "busy, no card";
/**
 * What happens to it: a card opened (`open its`, on what is under way), the card put away, a press of
 * what it offers (`press unpriced`, with nothing from Leaf to act on), and the act's answer.
 */
export type OfferEvent = "open" | "open its" | "close" | "press" | "press unpriced" | "done" | "not done";
/**
 * What an event does besides moving the phase:
 * - show: the new card up, Leaf asked about it; the card before let go.
 * - let go: the card put away, its asks with it.
 * - let go, tell: the same, and the feed says what is under way.
 * - act: Leaf asked to do what the card offered.
 * - done here: the act's card put away; the feed says it is done; the kind's after, told its card was up.
 * - done: the feed says it is done; the kind's after; a card up asks again.
 * - said here: Leaf's words under the act's card's buttons, and it asks again.
 * - said: the feed says Leaf's words; a card up asks again.
 */
export type OfferAct =
  "show" | "let go" | "let go, tell" | "act" | "done here" | "done" | "said here" | "said" | "none";
type Moves = Readonly<Record<OfferEvent, readonly [Phase, OfferAct]>>;

/** The offer's phases, and what each event does in each. */
export const MOVES: Readonly<Record<Phase, Moves>> = {
  none: {
    open: ["card", "show"],
    // Nothing is under way: no card is "its".
    "open its": ["card", "show"],
    close: ["none", "none"],
    press: ["none", "none"],
    "press unpriced": ["none", "none"],
    done: ["none", "none"],
    "not done": ["none", "none"],
  },
  card: {
    open: ["card", "show"],
    "open its": ["card", "show"],
    close: ["none", "let go"],
    press: ["busy", "act"],
    // Nothing from Leaf on the card to act on: its buttons are not offered.
    "press unpriced": ["card", "none"],
    done: ["card", "none"],
    "not done": ["card", "none"],
  },
  busy: {
    open: ["busy, another card", "show"],
    "open its": ["busy", "show"],
    close: ["busy, no card", "let go, tell"],
    press: ["busy", "none"],
    "press unpriced": ["busy", "none"],
    done: ["none", "done here"],
    "not done": ["card", "said here"],
  },
  "busy, another card": {
    open: ["busy, another card", "show"],
    "open its": ["busy", "show"],
    close: ["busy, no card", "let go, tell"],
    press: ["busy, another card", "none"],
    "press unpriced": ["busy, another card", "none"],
    done: ["card", "done"],
    "not done": ["card", "said"],
  },
  "busy, no card": {
    open: ["busy, another card", "show"],
    "open its": ["busy", "show"],
    close: ["busy, no card", "none"],
    press: ["busy, no card", "none"],
    "press unpriced": ["busy, no card", "none"],
    done: ["none", "done"],
    "not done": ["none", "said"],
  },
};

/**
 * A kind of offer: what a card is opened on (`S`), Leaf's word on it (`A`), what a press sends (`D`)
 * and Leaf's answer to it (`R`); how each is asked and asked again, and the words said.
 */
export interface OfferKind<S, A, D, R> {
  /** Whether two cards are of one thing: a card opened on what is under way is its own. */
  readonly same: (a: S, b: S) => boolean;
  readonly ask: (s: S) => Promise<A>;
  /** In how many seconds to ask again while Leaf works it out; null for an answer to keep. */
  readonly askAgain: (a: A) => number | null;
  readonly act: (s: S, d: D) => Promise<R>;
  readonly actAgain: (r: R) => number | null;
  /** What an act came to where it is not done: Leaf's words; null where it is done. */
  readonly failed: (r: R) => string | null;
  /** The feed's words: under way with its card put away, done, and not done (with Leaf's words). */
  readonly underWay: (s: S) => string;
  readonly done: (s: S) => string;
  readonly notDone: (s: S, words: string) => string;
  /** What follows an act done on `s` (Leaf's yard read again): `here` where its own card was up as it was done. */
  readonly after: (s: S | null, here: boolean) => Promise<void>;
}

/** What a card shows: what it is opened on, Leaf's word, what an act of it came to, and the act under way (any card's). */
export interface Shown<S, A> {
  readonly subject: S;
  readonly answer: A | null;
  readonly said: string | null;
  readonly busy: S | null;
}

/** Where the cards are drawn (`offerOnPage`): the card up (`at`, for the layer it stands in), drawn from what is shown, or put away. */
export interface OfferPage<S, A> {
  readonly at: () => HTMLElement | null;
  readonly draw: (shown: Shown<S, A> | null) => void;
}

/** A card up: what it is opened on, the number of the ask whose answer it takes, Leaf's word, and what an act of it came to. */
interface Card<S, A> {
  readonly subject: S;
  asking: number;
  answer: A | null;
  said: string | null;
}

/** What an event comes with: what is opened, the act under way as it came, Leaf's words on an act, and what a press sends. */
interface Told<S, D> {
  readonly opened: S | null;
  readonly busy: S | null;
  readonly words: string;
  readonly deal: D | null;
}

/** An offer: the card up, what is asked of Leaf, and the one act. One of each kind a page. */
export class Offer<S, A, D, R> {
  #phase: Phase = "none";
  #card: Card<S, A> | null = null;
  #busy: S | null = null;
  #asks = 0;
  #layered: (() => void) | null = null;
  readonly #kind: OfferKind<S, A, D, R>;
  readonly #page: OfferPage<S, A>;
  readonly #life = scope().child();
  /** The newest ask's scope, for its retry: closed by a newer ask or the card put away. */
  readonly #askLife = this.#life.turns();

  /** What each act does (`OfferAct`); an act's gives its end. */
  readonly #acts: Readonly<Record<OfferAct, (t: Told<S, D>) => Promise<void> | null>> = {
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
      if (t.busy !== null) feed(this.#kind.underWay(t.busy), "leaf");
      return null;
    },
    act: (t) => (this.#card === null || t.deal === null ? null : this.#acting(this.#card.subject, t.deal)),
    "done here": (t) => this.#done(t.busy, true),
    done: (t) => this.#done(t.busy, false),
    "said here": (t) => this.#said(t, true),
    said: (t) => this.#said(t, false),
    none: () => null,
  };

  constructor(kind: OfferKind<S, A, D, R>, page: OfferPage<S, A>) {
    this.#kind = kind;
    this.#page = page;
  }

  /** Where the offer stands. */
  get phase(): Phase {
    return this.#phase;
  }

  /** What the card up shows; null with none up. */
  get shown(): Shown<S, A> | null {
    const c = this.#card;
    return c === null ? null : { subject: c.subject, answer: c.answer, said: c.said, busy: this.#busy };
  }

  /** Opens a card on `s`, and Leaf asked about it. */
  open(s: S): void {
    const its = this.#busy !== null && this.#kind.same(this.#busy, s);
    void this.#go(its ? "open its" : "open", { opened: s });
  }

  /** Puts the card away; an act under way goes on, and its answer is said in the feed. */
  close(): void {
    void this.#go("close");
  }

  /** A press of what the card offers, sending `deal` (null: nothing from Leaf to act on), unless an act is under way. Gives the act's end, for tests. */
  press(deal: D | null): Promise<void> {
    return this.#go(deal === null ? "press unpriced" : "press", { deal }) ?? Promise.resolve();
  }

  /** The card up drawn again: what its subject shows has changed (an outpost site's land came, `outposts/offer.ts`). */
  redraw(): void {
    if (this.#card !== null) this.#redraw();
  }

  /** A change from elsewhere: what the card up holds is nothing until it is asked again. */
  anew(): void {
    this.#forget();
  }

  /** The card up holds nothing until it is asked again: its buttons not offered meanwhile. */
  #forget(): void {
    const card = this.#card;
    if (card === null) return;
    card.answer = null;
    this.#redraw();
    this.#ask();
  }

  /** An event: the phase it moves to, and what it does (`MOVES`). */
  #go(e: OfferEvent, given: { opened?: S; words?: string; deal?: D | null } = {}): Promise<void> | null {
    const [next, act] = MOVES[this.#phase][e];
    this.#phase = next;
    const { opened = null, words = "", deal = null } = given;
    return this.#acts[act]({ opened, busy: this.#busy, words, deal });
  }

  /** A new card up, Leaf asked about it; the card before let go, and its asks with it. */
  #show(subject: S): void {
    this.#card = { subject, asking: 0, answer: null, said: null };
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

  /** Asks Leaf about the card up, as the one ask whose answer it takes: a number of its own, every earlier ask's answer and retry nothing from now. */
  #ask(): void {
    const card = this.#card;
    if (card === null) return;
    const n = ++this.#asks;
    card.asking = n;
    const life = this.#askLife(n);
    void this.#kind.ask(card.subject).then((answer) => this.#answered(n, life, answer));
  }

  /** Ask `n`'s answer: taken only while it is the card up's newest ask; while Leaf works it out, asked anew in the seconds it says. */
  #answered(n: number, life: Scope, answer: A): void {
    const card = this.#card;
    if (card === null || card.asking !== n) return;
    card.answer = answer;
    this.#redraw();
    const again = this.#kind.askAgain(answer);
    if (again !== null) life.after(again * 1000, () => this.#ask());
  }

  /** The one act, sending what its card showed: Leaf asked, again while it works it out; its answer an event. */
  async #acting(subject: S, deal: D): Promise<void> {
    this.#busy = subject;
    if (this.#card !== null) this.#card.said = null;
    this.#redraw();
    const answer = await this.#answer(subject, deal);
    const failed = this.#kind.failed(answer);
    await (this.#go(failed === null ? "done" : "not done", { words: failed ?? "" }) ?? Promise.resolve());
  }

  /** Leaf's answer to an act, asked again (sending the same) after the seconds it says while it works it out. */
  async #answer(subject: S, deal: D): Promise<R> {
    const answer = await this.#kind.act(subject, deal);
    const again = this.#kind.actAgain(answer);
    if (again === null) return answer;
    await new Promise<void>((go) => this.#life.after(again * 1000, go));
    return this.#answer(subject, deal);
  }

  /**
   * Done: its card put away where it is up, said in the feed; a card still up asks again; then the kind's
   * after, of the card that was up for it (opened again on the same thing, maybe from elsewhere: its own
   * follow-up), else of the act's.
   */
  async #done(busy: S | null, here: boolean): Promise<void> {
    this.#busy = null;
    const of = here ? (this.#card?.subject ?? busy) : busy;
    if (here) {
      this.#letGo();
      sfx.close();
    }
    if (busy !== null) feed(this.#kind.done(busy), "gold");
    this.#redraw();
    this.#forget();
    await this.#kind.after(of, here);
  }

  /** Not done: Leaf's words under its card's buttons where it is up, else in the feed; the card up asked again. */
  #said(t: Told<S, D>, here: boolean): null {
    this.#busy = null;
    if (here && this.#card !== null) this.#card.said = t.words;
    else if (t.busy !== null) feed(this.#kind.notDone(t.busy, t.words), "coral");
    this.#redraw();
    this.#forget();
    return null;
  }

  #redraw(): void {
    this.#page.draw(this.shown);
  }
}
