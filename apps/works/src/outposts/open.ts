/**
 * Outposts opening to a member (`docs/COUNTRY.md` 10; the owner's call, 12-08). The moment their yard may
 * take its first, by the rules' own test (`may.ts`), it is told once, as a tier's opening is: the notice
 * over the yard (`ui/notes.ts`'s `tellOpened`), kept as told with the lessons taken (`yard.ts`'s screen).
 * From then the tier's screen carries the same line while they hold fewer outposts than they may
 * (`ui/tier.ts`). Each has Show the towns: the view to the Country rung, every town that takes outposts
 * ringed (the map's mark for a place, `ui/place-card.ts`'s `markTowns`), and the feed saying what to do
 * next. Nothing of it with the country shut, in a visit, in a yard alone, or before a home is taken.
 */
import type { Plan } from "@sequoia-leaf/land";

import { countryside } from "../countryside.ts";
import { homeAsked } from "../home/offer.ts";
import { countryFar, type MapPlace } from "../map/country.ts";
import { S } from "../state.ts";
import { feed, tellOpened } from "../ui/notes.ts";
import { $ } from "../ui/parts.ts";
import { markTowns } from "../ui/place-card.ts";
import { rungHooks } from "../ui/rungs.ts";
import { keepScreen, screen } from "../yard.ts";
import { thingsOf } from "./card.ts";
import { mayTakeOutpost } from "./may.ts";

/** The notice's title, and the line it and the tier's screen say. */
export const OUTPOSTS_OPEN = "Outposts open";
export const OUTPOSTS_LINE = "You may take an outpost: land in another town, worked for what your yard cannot make.";
/** The button that shows where, and what the feed says once it has. */
export const SHOW_TOWNS = "Show the towns";
export const TOWNS_NEXT = "Press a town, then Drive there.";
/** Under what the telling is kept as told, among the lessons taken. */
export const TOLD = "outposts-open";

/** Whether outposts are offered to the member here: the country open round their own yard in its home, and the rules letting them take one. */
export const outpostsOffered = (): boolean =>
  countryside() !== null && S.visiting === null && !S.alone && S.home.land.id !== undefined && mayTakeOutpost(S.home);

/** Every town that takes outposts (all but the capital), as the map marks a place. */
export const outpostTowns = (plan: Plan): MapPlace[] =>
  plan.towns.flatMap((_, town): MapPlace[] => (thingsOf(plan, town) === null ? [] : [{ is: "town", town }]));

/** Shows the towns: the view to the Country rung, the towns that take outposts ringed, and what to do next. */
export function showTheTowns(): void {
  const far = countryFar.now;
  rungHooks.to("country");
  if (far !== null) markTowns(far.region, outpostTowns(far.region.layout));
  feed(TOWNS_NEXT, "gold");
}

/** Whether something else is being said over the yard: the letter of a time away, a home asked or told, another notice. */
const saying = (): boolean => S.world.away !== null || !$("letter").hidden || homeAsked() || !$("banner").hidden;

/** Tells a member once that outposts are open to them, the first moment they are and nothing else is being said. */
export function tellOutpostsOnce(): void {
  if (screen.taught.includes(TOLD) || !outpostsOffered() || saying()) return;
  screen.taught.push(TOLD);
  keepScreen();
  tellOpened(OUTPOSTS_OPEN, OUTPOSTS_LINE, { words: SHOW_TOWNS, act: showTheTowns });
}
