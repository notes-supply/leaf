/**
 * Who is across the table, on a small plate beside them: a regular with the town's mark, "Greg
 * brought Mist Fangs"; the forest's own trouble, and another member's board, by its name.
 */
import { el } from "@sequoia-leaf/kit/dom.ts";
import { folkName } from "@sequoia-leaf/kit/mark.ts";
import type { RunView } from "@sequoia-leaf/raid";
import { nowCalled, regularOf } from "@sequoia-leaf/raid/content/rooms.ts";

import { rimTop, stumpOf } from "../art/table.ts";
import { acrossName } from "../logic.ts";
import { artPx, place } from "../stage.ts";
import { S } from "../state.ts";

const foeMemo = { key: "" };
const byId = (id: string): HTMLElement | null => document.getElementById(id);

export function forgetFoe(): void {
  foeMemo.key = "";
}

export function renderFoe(run: RunView): void {
  const foe = byId("foe");
  if (!foe) return;
  const hide = S.screen.at === "front" || S.screen.at === "over" || S.screen.at === "after";
  const key = hide ? "0" : `1|${run.foe.who}|${run.foe.by ?? ""}|${run.foe.title}`;
  if (foeMemo.key === key) return;
  foeMemo.key = key;
  foe.hidden = hide;
  if (hide) return;
  if (regularOf(run.foe)) {
    foe.replaceChildren(
      el("div", "brought", {}, folkName(acrossName(run.foe), "k-pix"), el("span", "", { text: run.foe.title })),
    );
  } else {
    foe.replaceChildren(el("b", "k-name", { text: acrossName(run.foe) }));
    if (run.foe.title) foe.append(el("span", "k-dim", { text: nowCalled(run.foe.title) }));
  }
  placeFoe();
}

/** Puts that plate where the far side of the table is, for the size of the window. */
export function placeFoe(): void {
  const foe = byId("foe");
  if (!foe) return;
  const p = place();
  const { cx } = stumpOf(p);
  const px = artPx();
  const under = (byId("hud")?.getBoundingClientRect().bottom ?? 0) + 4;
  if (p.w > 330) {
    // Beside whoever is sitting across the table.
    foe.style.left = `${Math.round((cx + 16) * px)}px`;
    foe.style.top = `${Math.round(Math.max((rimTop(p) - 16) * px, under))}px`;
    foe.style.maxWidth = "";
    return;
  }
  // On a narrow window: over their head, in the last of the sky, and clear of the rack where it is up beside them.
  const rack = byId("rack")?.getBoundingClientRect();
  const beside = rack && rack.width > 0 && rack.top < window.innerHeight / 2;
  const right = (beside ? rack.left : window.innerWidth) - 8;
  foe.style.maxWidth = `${right - 8}px`;
  const w = foe.offsetWidth;
  foe.style.left = `${Math.round(Math.max(8, Math.min(cx * px - w / 2, right - w)))}px`;
  foe.style.top = `${Math.round(Math.max((rimTop(p) - 44) * px, under))}px`;
}
