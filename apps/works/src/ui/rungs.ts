/**
 * Where the view is on the zoom's ladder in the country (`camera.ts`): Yard, Site, Town and Country,
 * the one it stands at lit, each a press to go there (the Map key goes to the town); and from the site
 * out, Back to you, which brings the view back to your figure at the zoom it came out from (Space
 * does too). Only on a yard on its site: a yard alone has no ladder past its plan, and no bar. With no
 * yard here (`body.yardless`, `wander.ts`) the rungs are the same, about you, and the nearest is "Near".
 *
 * On a phone, near in, the bar is folded to one button that names the rung you stand at; a press
 * opens the rest under it, and the pinch zooms as ever.
 *
 * The camera owns the zoom: it tells the bar the rung (`tellRung`) and gives it what its presses do
 * (`rungHooks`), so the bar, and the interface that holds it, load without the page's picture.
 */
import { el, icon } from "@sequoia-leaf/kit/dom.ts";
import { scope } from "@sequoia-leaf/kit/scope.ts";

import { setTool } from "../tools.ts";
import type { Rung } from "../zoom.ts";
import { coversChanged, coversMoved, shows } from "./covers.ts";
import { placeFeed } from "./feed-place.ts";
import { outlineKey } from "./outline-key.ts";
import { button } from "./parts.ts";

/** The rungs, near to far, as the bar names them. */
const RUNGS: readonly (readonly [Rung, string])[] = [
  ["yard", "Yard"],
  ["site", "Site"],
  ["town", "Town"],
  ["country", "Country"],
];

/**
 * What the bar's presses do, and the rung the view stands at: the camera's (`camera.ts`); what is told
 * the building stepped back or forward (the page measures what the interface covers again: `main.ts`);
 * and what is told the rung changed at all (a place's card goes: `place-card.ts`).
 */
export const rungHooks: {
  to: (r: Rung) => void;
  back: () => void;
  now: () => Rung | null;
  changed: () => void;
  stepped: () => void;
} = {
  to: () => undefined,
  back: () => undefined,
  now: () => null,
  changed: () => undefined,
  stepped: () => undefined,
};

/** The bar's plates, Back to you, and on a phone the one button that names the rung and opens the rest (`now`), once it is up. */
const bar: {
  plates: HTMLButtonElement[];
  back: HTMLButtonElement | null;
  now: HTMLButtonElement | null;
  nav: HTMLElement | null;
} = { plates: [], back: null, now: null, nav: null };

/** A rung's name on the bar: with no yard here (`yardless`) the nearest is the near steps about you, "Near". */
export const rungName = (r: Rung, yardless: boolean): string =>
  r === "yard" && yardless ? "Near" : (RUNGS.find(([x]) => x === r)?.[1] ?? "");

/** The rung the view stands at, as last told: what the page shows of the yard by it (`beyondYard`). */
const shown: { rung: Rung | null } = { rung: null };
/**
 * What covers the map changed with the rung (the building stepping back or forward), read again after
 * the frame is drawn (`measureRung`): read in the step itself, the classes just changed, it would lay
 * the whole page out there and then (5 ms on 12-08).
 */
const remeasure = { due: false };

/**
 * Whether the yard's building has stepped back: from the first far rung on (the site, the town, the
 * country) nobody builds, so the lesson's tip, the tools, power, the order and the books go, and what a
 * driver and a walker need stays (the country's bar, the purse, this bar); coming back in brings them
 * back. The one rule, by rung.
 */
export const beyondYard = (): boolean => shown.rung === "site" || shown.rung === "town" || shown.rung === "country";

/** Whether the page is a map of the town or the country, where on a phone this bar shows. */
const asMap = (): boolean => shown.rung === "town" || shown.rung === "country";

/** Something of the yard's own building (a lesson's tip): itself, or nothing beyond the yard's rungs. */
export const yardOnly = <T>(it: T | null): T | null => (beyondYard() ? null : it);

/** The view stands at a rung (null for a yard alone): the bar shows it lit, and the page steps the yard's building back from the Site rung, the hand put down. */
export function tellRung(r: Rung | null): void {
  const was = beyondYard();
  // A rung changed changes what stands over the map (the bar, the key, the yard's building stepping back).
  if (r !== shown.rung) {
    rungHooks.stepped();
    coversMoved();
  }
  shown.rung = r;
  // Stepping back, the building puts down what was in hand, as going out of the gate does (`abroad.ts`); coming back in picks nothing up.
  if (beyondYard() && !was) setTool(null);
  if (bar.nav === null || bar.back === null) return;
  document.body.classList.toggle("far", beyondYard());
  document.body.classList.toggle("map", asMap());
  // The key to the outlines shows at the Town rung alone (`outline-key.ts`).
  document.body.classList.toggle("town-rung", r === "town");
  bar.nav.hidden = r === null;
  bar.plates.forEach((p, i) => {
    const lit = RUNGS[i]?.[0] === r;
    // The rung stood at is the one gold plate among wooden ones.
    p.classList.toggle("wood", !lit);
    if (lit) p.setAttribute("aria-current", "true");
    else p.removeAttribute("aria-current");
  });
  bar.back.hidden = r === null || r === "yard";
  // With no yard here the nearest rung is the near steps about you: no yard of yours is there.
  const yardless = document.body.classList.contains("yardless");
  const first = bar.plates[0]?.firstElementChild;
  if (first && first.textContent !== rungName("yard", yardless)) first.textContent = rungName("yard", yardless);
  const named = bar.now?.firstElementChild;
  if (named && r !== null && named.textContent !== rungName(r, yardless)) named.textContent = rungName(r, yardless);
  // What covers the screen changed with the building stepping back or forward: the middle the view keeps you in with it, from the next frame.
  if (beyondYard() !== was) remeasure.due = true;
}

/** What covers the map read again after the next frame is drawn (`measureRung`): what was measured moved what stands by it (`main.ts`, `measure`). */
export const measureAgain = (): void => {
  remeasure.due = true;
};

/**
 * After a frame is drawn, the page laid out by the browser: what covers the map read again once, where the
 * last rung changed it (`tellRung`), or what was measured last moved what stands by it (`measureAgain`);
 * and with that, or where what covers the map changed (`coversChanged`: the rung, the country's bar come or
 * grown, the key folded), the feed placed clear of it again (`ui/feed-place.ts`): never left where it was put
 * before the bar was laid out, nor where the map had it once the tools are back.
 */
export function measureRung(): void {
  const covers = coversChanged();
  const due = remeasure.due;
  remeasure.due = false;
  if (due) rungHooks.changed();
  // The feed too, whatever moved: a note said on the map (a gate taken) is placed again clear of the tools once the
  // view steps back in to the yard, not left behind them where the map had it.
  if (due || covers) placeFeed();
}

/** Room kept between the bar and what it keeps clear of, in the page's pixels. */
const CLEAR = 12;

/** A box on the screen, in the page's pixels. */
export interface Box {
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

/**
 * Where the bar stands (its height `h`, in a window `tall` high), kept clear of the yard's project
 * card down the left (`card`, none where none is shown): under it where there is room above the tool
 * shelf (its top at `floor`), else beside it; down the middle of the left, as it stands by itself
 * (`index.html`), where nothing shown is in its way. As a style, "" for that.
 */
export function placeClear(card: Box | null, h: number, tall: number, floor: number): string {
  if (card === null || (tall - h) / 2 >= card.bottom + CLEAR) return "";
  const top = Math.round(card.bottom + CLEAR);
  return top + h <= floor - CLEAR
    ? `top: ${top}px; transform: none`
    : `left: ${Math.round(card.right + CLEAR)}px; top: ${Math.round(card.top)}px; transform: none`;
}

/** An element's visibility as its style and its parents' make it. */
const styled = (e: Element): string => getComputedStyle(e).visibility;

/** Where the bar stands now (`placeClear`), from the project card and the tool shelf as they are shown. */
function clearPlace(nav: HTMLElement): string {
  const track = document.getElementById("track");
  const card = nav.hidden || !shows(track, styled) ? null : track.getBoundingClientRect();
  const dock = document.getElementById("dock");
  const floor = shows(dock, styled) ? dock.getBoundingClientRect().top : window.innerHeight;
  return placeClear(card === null || card.height === 0 ? null : card, nav.offsetHeight, window.innerHeight, floor);
}

/** The bar put where it keeps clear (`clearPlace`), its style changed only when its place does. */
function keepClear(nav: HTMLElement): void {
  const place = clearPlace(nav);
  if (nav.dataset["place"] === place) return;
  nav.dataset["place"] = place;
  nav.style.cssText = place;
  // Moved, it covers another part of the screen: what keeps clear of it is measured again (`main.ts`).
  rungHooks.changed();
}

/**
 * On a phone, near in, the ladder folded to the rung's name (`index.html`) or opened: what covers the map
 * changes with it, told every time, a fold after the rung you are on was chosen too.
 */
function setOpen(open: boolean): void {
  bar.nav?.classList.toggle("open", open);
  coversMoved();
}

/** Escape folds the ladder first where it is open (`input.ts`): gives whether it was. */
export function foldLadder(): boolean {
  const open = bar.nav?.classList.contains("open") === true;
  if (open) setOpen(false);
  return open;
}

/** The bar, put on the page hidden; shown and lit as the rung changes, and kept clear of the yard's project as it is shown, and again when the window changes. Gives how to bring it up to date. */
export function rungBar(): () => void {
  // A press on the rung's name opens the ladder, and a rung chosen folds it again.
  bar.plates = RUNGS.map(([rung, words]) =>
    button("wood rung", [el("span", "", { text: words })], () => {
      setOpen(false);
      rungHooks.to(rung);
    }),
  );
  bar.back = button("wood back-to-you", [el("span", "", { text: "Back to you" })], () => rungHooks.back());
  bar.now = button("rung-now", [el("span", "", { text: "Yard" }), icon("up")], () =>
    setOpen(bar.nav?.classList.contains("open") !== true),
  );
  bar.nav = el("nav", "rungs k-s", { "aria-label": "Zoom" }, bar.now, ...bar.plates, bar.back);
  bar.nav.hidden = true;
  const key = outlineKey();
  document.body.append(bar.nav, key);
  // The key coming at the Town rung, or folding, changes what a sheet at the foot stands over (`main.ts`, `--keyh`).
  scope().observe(key, "size", () => rungHooks.changed());
  // A window made larger or smaller moves the card and the shelf: the bar is placed again then too.
  scope().on(window, "resize", () => {
    if (bar.nav !== null) keepClear(bar.nav);
  });
  // The yard's building fades out and back as the rung changes (`index.html`): once a fade ends, what covers the map is read again.
  for (const kind of ["transitionend", "transitioncancel"]) scope().on(document, kind, coversMoved);
  return () => {
    tellRung(rungHooks.now());
    if (bar.nav !== null) keepClear(bar.nav);
  };
}
