/**
 * The page's site-land worker, built beside the page as `site-land.worker.js`: makes a site's land for a member with no
 * yard yet (`siteLandText`, some 300 ms a site) off the page's thread, so a press on a site never stalls the page. It
 * reads the world's ground, heights and sites' outlines (`sites.png`) itself, once, on its first job, as Leaf's take does.
 *
 * Asked: `["land", id, site, place]`, `site` the world's site (its box and gate), `place` its index in the world's sites.
 * Answers: `["land", id, text | null, refused | null, ms]`, the land's record or why the site cannot carry it, and the
 * milliseconds it took. One job at a time, in the order asked.
 */
import { siteLandText, type WorldGround } from "@sequoia-leaf/country/world";
import { workerSide } from "@sequoia-leaf/kit/worker.ts";
import { SIZE } from "@sequoia-leaf/world";
import groundUrl from "@sequoia-leaf/world/data/ground.png";
import heightUrl from "@sequoia-leaf/world/data/height.png";
import sitesUrl from "@sequoia-leaf/world/data/sites.png";

import { grey } from "../grey.ts";
import { type JobSite, siteOf } from "./site-job.ts";

/** The world's ground, read once; and the jobs, one after another. */
const held: { ground: Promise<WorldGround> | null; last: Promise<void> } = { ground: null, last: Promise.resolve() };
const groundOf = (): Promise<WorldGround> =>
  (held.ground ??= Promise.all([grey(groundUrl), grey(heightUrl), grey(sitesUrl)]).then(([ground, height, sites]) => ({
    size: SIZE,
    ground,
    height,
    sites,
  })));

/** A site's land made and answered; where the world's files could not be read, answered with none. */
async function make(id: number, site: JobSite, place: number): Promise<void> {
  try {
    const world = await groundOf();
    const began = performance.now();
    const made = siteLandText(world, site, place, null);
    const ms = performance.now() - began;
    answer(["land", id, "text" in made ? made.text : null, "refused" in made ? made.refused : null, ms]);
  } catch (error) {
    // Answered with none, so the card says so; said, so it is seen.
    console.error(`The site-land worker could not make site ${id}'s land`, error);
    held.ground = null;
    answer(["land", id, null, null, 0]);
  }
}

const answer = workerSide((said) => {
  if (!Array.isArray(said) || said[0] !== "land") return;
  const [, id, raw, place] = said;
  const site = siteOf(raw);
  if (typeof id !== "number" || typeof place !== "number" || site === null) return;
  held.last = held.last.then(() => make(id, site, place));
});
