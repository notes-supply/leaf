import { describe, expect, test } from "bun:test";

import { Scope } from "@sequoia-leaf/kit/scope.ts";
import { streetsOf } from "@sequoia-leaf/world/city";
import file from "@sequoia-leaf/world/data/world.json";
import { firstRegion } from "@sequoia-leaf/world/regions";

import { picturesOf, readPictures } from "./country/regions.ts";
import { TINTS } from "./view/country.ts";

const urls = ["ground.png", "height.png", "sites.png"].map(
  (f) => new URL(`../../../packages/world/data/${f}`, import.meta.url).href,
);

describe("a region's pictures, read off the page's thread", () => {
  test("the worker hands back ground, heights, sites and their colours drawn back byte for byte as the page makes them itself", async () => {
    const streets = streetsOf(firstRegion(JSON.stringify(file)));
    const s = new Scope();
    const w = new Worker(new URL("./country-files.worker.ts", import.meta.url));
    s.hold(() => w.terminate());
    const said = await new Promise<unknown>((heard) => {
      s.on(w, "message", (e) => heard(e instanceof MessageEvent ? e.data : undefined));
      w.postMessage(["files", 7, ...urls, TINTS, streets], []);
    });
    s.close();
    const read = picturesOf(Array.isArray(said) ? said : null) ?? expect.unreachable("the worker's pictures");
    expect(read).toEqual(await readPictures(urls, TINTS, streets));
  });
});
