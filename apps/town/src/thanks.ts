import { dialog } from "@sequoia-leaf/kit/dialog.ts";
import { el, icon } from "@sequoia-leaf/kit/dom.ts";
import { ask, isRecord } from "@sequoia-leaf/kit/net.ts";
import { quietLeft } from "@sequoia-leaf/kit/repeat.ts";
import type { Scope } from "@sequoia-leaf/kit/scope.ts";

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

export function readThanks(v: unknown): Thanks | null {
  if (!isRecord(v) || typeof v.title !== "string" || typeof v.from !== "string" || !Array.isArray(v.plaques))
    return null;
  const plaques: Plaque[] = [];
  for (const p of v.plaques) {
    if (
      !isRecord(p) ||
      typeof p.name !== "string" ||
      typeof p.text !== "string" ||
      (p.site !== undefined &&
        p.site !== null &&
        (typeof p.site !== "number" || !Number.isSafeInteger(p.site) || p.site < 0))
    )
      return null;
    plaques.push({ name: p.name, text: p.text, site: p.site ?? null });
  }
  return { title: v.title, from: v.from, plaques };
}

export async function openThanks(life: Scope, seeYard: (site: number) => void, press?: Event): Promise<void> {
  const close = () => life.close();
  const controller = new AbortController();
  life.hold(() => controller.abort());
  const title = el("h2", "k-title", { text: "Thank-you board" });
  const shut = el(
    "button",
    "k-btn icon sm slate",
    { type: "button", "aria-label": "Close", onclick: close },
    icon("close"),
  );
  const letters = el("div", "t-wall k-scroll", { tabIndex: 0 }, el("p", "k-read", { text: "Loading…" }));
  const page = el("section", "t-board k-paper", { "aria-modal": "true" }, el("header", "", {}, title, shut), letters);
  const scrim = el("div", "k-scrim t-scrim", {}, page);
  document.body.append(scrim);
  life.hold(() => scrim.remove());
  life.hold(dialog(page, title, close, (e) => e.key !== "Tab" && e.key !== "Escape"));
  life.on(scrim, "click", (e) => {
    if (e.target === scrim) close();
  });
  const response = await ask("/v1/game/world/thanks", { cache: "no-cache", signal: controller.signal });
  if (life.closed) return;
  const board = response.status === 200 ? readThanks(response.body) : null;
  if (!board) {
    letters.replaceChildren(el("p", "k-read", { text: "Leaf could not open the board. Try again." }));
    return;
  }
  title.textContent = board.title;
  letters.replaceChildren();
  for (const { name, text, site } of board.plaques) {
    const visit = () => {
      if (site === null) return;
      close();
      seeYard(site);
    };
    letters.append(
      el(
        "article",
        "",
        {},
        el(
          "div",
          "t-author",
          {},
          el("h3", "", { text: name }),
          site === null
            ? null
            : el("button", "k-btn wood sm", { type: "button", onclick: visit, text: "See their yard" }),
        ),
        el("p", "k-read", { text }),
      ),
    );
  }
  letters.append(el("p", "t-from", { text: board.from }));
  if (press && press instanceof MouseEvent && press.detail) {
    const under = document.elementFromPoint(press.clientX, press.clientY)?.closest("button");
    const left = quietLeft(press.timeStamp);
    if (under && page.contains(under) && left > 0) {
      under.disabled = true;
      life.after(left, () => {
        under.disabled = false;
      });
    }
  }
}
