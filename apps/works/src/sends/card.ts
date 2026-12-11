/**
 * A loading dock's "Send to…" card (`offering.ts` keeps what it shows): the home offer's card
 * (`offerCard`, `home/here.ts`) with what a cart carries and that a route comes with its first carts,
 * then each town as Leaf told the yard of it (`Towns`): its name, the road's length from your home and
 * a cart's time there and back, and "Send here"; or why not ("No road joins your home to that town").
 * Why the dock may send nowhere is said under them.
 */
import { CART_HOLDS, CARTS_FIRST, roundTrip } from "@sequoia-leaf/factory";
import { el } from "@sequoia-leaf/kit/dom.ts";
import { tilesText, timeText, whole } from "@sequoia-leaf/kit/say.ts";

import { offerCard } from "../home/here.ts";

/** A town a loading dock may send to: its place among the world's towns, name, and road from your home in tiles (null: no road), or why it may not. */
export interface SendTown {
  readonly town: number;
  readonly name: string;
  readonly length: number | null;
  readonly refused: string | null;
  /** What its order wants, as many of each; none with no order. */
  readonly wants: string | null;
}

/** What a "Send to…" card is drawn from: the towns, why the dock may send nowhere if so, and what pressing one came to. */
export interface SendsShown {
  readonly towns: readonly SendTown[];
  readonly refused: string | null;
  readonly said: string | null;
}

/** What a "Send to…" card's presses do. */
export interface SendActs {
  send(town: SendTown): void;
  close(): void;
}

/** One town: its name, the road and a cart's time there and back with "Send here", or why not. */
function townRow(t: SendTown, may: boolean, acts: SendActs): HTMLElement {
  const name = el("p", "k-name", { text: t.name });
  if (t.length === null || t.refused !== null)
    return el("div", "send-yard", {}, name, el("p", "k-dim", { text: `${t.refused ?? "No road goes there"}.` }));
  const road = `${tilesText(t.length)} of road. A cart's way there and back: ${timeText(roundTrip(t.length))}.`;
  const send = el("button", "k-btn gold sm send-here", {
    type: "button",
    disabled: !may,
    onClick: () => acts.send(t),
    text: "Send here",
  });
  const wants = t.wants === null ? [] : [el("p", "k-dim", { text: `Its order wants ${t.wants}.` })];
  return el("div", "send-yard", {}, name, el("p", "", { text: road }), ...wants, send);
}

/** The card's words: what a cart carries, then each town; under them why not, and Back. */
export function sendsBody(s: SendsShown, acts: SendActs): { body: HTMLElement[]; foot: HTMLElement[] } {
  const body: HTMLElement[] =
    s.towns.length === 0
      ? [el("p", "k-dim", { text: "Take a home on the map first: carts go from its gate along the roads." })]
      : [
          el("p", "k-dim", {
            text: `A cart carries ${whole(CART_HOLDS)} things to the town's square. A route costs nothing, and comes with ${CARTS_FIRST} carts.`,
          }),
          ...s.towns.map((t) => townRow(t, s.refused === null, acts)),
        ];
  const why = s.said ?? s.refused;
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
  return offerCard("Send to a town", body, foot);
}
