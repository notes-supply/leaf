/** The world's files for the country behind the yard (`country-behind.ts`): a chunk of its own, fetched only when the switch is on. */
import { readWorld } from "@sequoia-leaf/world";
import groundUrl from "@sequoia-leaf/world/data/ground.png";
import heightUrl from "@sequoia-leaf/world/data/height.png";
import sitesUrl from "@sequoia-leaf/world/data/sites.png";
import file from "@sequoia-leaf/world/data/world.json";

import { grey } from "./grey.ts";
import type { CountryData } from "./view/country.ts";

export async function countryData(): Promise<CountryData> {
  const [ground, height, sites] = await Promise.all([grey(groundUrl), grey(heightUrl), grey(sitesUrl)]);
  // Through the world's own reader, which says what the file holds.
  return { world: readWorld(JSON.stringify(file)), ground, height, sites };
}
