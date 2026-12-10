/** The world's files for the country behind the yard (`country-behind.ts`): a chunk of its own, fetched only when the switch is on. */
import { Scope } from "@sequoia-leaf/kit/scope.ts";
import { startWorker } from "@sequoia-leaf/kit/worker.ts";
import { readWorld } from "@sequoia-leaf/world";
import groundUrl from "@sequoia-leaf/world/data/ground.png";
import heightUrl from "@sequoia-leaf/world/data/height.png";
import sitesUrl from "@sequoia-leaf/world/data/sites.png";
import file from "@sequoia-leaf/world/data/world.json";

import { grey } from "./grey.ts";
import type { CountryData } from "./view/country.ts";

/** The country's pictures: its ground, heights and sites, a byte a tile (or a height texel). */
type Files = readonly [Uint8Array, Uint8Array, Uint8Array];

export async function countryData(): Promise<CountryData> {
  // Read off the page's thread where a worker can (some 100 ms each on a phone); else here, as before.
  const [ground, height, sites] =
    (await offThread()) ?? (await Promise.all([grey(groundUrl), grey(heightUrl), grey(sitesUrl)]));
  // Through the world's own reader, which says what the file holds.
  return { world: readWorld(JSON.stringify(file)), ground, height, sites };
}

/** The pictures as the country-files worker answers them (`country-files.worker.ts`); null for an answer without them. */
export function filesOf(said: unknown): Files | null {
  if (!Array.isArray(said) || said[0] !== "files") return null;
  const [, ground, height, sites] = said;
  return ground instanceof Uint8Array && height instanceof Uint8Array && sites instanceof Uint8Array
    ? [ground, height, sites]
    : null;
}

/** The pictures read in the country-files worker, their bytes handed over; null where it cannot (the page reads them itself). */
function offThread(): Promise<Files | null> {
  return new Promise((done) => {
    const s = new Scope();
    const end = (read: Files | null): void => {
      s.close();
      done(read);
    };
    const w = startWorker(
      "country-files",
      s,
      (said) => end(filesOf(said)),
      () => end(null),
    );
    if (w === null) end(null);
    else w.send(["files", ...[groundUrl, heightUrl, sitesUrl].map((u) => new URL(u, document.baseURI).href)]);
  });
}
