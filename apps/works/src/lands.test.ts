import { expect, test } from "bun:test";

import { landPath } from "@sequoia-leaf/core";
import { sitedLand } from "@sequoia-leaf/factory/review/sited.ts";
import { standin } from "@sequoia-leaf/kit/standin.ts";

import { fetchLands, giveLands, holdsLands, lands, takeLands } from "./lands.ts";

test("a read can reuse an outpost record while a neighbour holds it, then fetch it afresh", async () => {
  const { land, text } = sitedLand({ w: 300, h: 260, ring: 2, at: [100, 90] });
  if (!land.id) throw Error("No outpost record");
  const view = { yard: JSON.stringify({ outposts: [{ land: land.id }] }), clock: 0 };
  const home = { yard: "{}", clock: 0 };
  const page = standin({ ["GET " + landPath(land.id)]: () => new Response(text) });
  try {
    expect(holdsLands(view)).toBe(false);
    expect(await fetchLands(view)).toBe(true);
    const other = await takeLands(JSON.stringify({ land: land.id }));
    expect(other.whole).toBe(true);
    expect(await fetchLands(home)).toBe(true);
    expect(holdsLands(view)).toBe(true);
    expect(page.sent).toHaveLength(1);
    giveLands(other.ids);
    expect(holdsLands(view)).toBe(false);
    expect(await fetchLands(view)).toBe(true);
    expect(lands.get(land.id)?.depot).toEqual(land.depot);
    expect(page.sent).toHaveLength(2);
  } finally {
    await fetchLands(home);
    page.done();
  }
});
