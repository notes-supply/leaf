import { el, icon as glyph } from "@sequoia-leaf/kit/dom.ts";
import { sfx } from "@sequoia-leaf/kit/sound.ts";
import type { PullsView } from "@sequoia-leaf/pulls";

import { pityFaq } from "./pityfaq.ts";
import { EVERGREEN, type Showing } from "./pulls.ts";

export const FAQ_TITLE = "How top prizes work";
const TITLE_ID = "grove-faq-title";

export const askButton = (
  cls: string,
  label: string,
  keep: string,
  onclick: () => void,
  more: Record<string, string> = {},
): HTMLElement =>
  el("button", `k-btn blue icon sm ${cls}`, {
    type: "button",
    "aria-label": label,
    "data-keep": keep,
    text: "?",
    onclick,
    ...more,
  });

export const closeButton = (onclick: () => void): HTMLElement =>
  el("button", "k-btn wood icon sm", { type: "button", "aria-label": "Close", onclick }, glyph("close"));

export interface FaqHost {
  banner(): Showing | null;
  shown(): readonly Showing[];
  view(): Pick<PullsView, "counters">;
}

export function makeFaq(panel: HTMLElement, words: HTMLElement, host: FaqHost) {
  let page: HTMLElement | null = null;

  function render(): void {
    if (!page) return;
    const b = host.banner();
    const asked = pityFaq({
      name: b?.name ?? null,
      banners: host.shown().length,
      owed: b !== null && host.view().counters.banner.owed,
    });
    page.replaceChildren(
      el("div", "k-label", { text: b?.title ?? EVERGREEN }),
      ...asked.map(({ q, a }) =>
        el("div", "grove-ask", {}, el("h3", "k-name", { text: q }), el("p", "k-read", { text: a.join(" ") })),
      ),
    );
  }

  function close(): void {
    if (!page) return;
    page = null;
    panel.removeAttribute("role");
    panel.removeAttribute("aria-labelledby");
    [panel.hidden, words.inert] = [true, false];
    panel.replaceChildren();
    words.querySelector<HTMLElement>(".grove-pity-faq")?.focus({ preventScroll: true });
    sfx.close();
  }

  function open(): void {
    if (page) return;
    sfx.open();
    page = el("div", "k-body k-scroll grove-faq");
    const title = el("h2", "k-title", { id: TITLE_ID, text: FAQ_TITLE });
    const shut = closeButton(close);
    panel.replaceChildren(el("header", "k-head", {}, title, shut), page);
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-labelledby", TITLE_ID);
    [panel.hidden, words.inert] = [false, true];
    render();
    shut.focus({ preventScroll: true });
  }

  return { open, close, render, isOpen: (): boolean => page !== null };
}
