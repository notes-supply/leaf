/**
 * Where a yard stands (`site.ts`): asked of Leaf by its land record's id, Leaf's answer read as a
 * site; a land on no claim, or the guild land, stands alone; a review page's word goes before Leaf's.
 */
import { afterEach, describe, expect, test } from "bun:test";

import { LAND } from "@sequoia-leaf/factory";
import { sitedLand } from "@sequoia-leaf/factory/review/sited.ts";
import { pretend } from "@sequoia-leaf/kit/net.ts";

import { siteOf, standsOn } from "./site.ts";

let undo = (): void => {};
afterEach(() => {
  undo();
  standsOn(null);
});

/** Leaf as far as lands' sites go: answers `body` (404 for none), counting what it is asked. */
function leafSays(body: unknown): string[] {
  const asked: string[] = [];
  undo = pretend({
    fetch: (path) => {
      asked.push(path);
      return Promise.resolve(
        body === null ? Response.json({ code: "no_such_claim" }, { status: 404 }) : Response.json(body),
      );
    },
  });
  return asked;
}

const { land } = sitedLand({ w: 300, h: 260, ring: 1, at: [100, 90], seed: 7 });
/** Leaf's answer for a land on a claim (`landHome`). */
const CLAIMED = {
  site: 2134998416,
  kind: "home",
  town: 0,
  x: 32048,
  y: 32480,
  w: 192,
  h: 192,
  gate: [32239, 32560],
  name: "Tester",
};

describe("where a yard stands", () => {
  test("a land on a claim: Leaf is asked by its id, and its answer is the site", async () => {
    const asked = leafSays(CLAIMED);
    expect(await siteOf(land)).toEqual({
      kind: "home",
      town: 0,
      box: { x: 32048, y: 32480, w: 192, h: 192 },
      gate: { x: 32239, y: 32560 },
      owner: "Tester",
    });
    expect(asked).toEqual([`/v1/game/country/lands/${land.id ?? ""}`]);
  });

  test("a land on no claim, or an answer that does not read, stands alone; the guild land asks nothing", async () => {
    leafSays(null);
    expect(await siteOf(land)).toBeNull();
    leafSays({ ...CLAIMED, gate: [1] });
    expect(await siteOf(land)).toBeNull();
    const asked = leafSays(CLAIMED);
    expect(await siteOf(LAND)).toBeNull();
    expect(asked).toEqual([]);
  });

  test("a review page's word goes before Leaf's; one with nothing to say leaves it to Leaf", async () => {
    const asked = leafSays(CLAIMED);
    standsOn(Promise.resolve(null));
    expect(await siteOf(land)).toBeNull();
    expect(asked).toEqual([]);
    standsOn(Promise.resolve(undefined));
    expect((await siteOf(land))?.owner).toBe("Tester");
    expect(asked.length).toBe(1);
  });
});
