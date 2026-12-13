/** The CPU floor beyond the opening view. The page asks once and takes each part as it comes. */
import { workerSide } from "@sequoia-leaf/kit/worker.ts";

import { floorOf, floorPixels, type Ground } from "./art/ground.ts";
import type { Box } from "./ground-source.ts";

interface Job {
  readonly ground: Pick<Ground, "land" | "lane" | "bounds" | "sited">;
  readonly cleared: readonly boolean[];
  readonly parts: readonly Box[];
}

const isJob = (m: unknown): m is Job =>
  typeof m === "object" && m !== null && "ground" in m && "cleared" in m && "parts" in m;

const answer = workerSide((job) => {
  if (!isJob(job)) return;
  const { ground, cleared, parts } = job;
  const at = floorOf(ground.land, undefined, true, ground.sited, () => ground.lane);
  for (const box of parts) {
    const img = new ImageData(box.w, box.h);
    const painting = floorPixels(img, ground, at, box, (n) => cleared[n] === true);
    while (!painting.next().done);
    answer(img, [img.data.buffer]);
  }
});
