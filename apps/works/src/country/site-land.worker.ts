/**
 * The page's site-land worker, built beside the page as `site-land.worker.js`: makes a site's land for a member with no
 * yard yet (`siteLandText`, some 300 ms a site) off the page's thread, so a press on a site never stalls the page. It
 * reads the ground, heights and sites' outlines (`sites.png`) of the site's region itself, once, on its first job there,
 * as Leaf's take does: the first region's from the page's own files, a grown one's from Leaf.
 *
 * Asked: `["land", id, site, place, urls]`, `site` the site (its box and gate) in its region's own tiles, `place` its
 * index in its region's sites, `urls` its region's pictures (null for the first region's). Answers:
 * `["land", id, text | null, refused | null, ms]`, the land's record or why the site cannot carry it, and the
 * milliseconds it took. One job at a time, in the order asked.
 */
import { siteLandText, type WorldGround } from "@sequoia-leaf/country/world";
import { workerSide } from "@sequoia-leaf/kit/worker.ts";
import groundUrl from "@sequoia-leaf/world/data/ground.png";
import heightUrl from "@sequoia-leaf/world/data/height.png";
import sitesUrl from "@sequoia-leaf/world/data/sites.png";

import { grey } from "../grey.ts";
import { type JobSite, siteOf } from "./site-job.ts";

/** Each region's ground read, the first region's and the last other's kept; and the jobs, one after another. */
const held: { grounds: Map<string, Promise<WorldGround>>; last: Promise<void> } = {
  grounds: new Map(),
  last: Promise.resolve(),
};
const groundOf = (urls: readonly string[] | null): Promise<WorldGround> => {
  const [g = groundUrl, h = heightUrl, s = sitesUrl] = urls ?? [];
  const had = held.grounds.get(g);
  if (had !== undefined) return had;
  for (const k of held.grounds.keys()) if (k !== groundUrl) held.grounds.delete(k);
  const read = Promise.all([grey(g), grey(h), grey(s)]).then(([ground, height, sites]) => ({
    size: Math.round(Math.sqrt(ground.length)),
    ground,
    height,
    sites,
  }));
  held.grounds.set(g, read);
  return read;
};

/** A site's land made and answered; where its region's files could not be read, answered with none. */
async function make(id: number, site: JobSite, place: number, urls: readonly string[] | null): Promise<void> {
  try {
    const world = await groundOf(urls);
    const began = performance.now();
    const made = siteLandText(world, site, place, null);
    const ms = performance.now() - began;
    answer(["land", id, "text" in made ? made.text : null, "refused" in made ? made.refused : null, ms]);
  } catch (error) {
    // Answered with none, so the card says so; said, so it is seen.
    console.error(`The site-land worker could not make site ${id}'s land`, error);
    held.grounds.clear();
    answer(["land", id, null, null, 0]);
  }
}

const answer = workerSide((said) => {
  if (!Array.isArray(said) || said[0] !== "land") return;
  const [, id, raw, place, given] = said;
  const site = siteOf(raw);
  const urls = Array.isArray(given) && given.every((u) => typeof u === "string") ? given : null;
  if (typeof id !== "number" || typeof place !== "number" || site === null) return;
  held.last = held.last.then(() => make(id, site, place, urls));
});
