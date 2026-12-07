/**
 * Where the view is on the zoom's ladder in the country (`camera.ts`): Yard, Site, Town and Country,
 * the one it stands at lit, each a press to go there (the Map key goes to the town); and from the site
 * out, Back to you, which brings the view back to your figure at the zoom it came out from (Space
 * does too). Only on a yard on its site: a yard alone has no ladder past its plan, and no bar. With no
 * yard here (`body.yardless`, `wander.ts`) the rungs are the same, about you, and the nearest is "Near".
 *
 * The camera owns the zoom: it tells the bar the rung (`tellRung`) and gives it what its presses do
 * (`rungHooks`), so the bar, and the interface that holds it, load without the page's picture.
 */
import { el } from "@sequoia-leaf/kit/dom.ts";

import { setTool } from "../tools.ts";
import type { Rung } from "../zoom.ts";
import { button } from "./parts.ts";

/** The rungs, near to far, as the bar names them. */
const RUNGS: readonly (readonly [Rung, string])[] = [
  ["yard", "Yard"],
  ["site", "Site"],
  ["town", "Town"],
  ["country", "Country"],
];

/** What the bar's presses do, and the rung the view stands at: the camera's (`camera.ts`). */
export const rungHooks: { to: (r: Rung) => void; back: () => void; now: () => Rung | null } = {
  to: () => undefined,
  back: () => undefined,
  now: () => null,
};

/** The bar's plates and Back to you, once it is up. */
const bar: { plates: HTMLButtonElement[]; back: HTMLButtonElement | null; nav: HTMLElement | null } = {
  plates: [],
  back: null,
  nav: null,
};

/** The rung the view stands at, as last told: what the page shows of the yard by it (`beyondYard`). */
const shown: { rung: Rung | null } = { rung: null };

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
  shown.rung = r;
  // Stepping back, the building puts down what was in hand, as going out of the gate does (`abroad.ts`); coming back in picks nothing up.
  if (beyondYard() && !was) setTool(null);
  if (bar.nav === null || bar.back === null) return;
  document.body.classList.toggle("far", beyondYard());
  document.body.classList.toggle("map", asMap());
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
  const near = document.body.classList.contains("yardless") ? "Near" : "Yard";
  const first = bar.plates[0]?.firstElementChild;
  if (first && first.textContent !== near) first.textContent = near;
}

/** Room kept between the bar and what it keeps clear of, in the page's pixels. */
const CLEAR = 12;

/**
 * Where the bar stands, kept clear of the yard's own interface down the left (its project, `#track`):
 * under it where there is room above the tool shelf (`#dock`), else beside it; down the middle of the
 * left, as it stands by itself (`index.html`), where nothing is in its way. As a style, "" for that.
 */
function clearPlace(nav: HTMLElement): string {
  const track = document.getElementById("track");
  const card = track === null || track.hidden || nav.hidden ? null : track.getBoundingClientRect();
  if (card === null || card.height === 0) return "";
  const h = nav.offsetHeight;
  if ((window.innerHeight - h) / 2 >= card.bottom + CLEAR) return "";
  const dock = document.getElementById("dock");
  const floor = dock === null || dock.hidden ? window.innerHeight : dock.getBoundingClientRect().top;
  const top = Math.round(card.bottom + CLEAR);
  return top + h <= floor - CLEAR
    ? `top: ${top}px; transform: none`
    : `left: ${Math.round(card.right + CLEAR)}px; top: ${Math.round(card.top)}px; transform: none`;
}

/** The bar put where it keeps clear (`clearPlace`), its style changed only when its place does. */
function keepClear(nav: HTMLElement): void {
  const place = clearPlace(nav);
  if (nav.dataset["place"] === place) return;
  nav.dataset["place"] = place;
  nav.style.cssText = place;
}

/** The bar, put on the page hidden; shown and lit as the rung changes, and kept clear of the yard's project. Gives how to bring it up to date. */
export function rungBar(): () => void {
  bar.plates = RUNGS.map(([rung, words]) =>
    button("wood rung", [el("span", "", { text: words })], () => rungHooks.to(rung)),
  );
  bar.back = button("wood back-to-you", [el("span", "", { text: "Back to you" })], () => rungHooks.back());
  bar.nav = el("nav", "rungs k-s", { "aria-label": "Zoom" }, ...bar.plates, bar.back);
  bar.nav.hidden = true;
  document.body.append(bar.nav);
  return () => {
    tellRung(rungHooks.now());
    if (bar.nav !== null) keepClear(bar.nav);
  };
}
