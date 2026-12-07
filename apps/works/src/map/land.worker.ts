/**
 * The page's land worker (`pool.ts`), built beside the page as `land.worker.js`: opens the country's
 * region on the waters and the base the page fetched, takes in each town's and stretch's part as the
 * page sends it (the land kept round the capital too, `kept.ts`), and makes the pictures of the land the far rungs ask for (`tiles.ts`), off the page's
 * thread: a block of the land's tiles as cells (`blockpaint.ts`), or a box of the country sketched
 * (`sketch.ts`). Each is answered as a picture the page lays as it is, or its pixels where this
 * browser makes no picture in a worker.
 *
 * Asked: `["open", waters, base]`, `["part", name, bytes]`, `["cells", id, x0, y0, k, codes]`,
 * `["sketch", id, x0, y0, g, codes]`, `codes` the sites' codes the block reads (`sites.ts`) or null;
 * `["feet", id, bx, by, holds]`, a block of the walking solid's feet (`figure/feet.ts`), `holds` 1 where a
 * mover waits on it (`turns.ts`: the rest held meanwhile); and
 * `["floor", id, x, y, w, h, first]`, a chunk of the floor's country ground (`floor.ts`), its corner at (`x`,
 * `y`) in the country's pixels, painted as the page paints it (`art/country/paint.ts`, `paintAll`),
 * first in turn where the view waits on it to come back in (`first` 1, as a seventh); and
 * `["stands", id, x, y, w, h]`, what stands in a box of the country (`art/country/standing.ts`).
 * Answers: `["made", id, picture | null, px, pixels | null, ms]`, `ms` the
 * time the picture took to make, for a review page; `["feet", id, is, boxes, on, ms]`, the block packed
 * (each null where it could not be made); `["floor", id, pixels | null, ms]`, its pixels packed
 * (`pack`), moved to the page; `["stands", id, standing | null, ms]`.
 *
 * A block of feet is made as it is asked: a press waits on it. Everything else waits its turn, one job a
 * turn (`turns.ts`): the floor's chunks a view waits on to come back in, then the far pictures, then the
 * floor's other chunks and what stands. A block of feet waits for the one job being made at most.
 */
import { Scope } from "@sequoia-leaf/kit/scope.ts";
import { workerSide } from "@sequoia-leaf/kit/worker.ts";
import { keptOf, type Region } from "@sequoia-leaf/land";

import { paintAll } from "../art/country/paint.ts";
import { standingIn } from "../art/country/standing.ts";
import { partIn, regionOn } from "../country.ts";
import { blockOf, packFeet } from "../figure/feet.ts";
import { type BlockLand, blockPixels, blockTiles } from "./blockpaint.ts";
import { KeptLand } from "./kept.ts";
import { LineIndex, linesOf, onSquare, squareBox } from "./lines.ts";
import { BoxSites, SitedLand, sitedStands } from "./sites.ts";
import { SKETCH_BLOCK, sketchPixels } from "./sketch.ts";
import { standsIn } from "./stands.ts";
import { Turns } from "./turns.ts";

/** The region, once opened, what a block of it is drawn from, and its land as kept round the capital (`kept.ts`). */
const opened: { region: Region | null; block: BlockLand | null; kept: KeptLand | null } = {
  region: null,
  block: null,
  kept: null,
};

const answer = workerSide((said) => {
  if (!Array.isArray(said)) return;
  const [what, a, b, c, d, e] = said;
  if (what === "open" && a instanceof Uint8Array && b instanceof Uint8Array) open(a, b);
  else if (what === "part" && typeof a === "string" && b instanceof Uint8Array) takeIn(a, b);
  else if ((what === "cells" || what === "sketch") && [a, b, c, d].every((n) => typeof n === "number")) {
    const [id, x0, y0, grain, sites] = [Number(a), Number(b), Number(c), Number(d), boxSites(e)];
    turns.asked("picture", () => void make(what, id, x0, y0, grain, sites));
  } else if (what === "feet" && [a, b, c].every((n) => typeof n === "number")) {
    const [id, bx, by] = [Number(a), Number(b), Number(c)];
    turns.asked("feet", () => feet(id, bx, by), d === 1);
  } else {
    const job = turnJobOf(said);
    // A floor chunk the view waits on to come back in (`first`) goes before the far pictures.
    if (job !== null) turns.asked(said[6] === 1 ? "first" : "later", () => doTurn(job));
  }
});

/** A floor chunk or what stands in a box, as the page asked for it; null for anything else. */
function turnJobOf(said: readonly unknown[]): TurnJob | null {
  const [what, id, x, y, w, h] = said;
  if (what !== "floor" && what !== "stands") return null;
  if (![id, x, y, w, h].every((n) => typeof n === "number")) return null;
  return { what, id: Number(id), x: Number(x), y: Number(y), w: Number(w), h: Number(h) };
}

/** A chunk of the floor, or what stands in a box, asked for: its job's number, and its box in the country's pixels. */
interface TurnJob {
  readonly what: "floor" | "stands";
  readonly id: number;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/** What waits its turn (`turns.ts`); and the worker's turn, a message to itself that comes after whatever was asked before it. */
const turn = new MessageChannel();
const worker = new Scope();
const turns = new Turns<() => void>(
  (job) => job(),
  () => turn.port2.postMessage(0),
  () => performance.now(),
  (ms, fn) => void worker.after(ms, fn),
);
worker.on(turn.port1, "message", () => turns.turn());
turn.port1.start();

/** A floor chunk painted, or what stands in a box found, and answered. */
function doTurn(job: TurnJob): void {
  const { region } = opened;
  if (region === null) {
    answer([job.what, job.id, null]);
    return;
  }
  try {
    const began = performance.now();
    if (job.what === "stands") {
      const found = standingIn(region, { x: job.x, y: job.y, w: job.w, h: job.h });
      answer(["stands", job.id, found, performance.now() - began]);
      return;
    }
    const out = new Uint32Array(job.w * job.h);
    paintAll(region, job.x, job.y, job.w, job.h, out);
    answer(["floor", job.id, out.buffer, performance.now() - began], [out.buffer]);
  } catch (error) {
    // Answered with nothing, so the page does it itself; said, so it is seen.
    console.error(
      `The land worker could not make ${job.what === "floor" ? "a chunk of the floor" : "what stands in a box"}`,
      error,
    );
    answer([job.what, job.id, null]);
  }
}

/** A block of the walking solid's feet, made from the region as the page would, and sent packed. */
function feet(id: number, bx: number, by: number): void {
  const { region } = opened;
  if (region === null) {
    answer(["feet", id, null]);
    return;
  }
  try {
    const began = performance.now();
    const p = packFeet(blockOf(region, bx, by));
    answer(["feet", id, p.is, p.boxes, p.on, performance.now() - began], [p.is.buffer, p.boxes.buffer, p.on.buffer]);
  } catch (error) {
    // Answered with nothing, so the page makes it itself; said, so it is seen.
    console.error("The land worker could not make a block of feet", error);
    answer(["feet", id, null]);
  }
}

function open(waters: Uint8Array, base: Uint8Array): void {
  const region = regionOn(waters, base);
  if (region === null) return;
  const { land, layout } = region;
  const lines = new LineIndex(() =>
    linesOf(
      layout.roads,
      layout.townParts.flatMap((t) => t.lanes),
    ),
  );
  const kept = new KeptLand(land);
  opened.region = region;
  opened.kept = kept;
  opened.block = {
    land: kept,
    square: onSquare(layout.towns.map(squareBox)),
    stands: (x, y, w, h) => standsIn(land, layout, x, y, w, h),
    ways: (box) => lines.near(box),
  };
}

/** The sites' codes sent with a job (`pool.ts`): its box, a tile every step, and the codes; none where no site lies there. */
function boxSites(sent: unknown): BoxSites | null {
  if (!Array.isArray(sent)) return null;
  const [x0, y0, step, w, h, codes] = sent;
  if (![x0, y0, step, w, h].every((n) => typeof n === "number") || !(codes instanceof Uint8Array)) return null;
  return new BoxSites(Number(x0), Number(y0), Number(step), Number(w), Number(h), codes);
}

/** A block's land with its sites' tiles their own lands' (`sites.ts`). */
const sited = (block: BlockLand, sites: BoxSites | null): BlockLand =>
  sites === null
    ? block
    : { ...block, land: new SitedLand(block.land, sites), stands: sitedStands(block.stands, sites) };

/** A part taken in whole: a worker has no frame to keep. A kept piece of the land answers for its tiles from now. */
function takeIn(part: string, bytes: Uint8Array): void {
  const plan = opened.region?.layout;
  if (plan === undefined) return;
  if (keptOf(part) !== null) {
    opened.kept?.add(bytes);
    return;
  }

  const steps = partIn(plan, part, bytes);
  while (steps.next().done !== true);
}

/** A picture made, and sent as a picture where this browser makes them here, else as pixels. */
async function make(
  what: "cells" | "sketch",
  id: number,
  x0: number,
  y0: number,
  grain: number,
  sites: BoxSites | null,
): Promise<void> {
  const { region, block } = opened;
  if (region === null || block === null) {
    answer(["made", id, null, 0, null]);
    return;
  }
  try {
    const began = performance.now();
    const pixels =
      what === "cells"
        ? blockPixels(sited(block, sites), x0, y0, grain)
        : sketchPixels(region.land, region.layout, x0, y0, grain, sites);
    const px = what === "cells" ? blockTiles(grain) * grain : SKETCH_BLOCK;
    const ms = performance.now() - began;
    if (typeof createImageBitmap !== "function") {
      answer(["made", id, null, px, pixels.buffer, ms], [pixels.buffer]);
      return;
    }
    const image = await createImageBitmap(new ImageData(new Uint8ClampedArray(pixels.buffer), px, px));
    answer(["made", id, image, px, null, ms], [image]);
  } catch (error) {
    // Answered with nothing, so the page asks again or makes it itself; said, so it is seen.
    console.error("The land worker could not make a picture", error);
    answer(["made", id, null, 0, null]);
  }
}
