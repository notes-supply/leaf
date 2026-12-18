/**
 * A visitor hears each command at the tick when it happened. The visitor's copy should match
 * the owner's yard after every batch, including hand-overs. Time away ends at the same tick
 * however the work is divided.
 */
import { describe, expect, test } from "bun:test";

import type { Ctx } from "@sequoia-leaf/core";

import * as F from "../src/index.ts";
import { answerAsks, designYard, factoryLine } from "./designed.ts";
import { near } from "./near.ts";
import {
  boardFilled,
  clearingFilled,
  clerkFilled,
  clocksOpen,
  joiningLine,
  outpostless,
  pickupOrders,
  Player,
  projectAct,
  projectStart,
  withLaunches,
} from "./player.ts";
import { delivering, generated } from "./yards.ts";

type Rec = Record<string, unknown>;

const ctx = (now: number): Ctx => ({
  now,
  player: { id: "p", guest: false },
  seed: 9,
  room: 0,
  awards: [],
  postcards: {},
});
const at0 = 1_800_000_000_000;
const HOUR = 3600 * 1000;

/**
 * A batch of commands off the wire, done to a yard as Leaf's play service does them (`FACTORY`):
 * the yard run on to Leaf's clock, then each command run on to and done, and what a visitor is told
 * of each one done (`echo`), with Leaf's answer to the batch.
 */
function leafBatch(y: F.Yard, commands: readonly Rec[], now: number): { did: unknown[]; after: unknown } {
  const at = ctx(now);
  F.FACTORY.tend?.(y, at, () => true);
  F.FACTORY.advance(y, at);
  const did: unknown[] = [];
  for (const raw of commands) {
    const c = F.FACTORY.command(raw);
    if (!c) continue;
    F.FACTORY.tend?.(y, at, () => true, c);
    if (!("refused" in F.FACTORY.apply(y, c, at))) did.push(F.FACTORY.echo?.(y, c));
  }
  const after = F.FACTORY.answer?.(y, at);
  // What Leaf's worker does after the batch, at once: the design it asks to measure measured, on its way (`Game.asks`).
  answerAsks(y);
  return { did, after };
}

/**
 * A visitor's copy does what Leaf told it a batch did, as the visitor's page does: each command at
 * its tick, as the rules read one off the wire, then on to the tick Leaf's answer is of. Gives the
 * copy's check there, and Leaf's.
 */
function follow(copy: F.Yard, told: { did: unknown[]; after: unknown }): [number, number, boolean] {
  const after = F.readAnswer(JSON.parse(JSON.stringify(told.after)));
  if (!after) throw new Error("Leaf's answer does not read");
  for (const echo of told.did) {
    const c = F.readCommand(JSON.parse(JSON.stringify(echo)));
    if (!c) throw new Error(`${JSON.stringify(echo)} does not read`);
    // Never in the copy's past: Leaf does a command at its yard's tick or later.
    expect(c.tick).toBeGreaterThanOrEqual(copy.tick);
    const done = F.play(copy, c);
    if ("refused" in done) throw new Error(`${c.do} was refused on the copy: ${done.why}`);
  }
  F.stepTo(copy, after.tick);
  const mine = F.check(copy);
  // Whether it heard of each order Leaf hung before the order counted: else the page takes Leaf's yard (`game.ts`'s `Answer`).
  return [mine, after.check, F.hear(copy, after.hung, after.landing)];
}

describe("what a visitor is told", () => {
  // The owner away past the time the yard runs unwatched is eight hours of ticks each time: not for
  // the generated yard, where they would take seconds.
  const starts: [string, () => F.Yard, boolean][] = [
    ["a new yard", () => F.create({ seed: 21 }), true],
    ["a yard at tier 3", () => F.create({ seed: 23, tier: 3 }), true],
    ["a yard with tier 4 done", () => F.create({ seed: 24, tier: 5 }), true],
    ["a yard with tier 5's research done", () => F.create({ seed: 25, tier: 6 }), true],
    ["a yard at tier 6, clocks unlocked", () => clocksOpen(F.create({ seed: 27, tier: 6 })), true],
    ["a yard with tier 10 done, launches to spend", () => withLaunches(F.create({ seed: 26, tier: 11 })), true],
    ["a delivering yard, its board filled", boardFilled, true],
    ["a yard clearing a plot, all it wants delivered", clearingFilled, true],
    ["a generated yard", () => F.decode(F.encode(generated().y), generated().y.land) ?? F.create(), false],
  ];
  const told = new Set<string>();
  for (const [name, start, away] of starts)
    test(`${name}: a copy that does a batch's commands at the ticks Leaf did them has Leaf's check`, () => {
      const y = start();
      y.at = at0;
      y.seen = F.here(y);
      // Told the roads to the towns, as Leaf tells a yard on a site: one far enough that its carts come
      // back from it only while the owner is away, so the batches hang their orders as before.
      y.towns = {
        names: ["Guild Town", "Saltby"],
        ways: [null, 9_000],
        orders: y.open.kinds[F.LOADING] ? [] : pickupOrders,
      };
      const player = new Player(y, name.length * 104_729, new Map());
      let now = at0;
      // The visitor's copy is the yard as Leaf gives a visitor it.
      const visited = (): F.Yard => {
        const shown = F.readView(F.FACTORY.visit?.(y, ctx(now)));
        const seen = shown && F.decode(shown.yard, y.land);
        if (!seen) throw new Error("the visit does not read");
        // Clocks unlocked on both alike, as the content will unlock them.
        return y.open.overclock ? clocksOpen(seen) : seen;
      };
      let copy = visited();
      let [done, late] = [0, 0];
      for (let batch = 0, batches = away ? 400 : 120; batch < batches; batch++) {
        // Time passes between batches; once in a while the owner is away past the time the yard runs unwatched.
        now += away && batch % 100 === 99 ? 9 * HOUR : player.int(3000);
        const clock = F.clockOf(y, now);
        // Now and then a node put in the line after the one in hand and taken out again, a machine
        // tipped out, and a clearing handed over, which play at random seldom finds a moment for.
        const lined = F.NODES.find((n) => {
          const g = F.goalNamed(n.id);
          return batch % 20 === 0 && g !== null && F.queueRefusal(y, g) === null;
        });
        const tipped = batch % 20 === 10 ? [{ do: "tipOut", item: null, ...player.of(F.MILL, F.BENCH, F.CRATE) }] : [];
        const inputs = batch % 20 === 6 ? player.frontInputs() : null;
        const tunnelAt = batch % 20 === 15 && y.open.mouths ? y.kind.indexOf(F.TUNNEL) : -1;
        const mouthed =
          tunnelAt >= 0
            ? [
                {
                  do: "mouth",
                  x: tunnelAt % y.land.w,
                  y: Math.floor(tunnelAt / y.land.w),
                  dir: y.dir[tunnelAt] ?? 0,
                  open: (y.ins[tunnelAt] ?? 0) === 0,
                },
              ]
            : [];
        // And a sorter set to send everything but its thing, and back again twenty batches on.
        const sorterAt = batch % 20 === 7 ? y.kind.indexOf(F.SORTER) : -1;
        const allBut =
          sorterAt >= 0
            ? [
                {
                  do: "sortBut",
                  x: sorterAt % y.land.w,
                  y: Math.floor(sorterAt / y.land.w),
                  but: !F.sortsAllBut(y, sorterAt),
                },
              ]
            : [];
        // And a crate told to hold at most 64, and all again twenty batches on.
        const crateAt = batch % 20 === 9 ? y.kind.indexOf(F.CRATE) : -1;
        const sized =
          crateAt >= 0
            ? [
                {
                  do: "crateHolds",
                  x: crateAt % y.land.w,
                  y: Math.floor(crateAt / y.land.w),
                  most: F.sizeOfByte(y.set[crateAt] ?? F.NONE) === null ? 64 : null,
                },
              ]
            : [];
        // And a Study's switch turned, and back twenty batches on.
        const studyAt = batch % 20 === 13 ? y.kind.indexOf(F.STUDY) : -1;
        const studied =
          studyAt >= 0
            ? [
                {
                  do: "studyGoods",
                  x: studyAt % y.land.w,
                  y: Math.floor(studyAt / y.land.w),
                  on: y.holders.goods[F.holderOf(y, studyAt)] !== 1,
                },
              ]
            : [];
        const ready = batch % 20 === 5 && F.clearingReady(y) ? y.clearing : null;
        const handed = ready ? [{ do: "handClearing", plot: F.plotName(F.LAND, ready.plot), start: ready.start }] : [];
        // The board set a tier back, and forward again twenty batches on.
        const backed = batch % 20 === 12 ? [{ do: "boardBack", back: Math.floor(batch / 20) % 2 }] : [];
        // A machine's clock set where the yard may, to 150% and to 50% by turns: the second by the command that gives each tile its own.
        const clockAt = batch % 20 === 19 && y.open.overclock ? y.kind.findIndex((k) => F.hasClock(k)) : -1;
        const clocked =
          clockAt < 0
            ? []
            : batch % 40 === 19
              ? [{ do: "clock", tiles: [clockAt], n: 3, d: 2 }]
              : [{ do: "clocks", tiles: [clockAt], each: [{ n: 1, d: 2 }] }];
        // A splitter given shares where the yard may, ahead and left by one and two (drawing nothing, so play goes as before).
        const splitAt = batch % 20 === 11 && y.open.first ? y.kind.indexOf(F.SPLITTER) : -1;
        const shared =
          splitAt < 0
            ? []
            : [
                {
                  do: "shares",
                  each: [1, 2, 0],
                  spill: true,
                  x: splitAt % y.land.w,
                  y: Math.floor(splitAt / y.land.w),
                },
              ];
        // The clearing queue emptied where the yard may line clearings up (drawing nothing, so play goes as before).
        const linedUp = batch % 20 === 13 && y.open.autohand ? [{ do: "clearQueue", plots: [] }] : [];
        // A belt line with something on it cleared.
        const riding =
          batch % 20 === 17 ? y.item.findIndex((n, i) => n !== F.NONE && F.carries(y.kind[i] ?? F.NONE)) : -1;
        const cleared =
          riding >= 0 ? [{ do: "clearLine", x: riding % y.land.w, y: Math.floor(riding / y.land.w) }] : [];
        // A track of endless research raised where the yard may, from the level it stands at.
        const track =
          batch % 20 === 14
            ? F.ALL_TRACKS.find((t) => F.raiseRefusal(y, t, y.launches.levels[t] ?? 0) === null)
            : undefined;
        // Once, a loading dock built on the first tile it may stand on and sent to a town (drawing nothing, so play
        // goes as before); and another cart bought for its route every twenty batches after.
        const free = (i: number): boolean =>
          F.refusal(y, F.LOADING, i % y.land.w, Math.floor(i / y.land.w), Infinity, 0) === null;
        const dockAt = batch === 18 && (y.open.kinds[F.LOADING] ?? 0) > 0 ? y.kind.findIndex((_k, i) => free(i)) : -1;
        const [dx, dz] = [dockAt % y.land.w, Math.floor(dockAt / y.land.w)];
        const sent =
          dockAt >= 0
            ? [
                { do: "build", kind: "loading", x: dx, y: dz, dir: 0 },
                { do: "send", town: 1, x: dx, y: dz },
              ]
            : [];
        const carted = batch % 20 === 8 ? y.routes.find((r) => r.town !== null) : undefined;
        const bought = carted ? [{ do: "cart", route: carted.id, price: F.nextCart(carted) ?? 0 }] : [];
        const raised =
          track === undefined || !y.open.tracks
            ? []
            : [{ do: "raiseTrack", track: F.TRACK_IDS[track], from: y.launches.levels[track] ?? 0 }];
        // Once, where the yard may keep designs, a mill making planks, fed across the block's edge, built on the first
        // tiles in a row it may stand on and kept as a design; forgotten twenty batches on (drawing nothing).
        const fits = (i: number): boolean =>
          (["belt", "mill", "belt", "belt"] as const).every((k, along) => {
            const [x, z] = [(i % y.land.w) + along, Math.floor(i / y.land.w)];
            return x < y.land.w && F.refusal(y, F.kind(k), x, z, Infinity, 0) === null;
          });
        const blockAt = batch === 16 && F.designRoom(y.open) !== null ? y.kind.findIndex((_k, i) => fits(i)) : -1;
        const [bx, bz] = [blockAt % y.land.w, Math.floor(blockAt / y.land.w)];
        const designed =
          blockAt >= 0
            ? [
                { do: "build", kind: "belt", x: bx, y: bz, dir: 0 },
                { do: "build", kind: "mill", x: bx + 1, y: bz, dir: 0 },
                { do: "recipe", item: "plank", x: bx + 1, y: bz },
                { do: "build", kind: "belt", x: bx + 2, y: bz, dir: 0 },
                { do: "build", kind: "belt", x: bx + 3, y: bz, dir: 0 },
                { do: "saveDesign", tiles: [blockAt + 1, blockAt + 2] },
              ]
            : [];
        // Kept twice, two designs alike. Ten batches on, a box of the first built on the first tile it may stand on;
        // six more on, swapped to the second; and the first design forgotten, which no box does any more.
        const [first, second] = y.designs;
        const copied =
          batch === 17 && first
            ? [F.writeAct({ do: "saveInterior", layout: F.inside(first, first.w + 2, first.h + 2), tall: false })]
            : [];
        const boxAt =
          batch === 26 && first
            ? y.kind.findIndex(
                (_k, i) =>
                  F.refusal(y, F.BOX, i % y.land.w, Math.floor(i / y.land.w), Infinity, 0, { design: first.id }) ===
                  null,
              )
            : -1;
        const boxedUp =
          boxAt >= 0 && first
            ? [
                {
                  do: "build",
                  kind: "box",
                  x: boxAt % y.land.w,
                  y: Math.floor(boxAt / y.land.w),
                  dir: 0,
                  design: first.id,
                },
              ]
            : [];
        const [standing] = y.boxes.entries();
        const swapped =
          batch === 32 && standing && second
            ? [{ do: "swapBox", x: standing[0] % y.land.w, y: Math.floor(standing[0] / y.land.w), design: second.id }]
            : [];
        const kept = batch === 36 ? y.designs[0] : undefined;
        const forgot = kept ? [{ do: "forgetDesign", design: kept.id }] : [];
        // A kept blueprint named, which a visitor is told with no name. The name: a tab and spaces to clean.
        const print = batch % 20 === 3 ? y.blueprints.findIndex((b) => b !== null) : -1;
        const named = print >= 0 ? [{ do: "namePrint", slot: print, name: ` Line \t${batch} ` }] : [];
        const redo = y.redo.at(-1);
        // Each stamped as the owner's page stamps them: about Leaf's clock, now and then behind it or ahead.
        const commands = [
          ...(redo && !told.has("redo") ? [{ do: "redo", entry: redo.id, tick: clock }] : []),
          ...[
            ...Array.from({ length: 1 + player.int(6) }, () => player.command()),
            ...(lined
              ? [
                  { do: "queue", node: lined.id },
                  { do: "unqueue", node: lined.id },
                ]
              : []),
            ...tipped,
            ...handed,
            ...backed,
            ...allBut,
            ...sized,
            ...studied,
            ...cleared,
            ...shared,
            ...linedUp,
            ...clocked,
            ...raised,
            ...sent,
            ...bought,
          ].map((c) => Object.assign(c, { tick: Math.max(0, clock - 40 + player.int(90)) })),
          ...(y.towns.orders[1] && batch < 2
            ? [{ do: "townPickup", town: 1, n: 1, send: batch === 0, tick: clock }]
            : []),
          ...(inputs ? [{ ...inputs, tick: clock }] : []),
          ...mouthed.map((c) => Object.assign(c, { tick: clock })),
          // Stamped with Leaf's clock, so the play draws no more for it.
          ...named.map((c) => Object.assign(c, { tick: clock })),
          ...[...designed, ...copied, ...boxedUp, ...swapped, ...forgot].map((c) => Object.assign(c, { tick: clock })),
        ];
        const batched = leafBatch(y, commands, now);
        done += batched.did.length;
        for (const echo of batched.did) told.add(F.readCommand(echo)?.do ?? "");
        const [mine, leafs, heard] = follow(copy, batched);
        // A batch that ran past the tick an order counts from: the page takes Leaf's yard, as a visitor sees it.
        if (heard) expect(mine).toBe(leafs);
        else {
          late++;
          copy = visited();
        }
        // Whatever the owner named, the visitor's copy calls every blueprint by its place.
        expect(copy.blueprints.filter((b) => b?.name !== undefined)).toEqual([]);
      }
      // The batches did something: this is not a copy and a yard that both stood still; and a copy that heard late is rare.
      expect([done > 40, late <= 2]).toEqual([true, true]);
    }, 30_000);

  test("a visitor sees both Factory floors change without learning a private layout name", () => {
    const y = designYard();
    y.at = at0;
    const shown = F.readView(F.FACTORY.visit?.(y, ctx(at0)));
    const copy = shown && F.decode(shown.yard, y.land);
    if (!copy) throw Error("the visit does not read");
    for (const command of factoryLine) {
      const batch = leafBatch(y, [{ ...command, tick: 0 }], at0);
      expect(batch.did).toHaveLength(1);
      expect(JSON.stringify(batch.did)).not.toContain("West run");
      for (const echo of batch.did) told.add(F.readCommand(echo)?.do ?? "");
      const [mine, leafs, heard] = follow(copy, batch);
      expect([heard, mine]).toEqual([true, leafs]);
      if (command.do === "saveFactory") {
        expect(y.factoryPlans[0]?.name).toBe("West run");
        expect(JSON.stringify(F.FACTORY.visit?.(y, ctx(at0)))).not.toContain("West run");
      }
    }
    for (const id of [-1, -2]) expect(F.yardAt(copy, id)?.kind.includes(F.BELT)).toBe(true);
  });

  test("a visitor sees a spring change its reach and what it accepts", () => {
    const y = F.create({ seed: 3, tier: 5 });
    y.at = at0;
    const shown = F.readView(F.FACTORY.visit?.(y, ctx(at0)));
    const copy = shown && F.decode(shown.yard, y.land);
    if (!copy) throw Error("the visit does not read");
    const tile = near(-3, -3);
    const batch = leafBatch(
      y,
      [
        { do: "build", kind: "leapfrog", ...tile, dir: 0, tick: 0 },
        { do: "hop", ...tile, reach: 3, item: "gear", tick: 0 },
      ],
      at0,
    );
    for (const echo of batch.did) told.add(F.readCommand(echo)?.do ?? "");
    const [mine, leafs, heard] = follow(copy, batch);
    const i = F.at(copy, tile.x, tile.y);
    expect([heard, mine, F.hopReach(copy, i), copy.set[i]]).toEqual([true, leafs, 3, F.item("gear")]);
  });

  test("a visitor sees a belt send its line to a standing buyer", () => {
    const y = F.create({ seed: 3, tier: 7 });
    y.at = at0;
    y.towns = { names: ["Guild Town"], ways: [900], orders: [], builds: [[F.item("varnish")]] };
    const shown = F.readView(F.FACTORY.visit?.(y, ctx(at0)));
    const copy = shown && F.decode(shown.yard, y.land);
    if (!copy) throw Error("the visit does not read");
    const tile = near(-3, -3);
    const batch = leafBatch(
      y,
      [
        { do: "build", kind: "belt", ...tile, dir: 0, tick: 0 },
        { do: "dispatch", town: 0, item: "varnish", order: null, price: F.costOf(y, F.LOADING), ...tile, tick: 0 },
      ],
      at0,
    );
    for (const echo of batch.did) told.add(F.readCommand(echo)?.do ?? "");
    const [mine, leafs, heard] = follow(copy, batch);
    expect([heard, mine, copy.routes[0]?.town]).toEqual([true, leafs, 0]);
  });

  test("a visitor follows the funding of a stage and the first opening of a deck", () => {
    for (const built of [false, true]) {
      const y = projectStart(built);
      y.at = at0;
      const shown = F.readView(F.FACTORY.visit?.(y, ctx(at0)));
      const copy = shown && F.decode(shown.yard, y.land);
      if (!copy) throw Error("the visit does not read");
      const batch = leafBatch(y, [{ ...projectAct(y), tick: 0 }], at0);
      expect(batch.did).toHaveLength(1);
      for (const echo of batch.did) told.add(F.readCommand(echo)?.do ?? "");
      const [mine, leafs, heard] = follow(copy, batch);
      expect([heard, mine, copy.outposts.length]).toEqual([true, leafs, built ? 1 : 0]);
    }
  });

  test("a visitor sees two Mills join and split at the same tick", () => {
    const y = F.create({ seed: 3, tier: 4 });
    y.at = at0;
    const shown = F.readView(F.FACTORY.visit?.(y, ctx(at0)));
    const copy = shown && F.decode(shown.yard, y.land);
    if (!copy) throw Error("the visit does not read");
    for (const command of joiningLine) {
      const batch = leafBatch(y, [{ ...command, tick: 0 }], at0);
      expect(batch.did).toHaveLength(1);
      for (const echo of batch.did) told.add(F.readCommand(echo)?.do ?? "");
      const [mine, leafs, heard] = follow(copy, batch);
      expect([heard, mine, copy.joined.size]).toEqual([true, leafs, "on" in command && command.on ? 2 : 0]);
    }
  });

  test("was told every kind of command", () => {
    expect([...Object.keys(F.REFUSED).filter(outpostless), "collect"].filter((k) => !told.has(k))).toEqual([]);
  });
});

/**
 * Two yards alike, at tier 8, each with its board filled, last seen now, with the order clerk known
 * (which a hand-over the page sends by itself needs) or not; and the filled orders on the board.
 */
function alike(clerk = true): [F.Yard, F.Yard, number[]] {
  const [a, b] = [clerkFilled(clerk), clerkFilled(clerk)];
  for (const y of [a, b]) Object.assign(y, { at: at0, seen: F.here(y) });
  return [a, b, a.board.filter((o) => F.isFilled(o.want, o.filled)).map((o) => o.id)];
}
/** What a refused command must leave of a yard as running on alone leaves it: its tick, what it handed over, its till, board, revision, check and save. */
const keptOf = (w: F.Yard): unknown[] => [w.tick, w.handed, w.till, w.board, w.rev, F.check(w), F.encode(w)];
/** A hand-over of each order at a tick, off the wire: marked as the page's own, or as pressed. */
const handOvers = (ids: readonly number[], tick: number, auto: boolean): Rec[] =>
  ids.map((order) => ({ do: "handOver", order, tick, ...(auto ? { auto: true } : {}) }));

describe("a hand-over the page sends by itself (`auto`)", () => {
  test("with the order clerk known, does to the yard, its till and its check just what one the member pressed does: the same pay, news and log", () => {
    const [marked, plain, ids] = alike();
    expect(ids.length).toBeGreaterThan(1);
    const now = at0 + 10_000;
    const tick = F.clockOf(marked, now);
    /** Each command as Leaf does it: what it said, paid and logged; none refused. */
    const done = (y: F.Yard, auto: boolean) => {
      F.FACTORY.advance(y, ctx(now));
      return handOvers(ids, tick, auto).map((raw) => {
        const c = F.FACTORY.command(raw);
        if (!c) throw new Error(`${JSON.stringify(raw)} does not read`);
        const did = F.FACTORY.apply(y, c, ctx(now));
        if ("refused" in did) throw new Error(did.refused);
        return { notes: did.notes, coins: did.coins, log: did.log ?? [] };
      });
    };
    const handed = marked.handed;
    const said = done(marked, true);
    expect(said).toEqual(done(plain, false));
    expect(said.flatMap((d) => d.log.map((l) => l.kind))).toEqual(ids.map(() => "works_order"));
    expect([marked.handed - handed, marked.till, F.check(marked), F.encode(marked)]).toEqual([
      ids.length,
      plain.till,
      F.check(plain),
      F.encode(plain),
    ]);
  });

  test("is told to a visitor marked, and a copy that does it at its tick has Leaf's check", () => {
    const [y, , ids] = alike();
    const shown = F.readView(F.FACTORY.visit?.(y, ctx(at0)));
    const copy = shown && F.decode(shown.yard, y.land);
    if (!copy) throw new Error("the visit does not read");
    const now = at0 + 10_000;
    const told = leafBatch(y, handOvers(ids, F.clockOf(y, now), true), now);
    expect(told.did.map((echo) => F.readCommand(echo))).toEqual(
      ids.map((order) => expect.objectContaining({ do: "handOver", order, auto: true })),
    );
    const [mine, leafs, heard] = follow(copy, told);
    expect(heard).toBe(true);
    expect([mine, copy.handed]).toEqual([leafs, y.handed]);
  });

  test("without the order clerk is refused `locked` by Leaf and by the page's copy alike, each left as running on alone leaves it; pressed, it goes as always", () => {
    const [y, alone, ids] = alike(false);
    const [first, second] = ids;
    if (first === undefined || second === undefined) throw new Error("not two filled orders");
    expect([y.open.tier, y.open.autohand, F.locked(y.open, { autohand: true })]).toEqual([
      8,
      false,
      expect.stringContaining("Order clerk"),
    ]);
    // The page's copy, as the owner's page is shown the yard.
    const shown = F.readView(F.FACTORY.view(y, ctx(at0)));
    const copy = shown && F.decode(shown.yard, y.land);
    if (!copy) throw new Error("the view does not read");
    const now = at0 + 10_000;
    const [marked] = handOvers([first], F.clockOf(y, now), true).map((raw) => F.FACTORY.command(raw));
    if (!marked) throw new Error("a marked hand-over does not read");
    const refused = { refused: F.LOCKED, why: expect.stringContaining("Order clerk") };
    F.FACTORY.advance(y, ctx(now));
    expect(F.FACTORY.apply(y, marked, ctx(now))).toEqual(refused);
    expect(F.play(copy, marked)).toEqual(refused);
    // Nothing changed but the time: the yard, its till, what it handed over, its board and its check.
    F.stepTo(alone, y.tick);
    expect(keptOf(y)).toEqual(keptOf(alone));
    expect([copy.tick, copy.handed, F.check(copy)]).toEqual([y.tick, y.handed, F.check(y)]);
    // Leaf tells a visitor nothing of it; a hand-over pressed is done, told, and the copies agree.
    const handed = y.handed;
    const later = now + 2000;
    expect(leafBatch(y, handOvers([first], F.clockOf(y, later), true), later).did).toEqual([]);
    const told = leafBatch(y, handOvers([second], F.clockOf(y, later), false), later);
    expect(told.did.map((echo) => F.readCommand(echo))).toEqual([
      expect.objectContaining({ do: "handOver", order: second }),
    ]);
    const [mine, leafs, heard] = follow(copy, told);
    expect(heard).toBe(true);
    expect([mine, y.handed - handed, copy.handed]).toEqual([leafs, 1, y.handed]);
  });
});

/** The delivering yard, last seen now, tended to `hours` away in slices of `n` ticks. */
function tended(hours: number, n: number, tier = 4): F.Yard {
  const y = tier === 4 ? delivering() : F.create({ seed: 1, tier });
  y.at = at0;
  y.seen = F.here(y);
  for (let further = true; further;) {
    let left = n;
    further = F.FACTORY.tend?.(y, ctx(at0 + hours * HOUR), () => left-- > 0) ?? false;
  }
  return y;
}

describe("time away", () => {
  test("tended in slices of any size, a yard comes to the same yard", () => {
    const one = F.encode(tended(1, 1));
    expect(F.encode(tended(1, 7777))).toBe(one);
    expect(F.encode(tended(1, 1e9))).toBe(one);
  });

  test("it stands still once its owner has been away as long as it runs unwatched: as many hours as it has unlocked, more once more is", () => {
    // What is open keeps the time the yard runs unwatched in ticks.
    const early = tended(20, 1e9, 3);
    expect(early.tick - early.seen.tick).toBe(early.open.away);
    const late = tended(20, 1e9);
    expect(late.open.away).toBeGreaterThan(early.open.away);
    expect(late.tick - late.seen.tick).toBe(late.open.away);
    expect(F.awayOf(late)).toMatchObject({ seconds: late.open.away / 10 });
  });
});
