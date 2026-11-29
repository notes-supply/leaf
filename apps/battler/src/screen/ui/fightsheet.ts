/**
 * The sheet of a fight: the tally of a fight that is over, titled with how it went and how long it
 * took ("Room won · 14 s"). It rises over the table as a fight ends, with what the room paid listed
 * beside it as it is counted out into the purse, and a "Carry on" button. While planning, "Last
 * fight" opens it again for the fight the run kept, until the next fight takes its place.
 *
 * The fight is played again from the setup the run kept to be counted, so the sheet says the same
 * after a reload as it did when the fight ended. As a fight ends, its title is how Leaf decided it
 * came out, and a fight these rules would play otherwise has no tally.
 */
import { register } from "@sequoia-leaf/kit/card.ts";
import { el, icon } from "@sequoia-leaf/kit/dom.ts";
import { type Scope, scope } from "@sequoia-leaf/kit/scope.ts";
import type { FightSetup, FightSummary } from "@sequoia-leaf/raid";

import { acrossName, fightTitle } from "../logic.ts";
import { cachedPlayed, type PlayedFight, precheckFight, tallyOfPlayed } from "../resolve-cache.ts";
import { acrossOf, OWN, ownResult } from "../sides.ts";
import { snd } from "../sounds.ts";
import { S } from "../state.ts";
import { figureDesc } from "./cards.ts";
import { type TallyView, tallyView } from "./tally.ts";

const SH: {
  up: "after" | "again" | null;
  played: PlayedFight | null;
  view: TallyView | null;
  box: HTMLElement | null;
  takings: HTMLElement | null;
  carry: (() => void) | null;
  look: (() => void) | null;
  life: Scope | null;
  seq: number;
  room: { w: number; h: number; val: string } | null;
} = {
  up: null,
  played: null,
  view: null,
  box: null,
  takings: null,
  carry: null,
  look: null,
  life: null,
  seq: 0,
  room: null,
};

function sheetLife(): Scope {
  SH.life ??= scope();
  return SH.life;
}

function fillSheet(
  p: PlayedFight,
  view: TallyView,
  headTitle: HTMLElement,
  box: HTMLElement,
  leaf?: { setup: FightSetup; outcome: FightSummary; kept: boolean },
): void {
  SH.played = p;
  const result = leaf?.outcome.result ?? ownResult(p.setup, p.fight.result ?? "draw");
  const title = fightTitle(result, leaf?.outcome.ticks ?? p.fight.tick);
  headTitle.textContent = title;
  box.setAttribute("aria-label", title);
  box.dataset.result = result;
  view.across(acrossOf(p.setup));
  if (leaf?.kept !== false) {
    view.show(p.fight.cat, p.fight.units, tallyOfPlayed(p), OWN.side(p.setup));
  }
}

/** A figure in the fight the sheet shows, as a card names it. */
export const foughtRef = (id: number): string => `fought:${id}`;

/** Says what each figure in the sheet's fight is: its card as it stood when the fight ended. */
export function registerFought(): void {
  register("fought", (raw) => {
    const p = SH.played;
    const u = p?.fight.units[Number(raw)];
    if (!p || !u) return null;
    const across = acrossOf(p.setup);
    // Read in the fight's own catalogue: its setup's era, however long ago it was fought.
    return figureDesc(p.fight.cat, u.kind, u.stars, {
      unit: u,
      whose: u.side === OWN.side(p.setup) ? "Yours" : `${acrossName(across)}'s`,
      party: p.setup.sides[u.side],
    });
  });
}

/** What "Carry on", and putting the last fight away, do: whoever runs the room says. */
export function onCarry(carry: () => void, look: () => void): void {
  SH.carry = carry;
  SH.look = look;
}

export const sheetUp = (): "after" | "again" | null => SH.up;

/** Keeps the sheet clear of the bar along the top, however tall the window is. */
export function placeSheet(force = true): void {
  const box = SH.box;
  if (!box) return;
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  if (!force && SH.room && SH.room.w === vw && SH.room.h === vh) {
    box.style.setProperty("--room", SH.room.val);
    return;
  }
  const bottom = document.getElementById("bottom")?.getBoundingClientRect().top ?? vh;
  // On an upright phone it may cover the buttons and the track, which have nothing to do then; the purse stays in view.
  const narrow = window.matchMedia("(max-aspect-ratio: 4/5), (max-width: 620px)").matches;
  const hud = document.getElementById(narrow ? "purse" : "hud")?.getBoundingClientRect().bottom ?? 0;
  const val = `${Math.max(160, Math.floor(bottom - hud - 12))}px`;
  SH.room = { w: vw, h: vh, val };
  if (box.style.getPropertyValue("--room") !== val) box.style.setProperty("--room", val);
}

/** A line of what a room paid: what for, and how much. */
export type Taking = readonly [label: string, value: Node | string];

/** The list of what a room paid, every line in its place and hidden until it is counted out. */
const takingsOf = (lines: readonly Taking[] = []): HTMLElement =>
  el(
    "div",
    "takings k-col tight",
    {},
    ...lines.map(([label, value]) => el("div", "k-row pay due", {}, el("span", "k-grow", { text: label }), value)),
  );

/**
 * Opens the sheet: `after` as a fight ends, for that fight as Leaf decided it (`leaf`), with the
 * lines of what the room paid (`takings`) and "Carry on"; `again` for the last fight the run kept,
 * with a button to put it away. Every line is in its place from the start, hidden until it is
 * counted out (`sheetTaking`), so the sheet never grows as they come.
 */
function sheetHeading(
  leaf: { setup: FightSetup; outcome: FightSummary; kept: boolean } | undefined,
  hit: PlayedFight | null,
): { result: string; title: string } {
  const result = leaf?.outcome.result ?? (hit ? ownResult(hit.setup, hit.fight.result ?? "draw") : "draw");
  const title = leaf
    ? fightTitle(leaf.outcome.result, leaf.outcome.ticks)
    : hit
      ? fightTitle(result, hit.fight.tick)
      : "Last fight";
  return { result, title };
}

export function openSheet(
  how: "after" | "again",
  leaf?: { setup: FightSetup; outcome: FightSummary; kept: boolean },
  lines?: readonly Taking[],
): void {
  const setup = leaf?.setup ?? S.run?.last ?? null;
  const bottom = document.getElementById("bottom");
  if (!setup || !bottom) return;
  closeSheet(false);
  const seq = ++SH.seq;
  const hit = cachedPlayed(setup);
  const { result, title } = sheetHeading(leaf, hit);
  const view = tallyView(foughtRef, "sheet");
  const headTitle = el("h1", "k-title", { text: title });
  const close =
    how === "again"
      ? el(
          "button",
          "k-btn wood icon sm",
          { type: "button", "aria-label": "Put it away", onclick: () => SH.look?.() },
          icon("close"),
        )
      : null;
  const takings = takingsOf(lines);
  const carry =
    how === "after"
      ? el("button", "k-btn wide", { type: "button", id: "carry", onclick: () => SH.carry?.() }, "Carry on")
      : null;
  const aside =
    how === "after"
      ? el("div", "fs-aside k-col", {}, el("div", "k-label", { text: "The room paid" }), takings, carry)
      : null;
  const box = el(
    "section",
    `k-panel k-rise ${how}`,
    { id: "fsheet", role: "dialog", "aria-label": title, "data-result": result },
    el("header", "k-head", {}, headTitle, close),
    el(
      "div",
      "k-body",
      {},
      el("div", "k-row fs-tabs", {}, view.switcher, view.tabs),
      el("div", "fs-main", {}, view.el, aside),
    ),
  );
  if (hit) fillSheet(hit, view, headTitle, box, leaf);
  else view.across(acrossOf(setup));
  bottom.prepend(box);
  SH.up = how;
  SH.view = view;
  SH.box = box;
  SH.takings = takings;
  const hadRoom = SH.room !== null && SH.room.w === window.innerWidth && SH.room.h === window.innerHeight;
  if (hadRoom) placeSheet(false);
  if (how === "again") snd.open();
  // Defer live rect measurement and #carry focus to the next task so opening #fsheet never forces a synchronous layout mid-microtask.
  sheetLife().after(0, () => {
    if (SH.seq !== seq || SH.box !== box) return;
    placeSheet(true);
    carry?.focus({ preventScroll: true });
  });
  if (!hit) {
    void (async () => {
      const p = await precheckFight(setup, sheetLife());
      if (SH.seq !== seq || SH.box !== box) return;
      fillSheet(p, view, headTitle, box, leaf);
      placeSheet(true);
    })();
  }
}

/** Shows the `at`th line of what the room paid as it is counted out, in the place kept for it. */
export function sheetTaking(at: number): void {
  const line = SH.takings?.children[at];
  if (SH.up !== "after" || !line) return;
  line.classList.remove("due");
  line.classList.add("k-rise");
}

/** Puts the sheet away. */
export function closeSheet(sound = true): void {
  SH.seq++;
  if (!SH.box) return;
  if (sound && SH.up === "again") snd.close();
  SH.box.remove();
  SH.view?.drop();
  SH.box = null;
  SH.view = null;
  SH.takings = null;
  SH.up = null;
}
