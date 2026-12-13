/**
 * Which of your yards the page builds in, kept on this device as you choose it (Build here, Home: `building.ts`): an
 * outpost's site, or none for your home. The page opens onto it (`yard.ts`) while your state still holds that outpost;
 * else onto your home. Your state is one and runs whole whichever you build in: this chooses only what you see and
 * build on (its art, its place on the map, the camera, the tools and the site each command names).
 */
import { type Yard, yardAt } from "@sequoia-leaf/factory";

/** Under what the choice is kept, by player. */
const KEY = "works-builds-on";

const keyOf = (player: string): string => `${KEY}:${player}`;

/** The site the page builds on for `player`, their state `home`: a kept outpost of theirs still held, else none (the home). */
export function buildsOn(player: string, home: Yard): number | null {
  try {
    const kept = Number(localStorage.getItem(keyOf(player)) ?? Number.NaN);
    return Number.isInteger(kept) && yardAt(home, kept) !== null ? kept : null;
  } catch {
    return null;
  }
}

/** Keeps the site to build on for `player` (none: the home). */
export function keepBuildsOn(player: string, site: number | null): void {
  try {
    if (site === null) localStorage.removeItem(keyOf(player));
    else localStorage.setItem(keyOf(player), String(site));
  } catch {
    // A device that keeps nothing builds on the home, as a fresh page does.
  }
}
