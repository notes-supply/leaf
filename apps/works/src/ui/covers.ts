import type { Cover } from "@sequoia-leaf/kit/place.ts";

/** What of an element tells whether it shows. */
interface Panel {
  readonly hidden: boolean | string;
  getClientRects(): { readonly length: number };
}

export const shows = <E extends Panel>(e: E | null, visibility: (e: E) => string): e is E =>
  e !== null && e.hidden === false && e.getClientRects().length > 0 && visibility(e) !== "hidden";

const kept: {
  css: Cover[] | null;
  yard: Cover[] | null;
  reads: number;
  moved: boolean;
  version: number;
} = {
  css: null,
  yard: null,
  reads: 0,
  moved: false,
  version: 0,
};

export function coversMoved(): void {
  kept.css = null;
  kept.yard = null;
  kept.moved = true;
  kept.version++;
}

/** A pinned card checks this before reading the layout again, even if its own tile has stayed put. */
export const coverVersion = (): number => kept.version;

export function coversChanged(): boolean {
  const was = kept.moved;
  kept.moved = false;
  return was;
}

/** How many times what covers the map has been read from the page. */
export const coverReads = (): number => kept.reads;

const OVER_CANVAS =
  "#yard-history, .mill-bar, #purse, #power, #track, #visit, #study, #side button, #dock, #hand, #cat";

export function coverBoxes(): Cover[] {
  if (kept.css !== null) return kept.css;
  kept.reads++;
  kept.css = [...document.querySelectorAll(OVER_CANVAS)].flatMap((e): Cover[] => {
    if (!(e instanceof HTMLElement) || !shows(e, (s) => getComputedStyle(s).visibility)) return [];
    const r = e.getBoundingClientRect();
    if (!r.width || !r.height) return [];
    // A picture can reach above its slot when the caption wraps. A press
    // there still picks up the tool, even after a card has gone away.
    let top = r.top;
    if (e.id === "dock")
      for (const art of e.querySelectorAll(".art")) {
        const pic = art.getBoundingClientRect();
        if (pic.height) top = Math.min(top, pic.top);
      }
    const box = { x: r.left, y: top, w: r.width, h: r.height + (r.top - top) };
    // Letting a refusal expire must not move Rotate or Remove under a press.
    return [e.id === "hand" && e.classList.contains("message") ? { ...box, reserve: true } : box];
  });
  return kept.css;
}

/** Keep the same space for messages when the hand falls quiet. */
export function yardCardBoxes(): Cover[] {
  if (kept.yard !== null) return kept.yard;
  const boxes = coverBoxes();
  const hand = document.querySelector("#hand.quiet")?.getBoundingClientRect();
  kept.yard = hand ? [...boxes, { x: hand.left, y: hand.top, w: hand.width, h: hand.height, reserve: true }] : boxes;
  return kept.yard;
}
