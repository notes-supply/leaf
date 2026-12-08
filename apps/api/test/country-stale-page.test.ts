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
import { Effect } from "effect";

import { MOVE_EVERY } from "../src/country/homes.ts";
import { sharedKey } from "../src/play/on.ts";
import type { PlayStore } from "../src/play/store.ts";
import { alice, countryLeaves, jsonOf, keep, onNow, stateOf } from "./country-leaf.ts";
import { A, B } from "./country-sites.ts";
import { until } from "./waits.ts";

const { leafWith, folder } = countryLeaves();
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
    // Counted under an outcome of its own, so opening day's dashboards show them.
    expect(await l.leaf.metrics()).toMatch(/leaf_play_commands_total\{[^}]*outcome="moved"[^}]*\} 1\b/);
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

/**
 * A play store whose next look at where Alice's yard is stored (`storedAt`), once `arm`ed, waits for
 * `go` before Leaf reads on: so something can happen between that look and what Leaf does next.
 */
function heldLook() {
  const state = { armed: false, held: false };
  const gate = Promise.withResolvers<void>();
  const wrap = (real: PlayStore["Service"]): PlayStore["Service"] => ({
    ...real,
    storedAt: (player, game) =>
      real.storedAt(player, game).pipe(
        Effect.tap(() => {
          if (!state.armed || player !== alice) return Effect.void;
          state.armed = false;
          state.held = true;
          return Effect.promise(() => gate.promise);
        }),
      ),
  });
  return { state, wrap, arm: () => void (state.armed = true), go: () => gate.resolve() };
}

describe("what a page plays on, as Leaf answers it", () => {
  it("comes with the state it belongs to: a take by another Leaf between Leaf's look and its read answers the state taken with its own placing", async () => {
    const path = `${folder()}/leaf.db`;
    const look = heldLook();
    const one = leafWith(true, path, undefined, { play: look.wrap });
    const y = staged("small");
    y.at = one.clock.now;
    await keep(one.leaf, alice, y);
    const other = leafWith(true, path);
    look.arm();
    const reading = one.settled("alice", "GET", "/v1/game/play/works");
    await until(() => look.state.held, "the open held after its look");
    // The other Leaf of a rolling deploy takes the home meanwhile.
    expect((await other.settled("alice", "POST", "/v1/game/country/homes", { site: A.n })).status).toBe(200);
    look.go();
    const body = await jsonOf(await reading);
    expect(body["on"]).toBe(await onNow(other.leaf, alice));
    const view = F.readView(body["state"]);
    const res = await one.call("alice", "POST", "/v1/game/play/works", {
      player: alice,
      on: body["on"],
      commands: [{ id: "c-1", do: "collect", tick: view?.clock ?? 0 }],
    });
    expect(res.status).toBe(200);
  });
});

/** Two batches of the same ids from two pages, one naming what the yard stood on before the take and one what it stands on now, the second sent while the first waits in line. */
async function sameIds(first: "stale" | "fresh") {
  const look = heldLook();
  const sends: unknown[] = [];
  const l = leafWith(true, ":memory:", undefined, {
    play: look.wrap,
    playing: (real) => ({
      ...real,
      send: (...args) =>
        Effect.andThen(
          Effect.sync(() => void sends.push(args)),
          real.send(...args),
        ),
    }),
  });
  const y = staged("small");
  y.at = l.clock.now;
  await keep(l.leaf, alice, y);
  const before = await pageRead(l);
  await takes(l, A.n);
  const now = await pageRead(l);
  const send = (on: unknown) =>
    batch(l, on, [{ id: "same-1", do: "collect", tick: now.clock }]).then(async (res) => ({
      status: res.status,
      code: (await jsonOf(res))["code"],
    }));
  const [a, b] = first === "stale" ? [before.on, now.on] : [now.on, before.on];
  look.arm();
  const one = send(a);
  await until(() => look.state.held, "the first batch held in its job");
  const two = send(b);
  await until(() => sends.length === 2, "the second batch at the play service");
  await Bun.sleep(20);
  look.go();
  const answers = await Promise.all([one, two]);
  return first === "stale" ? { stale: answers[0], fresh: answers[1] } : { fresh: answers[0], stale: answers[1] };
}

describe("a batch sent again while its first is in line", () => {
  it("is its own batch when it names other ground: the stale one first, the good one is still done", async () => {
    const { stale, fresh } = await sameIds("stale");
    expect([stale.status, stale.code, fresh.status]).toEqual([409, "moved", 200]);
  });

  it("is its own batch when it names other ground: the good one first, the stale one is still refused", async () => {
    const { stale, fresh } = await sameIds("fresh");
    expect([fresh.status, stale.status, stale.code]).toEqual([200, 409, "moved"]);
  });
});

/** Two pieces standing in `y` that can be taken up, as a page would press them. */
function twoPieces(y: F.Yard): [{ x: number; y: number }, { x: number; y: number }] {
  const at: { x: number; y: number }[] = [];
  for (let i = 0; i < y.kind.length && at.length < 2; i++) {
    const k = y.kind[i] ?? F.NONE;
    if (k !== F.NONE && F.FIXED[k] !== 1) at.push({ x: i % y.land.w, y: Math.floor(i / y.land.w) });
  }
  const [a, b] = at;
  if (a === undefined || b === undefined) throw new Error("Not two pieces to take up");
  return [a, b];
}

describe("a batch and a home's move in one yard's line", () => {
  it("are done in the order they came: a batch before the move is done on the land its page drew, one after is refused", async () => {
    const look = heldLook();
    const calls = { sends: 0, changes: 0 };
    const l = leafWith(true, ":memory:", undefined, {
      play: look.wrap,
      playing: (real) => ({
        ...real,
        send: (...args) =>
          Effect.andThen(
            Effect.sync(() => void calls.sends++),
            real.send(...args),
          ),
        change: (who, played, change) =>
          Effect.andThen(
            Effect.sync(() => void calls.changes++),
            real.change(who, played, change),
          ),
      }),
    });
    const y = staged("small");
    y.at = l.clock.now;
    await keep(l.leaf, alice, y);
    await takes(l, A.n);
    const page = await pageRead(l);
    const [first, second] = twoPieces(await keptYard(l));
    // Counted from here: the take above went through the play service too.
    const was = { ...calls };
    look.arm();
    const before = batch(l, page.on, [{ id: "b-1", do: "remove", ...first, tick: page.clock }]);
    await until(() => look.state.held, "the first batch held in its job");
    // Asked again while its land is made (`202`), as a page asks: it joins the yard's line once made.
    const moving = l.settled("alice", "POST", "/v1/game/country/homes", { site: B.n });
    await until(() => calls.changes > was.changes, "the move in the yard's line");
    const after = batch(l, page.on, [{ id: "b-2", do: "remove", ...second, tick: page.clock }]);
    await until(() => calls.sends === was.sends + 2, "the second batch at the play service");
    await Bun.sleep(20);
    look.go();
    const [b, m, a] = await Promise.all([before, moving, after]);
    expect([b.status, m.status, a.status]).toEqual([200, 200, 409]);
    expect((await jsonOf(b))["results"]).toEqual([{ id: "b-1", notes: expect.any(Array) }]);
    expect((await jsonOf(a))["code"]).toBe("moved");
  }, 30_000);

  it("from two Leafs: a move kept between a batch's look and its write is found as the write is kept, and the batch, run again, is refused", async () => {
    const path = `${folder()}/leaf.db`;
    // The batch's job held at its second ask for what its owner has won: once it has found what the
    // page plays on is the state's, and before it writes.
    const state = { armed: false, asked: 0, held: false };
    const gate = Promise.withResolvers<void>();
    const one = leafWith(true, path, undefined, {
      play: (real) => ({
        ...real,
        given: (player, doors, at) =>
          real.given(player, doors, at).pipe(
            Effect.tap(() => {
              if (!state.armed || player !== alice || ++state.asked < 2) return Effect.void;
              state.armed = false;
              state.held = true;
              return Effect.promise(() => gate.promise);
            }),
          ),
      }),
    });
    const y = staged("small");
    y.at = one.clock.now;
    await keep(one.leaf, alice, y);
    await takes(one, A.n);
    const page = await pageRead(one);
    const [first] = twoPieces(await keptYard(one));
    const other = leafWith(true, path);
    state.armed = true;
    const sent = batch(one, page.on, [{ id: "b-1", do: "remove", ...first, tick: page.clock }]);
    await until(() => state.held, "the batch held before its write");
    expect((await other.settled("alice", "POST", "/v1/game/country/homes", { site: B.n })).status).toBe(200);
    const moved = await stored(other);
    gate.resolve();
    const res = await sent;
    expect([res.status, (await jsonOf(res))["code"]]).toEqual([409, "moved"]);
    expect(await stored(other)).toEqual(moved);
  }, 30_000);
});

describe("what a batch in line is shared by", () => {
  it('is made from what was named itself: nothing named, none, a land, and a land named "none" are four keys', () => {
    const sent = [{ id: "c-1" }];
    const keys = [undefined, "unnamed" as const, { on: null }, { on: "none" }].map((named) =>
      sharedKey("lane", named, sent),
    );
    expect(new Set(keys).size).toBe(4);
    expect(sharedKey("lane", { on: "x@1" }, sent)).toBe(sharedKey("lane", { on: "x@1" }, [{ id: "c-1" }]));
  });
});
