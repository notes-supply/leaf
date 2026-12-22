/* oxlint-disable no-await-in-loop -- members play one after another, as a test of the order each keep tallies in */
import { afterEach, describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { CATCHING_UP, goodsForMarks, marksForGoods, playerId } from "@sequoia-leaf/core";
import * as F from "@sequoia-leaf/factory";
import { readWorld } from "@sequoia-leaf/world";
import { Effect } from "effect";

import streetStart from "../migrations/0094_town_street.ts";
import { TownOrders } from "../src/world/orders.ts";
import { stageOrders } from "./stage-orders.ts";
import { fakeBackend, sessionOf, testLeaf } from "./support.ts";

const T0 = Date.UTC(2026, 11, 11, 12);
const world = readWorld(
  readFileSync(fileURLToPath(import.meta.resolve("@sequoia-leaf/world/data/world.json")), "utf8"),
);
const SALTBY = world.towns.findIndex((t) => t.name === "Saltby");
const homes = world.sites.filter((s) => s.kind === "home");
/** Four members, each on a home site of their own. */
const MEMBERS = ["Ada", "Bo", "Cy", "Di"].map((name, k) => ({
  name,
  id: playerId(`20000000-0000-0000-0000-00000000000${k + 1}`),
  token: `${name}-token`,
  site: homes[k * 7]?.id ?? -1,
}));
const [ada, bo, , di] = MEMBERS;
if (ada === undefined || bo === undefined || di === undefined) throw new Error("four members");
/** Saltby's first order, set small for the test: an old request for 40 pipes, 20 pots and 8 lanterns. */
const WANT = { pipe: 40, pot: 20, lantern: 8 };
const PAY = 1_000;
/** What each member sends: a quarter of the order in a mixed cart. */
const MIX = [
  ...Array.from({ length: 10 }, () => "pipe" as const),
  ...Array.from({ length: 5 }, () => "pot" as const),
  ...Array.from({ length: 2 }, () => "lantern" as const),
];

const leaves: { dispose: () => Promise<void> }[] = [];
afterEach(async () => {
  await Promise.all(leaves.splice(0).map((l) => l.dispose()));
});

const field = (v: unknown, k: string): unknown => (typeof v === "object" && v !== null ? Reflect.get(v, k) : undefined);

/** A Leaf with the world open; each member's yard past tier 2's commission with a loading dock, their home taken; Saltby's order set. */
async function open() {
  const clock = { now: T0 };
  const { fetcher } = fakeBackend(
    Object.fromEntries(MEMBERS.map((m) => [m.token, () => Response.json(sessionOf(m.id, m.name, "RECRUIT"))])),
  );
  const leaf = testLeaf(clock, fetcher, { worldOpen: true });
  const app = leaf.app();
  leaves.push(leaf, app);
  const send = async (player: (typeof MEMBERS)[number], method: string, path: string, body?: unknown) => {
    const res = await app.request(path, {
      method,
      headers: {
        Cookie: `seq_session=${player.token}`,
        Origin: "https://leaf.seqwawa.com",
        "Content-Type": "application/json",
        [CATCHING_UP.header]: CATCHING_UP.value,
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    return [res.status, await res.json()] as const;
  };
  await leaf.query(
    (sql) => sql`
      INSERT INTO town_orders (town, n, want, pay, givers, posted_at, sized) VALUES
      (${SALTBY}, 1, ${JSON.stringify(WANT)}, ${PAY}, 4, ${T0}, 1), (${SALTBY}, 2, ${JSON.stringify({ plank: 400 })}, ${PAY}, 4, ${T0}, 1)
    `,
  );
  for (const m of MEMBERS) {
    const y = F.create({ seed: 5, tier: 5 });
    const [dx, dz] = y.land.depot;
    const did = F.play(y, { do: "build", kind: F.LOADING, x: dx + 4, y: dz, dir: 0, grade: 1, tick: y.tick });
    if ("refused" in did) throw new Error(did.why);
    y.at = T0;
    y.seen = F.here(y);
    await leaf.query(
      (sql) =>
        sql`INSERT INTO play_state (player_id, game, rev, state, updated_at) VALUES (${m.id}, 'works', 1, ${F.FACTORY.encode(y)}, ${T0})`,
    );
    const [status] = await send(m, "POST", "/v1/game/world/claim", { site: m.site });
    if (status !== 200) throw new Error(`${m.name} took no home: ${status}`);
  }
  /** A member's yard as stored, read with its land record, and its rev and placing. */
  const stored = async (m: (typeof MEMBERS)[number]) => {
    const [row] = await leaf.query<{ state: string; rev: number; placed: number }>(
      (sql) => sql`SELECT state, rev, placed FROM play_state WHERE player_id = ${m.id} AND game = 'works'`,
    );
    const ids = F.landsNamed(row?.state ?? "");
    const rows = await leaf.query<{ id: string; body: string }>(
      (sql) => sql`SELECT id, body FROM works_lands WHERE id IN ${sql.in(ids.length > 0 ? ids : [""])}`,
    );
    const lands: F.Lands = new Map(
      rows.flatMap((r) => F.landFromRecord(r.body, r.id) ?? []).map((l) => [l.id ?? "", l]),
    );
    return {
      y: F.decode(row?.state ?? "", lands),
      rev: row?.rev ?? 0,
      on: (row?.placed ?? 0) > 0 ? String(row?.placed) : null,
    };
  };
  /** A batch of commands for a member's yard, as the page sends it. */
  const batch = async (m: (typeof MEMBERS)[number], commands: Record<string, unknown>[]) => {
    const { y, on } = await stored(m);
    const [status, body] = await send(m, "POST", "/v1/game/play/works", {
      player: m.id,
      on,
      commands: commands.map((c, k) => ({ id: `${m.name}-${clock.now}-${k}`, tick: y?.tick ?? 0, ...c })),
    });
    const results = field(body, "results");
    return { status, results: Array.isArray(results) ? results : [] };
  };
  /** Sends a member's dock to Saltby, then puts the mix on its loading dock as if its belt had handed it in. */
  const sendMix = async (m: (typeof MEMBERS)[number], mix: readonly Parameters<typeof F.item>[0][]) => {
    const before = await stored(m);
    const i = before.y?.kind.findIndex((k, j) => k === F.LOADING && (before.y?.part[j] ?? 0) === 0) ?? -1;
    const w = before.y?.land.w ?? 1;
    const sent = await batch(m, [{ do: "send", town: SALTBY, x: i % w, y: Math.floor(i / w) }]);
    expect(sent.results[0]).not.toHaveProperty("refused");
    const { y, rev } = await stored(m);
    const r = y?.routes[0];
    if (!y || !r) throw new Error("no route");
    for (const name of mix) F.push(r, F.WAITING, F.item(name));
    await leaf.query(
      (sql) =>
        sql`UPDATE play_state SET state = ${F.encode(y)}, rev = ${rev + 1} WHERE player_id = ${m.id} AND game = 'works'`,
    );
  };
  const coins = async (m: (typeof MEMBERS)[number]) =>
    (
      await leaf.query<{ n: number }>(
        (sql) =>
          sql`SELECT coalesce(sum(amount), 0) AS n FROM coin_entries WHERE player_id = ${m.id} AND key LIKE 'works:town%'`,
      )
    )[0]?.n ?? 0;
  const towns = async (m: (typeof MEMBERS)[number]) => {
    const [status, body] = await send(m, "GET", "/v1/game/world/towns");
    const list = field(body, "towns");
    return { status, helpEarned: field(body, "helpEarned"), saltby: Array.isArray(list) ? list[SALTBY] : undefined };
  };
  return { leaf, clock, batch, sendMix, coins, towns, stored };
}

it("staging town deliveries in a new yard preserves an existing route and its goods through a reload", async () => {
  const { leaf, sendMix, stored } = await open();
  await sendMix(ada, MIX);
  const original = (await stored(ada)).y?.routes[0];
  if (!original) throw Error("No route before adding deliveries");
  await leaf.run(stageOrders(ada.id));
  const { y } = await stored(ada);
  expect(y?.routes).toHaveLength(3);
  expect(y?.routes[0]).toEqual(original);
  const stone = y?.routes[2];
  if (!stone) throw Error("No second delivery route");
  expect(F.ringSize(stone, F.WAITING)).toBe(F.CART_HOLDS);
  expect(F.ringSize(stone, 1)).toBe(120);
});

describe("a town's order", () => {
  it("fills from four members' carts, a quarter each, and pays each by their share; the next order takes its place", async () => {
    const { leaf, clock, batch, sendMix, coins, towns, stored } = await open();
    for (const m of MEMBERS) await sendMix(m, MIX);
    // Each yard told Saltby's order as Leaf opened it, and kept it with the route.
    expect((await stored(ada)).y?.towns.orders[SALTBY]?.n).toBe(1);
    // Past the carts' wait and the road: every yard run on, its carts at the square, its postcard tallied.
    clock.now += 15 * 60 * 1000;
    for (const m of MEMBERS.slice(0, 3)) await batch(m, []);
    const part = await towns(ada);
    expect(part.helpEarned).toBe(0);
    expect(part.saltby).toMatchObject({
      town: SALTBY,
      order: {
        n: 1,
        target: 68,
        want: { pipe: 68, pot: 68, lantern: 68, plank: 68 },
        given: { pipe: 30, pot: 15, lantern: 6 },
        members: 3,
        yours: { pipe: 10, pot: 5, lantern: 2 },
        cartPay: 17,
        helpGiven: 10 * 30 + 5 * 9 + 2 * 48,
      },
      next: { plank: 200 },
      orderGoods: 51,
      filled: 0,
      paid: null,
    });
    expect(await coins(ada)).toBe(17);
    await batch(di, []);
    const [filled] = await leaf.query<{ at: number | null }>(
      (sql) => sql`SELECT filled_at AS at FROM town_orders WHERE town = ${SALTBY} AND n = 1`,
    );
    expect(filled?.at).not.toBeNull();
    expect(await Promise.all(MEMBERS.map(coins))).toEqual(MEMBERS.map(() => 17 + PAY / 4));
    const after = await towns(bo);
    expect(after.saltby).toMatchObject({
      order: { n: 2, want: { plank: 200 } },
      orderGoods: 68,
      filled: 1,
      paid: { n: 1, coins: PAY / 4 },
    });
    // A donor who went away before the last cart earns the same match. Reopening does not double it.
    const share = F.helpFor(F.item("pipe"), 10) + F.helpFor(F.item("pot"), 5) + F.helpFor(F.item("lantern"), 2);
    expect(after.saltby).toMatchObject({ paid: { help: share } });
    // The receipt can reach a contributor before the yard has synced.
    expect(after.helpEarned).toBe(share);
    expect((await stored(bo)).y?.townHelp.earned).toBe(0);
    for (let i = 0; i < 2; i++) {
      clock.now += 1_000;
      await batch(bo, []);
      expect((await stored(bo)).y?.townHelp).toEqual({ earned: share, used: 0 });
    }
    // Order 3 drawn from data, shown in advance.
    expect(field(after.saltby, "next")).not.toBeNull();
  });
});

describe("gifts to an order that filled before the yard was told", () => {
  it("are paid at the depot's worth, the same however they are sliced into keeps", async () => {
    const leaf = testLeaf({ now: T0 }, fakeBackend({}).fetcher, { worldOpen: true });
    leaves.push(leaf);
    await leaf.query(
      (sql) => sql`
        INSERT INTO town_orders (town, n, want, pay, givers, posted_at, filled_at)
        VALUES (${SALTBY}, 1, ${JSON.stringify({ plank: 400 })}, 100, 4, ${T0}, ${T0})
      `,
    );
    const [sliced, whole] = [
      playerId("40000000-0000-0000-0000-000000000001"),
      playerId("40000000-0000-0000-0000-000000000002"),
    ];
    const card = (planks: number): string =>
      JSON.stringify({ waiting: "", till: 0, tier: 1, gifts: [{ town: SALTBY, n: 1, gave: { plank: planks } }] });
    const keep = (player: typeof sliced, planks: number) =>
      leaf.run(TownOrders.use((o) => o.keep(player, card(planks), T0)));
    // A plank is worth 3 thousandths of a Coin at the depot here: 100 at a time pays nothing of itself.
    for (const planks of [100, 200, 300, 400]) await keep(sliced, planks);
    await keep(whole, 400);
    const paid = (player: typeof sliced) =>
      leaf.query<{ n: number }>(
        (sql) =>
          sql`SELECT coalesce(sum(amount), 0) AS n FROM coin_entries WHERE player_id = ${player} AND key LIKE 'works:town-late:%'`,
      );
    const expected = Math.floor((400 * F.arrivalOf(F.item("plank"), 1)) / F.MILLI);
    expect(expected).toBeGreaterThan(0);
    expect([await paid(sliced), await paid(whole)]).toEqual([[{ n: expected }], [{ n: expected }]]);
    // A keep that says nothing new pays nothing again.
    await keep(sliced, 400);
    expect(await paid(sliced)).toEqual([{ n: expected }]);
    // Late sales are worth the depot rate. They never add another cart to Market Street.
    const { towns: boards } = await leaf.run(TownOrders.use((o) => o.shown(sliced, T0)));
    expect(boards[SALTBY]?.orderGoods).toBe(0);
  });
});

describe("a town's building", () => {
  it("is told to each yard by the town's kind; what a yard sells to it is counted for the town and the member, and no Coins move on Leaf", async () => {
    const { clock, batch, sendMix, coins, towns, stored } = await open();
    const hulls = Array.from({ length: 7 }, () => "hull" as const);
    await sendMix(ada, [...hulls, "steelhull"]);
    await sendMix(bo, hulls.slice(0, 3));
    expect((await stored(ada)).y?.towns.builds?.[SALTBY]?.map(F.itemName)).toEqual(["hull", "steelhull"]);
    clock.now += 15 * 60 * 1000;
    await batch(ada, []);
    await batch(bo, []);
    expect(F.builtFor((await stored(ada)).y ?? F.create(), SALTBY)[F.item("hull")]).toBe(7);
    expect((await towns(ada)).saltby).toMatchObject({
      built: { all: { hull: 10, steelhull: 1 }, yours: { hull: 7, steelhull: 1 } },
    });
    expect((await towns(di)).saltby).toMatchObject({ built: { all: { hull: 10, steelhull: 1 }, yours: {} } });
    expect(await Promise.all([ada, bo].map(coins))).toEqual([0, 0]);
  });

  it("counts each save's new part once: a save told again, or one older than the last, adds nothing; a save that says none, nothing", async () => {
    const leaf = testLeaf({ now: T0 }, fakeBackend({}).fetcher, { worldOpen: true });
    leaves.push(leaf);
    const [one, two] = [
      playerId("50000000-0000-0000-0000-000000000001"),
      playerId("50000000-0000-0000-0000-000000000002"),
    ];
    const card = (sold: Record<string, number>): string =>
      JSON.stringify({ waiting: "", till: 0, built: [{ town: SALTBY, sold }] });
    const keep = (player: typeof one, text: string) => leaf.run(TownOrders.use((o) => o.keep(player, text, T0)));
    await keep(one, card({ hull: 5 }));
    await keep(one, card({ hull: 5 }));
    await keep(one, card({ hull: 3, steelhull: 1 }));
    await keep(two, card({ hull: 2, "no-such-thing": 9 }));
    await keep(two, JSON.stringify({ waiting: "", till: 0 }));
    const counts = () =>
      leaf.query<{ thing: string; player: string; sold: number }>(
        (sql) =>
          sql`SELECT thing, player_id AS player, sold FROM town_built WHERE town = ${SALTBY} ORDER BY thing, player_id`,
      );
    expect(await counts()).toEqual([
      { thing: "hull", player: one, sold: 5 },
      { thing: "hull", player: two, sold: 2 },
      { thing: "steelhull", player: one, sold: 1 },
    ]);
    await keep(one, card({ hull: 9, steelhull: 1 }));
    const { towns: shown } = await leaf.run(TownOrders.use((o) => o.shown(one, T0)));
    expect(shown[SALTBY]?.built).toEqual({ all: { hull: 11, steelhull: 1 }, yours: { hull: 9, steelhull: 1 } });
    expect(shown.filter((t) => t.town !== SALTBY).every((t) => Object.keys(t.built.all).length === 0)).toBe(true);
    const paid = await leaf.query<{ n: number }>((sql) => sql`SELECT count(*) AS n FROM coin_entries`);
    expect(paid).toEqual([{ n: 0 }]);
  });

  it("tells a yard each town's goods by its kind, as data: roads, signals, hulls and bridges", async () => {
    const leaf = testLeaf({ now: T0 }, fakeBackend({}).fetcher, { worldOpen: true });
    leaves.push(leaf);
    const builds = await leaf.run(TownOrders.use((o) => Effect.succeed(o.builds())));
    expect(Object.fromEntries(world.towns.map((t, k) => [t.name, builds[k]]))).toEqual({
      "Guild City": ["tarmac", "sleeper", "varnish"],
      Saltby: ["hull", "steelhull"],
      Stonebridge: ["tarmac", "sleeper", "varnish"],
      Windhill: ["girder", "turbine"],
      Birchley: ["lattice", "dish"],
      Cornton: ["lattice", "dish"],
      Wheatley: ["lattice", "dish"],
    });
  });
});

describe("an order open to all", () => {
  const HOUR = 60 * 60 * 1000;
  const solo = playerId("60000000-0000-0000-0000-000000000001");
  const other = playerId("60000000-0000-0000-0000-000000000002");
  /** A Leaf with Saltby's order 1 posted at `T0` (an earlier mix, open immediately), and order 2 shown. */
  async function posted() {
    const leaf = testLeaf({ now: T0 }, fakeBackend({}).fetcher, { worldOpen: true });
    leaves.push(leaf);
    await leaf.query(
      (sql) => sql`
        INSERT INTO town_orders (town, n, want, pay, givers, posted_at) VALUES
        (${SALTBY}, 1, ${JSON.stringify(WANT)}, ${PAY}, 4, ${T0}), (${SALTBY}, 2, ${JSON.stringify({ plank: 400 })}, ${PAY}, 4, ${T0})
      `,
    );
    const card = (gave: Record<string, number>): string =>
      JSON.stringify({ waiting: "", till: 0, tier: 5, gifts: [{ town: SALTBY, n: 1, gave }] });
    const keep = (player: typeof solo, gave: Record<string, number>, at: number) =>
      leaf.run(TownOrders.use((o) => o.keep(player, card(gave), at)));
    const told = (at: number) => leaf.run(TownOrders.use((o) => o.told(at, solo))).then((t) => t[SALTBY]);
    const shown = (at: number) => leaf.run(TownOrders.use((o) => o.shown(solo, at))).then((t) => t.towns[SALTBY]);
    const paid = async (player: typeof solo) =>
      (
        await leaf.query<{ n: number }>(
          (sql) =>
            sql`SELECT coalesce(sum(amount), 0) AS n FROM coin_entries WHERE player_id = ${player} AND key LIKE 'works:town%'`,
        )
      )[0]?.n ?? 0;
    const filled = async () =>
      (
        await leaf.query<{ at: number | null }>(
          (sql) => sql`SELECT filled_at AS at FROM town_orders WHERE town = ${SALTBY} AND n = 1`,
        )
      )[0]?.at ?? null;
    return { leaf, keep, told, shown, paid, filled };
  }

  it("keeps the posted order and preview and tells each yard what is still open across all choices", async () => {
    const { leaf, keep, told, shown } = await posted();
    await keep(other, { pot: 30 }, T0);
    await keep(solo, { pipe: 4 }, T0);
    expect((await shown(T0))?.order).toMatchObject((await told(T0)) ?? {});
    expect(await told(T0)).toMatchObject({ n: 1, limit: 38, cap: { pipe: 38, pot: 38, lantern: 38, plank: 38 } });
    expect(await shown(T0)).toMatchObject({
      order: { target: 68, given: { pot: 30, pipe: 4 }, yours: { pipe: 4 }, anyone: true, pay: PAY },
      next: { plank: 200 },
    });
    expect(
      await leaf.query((sql) => sql`SELECT n, want, pay FROM town_orders WHERE town=${SALTBY} ORDER BY n`),
    ).toEqual([
      { n: 1, want: JSON.stringify(WANT), pay: PAY },
      { n: 2, want: '{"plank":400}', pay: PAY },
    ]);
  });

  it("a single line can fill and earn the whole reward immediately, once across stale saves", async () => {
    const { leaf, keep, paid, filled, told } = await posted();
    await keep(solo, { pot: 68 }, T0);
    expect(await filled()).toBe(T0);
    expect(await told(T0)).toMatchObject({
      n: 2,
      limit: 200,
      last: expect.arrayContaining(["pipe", "pot", "lantern"]),
    });
    await keep(solo, { pot: 68 }, T0 + HOUR);
    await keep(solo, { pot: 1 }, T0 + 2 * HOUR);
    expect(await paid(solo)).toBe(68 + PAY);
    expect(await leaf.run(TownOrders.use((o) => o.earned(solo)))).toBe(F.helpFor(F.item("pot"), 68));
  });

  it("reports all of your help on the same board as your latest receipt", async () => {
    const { leaf, keep } = await posted();
    await keep(solo, { pot: 68 }, T0);
    const second = JSON.stringify({ gifts: [{ town: SALTBY, n: 2, gave: { plank: 200 } }] });
    await leaf.run(TownOrders.use((o) => o.keep(solo, second, T0)));
    const { towns, helpEarned } = await leaf.run(TownOrders.use((o) => o.shown(solo, T0)));
    const latest = F.helpFor(F.item("plank"), 200);
    expect(towns[SALTBY]?.paid).toMatchObject({ n: 2, help: latest });
    expect(helpEarned).toBe(latest + F.helpFor(F.item("pot"), 68));
    expect(helpEarned).toBe(await leaf.run(TownOrders.use((o) => o.earned(solo))));
  });

  it("keeps all paid help, old marks and the part load on a street when the steps grow", async () => {
    const { leaf, keep } = await posted();
    await keep(solo, { pot: 68 }, T0);
    await leaf.query((sql) => sql`UPDATE town_gifts SET help = 4256000 WHERE town = ${SALTBY}`);
    await leaf.query((sql) => sql`INSERT INTO town_built VALUES (${SALTBY}, 'hull', ${solo}, 17, ${T0})`);
    await leaf.query((sql) => sql`DROP TABLE town_street_start`);
    await leaf.run(streetStart);
    const [start] = await leaf.query<{ goods: number; marks: number }>(
      (sql) => sql`SELECT goods, marks FROM town_street_start WHERE town = ${SALTBY}`,
    );
    expect(start).toEqual({ goods: 80, marks: 17 });
    if (!start) throw new Error("Missing street");
    const goods = 85 + goodsForMarks(start.marks) - start.goods;
    expect(marksForGoods(goods)).toBe(17);
    expect(goodsForMarks(18) - goods).toBe(3405);
    await keep(solo, { pot: 69 }, T0 + HOUR);
    expect(await leaf.run(TownOrders.use((o) => o.earned(solo)))).toBe(4256000);
  });

  it("preserves old receipts and pays missing arrival Coins, even if the last cart brings extra", async () => {
    const { leaf, keep, shown, paid } = await posted();
    await leaf.query(
      (sql) => sql`
      INSERT INTO town_gifts (town,n,player_id,given,counted,at)
      VALUES (${SALTBY},1,${solo},'{"pipe":3}',3,${T0}), (${SALTBY},1,${other},'{"pot":22}',22,${T0})
    `,
    );
    await keep(solo, { pipe: 3 }, T0);
    await keep(solo, { pipe: 10, pot: 1 }, T0 + HOUR);
    await keep(solo, { pipe: 1 }, T0 + HOUR);
    await keep(solo, { pipe: 10, pot: 1 }, T0 + HOUR);
    expect(await paid(solo)).toBe(11);
    expect(await shown(T0 + HOUR)).toMatchObject({
      order: { given: { pipe: 10, pot: 23 }, cartPay: 11, helpGiven: 309 },
      paid: null,
      filled: 0,
    });
    await keep(solo, WANT, T0 + 2 * HOUR);
    expect(await paid(other)).toBe(22 + F.shareOf(PAY, 22, 68));
    expect(await paid(solo)).toBe(68 + F.shareOf(PAY, 46, 68));
    expect(await leaf.run(TownOrders.use((o) => o.earned(other)))).toBe(F.helpFor(F.item("pot"), 22));
    expect(await shown(T0 + 2 * HOUR)).toMatchObject({
      orderGoods: 68,
      filled: 1,
      paid: { n: 1, help: 309 + Math.floor(((30 * 30 + 19 * 9 + 8 * 48) * 35) / 57) },
    });
  });
});
