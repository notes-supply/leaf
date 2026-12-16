// The names and notes on the sign are staff data. Only public yard sites reach the page.
import { dialog } from "@sequoia-leaf/kit/dialog.ts";
import { el, icon } from "@sequoia-leaf/kit/dom.ts";
import { isRecord } from "@sequoia-leaf/kit/net.ts";
import type { Scope } from "@sequoia-leaf/kit/scope.ts";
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

/** A single signed letter. A name with a home still leads to that person's yard. */
export function openThanks(life: Scope, hall: HTMLElement, t: Thanks, seeYard: (site: number) => void): void {
  const close = () => life.close();
  const shut = el("button", "k-btn coral icon sm", { type: "button", "aria-label": "Close" }, icon("close"));
  const title = el("h2", "k-title", {}, t.title);
  const line = ({ name, site, text }: Plaque) => {
    const who =
      site === null
        ? el("b", "t-name", {}, name)
        : el(
            "button",
            "t-name",
            {
              type: "button",
              title: "See " + name + "’s yard",
              "aria-label": "See " + name + "’s yard",
              onclick: () => seeYard(site),
            },
            name,
          );
    return el("p", "", {}, who, "  ", text);
  };
  const page = el(
    "div",
    "t-wall k-scroll",
    { tabindex: "0" },
    ...t.plaques.map(line),
    t.from && el("p", "t-from", {}, "— " + t.from),
  );
  const board = el("section", "k-paper t-board", { "aria-modal": "true" }, el("header", "", {}, title, shut), page);
  const scrim = el("div", "k-scrim t-scrim", {}, board);
  hall.append(scrim);
  life.hold(() => {
    scrim.remove();
    sfx.close();
  });
  life.hold(dialog(board, title, close));
  life.on(shut, "click", close);
  life.on(scrim, "click", (e) => {
    if (e.target === scrim) close();
  });
  shut.focus({ preventScroll: true });
  sfx.open();
}
