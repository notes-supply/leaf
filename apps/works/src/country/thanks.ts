// The board in Guild Town's hall: a wall of brass plaques, one for each person it thanks, their name on a plate and
// their message under it, as Leaf tells it (`GET /v1/game/world/thanks`, the `thanks` data staff write). Opened from
// the hall or its notice board (`wired.ts`) and from the capital's card, only while it has plaques. Its look is
// `country.css`.
import { dialog } from "@sequoia-leaf/kit/dialog.ts";
import { el, icon } from "@sequoia-leaf/kit/dom.ts";
import { isRecord } from "@sequoia-leaf/kit/net.ts";
import { scope } from "@sequoia-leaf/kit/scope.ts";
import { sfx } from "@sequoia-leaf/kit/sound.ts";

export interface Plaque {
  readonly name: string;
  readonly text: string;
  /** The site its member holds now, if any. */
  readonly site: number | null;
}
export interface Thanks {
  readonly title: string;
  readonly from: string;
  readonly plaques: readonly Plaque[];
}

const readPlaque = (v: unknown): Plaque | null =>
  isRecord(v) && typeof v.name === "string" && typeof v.text === "string"
    ? { name: v.name, text: v.text, site: typeof v.site === "number" ? v.site : null }
    : null;

/** Leaf's board as it reads; null for anything else. */
export function readThanks(v: unknown): Thanks | null {
  if (!isRecord(v) || typeof v.title !== "string" || typeof v.from !== "string" || !Array.isArray(v.plaques))
    return null;
  return { title: v.title, from: v.from, plaques: v.plaques.map(readPlaque).filter((p): p is Plaque => p !== null) };
}

/** The board up, if it is. */
const up: { close: (() => void) | null } = { close: null };

/** Whether the board is up: the yard's keys wait while it is read (`main.ts`). */
export const thanksUp = (): boolean => up.close !== null;

/** The board up over the page; `seeYard` takes the view to a plaque's member's site, once the board is down. */
export function openThanks(t: Thanks, seeYard: (site: number) => void): void {
  up.close?.();
  const life = scope();
  const shut = el("button", "k-btn coral icon", { type: "button", "aria-label": "Close" }, icon("close"));
  const title = el("h2", "k-title", {}, t.title);
  const plaque = (p: Plaque): HTMLElement =>
    el(
      "article",
      "k-plaque t-plaque",
      {},
      el("h3", "k-name t-plate", {}, p.name),
      el("p", "k-read t-said", {}, p.text),
      p.site === null
        ? null
        : el(
            "button",
            "k-btn sm t-see",
            {
              type: "button",
              onclick: () => {
                close();
                seeYard(p.site ?? 0);
              },
            },
            "See their yard",
          ),
    );
  const board = el(
    "section",
    "k-panel t-board",
    {},
    el(
      "header",
      "k-head",
      {},
      el("div", "k-col t-head", {}, title, t.from === "" ? null : el("p", "k-read t-from", {}, t.from)),
      shut,
    ),
    el("div", "t-wall k-scroll", { tabindex: "0" }, ...t.plaques.map(plaque)),
  );
  const scrim = el("div", "k-scrim t-scrim", {}, board);
  document.body.append(scrim);
  const done = dialog(board, title, () => close());
  function close(): void {
    if (up.close !== close) return;
    up.close = null;
    life.close();
    scrim.remove();
    done();
    sfx.close();
  }
  up.close = close;
  life.on(shut, "click", close);
  life.on(scrim, "pointerdown", (e) => {
    if (e.target === scrim) close();
  });
  shut.focus({ preventScroll: true });
  sfx.open();
}
