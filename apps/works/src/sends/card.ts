/**
 * A loading dock's "Send to…" card (`offering.ts` keeps what it shows): the home offer's card
 * (`offerCard`, `home/here.ts`) with what a cart carries and that a route comes with its first carts,
 * then each town, nearest first: its name and "Send here", a cart's time there and back,
 * the road's length from your home and what the town wants; or why not ("No road joins your home to that town").
 * Why the dock may send nowhere is said under them.
 */
import { CART_HOLDS, CARTS_FIRST, roundTrip } from "@sequoia-leaf/factory";
import { el } from "@sequoia-leaf/kit/dom.ts";
import { tilesText, timeText, whole } from "@sequoia-leaf/kit/say.ts";
import { scope } from "@sequoia-leaf/kit/scope.ts";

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
    return el("div", "send-yard", {}, name, el("p", "k-d", { text: `${t.refused ?? "No road goes there"}.` }));
  const road = `${timeText(roundTrip(t.length))} there and back, ${tilesText(t.length)}.`;
  const send = el("button", "k-btn gold sm send-here", {
    type: "button",
    disabled: !may,
    onClick: () => acts.send(t),
    text: "Send here",
  });
  const wants = t.wants === null ? "" : ` Wants ${t.wants}.`;
  return el("div", "send-yard", {}, name, send, el("p", "k-d", { text: road + wants }));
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
  const card = offerCard("Send to a town", body, foot);
  card.classList.add("send-card");
  const list = card.querySelector<HTMLElement>(".k-scroll");
  if (list) scrollTowns(card, list);
  return card;
}

/** The list scrolls natively by wheel, finger and keys. A mouse can drag it too, and the frame passes scrolls on. */
function scrollTowns(card: HTMLElement, list: HTMLElement): void {
  const life = scope();
  list.tabIndex = 0;
  life.on(card, "wheel", (e) => {
    if (e.target instanceof Node && list.contains(e.target)) return;
    e.preventDefault();
    list.scrollBy(0, e.deltaY);
  });
  let drag: { id: number; y: number; top: number } | null = null;
  life.on(card, "pointerdown", (e) => {
    if (e.button !== 0 || !e.isPrimary || list.scrollHeight <= list.clientHeight) return;
    if (e.pointerType !== "mouse" && e.target instanceof Node && list.contains(e.target)) return;
    drag = { id: e.pointerId, y: e.clientY, top: list.scrollTop };
  });
  life.on(card, "pointermove", (e) => {
    if (!drag || drag.id !== e.pointerId || e.buttons !== 1) return;
    const dy = drag.y - e.clientY;
    if (Math.abs(dy) < 5 && !card.hasPointerCapture(e.pointerId)) return;
    card.setPointerCapture(e.pointerId);
    list.scrollTop = drag.top + dy;
  });
  const end = () => {
    drag = null;
  };
  life.on(card, "pointerup", end);
  life.on(card, "pointercancel", end);
}
