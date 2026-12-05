/**
 * What the "?" beside the Grove's count of pulls towards a top prize opens: a few plain questions
 * and answers about top prizes in the pool on show (`pityfaq.ts`), in the Grove's panel, where its
 * book of prizes opens too. While it is open nothing under it can be pressed, the pull buttons least
 * of all. Its close button and Escape (`grovescene.ts`) put it away, and the keyboard goes back to
 * the "?". A switch of pool while it is open shows that pool's answers. Also the Grove's small
 * buttons in its panels' look: a "?" and a close button.
 */

import { el, icon as glyph } from "@sequoia-leaf/kit/dom.ts";
import { sfx } from "@sequoia-leaf/kit/sound.ts";
import type { PullsView } from "@sequoia-leaf/pulls";

import { pityFaq } from "./pityfaq.ts";
import { EVERGREEN, type Showing } from "./pulls.ts";

/** What the "?" is called, and the panel it opens; and its title's element, which names the panel. */
export const FAQ_TITLE = "How top prizes work";
const TITLE_ID = "grove-faq-title";

/** A small blue "?" (`cls` for its place), named `label` for whoever cannot see it, kept under the keyboard by `keep`. */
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

/** The way out of one of the Grove's panels. */
export const closeButton = (onclick: () => void): HTMLElement =>
  el("button", "k-btn wood icon sm", { type: "button", "aria-label": "Close", onclick }, glyph("close"));

/** What the questions need of the Grove: the banner on show, every banner shown, and the counters. */
export interface FaqHost {
  banner(): Showing | null;
  shown(): readonly Showing[];
  view(): Pick<PullsView, "counters">;
}

/** The questions about top prizes in the Grove's `panel`, over its `words`. */
export function makeFaq(panel: HTMLElement, words: HTMLElement, host: FaqHost) {
  /** The page of questions, while they are open. */
  let page: HTMLElement | null = null;

  /** The answers for the pool on show now, under its name. */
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
    // The "?" may have been drawn again while the questions were open: the one there now.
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
    // Like the book, the questions lie over the words: nothing under them can be pressed or reached.
    [panel.hidden, words.inert] = [false, true];
    render();
    shut.focus({ preventScroll: true });
  }

  return { open, close, render, isOpen: (): boolean => page !== null };
}
