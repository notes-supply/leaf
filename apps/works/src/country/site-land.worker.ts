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
 *
 * Asked `["lays", id, site, place, urls, text, lands, stood]` for a member with a yard (its state, the land records it
 * names as `[id, land]` pairs, and `[w, h]`, the box it left this site with, or null): whether it lays there as the move
 * lays it (`yardLays`, seconds for a large yard). Answers
 * `["lays", id, why | null, fault]`. Only the last asked is laid: one
 * asked before it, or dropped (`["drop"]`, its card closed), is skipped when its turn comes.
 *
 * Asked `["room", id, site, place, urls, w, h]`: whether the site has room for a yard needing `w` by `h` as the move lays
 * it (`yardRoom`, a few milliseconds), for the map's marks. Answers `["room", id, w, h, holds]`; every one asked is told.
 */
import { siteLandText, type WorldGround, yardLays, yardRoom } from "@sequoia-leaf/country/world";
import { decode, type Land } from "@sequoia-leaf/factory";
import { workerSide } from "@sequoia-leaf/kit/worker.ts";
import groundUrl from "@sequoia-leaf/world/data/ground.png";
import heightUrl from "@sequoia-leaf/world/data/height.png";
import sitesUrl from "@sequoia-leaf/world/data/sites.png";

import { grey } from "../grey.ts";
import { type JobSite, siteOf } from "./site-job.ts";

/** Each region's ground read, the first region's and the last other's kept; and the jobs, one after another. */
const held: { grounds: Map<string, Promise<WorldGround>>; last: Promise<void>; wanted: number | null } = {
  grounds: new Map(),
  last: Promise.resolve(),
  // The site whose laying is still wanted: the last asked, none once dropped.
  wanted: null,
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

/** A yard laid on a site and answered, if it is still wanted when its turn comes; a fault answered as one. */
async function lay(
  id: number,
  site: JobSite,
  place: number,
  urls: readonly string[] | null,
  yard: Yarded,
  stood: { readonly w: number; readonly h: number } | null,
): Promise<void> {
  if (held.wanted !== id) return;
  try {
    const world = await groundOf(urls);
    const y = decode(yard.text, new Map(yard.lands));
    if (held.wanted !== id) return;
    answer(y === null ? ["lays", id, null, true] : ["lays", id, yardLays(world, site, place, y, stood), false]);
  } catch (error) {
    console.error(`The site-land worker could not lay a yard on site ${id}`, error);
    held.grounds.clear();
    answer(["lays", id, null, true]);
  }
}

/** A site asked whether it has room for a yard needing `w` by `h`, and answered; where it cannot be told, it has (Leaf decides). */
async function room(id: number, site: JobSite, place: number, urls: readonly string[] | null, w: number, h: number) {
  try {
    const world = await groundOf(urls);
    answer(["room", id, w, h, yardRoom(world, site, place, { w, h })]);
  } catch (error) {
    console.error(`The site-land worker could not measure site ${id}`, error);
    answer(["room", id, w, h, true]);
  }
}

/** A member's yard as a job sends it: its state, and the land records it names as `[id, land]` pairs. */
interface Yarded {
  readonly text: string;
  readonly lands: [string, Land][];
}
/** Whether a message's lands are `[id, land]` pairs. */
const isLands = (v: unknown): v is [string, Land][] =>
  Array.isArray(v) && v.every((p) => Array.isArray(p) && typeof p[0] === "string");

const answer = workerSide((said) => {
  if (!Array.isArray(said)) return;
  if (said[0] === "drop") held.wanted = null;
  if (said[0] !== "land" && said[0] !== "lays" && said[0] !== "room") return;
  const [kind, id, raw, place, given, text, lands, back] = said;
  const [w, h] = [text, lands];
  const site = siteOf(raw);
  const urls = Array.isArray(given) && given.every((u) => typeof u === "string") ? given : null;
  if (typeof id !== "number" || typeof place !== "number" || site === null) return;
  if (kind === "land") held.last = held.last.then(() => make(id, site, place, urls));
  else if (kind === "room" && typeof w === "number" && typeof h === "number")
    held.last = held.last.then(() => room(id, site, place, urls, w, h));
  else if (typeof text === "string" && isLands(lands)) {
    held.wanted = id;
    const stood =
      Array.isArray(back) && typeof back[0] === "number" && typeof back[1] === "number"
        ? { w: back[0], h: back[1] }
        : null;
    held.last = held.last.then(() => lay(id, site, place, urls, { text, lands }, stood));
  }
});
