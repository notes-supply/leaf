/**
 * A loading dock's "Send to…" (`docs/COUNTRY.md` 10): the offers' machine (`offers/machine.ts`) on a
 * dock. Leaf is asked where it may send once the page's own commands are with Leaf (`drained`), so a
 * cart dock built a moment ago is in the answer; "Send here" joins a route to that yard's cart dock
 * (Leaf's call, its length the plan's). One route is joined at a time; its answer is said under its
 * card or in the feed; any answer leaves the card holding nothing until it is asked again.
 */
import { offerOnPage } from "../home/here.ts";
import { CARTS_WAIT_WORDS } from "../kinds/route-card.ts";
import { Offer, type OfferKind, type Phase, type Shown } from "../offers/machine.ts";
import { S } from "../state.ts";
import { again, drained } from "../yard.ts";
import { nameWords } from "../yours.ts";
import { type Dock, sameDock, sendsCard, type SendsShown, UNASKED } from "./card.ts";
import { type Joining, type RouteCalls, routesOn, type Sends, type SendYard } from "./leaf.ts";

/** What a join that was not made came to, in Leaf's words. */
const notJoined = (r: Joining): string =>
  r.is === "refused" ? `${r.message}.` : r.is === "shut" ? "The country is shut." : UNASKED;

/** A loading dock's "Send to…" as a kind of offer: where it may send asked, a route joined to a yard, and the feed's words. */
const sendKind = (calls: RouteCalls): OfferKind<Dock, Sends, SendYard, Joining> => ({
  same: sameDock,
  ask: async (d) => {
    await drained();
    return calls.sends(d.from, d.load);
  },
  askAgain: (a) => (a.is === "coming" ? a.seconds : null),
  act: (d, y) =>
    y.drop === null
      ? Promise.resolve({ is: "failed" })
      : calls.join({ from: d.from, load: d.load, to: y.site, drop: y.drop }),
  actAgain: (r) => (r.is === "coming" ? r.seconds : null),
  failed: (r) => (r.is === "joined" ? null : notJoined(r)),
  underWay: () => "A route is being joined. Leaf's answer will be said here.",
  done: () => `The route is joined. The first cart leaves in ${CARTS_WAIT_WORDS}.`,
  notDone: (_d, words) => `No route was joined. ${words}`,
  after: again,
});

/** A loading dock's "Send to…": the card up, where it may send asked of Leaf, and the one join. One a page. */
export class SendOffer {
  readonly #offer: Offer<Dock, Sends, SendYard, Joining>;
  readonly #nameOf: (site: number | null) => string;

  constructor(calls: RouteCalls, nameOf: (site: number | null) => string = nameWords) {
    this.#nameOf = nameOf;
    const page = offerOnPage(sendsCard);
    const acts = { send: (y: SendYard) => void this.send(y), close: () => this.close() };
    this.#offer = new Offer(sendKind(calls), {
      at: page.at,
      draw: (s) => page.draw(s === null ? null : { ...this.#shown(s), acts }),
    });
  }

  /** Where the offer stands. */
  get phase(): Phase {
    return this.#offer.phase;
  }

  /** What the card up shows; null with none up. */
  get shown(): SendsShown | null {
    const s = this.#offer.shown;
    return s === null ? null : this.#shown(s);
  }

  /** Opens a loading dock's "Send to…", and Leaf asked where it may send. */
  open(dock: Dock): void {
    this.#offer.open(dock);
  }

  /** Puts the card away; a join under way goes on, and its answer is said in the feed. */
  close(): void {
    this.#offer.close();
  }

  /** "Send here" on a yard: joins a route to its cart dock, unless a join is under way. Gives the join's end, for tests. */
  send(yard: SendYard): Promise<void> {
    const offered = this.#offer.shown?.answer;
    const listed = offered?.is === "sends" && offered.yards.includes(yard) && yard.drop !== null;
    return this.#offer.press(listed ? yard : null);
  }

  #shown(s: Shown<Dock, Sends>): SendsShown {
    return { dock: s.subject, sends: s.answer, said: s.said, busy: s.busy, nameOf: this.#nameOf };
  }
}

/** The page's "Send to…", made the first time a dock's is opened. */
const page: { offer: SendOffer | null; calls: RouteCalls } = { offer: null, calls: routesOn() };

/** Opens "Send to…" for the loading dock on tile (`x`, `y`) of the yard you build in (its card's button). */
export function sendFrom(x: number, y: number): void {
  page.offer ??= new SendOffer(page.calls);
  const from = S.world.site;
  page.offer.open({ from, load: { x, y }, name: nameWords(from) });
}
