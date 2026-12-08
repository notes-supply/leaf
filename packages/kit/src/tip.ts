import { deck, isSaid, lastVia, link, moveCard, said } from "./card.ts";
import { el } from "./dom.ts";
import { scope } from "./scope.ts";

type Words = string | (() => string);

export interface TipSpot {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

const ANYONE = { tips: true };
const given = new WeakMap<object, { readonly title: Words; readonly text: Words | undefined }>();
const naming = new WeakMap<object, () => void>();

const wordsOf = (w: Words | undefined): string => (typeof w === "function" ? w() : (w ?? ""));

function saysNow(owner: object): string | null {
  const g = given.get(owner);
  return g ? said(wordsOf(g.title), wordsOf(g.text)) : null;
}

export function tipAt(
  spot: TipSpot,
  title: string,
  text = "",
  by: object | null = null,
  opts: { readonly pin?: boolean } = {},
): void {
  const owner = by ?? ANYONE;
  if (!title && !text) return tipOff(owner);
  const ref = said(title, text);
  if (opts.pin) deck.pin(ref, spot, lastVia(), owner);
  else deck.glance(ref, spot, "mouse", owner);
}

export function tipBeside(target: Element, title: string, text = ""): void {
  const r = target.getBoundingClientRect();
  tipAt({ x: r.left, y: r.top, w: r.width, h: r.height }, title, text, target);
}

export function tipTo(spot: TipSpot, by: object): void {
  moveCard(by, spot);
}

export function tipOff(by: object | null = null): void {
  const o = deck.open;
  if (o && (by ? o.from === by : isSaid(deck.shown()))) deck.close();
}

export const tipOwner = (): object | null => (deck.open && isSaid(deck.shown()) ? deck.open.from : null);

export function retip(): void {
  const o = deck.open;
  const now = o ? saysNow(o.from) : null;
  if (!o || now === null || (o.from instanceof Element && !o.from.isConnected)) return;
  deck.swap(now);
}

export function tip(target: HTMLElement, title: Words, text?: Words): void {
  const had = given.has(target);
  given.set(target, { title, text });
  if (had) {
    naming.get(target)?.();
    if (deck.open?.from === target) retip();
    return;
  }
  const acts = target.matches("button, a[href], input, select, textarea, summary, [role], [data-ref]");
  const name = (): void => {
    const shown = target.textContent?.trim() ?? "";
    const t = wordsOf(given.get(target)?.title);
    target.setAttribute("aria-label", shown && shown !== t ? `${t} ${shown}` : t);
  };
  if (!acts || (!target.hasAttribute("aria-label") && !target.textContent?.trim())) {
    name();
    naming.set(target, name);
    scope().observe(target, { childList: true, characterData: true, subtree: true }, name);
  }
  if (!acts) {
    target.setAttribute("role", "button");
    if (target.tabIndex < 0) target.tabIndex = 0;
  }
  link(target, () => saysNow(target) ?? said(""), { acts, tip: true });
}

export function iconButton(
  look: string,
  art: Node,
  name: string,
  on: (e: Event) => void,
  line?: string,
): HTMLButtonElement {
  const b = el("button", `k-btn icon ${look}`.trim(), { type: "button", "aria-label": name, onclick: on }, art);
  if (line !== undefined) tip(b, name, line);
  return b;
}
