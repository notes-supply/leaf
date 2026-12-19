import { layStreets } from "@sequoia-leaf/country/city/surface.ts";
/**
 * The page's country-files worker, built beside the page as `country-files.worker.js`: reads a region's three pictures
 * (ground, heights, sites) off the page's thread, so opening the country or a region coming into view never holds a
 * frame for a decode, and works out its colours drawn back (`colours.ts`). It hands back their bytes, not copies.
 *
 * Asked: `["files", id, ground, height, sites, tints, stops?]`, the pictures' addresses and the page's tints. Answers:
 * `["files", id, ground, height, sites, far, wide, blocks, city]`; or `["files", id]` where one could not be read.
 * Asked: `["far", id, ground, height, sites, tints]`. Answers: `["far", id, height, wide, blocks]`: what a region is drawn
 * from far out, its sites a block (`blockSites`) for the map's marks there.
 * Asked: `["heights", id, height]`. Answers: `["heights", id, height]`, or `["heights", id]`.
 */
import { workerSide } from "@sequoia-leaf/kit/worker.ts";
import { HEIGHT_STEP } from "@sequoia-leaf/world";
import { type StreetPlan, surfaceRoads, surfaceStreets } from "@sequoia-leaf/world/city";

import { blockColours, blockSites, FAR_BLOCK, litColours, WIDE_BLOCK } from "./country/colours.ts";
import { grey } from "./grey.ts";

/** A region's pictures read, and its colours drawn back worked out, as an answer and the bytes it hands over. */
async function files(
  id: number,
  urls: readonly string[],
  tints: Uint8Array,
  streets: StreetPlan,
): Promise<[unknown[], Transferable[]]> {
  try {
    const [ground = new Uint8Array(), height = new Uint8Array(), sites = new Uint8Array()] = await Promise.all(
      urls.map((u) => grey(u)),
    );
    const side = Math.round(Math.sqrt(ground.length));
    const { city, bridges } = layStreets(ground, sites, streets);
    const far = blockColours(ground, side, tints, FAR_BLOCK);
    const n = side / WIDE_BLOCK;
    const wide = litColours(blockColours(ground, side, tints, WIDE_BLOCK), n, height, side / HEIGHT_STEP, WIDE_BLOCK);
    const read = [ground, height, sites, far, wide, blockSites(sites, side, WIDE_BLOCK), city];
    return [["files", id, ...read, bridges], read.map((b) => b.buffer)];
  } catch (error) {
    // Answered with none, so the page knows; said, so it is seen.
    console.error("The country-files worker could not read a region's pictures", error);
    return [["files", id], []];
  }
}

/** A region's heights, its colours past the window, lit, and its sites a block: all the page keeps while it is far out. */
async function farOf(
  id: number,
  urls: readonly string[],
  tints: Uint8Array,
  streets: StreetPlan,
): Promise<[unknown[], Transferable[]]> {
  try {
    const [ground = new Uint8Array(), height = new Uint8Array(), sites = new Uint8Array()] = await Promise.all(
      urls.map((u) => grey(u)),
    );
    const side = Math.round(Math.sqrt(ground.length));
    surfaceRoads(streets, ground, sites, side);
    surfaceStreets(streets, ground, sites, side);
    const n = side / WIDE_BLOCK;
    const wide = litColours(blockColours(ground, side, tints, WIDE_BLOCK), n, height, side / HEIGHT_STEP, WIDE_BLOCK);
    const blocks = blockSites(sites, side, WIDE_BLOCK);
    return [
      ["far", id, height, wide, blocks],
      [height.buffer, wide.buffer, blocks.buffer],
    ];
  } catch (error) {
    console.error("The country-files worker could not read a region's colours", error);
    return [["far", id], []];
  }
}

async function heights(id: number, url: string): Promise<[unknown[], Transferable[]]> {
  try {
    const height = await grey(url);
    return [["heights", id, height], [height.buffer]];
  } catch (error) {
    console.error("The country-files worker could not read a region's heights", error);
    return [["heights", id], []];
  }
}

const answer = workerSide((said) => {
  if (!Array.isArray(said)) return;
  const [kind, id, ...rest] = said;
  if (typeof id !== "number") return;
  const urls = rest.filter((u): u is string => typeof u === "string");
  const tints = rest.find((u) => u instanceof Uint8Array);
  const streets = rest.find(
    (v): v is StreetPlan =>
      typeof v === "object" &&
      v !== null &&
      "streets" in v &&
      Array.isArray(v.streets) &&
      "changes" in v &&
      Array.isArray(v.changes),
  );
  const asked =
    kind === "heights" && urls.length === 1
      ? heights(id, urls[0] ?? "")
      : kind === "files" && urls.length === 3 && tints !== undefined && streets
        ? files(id, urls, tints, streets)
        : kind === "far" && urls.length === 3 && tints !== undefined && streets
          ? farOf(id, urls, tints, streets)
          : null;
  void asked?.then(([message, moved]) => answer(message, moved));
});
