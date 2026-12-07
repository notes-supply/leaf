/**
 * A page from before its yard was placed (a home taken or moved from another page) names tiles of
 * the land it drew; on the land the yard stands on now they are other ground. Every batch names what
 * its page plays on (`on`: the land and the placing, as Leaf's last answer read to the page said),
 * and Leaf does none of a batch that names another: it is refused whole, before any command of it is
 * done (`moved`), and the page reads its yard again. A page from before batches named it names
 * nothing: once the yard stands on a site none of its batch is done, answered as a read, on which it
 * loads again; while the yard stands on the guild land, as every yard does while the country is shut,
 * its batch is done as it always was.
 */
import { describe, expect, it } from "bun:test";

import * as F from "@sequoia-leaf/factory";
import { staged } from "@sequoia-leaf/factory/test/yards.ts";

import { MOVE_EVERY } from "../src/country/homes.ts";
import { alice, countryLeaves, jsonOf, keep, onNow, stateOf } from "./country-leaf.ts";
import { A, B } from "./country-sites.ts";

const { leafWith } = countryLeaves();
type L = ReturnType<typeof leafWith>;

/** Alice's yard, something built, kept as she leaves it now. */
async function aliceNow(open = true) {
  const l = leafWith(open);
  const y = staged("small");
  y.at = l.clock.now;
  await keep(l.leaf, alice, y);
  return l;
}

/** The yard Leaf keeps for Alice, read with the land records it names. */
async function keptYard(l: L): Promise<F.Yard> {
  const text = (await stateOf(l.leaf, alice)) ?? "";
  const lands = new Map<string, F.Land>();
  for (const id of F.landsNamed(text)) {
    // oxlint-disable-next-line no-await-in-loop -- a yard names few records
    const [row] = await l.leaf.query<{ body: string }>((sql) => sql`SELECT body FROM works_lands WHERE id = ${id}`);
    const land = row === undefined ? null : F.landFromRecord(row.body, id);
    if (land) lands.set(id, land);
  }
  const yard = F.FACTORY.decode(text, lands);
  if (yard === null) throw new Error("Alice's yard does not read");
  return yard;
}

/** What is stored of Alice's yard: its text and `rev`. */
const stored = async (l: L) =>
  (await l.leaf.query<{ rev: number; state: string }>((sql) => sql`SELECT rev, state FROM play_state`))[0];

/** A page's read of the yard: what it plays on (`on`; undefined where Leaf says nothing of it), and the yard's clock. */
async function pageRead(l: L): Promise<{ on: string | null | undefined; clock: number }> {
  const body = await jsonOf(await l.settled("alice", "GET", "/v1/game/play/works"));
  const view = F.readView(body["state"]);
  if (!view) throw new Error("Not a yard's view");
  const on = body["on"];
  return { on: typeof on === "string" || on === null ? on : undefined, clock: view.clock };
}

/** A batch from Alice's page, naming what it plays on (`on`), or nothing, as a page from before. */
const batch = (l: L, on: unknown, commands: readonly Record<string, unknown>[]) =>
  l.call("alice", "POST", "/v1/game/play/works", {
    player: alice,
    commands,
    ...(on === undefined ? {} : { on }),
  });

/**
 * A tile where a belt could be built on `y`'s land. The test's sites lie 20 and 32 tiles off the
 * guild land, so no tile a page from before could build on is one the moved yard could too (on the
 * real sites some are: `rehearse.ts`); the page's press is any, and what Leaf does with it is the test.
 */
function buildable(y: F.Yard): { x: number; y: number } {
  for (let z = 0; z < y.land.h; z++)
    for (let x = 0; x < y.land.w; x++) if (F.refusal(y, F.BELT, x, z, 1e12) === null) return { x, y: z };
  throw new Error("No tile a belt could be built on");
}

/** A tile of `y`'s that a piece stands on that can be taken up. */
function aPiece(y: F.Yard): { x: number; y: number } {
  for (let i = 0; i < y.kind.length; i++) {
    const k = y.kind[i] ?? F.NONE;
    if (k !== F.NONE && F.FIXED[k] !== 1) return { x: i % y.land.w, y: Math.floor(i / y.land.w) };
  }
  throw new Error("No piece to take up");
}

/** A home taken at `site` from another page of Alice's. */
async function takes(l: L, site: number): Promise<void> {
  expect((await l.settled("alice", "POST", "/v1/game/country/homes", { site })).status).toBe(200);
}

describe("a page from before its yard was placed", () => {
  it("has a build on the land it drew refused whole on the land the yard stands on now", async () => {
    const l = await aliceNow();
    const page = await pageRead(l);
    await takes(l, A.n);
    const at = buildable(await keptYard(l));
    const kept = await stored(l);
    const res = await batch(l, page.on, [{ id: "old-1", do: "build", kind: "belt", ...at, dir: 0, tick: page.clock }]);
    expect(res.status).toBe(409);
    expect((await jsonOf(res))["code"]).toBe("moved");
    expect(await stored(l)).toEqual(kept);
  });

  it("has none of a batch done, a build and then a remove, the yard as it was", async () => {
    const l = await aliceNow();
    const page = await pageRead(l);
    await takes(l, A.n);
    const after = await keptYard(l);
    const kept = await stored(l);
    const res = await batch(l, page.on, [
      { id: "old-1", do: "build", kind: "belt", ...buildable(after), dir: 0, tick: page.clock },
      { id: "old-2", do: "remove", ...aPiece(after), tick: page.clock },
    ]);
    expect(res.status).toBe(409);
    expect(await stored(l)).toEqual(kept);
  });

  it("has its Undo refused whole, as any of its commands", async () => {
    const l = await aliceNow();
    const page = await pageRead(l);
    const built = await batch(l, page.on, [
      { id: "old-1", do: "build", kind: "belt", ...buildable(await keptYard(l)), dir: 0, tick: page.clock },
    ]);
    expect(built.status).toBe(200);
    await takes(l, A.n);
    const kept = await stored(l);
    const res = await batch(l, page.on, [{ id: "old-2", do: "undo", entry: "old-1", tick: page.clock }]);
    expect(res.status).toBe(409);
    expect(await stored(l)).toEqual(kept);
  });

  it("is refused after a move back to the same site: the placing it read is not the yard's now", async () => {
    const l = await aliceNow();
    await takes(l, A.n);
    const onA = await pageRead(l);
    await takes(l, B.n);
    // A home moves once a day (`MOVE_EVERY`).
    l.clock.now += MOVE_EVERY;
    await takes(l, A.n);
    const after = await keptYard(l);
    const kept = await stored(l);
    const res = await batch(l, onA.on, [{ id: "old-1", do: "remove", ...aPiece(after), tick: onA.clock }]);
    expect(res.status).toBe(409);
    expect(await stored(l)).toEqual(kept);
  });

  it("names nothing, from before batches named it: once the yard stands on a site, none of it is done, answered as a read", async () => {
    const l = await aliceNow();
    const page = await pageRead(l);
    await takes(l, A.n);
    const after = await keptYard(l);
    const kept = await stored(l);
    const res = await batch(l, undefined, [{ id: "old-1", do: "remove", ...aPiece(after), tick: page.clock }]);
    expect(res.status).toBe(200);
    expect((await jsonOf(res))["results"]).toEqual([]);
    expect(await stored(l)).toEqual(kept);
  });
});

describe("a page that plays on what the yard stands on", () => {
  it("has its batch done, read after the take", async () => {
    const l = await aliceNow();
    await takes(l, A.n);
    const page = await pageRead(l);
    expect(typeof page.on).toBe("string");
    // The tests' own reading of it, off what is stored, is Leaf's answer.
    expect(await onNow(l.leaf, alice)).toBe(page.on ?? "said nothing");
    const res = await batch(l, page.on, [
      { id: "new-1", do: "remove", ...aPiece(await keptYard(l)), tick: page.clock },
    ]);
    expect(res.status).toBe(200);
    expect((await jsonOf(res))["results"]).toEqual([{ id: "new-1", notes: expect.any(Array) }]);
  });

  it("on the guild land plays on nothing in particular (`on` null), and its batch is done", async () => {
    const l = await aliceNow();
    const page = await pageRead(l);
    expect([page.on, await onNow(l.leaf, alice)]).toEqual([null, null]);
    const res = await batch(l, page.on, [
      { id: "new-1", do: "remove", ...aPiece(await keptYard(l)), tick: page.clock },
    ]);
    expect(res.status).toBe(200);
  });
});

describe("the day this deploys, the country still shut", () => {
  it("a page from before, naming nothing, has its batch done as it always was", async () => {
    const l = await aliceNow(false);
    const page = await pageRead(l);
    const kept = await stored(l);
    const res = await batch(l, undefined, [
      { id: "old-1", do: "remove", ...aPiece(await keptYard(l)), tick: page.clock },
    ]);
    expect(res.status).toBe(200);
    expect((await jsonOf(res))["results"]).toEqual([{ id: "old-1", notes: expect.any(Array) }]);
    expect((await stored(l))?.rev).toBe((kept?.rev ?? 0) + 1);
  });

  it("a page of this release, naming what it plays on, has its batch done by the Leaf before it, which reads no such field", async () => {
    // The Leaf before this one reads `{player, rules, commands}` and lets any other field be, as this
    // one does a field it does not know: a rolling deploy's two Leafs both do a new page's batch.
    const l = await aliceNow(false);
    const page = await pageRead(l);
    const res = await l.call("alice", "POST", "/v1/game/play/works", {
      player: alice,
      after: "a field of a later release",
      commands: [{ id: "new-1", do: "remove", ...aPiece(await keptYard(l)), tick: page.clock }],
    });
    expect(res.status).toBe(200);
    expect((await jsonOf(res))["results"]).toEqual([{ id: "new-1", notes: expect.any(Array) }]);
  });
});
