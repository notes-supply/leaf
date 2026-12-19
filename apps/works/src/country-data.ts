/**
 * The world's files for the country behind the yard (`country-behind.ts`), a chunk of its own: the first region from the
 * page's own files, the regions grown since from Leaf (`country/regions.ts`), each region's pictures read only once it
 * comes into view.
 */
import groundUrl from "@sequoia-leaf/world/data/ground.png";
import heightUrl from "@sequoia-leaf/world/data/height.png";
import sitesUrl from "@sequoia-leaf/world/data/sites.png";
import file from "@sequoia-leaf/world/data/world.json";
import { firstRegion } from "@sequoia-leaf/world/regions";

import { Country, grownRegions, readPictures } from "./country/regions.ts";
import { TINTS } from "./view/country.ts";

export { cityLights, drawCapital, makeCapital, overCapital } from "./city/capital.ts";
export { cityDoor } from "./city/visit.ts";

const at = (u: string): string => new URL(u, document.baseURI).href;

export async function countryData(): Promise<Country> {
  const urls = [at(groundUrl), at(heightUrl), at(sitesUrl)] as const;
  const first = firstRegion(JSON.stringify(file));
  return Country.open({ file: first, urls }, grownRegions(), TINTS, (u, streets) => readPictures(u, TINTS, streets));
}
