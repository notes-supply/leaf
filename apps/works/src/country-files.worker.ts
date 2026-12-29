import { workerSide } from "@sequoia-leaf/kit/worker.ts";
import { HEIGHT_STEP } from "@sequoia-leaf/world";
import { type RoadPlan, surfaceRoads } from "@sequoia-leaf/world/roads";

import { blockColours, blockSites, FAR_BLOCK, litColours, WIDE_BLOCK } from "./country/colours.ts";
import { grey } from "./grey.ts";

/** A region's pictures read, and its colours drawn back worked out, as an answer and the bytes it hands over. */
async function files(
  id: number,
  urls: readonly string[],
  tints: Uint8Array,
  roads: RoadPlan,
): Promise<[unknown[], Transferable[]]> {
  try {
    const [ground = new Uint8Array(), height = new Uint8Array(), sites = new Uint8Array()] = await Promise.all(
      urls.map((u) => grey(u)),
    );
    const side = Math.round(Math.sqrt(ground.length));
    surfaceRoads(roads, ground, sites, side);
    const far = blockColours(ground, side, tints, FAR_BLOCK);
    const n = side / WIDE_BLOCK;
    const wide = litColours(blockColours(ground, side, tints, WIDE_BLOCK), n, height, side / HEIGHT_STEP, WIDE_BLOCK);
    const read = [ground, height, sites, far, wide, blockSites(sites, side, WIDE_BLOCK)];
    return [["files", id, ...read], read.map((b) => b.buffer)];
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
  roads: RoadPlan,
): Promise<[unknown[], Transferable[]]> {
  try {
    const [ground = new Uint8Array(), height = new Uint8Array(), sites = new Uint8Array()] = await Promise.all(
      urls.map((u) => grey(u)),
    );
    const side = Math.round(Math.sqrt(ground.length));
    surfaceRoads(roads, ground, sites, side);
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
  const roads = rest.find(
    (v): v is RoadPlan =>
      typeof v === "object" &&
      v !== null &&
      "towns" in v &&
      Array.isArray(v.towns) &&
      "junctions" in v &&
      Array.isArray(v.junctions) &&
      "changes" in v &&
      Array.isArray(v.changes),
  );
  const asked =
    kind === "heights" && urls.length === 1
      ? heights(id, urls[0] ?? "")
      : kind === "files" && urls.length === 3 && tints !== undefined && roads
        ? files(id, urls, tints, roads)
        : kind === "far" && urls.length === 3 && tints !== undefined && roads
          ? farOf(id, urls, tints, roads)
          : null;
  void asked?.then(([message, moved]) => answer(message, moved));
});
