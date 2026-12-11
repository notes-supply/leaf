import { describe, expect, it } from "bun:test";

import { answered, readHolding, readOffer, readTrades } from "./trades.ts";

// What Leaf's trade routes send, in the shapes of `apps/api/src/trade/wire.ts`. The tours read the real ones.
const ME = { id: "7e570000-0000-4000-8000-000000000001", name: "Tester" };
const THEM = { id: "7e570000-0000-4000-8000-000000000002", name: "Birchwood" };
const critter = (n: number, species: string, level: number, moonlit = false) => ({
  kind: "critter",
  n,
  critter: { species, form: species, level, moonlit, caught: { by: THEM.id, n } },
});
const OFFER = {
  id: 4,
  maker: THEM,
  taker: ME,
  gives: [critter(2, "bandit", 31, true)],
  takes: [{ kind: "item", item: "glass", count: 2 }],
  made_at: "2026-12-11T10:00:00.000Z",
  until: "2026-12-13T10:00:00.000Z",
  status: "waiting",
  ended_at: null,
  void: null,
};
const TRADES = {
  open: true,
  limits: { waiting: 10, things: 6, daily: 10, hours: 48 },
  today: 1,
  waiting_in: [OFFER],
  waiting_out: [],
  ended: [
    { ...OFFER, id: 3, status: "void", ended_at: "2026-12-11T11:00:00.000Z", void: { code: "walking", by: "maker" } },
  ],
  trades: [
    {
      offer: 2,
      at: "2026-12-11T09:00:00.000Z",
      maker: ME,
      taker: THEM,
      moved: [
        {
          kind: "critter",
          from: "maker",
          species: "tump",
          moonlit: false,
          xp: 3400,
          caught: { by: ME.id, n: 1 },
          was: 1,
          now: 9,
        },
        { kind: "item", from: "taker", item: "honey", count: 1 },
      ],
    },
  ],
};

const good = (v: unknown) => (v === "good" ? "read" : null);

describe("reading Leaf's trades", () => {
  it("reads the offers each way, those ended and the trades, with their moments as numbers", () => {
    const read = readTrades(TRADES);
    expect(read?.open).toBe(true);
    expect(read?.limits).toEqual({ waiting: 10, things: 6, daily: 10, hours: 48 });
    const offer = read?.waitingIn[0];
    expect(offer?.maker).toEqual(THEM);
    expect(offer?.gives).toEqual([
      {
        kind: "critter",
        n: 2,
        critter: { species: "bandit", form: "bandit", level: 31, moonlit: true, caught: { by: THEM.id, n: 2 } },
      },
    ]);
    expect(offer?.takes).toEqual([{ kind: "item", item: "glass", count: 2 }]);
    expect(offer?.until).toBe(Date.UTC(2026, 11, 13, 10));
    expect(read?.ended[0]).toMatchObject({ status: "void", void: { code: "walking", by: "maker" } });
    expect(read?.trades[0]?.moved.map((m) => [m.kind, m.from])).toEqual([
      ["critter", "maker"],
      ["item", "taker"],
    ]);
  });

  it("reads nothing from what the routes could not have sent", () => {
    expect(readTrades({ ...TRADES, open: "yes" })).toBeNull();
    expect(readTrades({ ...TRADES, waiting_in: [{ ...OFFER, status: "lost" }] })).toBeNull();
    expect(readOffer({ ...OFFER, until: "soon" })).toBeNull();
    expect(readOffer({ ...OFFER, takes: [{ kind: "item", item: "clay", count: 1 }] })).toBeNull();
    expect(readOffer({ ...OFFER, gives: [{ kind: "critter", n: 2 }] })).toBeNull();
    expect(readTrades(null)).toBeNull();
  });

  it("reads what another player could trade, and who of theirs is out on a walk", () => {
    const read = readHolding({
      player: THEM,
      things: [critter(1, "coo", 22), { kind: "item", item: "sap", count: 3 }],
      walking: [1],
    });
    expect(read?.player).toEqual(THEM);
    expect(read?.things).toHaveLength(2);
    expect(read?.walking).toEqual([1]);
    expect(readHolding({ player: THEM, things: [], walking: ["1"] })).toBeNull();
  });

  it("gives a refusal in Leaf's own words, as a sentence, and says when Leaf was not reached", () => {
    expect(answered({ status: 200, body: "good" }, good)).toEqual({ ok: "read" });
    expect(answered({ status: 409, body: { code: "closed", message: "Trading is not open yet." } }, good)).toEqual({
      refused: "Trading is not open yet.",
    });
    expect(
      answered({ status: 404, body: { code: "no_such_player", message: "Leaf does not know that player" } }, good),
    ).toEqual({ refused: "Leaf does not know that player." });
    const unreached = { refused: "Leaf could not be reached. Try again in a moment." };
    expect(answered({ status: 0, body: null }, good)).toEqual(unreached);
    expect(answered({ status: 500, body: { message: "boom" } }, good)).toEqual(unreached);
    expect(answered({ status: 200, body: "bad" }, good)).toEqual(unreached);
  });
});
