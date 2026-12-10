/**
 * The page's country-files worker, built beside the page as `country-files.worker.js`: reads the country's three
 * pictures (ground, heights, sites) off the page's thread, so opening the country never holds a frame for a decode,
 * and hands their bytes back, not copies of them.
 *
 * Asked: `["files", ground, height, sites]`, the pictures' addresses. Answers: `["files", ground, height, sites]`, the
 * bytes; or `["files"]` where one could not be read (the page then reads them itself).
 */
import { workerSide } from "@sequoia-leaf/kit/worker.ts";

import { grey } from "./grey.ts";

const answer = workerSide((said) => {
  if (!Array.isArray(said) || said[0] !== "files") return;
  const urls = said.slice(1, 4).filter((u): u is string => typeof u === "string");
  if (urls.length !== 3) return;
  Promise.all(urls.map((u) => grey(u))).then(
    (read) =>
      answer(
        ["files", ...read],
        read.map((b) => b.buffer),
      ),
    (error: unknown) => {
      // Answered with none, so the page reads them itself; said, so it is seen.
      console.error("The country-files worker could not read the country's pictures", error);
      answer(["files"]);
    },
  );
});
