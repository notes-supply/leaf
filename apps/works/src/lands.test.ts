/**
 * The land records the page holds (`lands.ts`): a yard on a land of its own is read once its record
 * is fetched from Leaf, each record asked for once; a yard on the guild land asks for none; and a
 * record Leaf does not answer leaves the yard unread.
 */
import { afterEach, describe, expect, test } from "bun:test";

import { landPath } from "@sequoia-leaf/core";
import { create, decode, encode, LAND } from "@sequoia-leaf/factory";
import { sitedLand } from "@sequoia-leaf/factory/review/sited.ts";
import { pretend } from "@sequoia-leaf/kit/net.ts";

import { fetchLands, holdsLands, lands } from "./lands.ts";

let undo = (): void => {};
afterEach(() => undo());

/** Leaf as far as land records go: answers the records it has by path, counting what it is asked. */
function leafWith(records: ReadonlyMap<string, string>): string[] {
  const asked: string[] = [];
  undo = pretend({
    fetch: (path) => {
      asked.push(path);
      const text = records.get(path);
      return Promise.resolve(text === undefined ? new Response(null, { status: 404 }) : new Response(text));
    },
  });
  return asked;
}

describe("the page's land records", () => {
  test("a yard on a land of its own is read once its record is fetched, and the record is asked for once", async () => {
    const { land, text } = sitedLand({ w: 300, h: 260, ring: 1, at: [100, 90], seed: 7 });
    const id = land.id ?? "";
    const yard = encode(create({ land, seed: 1 }));
    const asked = leafWith(new Map([[landPath(id), text]]));
    expect([holdsLands(yard), decode(yard, lands)]).toEqual([false, null]);
    expect(await fetchLands(yard)).toBe(true);
    expect(await fetchLands(yard)).toBe(true);
    expect(asked).toEqual([landPath(id)]);
    expect([holdsLands(yard), decode(yard, lands)?.land.w]).toEqual([true, 300]);
  });

  test("a yard on the guild land asks for nothing, and reads on the guild land", async () => {
    const asked = leafWith(new Map());
    const yard = encode(create({ seed: 1 }));
    expect([holdsLands(yard), await fetchLands(yard), asked]).toEqual([true, true, []]);
    expect(decode(yard, lands)?.land).toBe(LAND);
  });

  test("a record Leaf does not answer leaves the yard unread", async () => {
    const { land } = sitedLand({ w: 300, h: 260, ring: 1, at: [100, 90], seed: 8 });
    leafWith(new Map());
    const yard = encode(create({ land, seed: 1 }));
    expect([await fetchLands(yard), holdsLands(yard), decode(yard, lands)]).toEqual([false, false, null]);
  });
});
