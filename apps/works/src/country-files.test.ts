import { describe, expect, test } from "bun:test";

import { Scope } from "@sequoia-leaf/kit/scope.ts";

import { filesOf } from "./country-data.ts";
import { grey } from "./grey.ts";

const urls = ["ground.png", "height.png", "sites.png"].map(
  (f) => new URL(`../../../packages/world/data/${f}`, import.meta.url).href,
);

describe("the country's pictures, read off the page's thread", () => {
  test("the worker hands back ground, heights and sites byte for byte as the page reads them itself", async () => {
    const s = new Scope();
    const w = new Worker(new URL("./country-files.worker.ts", import.meta.url));
    s.hold(() => w.terminate());
    const said = await new Promise<unknown>((heard) => {
      s.on(w, "message", (e) => heard(e instanceof MessageEvent ? e.data : undefined));
      w.postMessage(["files", ...urls], []);
    });
    s.close();
    const read = filesOf(said) ?? expect.unreachable("the worker's pictures");
    expect([...read]).toEqual(await Promise.all(urls.map((u) => grey(u))));
  });
});
