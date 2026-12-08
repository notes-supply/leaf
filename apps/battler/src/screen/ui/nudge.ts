import { el, unit } from "@sequoia-leaf/kit/dom.ts";
import { fielded, pieces, type RunView } from "@sequoia-leaf/raid";

import { glyph } from "../art/icons.ts";
import { fightOn } from "../fightview.ts";
import { canBuy, type Doing, nudgeFor, type NudgeId } from "../logic.ts";
import { pawns, wiggle } from "../pawns.ts";
import { snd } from "../sounds.ts";
import { boardToPage, V } from "../stage.ts";
import { prefsChanged, S } from "../state.ts";
import { pic } from "./cards.ts";
import { pageUp } from "./pages.ts";

const LINES: Readonly<Record<NudgeId, string>> = {
  buy: "Tap a figure here to buy it.",
  setout: "At level 1, only 1 figure can fight. Press Set out when ready.",
  watch: "They fight on their own. Speed up or skip down here.",
  field: "Drag this figure onto the board, or tap it then tap a hex.",
  three: "3 of the same figure merge into a 2-star, and 3 of those make a 3-star.",
  item: "Drag this onto a figure. Any 2 components forge an item.",
  trait: "Figures sharing an origin or class switch a trait on. Tap this chip to read it.",
  save: "Every 10 acorns you hold earn 1 bonus acorn each room.",
  rustle: "Nothing you want? Reroll the stall. The first reroll each room is free.",
};
const LINGER: Partial<Record<NudgeId, number>> = { watch: 6, three: 9, trait: 9, save: 9 };

let now: { id: NudgeId; since: number } | null = null;

const teach = (id: NudgeId): void => {
  if (!S.prefs.taught.includes(id)) S.prefs.taught.push(id);
};

function done(id: NudgeId, run: RunView): boolean {
  switch (id) {
    case "buy":
      return pieces(run).length > 1;
    case "setout":
      return run.stage.phase !== "plan" || run.room > 0;
    case "field":
      return fielded(run) >= 2;
    case "item":
      return pieces(run).some((p) => p.items.length > 0);
    case "rustle":
      return run.rustles === 0;
    case "three":
      return pieces(run).some((p) => p.stars > 1);
    case "watch":
    case "trait":
    case "save":
      return false;
  }
}

const of = (sel: string): DOMRect | null => document.querySelector(sel)?.getBoundingClientRect() ?? null;

function target(id: NudgeId, run: RunView): DOMRect | null {
  switch (id) {
    case "buy": {
      const at = run.stall.findIndex((_, i) => canBuy(run, i));
      return of(`[data-offer="${at}"]`);
    }
    case "setout":
      return of("#setout");
    case "watch":
      return of("#speeds");
    case "field": {
      const piece = run.bench.find((p) => p !== null);
      const p = piece ? pawns.get(piece.id) : undefined;
      if (!p) return null;
      wiggle(p.id, 1.4);
      const at = boardToPage(p.x - 8, p.y - 20);
      const end = boardToPage(p.x + 8, p.y + 2);
      return new DOMRect(at.x, at.y, end.x - at.x, end.y - at.y);
    }
    case "three":
      return of("#stall");
    case "item":
      return of("#rack [data-item]");
    case "trait":
      return of("#traits .trait.lit") ?? of("#traits .trait");
    case "save":
      return of("#acorns");
    case "rustle":
      return of("#rustle");
  }
}

function put(id: NudgeId, r: DOMRect): void {
  const box = document.getElementById("nudge");
  if (!box) return;
  if (box.dataset.id !== id) {
    box.replaceChildren(el("div", "k-say", { text: LINES[id] }), pic(glyph("hand"), 2, "hand"));
    box.dataset.id = id;
    snd.nudge();
  }
  box.hidden = false;
  const above = r.top > 120;
  box.classList.toggle("below", !above);
  const w = Math.min(140 * unit(), window.innerWidth - 16);
  const x = Math.min(Math.max(8, r.left + r.width / 2 - w / 2), window.innerWidth - w - 8);
  box.style.width = `${w}px`;
  box.style.left = `${Math.round(x)}px`;
  box.style.setProperty("--hand", `${Math.round(r.left + r.width / 2 - x)}px`);
  if (above) {
    box.style.top = "";
    box.style.bottom = `${Math.round(window.innerHeight - r.top + 4)}px`;
  } else {
    box.style.bottom = "";
    box.style.top = `${Math.round(Math.min(r.bottom + 4, window.innerHeight - 58 * unit()))}px`;
  }
}

function hide(): void {
  const box = document.getElementById("nudge");
  if (!box) return;
  box.hidden = true;
  box.dataset.id = "";
}

export function renderNudge(): void {
  const run = S.run;
  if (!run || pageUp() || S.screen.at === "front" || S.screen.at === "over" || S.screen.at === "after") {
    hide();
    return;
  }
  if (now && done(now.id, run)) {
    teach(now.id);
    now = null;
    prefsChanged();
    return;
  }
  let learnt = false;
  for (const id of ["buy", "field", "item", "three"] as const) {
    if (!S.prefs.taught.includes(id) && done(id, run) && run.room >= 1) {
      teach(id);
      learnt = true;
    }
  }
  if (learnt) prefsChanged();
  const doing: Doing = fightOn() ? "fight" : S.screen.at === "plan" ? "plan" : "other";
  const id = nudgeFor(run, doing, S.prefs.taught);
  if (!id) {
    now = null;
    hide();
    return;
  }
  const r = target(id, run);
  if (!r || r.width === 0) {
    hide();
    return;
  }
  if (now?.id !== id) now = { id, since: V.t };
  put(id, r);
}

export function stepNudge(): void {
  if (!now) return;
  const linger = LINGER[now.id];
  if (linger === undefined || V.t - now.since < linger) return;
  teach(now.id);
  now = null;
  prefsChanged();
}
