/**
 * Every change of the country's to a yard (`COUNTRY_CHANGES`, the one way in's list) moves what each
 * yard it touches holds in its owner's hand (`yardHandOf`), so that a neighbour's page takes it anew,
 * as every command of the game's does: a home taken and moved, an outpost taken and given up, a route
 * joined, a cart bought, each made through Leaf's routes. The walk covers the whole list, so a change
 * added to the one way in and not walked here fails it.
 */
import { describe, expect, it } from "bun:test";

import * as F from "@sequoia-leaf/factory";

import { COUNTRY_CHANGES, type CountryChange } from "../src/country/home-keeping.ts";
import { LandRecords } from "../src/play/lands.ts";
import { alice, countryLeaves, jsonOf, keep, onNow, stateOf } from "./country-leaf.ts";
import { freeTiles } from "./country-now.ts";
import { A, B, OUTPOST, OUTPOST2 } from "./country-sites.ts";

const { leafWith } = countryLeaves();
type Leaf = ReturnType<typeof leafWith>;

/** Alice's state as kept, read on the land records it names. */
async function kept(l: Leaf): Promise<F.Yard> {
  const text = (await stateOf(l.leaf, alice)) ?? "";
  const named = await l.leaf.run(LandRecords.use((lands) => lands.named(F.landsNamed(text))));
  const lands = new Map<string, F.Land>();
  for (const [id, body] of "records" in named ? named.records : []) {
    const land = F.landFromRecord(body, id);
    if (land) lands.set(id, land);
  }
  const y = F.decode(text, lands);
  if (y === null) throw new Error("Alice's yard does not read back");
  return y;
}

/** A dock built by Alice's page on a free tile of one of her yards (`site`: an outpost's, or none); its place. */
async function dock(l: Leaf, kind: "loading" | "cartdock", site: number | null): Promise<{ x: number; y: number }> {
  const yard = F.yardAt(await kept(l), site);
  const tile = yard === null ? undefined : freeTiles(yard)[0];
  if (yard === null || tile === undefined) throw new Error("no free tile");
  const at = { x: tile % yard.land.w, y: Math.floor(tile / yard.land.w) };
  const res = await l.call("alice", "POST", "/v1/game/play/works", {
    player: alice,
    on: await onNow(l.leaf, alice),
    commands: [
      {
        id: `${kind}-${site ?? "home"}`,
        do: "build",
        kind,
        ...at,
        dir: 0,
        tick: 0,
        ...(site === null ? {} : { site }),
      },
    ],
  });
  expect(JSON.stringify((await jsonOf(res))["results"])).not.toContain("refused");
  return at;
}

/** One change of the country's, made through Leaf: which of the list it is, and the yards it touches (null: the home). */
interface Step {
  readonly change: CountryChange;
  readonly touches: readonly (number | null)[];
  /** What the page does first, before what the yards hold is read: none of the change's own. */
  readonly ready?: (l: Leaf) => Promise<void>;
  readonly make: (l: Leaf) => Promise<void>;
}

/** The docks the route joins, built by Alice's page before it, and the route as Leaf names it after (its own name). */
const docks: { load: { x: number; y: number } | null; drop: { x: number; y: number } | null; route: unknown } = {
  load: null,
  drop: null,
  route: null,
};

/** A call answered 200. */
const ok = async (res: Promise<{ readonly status: number }>): Promise<void> => expect((await res).status).toBe(200);
/** An outpost taken at the price shown for it. */
const take = (l: Leaf, site: number, price: number) =>
  ok(l.settled("alice", "POST", "/v1/game/country/outposts", { site, price }));

/** Every change the one way in carries, in an order each can be made in: a home, an outpost, a route and a cart, a home moved, an outpost given up. */
const STEPS: readonly Step[] = [
  {
    change: "home",
    touches: [null],
    make: (l) => ok(l.settled("alice", "POST", "/v1/game/country/homes", { site: A.n })),
  },
  { change: "outpost", touches: [OUTPOST().n], make: (l) => take(l, OUTPOST().n, F.OUTPOST_FIRST) },
  {
    change: "route",
    touches: [OUTPOST().n, null],
    ready: async (l) => {
      docks.load = await dock(l, "loading", OUTPOST().n);
      docks.drop = await dock(l, "cartdock", null);
    },
    make: async (l) => {
      const res = await l.settled("alice", "POST", "/v1/game/country/routes", {
        from: OUTPOST().n,
        load: docks.load,
        to: null,
        drop: docks.drop,
      });
      expect(res.status).toBe(200);
      docks.route = (await jsonOf(res))["route"];
    },
  },
  {
    change: "cart",
    touches: [OUTPOST().n, null],
    make: (l) =>
      ok(
        l.call("alice", "POST", "/v1/game/country/routes/carts", {
          route: docks.route,
          price: F.cartPrice(F.CARTS_FIRST),
        }),
      ),
  },
  {
    change: "home",
    touches: [null],
    make: (l) => {
      // A day on, as a home may be moved once a day.
      l.clock.now += 25 * 60 * 60_000;
      return ok(l.settled("alice", "POST", "/v1/game/country/homes", { site: B.n }));
    },
  },
  { change: "outpost", touches: [OUTPOST2().n], make: (l) => take(l, OUTPOST2().n, F.outpostPrice(1)) },
  {
    change: "giving up",
    touches: [OUTPOST2().n],
    make: (l) => ok(l.call("alice", "DELETE", `/v1/game/country/outposts/${OUTPOST2().n}`)),
  },
];

describe("every change of the country's to a yard", () => {
  it("is walked here, the whole of the one way in's list", () => {
    expect([...new Set(STEPS.map((s) => s.change))].toSorted()).toEqual([...COUNTRY_CHANGES].toSorted());
  });

  it("moves the hand of each yard it touches, as every command does", async () => {
    const l = leafWith();
    // Tier 8: the second outpost may be taken (tier 7's commission done).
    const y = F.create({ seed: 7, tier: 8 });
    y.till = 400_000 * F.MILLI;
    await keep(l.leaf, alice, y);
    const moved: string[] = [];
    for (const step of STEPS) {
      // oxlint-disable-next-line no-await-in-loop -- one change after another, each on the last
      await step.ready?.(l);
      // oxlint-disable-next-line no-await-in-loop -- what the yards held before it
      const before = await kept(l);
      // oxlint-disable-next-line no-await-in-loop -- the change itself
      await step.make(l);
      // oxlint-disable-next-line no-await-in-loop -- what it left
      const after = await kept(l);
      for (const site of step.touches) {
        const [was, is] = [F.yardHandOf(before, site), F.yardHandOf(after, site)];
        if (was === is) moved.push(`${step.change}: the hand of ${site ?? "the home"} did not move`);
      }
    }
    expect(moved).toEqual([]);
  }, 300_000);
});
