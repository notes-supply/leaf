/**
 * A loading dock's "Send to…" card (`offering.ts` keeps what it shows): the home offer's card
 * (`offerCard`, `home/here.ts`) with what a cart carries and that a route comes with its first carts,
 * and each of your other yards as Leaf says it: its name, the road's length and a cart's time there
 * and back, and "Send here"; or Leaf's words why not ("Build a cart dock there first"). Why the dock
 * may send nowhere, or that another route is being joined, is said under them; one route is joined at
 * a time.
 */
import { CARTS_FIRST } from "@sequoia-leaf/factory";
import { el } from "@sequoia-leaf/kit/dom.ts";
import { tilesText, timeText, whole } from "@sequoia-leaf/kit/say.ts";

import { offerCard } from "../home/here.ts";
import { fromWords } from "../kinds/route-card.ts";
import type { Sends, SendYard, Tile } from "./leaf.ts";

/** What is said where Leaf could not be asked. */
export const UNASKED = "Leaf could not be asked. Try again in a moment.";

/** A loading dock a card is opened on: its yard (null: the home), its tile, and its yard's name. */
export interface Dock {
  readonly from: number | null;
  readonly load: Tile;
  readonly name: string;
}

/** What a "Send to…" card is drawn from: its dock, Leaf's word, what a join of it came to, the join under way (any dock's), and each yard's name. */
export interface SendsShown {
  readonly dock: Dock;
  readonly sends: Sends | null;
  readonly said: string | null;
  readonly busy: Dock | null;
  readonly nameOf: (site: number | null) => string;
}

/** What a "Send to…" card's presses do. */
export interface SendActs {
  send(yard: SendYard): void;
  close(): void;
}

/** Whether two docks are one. */
export const sameDock = (a: Dock, b: Dock): boolean =>
  a.from === b.from && a.load.x === b.load.x && a.load.y === b.load.y;

/** What Leaf has said, while it has not said where the dock may send. */
function markOf(s: SendsShown): string | null {
  const a = s.sends;
  if (a === null) return "Asking Leaf where this dock can send.";
  if (a.is === "coming") return "Leaf is working the roads out. It is asked again in a moment.";
  if (a.is === "shut") return "The country is shut.";
  if (a.is === "refused") return `${a.message}.`;
  return a.is === "failed" ? UNASKED : null;
}

/** One yard of yours: its name, the road and a cart's time there and back with "Send here", or why not. */
function yardRow(s: SendsShown, y: SendYard, may: boolean, acts: SendActs): HTMLElement {
  const name = el("p", "k-name", { text: s.nameOf(y.site) });
  if (y.refused !== null || y.length === null || y.round === null)
    return el("div", "send-yard", {}, name, el("p", "k-dim", { text: `${y.refused?.message ?? UNASKED}.` }));
  const road = `${tilesText(y.length)} of road. A cart's way there and back: ${timeText(y.round)}.`;
  const send = el("button", "k-btn gold sm send-here", {
    type: "button",
    disabled: !may,
    onClick: () => acts.send(y),
    text: "Send here",
  });
  return el("div", "send-yard", {}, name, el("p", "", { text: road }), send);
}

/** Why nothing may be sent from this card now: what a join of it came to, another dock's route being joined, or Leaf's words for the dock. */
function whyNot(s: SendsShown): string | null {
  if (s.said !== null) return s.said;
  if (s.busy !== null && !sameDock(s.busy, s.dock))
    return `A route from ${fromWords(s.busy.name)} is being joined. One is joined at a time.`;
  if (s.busy !== null) return "Joining the route...";
  return s.sends?.is === "sends" && s.sends.refused !== null ? `${s.sends.refused.message}.` : null;
}

/** The card's words: what a cart carries, then each of your other yards; under them why not, and Back. */
export function sendsBody(s: SendsShown, acts: SendActs): { body: HTMLElement[]; foot: HTMLElement[] } {
  const mark = markOf(s);
  const a = s.sends?.is === "sends" ? s.sends : null;
  const body: HTMLElement[] = mark === null ? [] : [el("p", "k-dim", { text: mark })];
  if (a !== null) {
    const may = a.refused === null && s.busy === null;
    body.push(
      el("p", "k-dim", {
        text: `A cart carries ${whole(a.carries)} things. A route costs nothing, and comes with ${CARTS_FIRST} carts.`,
      }),
      ...a.yards.map((y) => yardRow(s, y, may, acts)),
    );
  }
  const why = whyNot(s);
  const foot: HTMLElement[] = why === null ? [] : [el("p", "k-coral choose-said", { text: why })];
  foot.push(
    el(
      "div",
      "choose-acts",
      {},
      el("button", "k-btn wood", { type: "button", onClick: () => acts.close(), text: "Back" }),
    ),
  );
  return { body, foot };
}

/** A loading dock's "Send to…" card, on the page as the home offer's is. */
export function sendsCard(s: SendsShown & { readonly acts: SendActs }): HTMLElement {
  const { body, foot } = sendsBody(s, s.acts);
  return offerCard(`Send from ${fromWords(s.dock.name)}`, body, foot);
}
