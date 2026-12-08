/**
 * What the tests of the one way a change of the country's reaches a yard (`throughNow`) share
 * (`country-now.test.ts`, and the twelve hours of `country-now.pins.ts`): a player of a home and
 * three large outposts, kept as the play service keeps a state; a Leaf with one catch-up worker that
 * counts what the play service is asked; and a cart bought while other calls are made.
 */
import { expect } from "bun:test";

import type { PlayerId } from "@sequoia-leaf/core";
import * as F from "@sequoia-leaf/factory";
import { CASE_LAND } from "@sequoia-leaf/factory/review/cases.ts";
import { staged } from "@sequoia-leaf/factory/test/yards.ts";
import { Effect } from "effect";

import type { Catchups } from "../src/play/catchup.ts";
import { Coins } from "../src/play/coins.ts";
import { LandRecords } from "../src/play/lands.ts";
import type { Play } from "../src/play/service.ts";
import type { PlayStore } from "../src/play/store.ts";
import { TEND_AFTER } from "../src/play/tending.ts";
import { alice, type countryLeaves, jsonOf, T0 } from "./country-leaf.ts";
import { slicesWatched } from "./warm-workers.ts";

/** A test Leaf of the country (`country-leaf.ts`), and what makes one. */
export type LeafWith = ReturnType<typeof countryLeaves>["leafWith"];
export type Leaf = ReturnType<LeafWith>;

export const HOUR = 3_600_000;
export const [ONE, TWO, THREE] = [91_001, 91_002, 91_003];

/** Free tiles of a yard's owned plots, nothing on or under them and no tree, three apart. */
export const freeTiles = (y: F.Yard): number[] =>
  Array.from(y.kind.keys()).filter((i) => {
    const [x, z] = [i % y.land.w, Math.floor(i / y.land.w)];
    return (
      x % 3 === 0 &&
      z % 3 === 0 &&
      y.kind[i] === F.NONE &&
      y.land.deposit[i] === F.NONE &&
      y.land.water[i] === 0 &&
      (y.land.tree[i] ?? -1) < 0 &&
      y.plots.some((p) => p === y.land.plot[i])
    );
  });

/**
 * A player of a home and three large outposts: the large staged yard placed on a land of its own,
 * its pieces stood again in each outpost on the same land, a route from a loading dock in the first
 * to a cart dock at home, kept `behind` before Leaf's clock.
 */
export function bigPlayer(behind: number): F.Yard {
  const placed = F.placeOn(staged("large"), CASE_LAND.land);
  if ("refused" in placed) throw new Error(placed.refused);
  const home = placed.yard;
  home.done = [...new Set([...home.done, ...F.create({ tier: 5 }).done])];
  F.reopen(home);
  const pieces = F.piecesAt(home, [...home.kind.keys()]).filter((p) => F.FIXED[p.kind] !== 1);
  for (const site of [ONE, TWO, THREE]) {
    const o = F.addOutpost(home, CASE_LAND.land, site);
    o.plots = [...home.plots];
    const stood = F.stand(o, pieces, 1e12);
    if (!stood.ok) throw new Error(`the outpost's pieces do not stand: ${stood.why}`);
  }
  const first = F.yardAt(home, ONE);
  const [load, drop] = [freeTiles(first ?? home)[0] ?? 0, freeTiles(home)[0] ?? 0];
  const docked = (y: F.Yard, kind: string, i: number, site: number | null): void => {
    const c = F.readCommand({
      do: "build",
      kind,
      x: i % y.land.w,
      y: Math.floor(i / y.land.w),
      dir: 0,
      tick: home.tick,
      ...(site === null ? {} : { site }),
    });
    const did = c === null ? null : F.play(home, c);
    if (did === null || "refused" in did)
      throw new Error(`no ${kind}: ${did && "refused" in did ? did.why : "unread"}`);
  };
  docked(first ?? home, "loading", load, ONE);
  docked(home, "cartdock", drop, null);
  const why = F.joinDocks(home, { from: ONE, load, to: null, drop }, 9_000);
  if (why !== null) throw new Error(why);
  // Coins to buy carts with, in the till (a command here pays the till in, so it is filled after them).
  home.till = 1_000_000 * F.MILLI;
  home.at = T0 - behind;
  home.seen = F.here(home);
  return home;
}

/**
 * Keeps a player's state and the land records it names as the play service keeps one it wrote when
 * it last ran it: due a tend `TEND_AFTER` later (`tending.ts`), so that a state long behind is due.
 */
export async function keepBig(l: Leaf, y: F.Yard): Promise<void> {
  await l.leaf.run(LandRecords.use((lands) => lands.keep(CASE_LAND.text, T0)));
  const state = F.encode(y);
  const due = y.at + TEND_AFTER;
  await l.leaf.query(
    (sql) =>
      sql`INSERT INTO play_state (player_id, game, rev, state, updated_at, due_at) VALUES (${alice}, 'works', 1, ${state}, ${y.at}, ${due})`,
  );
}

/** Alice's Works state as kept. */
export const keptState = async (l: Leaf): Promise<string> =>
  (await l.leaf.query<{ state: string }>((sql) => sql`SELECT state FROM play_state WHERE player_id = ${alice}`))[0]
    ?.state ?? "";
/** Alice's Works state as kept, read. */
export const keptYard = async (l: Leaf): Promise<F.Yard | null> =>
  F.decode(await keptState(l), new Map([[CASE_LAND.land.id ?? "", CASE_LAND.land]]));

/**
 * What the play service and its catch-up workers were asked: opens, changes (`Play.change`), and
 * states brought on on a worker; and on this thread, the one that serves (a worker's are its own), the most ticks one call
 * of the rules' running on ran (`advance`, `tend`), and the ticks run with no budget (`advance`,
 * which runs all that is due at once, where `tend` asks its budget before each tick).
 */
export interface Asked {
  opens: number;
  changes: number;
  tends: number;
  most: number;
  unbudgeted: number;
}
/** Nothing asked yet. */
export const asked0 = (): Asked => ({ opens: 0, changes: 0, tends: 0, most: 0, unbudgeted: 0 });

/** The `Asked` of the Leaf made last, which this thread's ticks are counted to; and whether they are counted yet. */
const ticking: { asked: Asked | null; on: boolean } = { asked: null, on: false };
/**
 * Counts the ticks each call of the rules' running on runs on this thread, into `asked.most` (the
 * work one call holds the thread for, counted, not timed) and, for `advance`, `asked.unbudgeted`. The
 * rules' own `advance` and `tend`, on the object the play service runs them through (`FACTORY`,
 * `GAMES.works`), wrapped once.
 */
function countTicks(asked: Asked): void {
  ticking.asked = asked;
  if (ticking.on) return;
  ticking.on = true;
  const ran = (y: F.Yard, from: number, budgeted: boolean) => {
    const to = ticking.asked;
    if (to === null) return;
    to.most = Math.max(to.most, y.tick - from);
    if (!budgeted) to.unbudgeted += y.tick - from;
  };
  const advance = F.FACTORY.advance.bind(F.FACTORY);
  const tend = F.FACTORY.tend?.bind(F.FACTORY);
  F.FACTORY.advance = (y, ctx) => {
    const from = y.tick;
    const out = advance(y, ctx);
    ran(y, from, false);
    return out;
  };
  if (tend)
    F.FACTORY.tend = (y, ctx, more, c) => {
      const from = y.tick;
      const out = tend(y, ctx, more, c);
      ran(y, from, true);
      return out;
    };
}

/**
 * A Leaf with `workers` catch-up workers (one, as Leaf has by default), counting what the play
 * service is asked (`asked`) and saying so as it is asked to open or change a state (`onAsk`); with
 * `moving` on, a store that says at every keep that the state moved on, as if a page's batch were kept
 * just before it each time.
 */
export function counted(
  leafWith: LeafWith,
  asked: Asked,
  moving: { on: boolean } | null = null,
  workers = 1,
  onAsk: () => void = () => {},
): Leaf {
  countTicks(asked);
  const playing = (real: Play["Service"]): Play["Service"] => ({
    ...real,
    open: (...a) =>
      Effect.andThen(
        Effect.sync(() => {
          asked.opens += 1;
          onAsk();
        }),
        real.open(...a),
      ),
    change: (who, played, change) =>
      Effect.andThen(
        Effect.sync(() => {
          asked.changes += 1;
          onAsk();
        }),
        real.change(who, played, change),
      ),
  });
  const catchup = (real: Catchups | null): Catchups | null =>
    real === null
      ? null
      : slicesWatched(real, (_, slice) =>
          Effect.andThen(
            Effect.sync(() => (asked.tends += 1)),
            slice,
          ),
        );
  // While `moving` is on, a page's batch kept just before every keep: the state is never where it was read.
  const play = (real: PlayStore["Service"]): PlayStore["Service"] => ({
    ...real,
    isAt: (player, game, rev) => (moving?.on === true ? Effect.succeed(false) : real.isAt(player, game, rev)),
  });
  return leafWith(true, ":memory:", undefined, { playing, catchup, play }, workers);
}

/** The big player's route (`bigPlayer`) as Leaf names it: its own name. */
export const BIG_ROUTE = (y: F.Yard): number => {
  const r = y.routes[0];
  if (r === undefined) throw new Error("the big player has no route");
  return r.id;
};
/** A cart bought for the route named `route`, at the price shown for it: a route's first unless said. */
export const buy = (l: Leaf, route: number, price = F.cartPrice(F.CARTS_FIRST)): Promise<Response> =>
  l.call("alice", "POST", "/v1/game/country/routes/carts", { route, price });
/** Alice's page reads her yard, asking again while Leaf says it is catching up (`202`), as the page does. */
export const open = (l: Leaf): Promise<Response> =>
  l.settled("alice", "GET", "/v1/game/play/works", undefined, performance.now() + 120_000);
export const balance = (l: Leaf, player: PlayerId): Promise<number> => l.leaf.run(Coins.use((c) => c.balance(player)));

/**
 * A cart bought on the big player `behind` Leaf's clock (`openFirst`: its yard opened by its page
 * first) on a Leaf of `workers` catch-up workers, other calls made while it is bought: the state kept
 * after, what the play service and its worker were asked, and how many other calls were answered
 * meanwhile.
 */
export async function boughtBehind(leafWith: LeafWith, behind: number, openFirst: boolean, workers: number) {
  const asked = asked0();
  const l = counted(leafWith, asked, null, workers);
  const y = bigPlayer(behind);
  await keepBig(l, y);
  if (openFirst) expect((await open(l)).status).toBe(200);
  const tendsBefore = asked.tends;
  // Other calls, answered while the cart is bought.
  const flag = { done: false, answered: 0 };
  const buying = buy(l, BIG_ROUTE(y)).then((res) => {
    flag.done = true;
    return res;
  });
  while (!flag.done) {
    // oxlint-disable-next-line no-await-in-loop -- one call after another while the buy runs
    const other = await l.app.request("/v1/game/country/towns/0/claims");
    if (other.status === 200 && !flag.done) flag.answered += 1;
    // Each call comes in on its own turn of the event loop, as calls over the network do: a loop that
    // never gives up the thread would hold back the worker's answer and the play service's turns.
    // oxlint-disable-next-line no-await-in-loop -- the turn between calls
    await Bun.sleep(1);
  }
  const bought = await buying;
  expect([bought.status, (await jsonOf(bought))["carts"]]).toEqual([200, F.CARTS_FIRST + 1]);
  expect((await open(l)).status).toBe(200);
  return { state: await keptState(l), asked, caughtUp: asked.tends - tendsBefore, answered: flag.answered };
}

/**
 * The cart bought `behind` on a Leaf of `workers` catch-up workers, against the same cart bought
 * after its page opened the yard: the catching up done by the play service as the cart was bought
 * (on its worker, or with none in its slices), other calls answered meanwhile, and the state kept
 * the same.
 */
export async function sameAsCaughtUpFirst(leafWith: LeafWith, behind: number, workers = 1): Promise<void> {
  const late = await boughtBehind(leafWith, behind, false, workers);
  const first = await boughtBehind(leafWith, behind, true, workers);
  const { caughtUp, asked, answered } = late;
  if (workers > 0)
    // On the worker: this thread ran none of the time gone, and answered other calls meanwhile.
    expect([caughtUp > 0, asked.most, asked.unbudgeted, answered > 0]).toEqual([true, 0, 0, true]);
  else
    // In the play service's slices here: every tick under its budget (`tend` asks it before each),
    // none run all at once (`advance`), the time gone over many holds, other calls answered between.
    expect([caughtUp, asked.unbudgeted, asked.most < behind / F.TICK_MS / 10, answered > 0]).toEqual([
      0,
      0,
      true,
      true,
    ]);
  // Nothing of it was run by the country's code: the state is the one caught up first and then given the cart.
  expect(late.state).toBe(first.state);
}
