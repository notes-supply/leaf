/**
 * You in the country with no yard of your own there (`docs/COUNTRY.md` 11, "Guild Town's gate"): a
 * member who came out of Guild Town by its gate (`?at=square`) with no home, whether their yard stands
 * on the guild land or they have none. The page runs no yard of theirs. Leaf is not asked for it, as
 * opening the yard would start one. In its place stands a yard with no land (`noYard`): one tile, no
 * plot, nothing on it, its corner at the country's own, so nothing of it is drawn or walked into, and
 * the page's places are the country's. The building interface is never shown (`body.yardless`,
 * `index.html`), as you are outside every fence (`figure/out.ts`). You walk and drive, look at the land
 * and the people, and Home takes you to Guild Town's gate. Standing on a free home site, you may take
 * it there (`home/here.ts`), and the page becomes a yard on its site without loading again.
 *
 * How the page opens is decided once, as it opens (`arrival`): by the town's gate while the country is
 * open, on the square, as Leaf says the member stands; otherwise in the yard, as ever.
 */
import { emptyPlace, emptyYard, landOf, NONE, type Yard } from "@sequoia-leaf/factory";
import { countryOpen } from "@sequoia-leaf/kit/live.ts";
import { scope } from "@sequoia-leaf/kit/scope.ts";

import { CAPITAL, type Choices, homesOn } from "./home/routes.ts";
import { S } from "./state.ts";
import { readScreen } from "./yard.ts";

/**
 * Whether the page opened by Guild Town's gate (`square`: you stand in front of it on the capital's
 * square), and whether it runs no yard of yours (`yardless`). Whether you have a yard at all is Leaf's
 * word, heard where it matters (`home/here.ts`), never guessed.
 */
export const wander: { square: boolean; yardless: boolean } = { square: false, yardless: false };

/**
 * Opens the page as the member came (`arrival`, the address's `at`): by Guild Town's gate with no home,
 * the yard with no land in place of theirs, the building interface never shown, and their screen as
 * they keep it (`country`). Gives back how: `yard`, the yard as ever, which Leaf is asked for; `country`,
 * Leaf not asked for it; `unknown`, Leaf gave no word on the home, and nothing is opened.
 */
export async function openWandering(by: string | null): Promise<"yard" | "country" | "unknown"> {
  const a = await arrival(by, countryOpen(), (town) => homesOn().choices(town), waitFor);
  wander.square = a.at === "square";
  if (a.at === "unknown") return "unknown";
  if (a.at !== "square" || a.home) return "yard";
  wander.yardless = true;
  readScreen();
  S.world = noYard();
  // Out of every fence from the first: what is for building is never put up to be taken down.
  document.body.classList.add("yardless", "abroad");
  return "country";
}

/** A yard with no land: one tile that is no plot, nothing on it, its corner where the page puts it. */
export function noYard(): Yard {
  const land = landOf({
    w: 1,
    h: 1,
    deposit: new Uint8Array(1),
    water: new Uint8Array(1),
    trunk: new Uint8Array(1),
    plot: new Uint8Array([NONE]),
    plots: [],
    depot: [0, 0],
  });
  // The player's part of a new yard, on a place with nothing on it: not even a depot.
  return { ...emptyYard(land), ...emptyPlace(land) };
}

/** How the page opens: the yard as ever, or on the square by Guild Town's gate, with a home or not, and with a yard or not. */
export type Arrival =
  | { readonly at: "yard" }
  /** By the gate, and no word from Leaf on the home: nothing may be opened, as the yard would start one for somebody with none. */
  | { readonly at: "unknown" }
  | { readonly at: "square"; readonly home: true }
  | { readonly at: "square"; readonly home: false; readonly yard: boolean };

/** Waits so many seconds, on the page's clock. */
const waitFor = (seconds: number): Promise<void> => new Promise((go) => scope().after(seconds * 1000, go));

/** How many times Leaf is asked while it works out which sites are free (`coming`), before the page says it has no word. */
const ASKS = 6;

/**
 * How the page opens: `by`, the address's `at`; `open`, whether the country is open. By the town's gate
 * (`square`) while it is open, Leaf is asked for the member's home (`choices`, waiting as it says while
 * it works it out): on the square, with the home they have or none. With no word from Leaf (it did not
 * answer, or kept working it out), not known: nothing is opened, as the yard would start one for
 * somebody with none. Leaf saying the country is shut, or anything not by the gate, opens the yard.
 */
export async function arrival(
  by: string | null,
  open: boolean,
  choices: (town: number) => Promise<Choices>,
  wait: (seconds: number) => Promise<void>,
): Promise<Arrival> {
  if (by !== "square" || !open) return { at: "yard" };
  for (let n = 0; n < ASKS; n++) {
    // oxlint-disable-next-line no-await-in-loop -- asked again only once Leaf says when
    const c = await choices(CAPITAL);
    if (c.is === "chosen")
      return c.home === null ? { at: "square", home: false, yard: c.yard } : { at: "square", home: true };
    if (c.is === "shut") return { at: "yard" };
    if (c.is === "failed") return { at: "unknown" };
    // oxlint-disable-next-line no-await-in-loop -- as above
    await wait(c.seconds);
  }
  return { at: "unknown" };
}
