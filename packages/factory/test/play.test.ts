/**
 * Playing at random, and time away. A seeded player gives yards thousands of commands off the wire,
 * valid and not, with ticks between: a refused command leaves the yard as running on to its tick
 * alone leaves it, the yard reads back as itself throughout, every command the page would write
 * for one reads back as it, and every kind of command and piece takes effect somewhere. Leaf runs a yard on in slices of any size to the same yard, and it stands
 * still once its owner has been away as long as it runs unwatched. A visitor's copy that does what
 * Leaf tells it each batch did, at the ticks Leaf did it, is Leaf's yard after every batch.
 */
import { describe, expect, test } from "bun:test";

import type { Ctx } from "@sequoia-leaf/core";

import * as F from "../src/index.ts";
import { boardFilled, clearingFilled, clerkFilled, Player } from "./player.ts";
import { delivering, generated } from "./yards.ts";

type Rec = Record<string, unknown>;

/**
 * How many commands random play gives a start: the yards with the most kinds open play longer, as with
 * 22 kinds to pick from 500 commands may build none of one, and 2,000 built no grower in the yard with
 * tier 7 done. The yard with tier 8 done builds the charger and the launch pad, five tiles by five; the
 * yard with tier 9 done, the air works and the blast furnace.
 */
const commandsFor = (name: string): number =>
  ["tier 7", "tier 8", "tier 9", "tier 10"].some((t) => name.includes(t)) ? 3000 : name.includes("tier 6") ? 2000 : 500;

/**
 * A yard with launches of every kind to spend on endless research (tier 10), as many as its pads might
 * have launched: so that raising a track is tried with launches to spend, and not only refused.
 */
function withLaunches(y: F.Yard): F.Yard {
  y.launches.ever.set([60, 20, 20, 20, 20]);
  return y;
}

/** A yard with clocks unlocked both ways and three overclock slots, as no content gives yet (`clocks.ts`), until a goal reopens it. */
function clocksOpen(y: F.Yard): F.Yard {
  y.open = { ...y.open, underclock: true, overclock: true, slots: 3 };
  return y;
}

/**
 * The commands told from a tick by where their owner was last there (`seen`, which every command
 * moves) alone (`hand.ts`): each changes only what ticks change too. What rides a line, and what a
 * piece holds (`clearLine`, `tipOut`); what is in hand, in line and being studied, which ticks move
 * on as each is done (`take`, `queue`, `unqueue`, `study`, `unstudy`); the board's orders, which ticks
 * fill and draw (`swap`, `handOver`); and the till (`collect`).
 */
const BY_SEEN: string[] = [
  "clearLine",
  "tipOut",
  "take",
  "queue",
  "unqueue",
  "study",
  "unstudy",
  "swap",
  "handOver",
  "collect",
];

/**
 * Every command but joining two of a player's yards by cart (`join`), which needs an outpost: random play's yards have
 * none, as they build none of a route's docks. `yard-routes.test.ts` plays it.
 */
const outpostless = (k: string): boolean => k !== "join";

describe("random play", () => {
  const took = new Map<string, number>();
  const starts: [string, () => F.Yard][] = [
    ["a new yard", () => F.create({ seed: 11 })],
    ["a yard at tier 1", () => F.create({ seed: 12, tier: 1 })],
    ["a yard at tier 3", () => F.create({ seed: 13, tier: 3 })],
    ["a yard with tier 4 done", () => F.create({ seed: 14, tier: 5 })],
    ["a yard with tier 5's research done", () => F.create({ seed: 15, tier: 6 })],
    ["a yard at tier 6, clocks unlocked", () => clocksOpen(F.create({ seed: 21, tier: 6 }))],
    ["a yard with tier 6's research done", () => F.create({ seed: 16, tier: 7 })],
    ["a yard with tier 7's research done", () => F.create({ seed: 17, tier: 8 })],
    ["a yard with tier 8's research done", () => F.create({ seed: 18, tier: 9 })],
    ["a yard with tier 9's research done", () => F.create({ seed: 19, tier: 10 })],
    ["a yard with tier 10 done, launches to spend", () => withLaunches(F.create({ seed: 20, tier: 11 }))],
    ["a delivering yard, its board filled", boardFilled],
    ["a yard clearing a plot, all it wants delivered", clearingFilled],
    ["a generated yard", () => F.decode(F.encode(generated().y), generated().y.land) ?? F.create()],
  ];
  for (const [name, start] of starts)
    test(`${name}: a refused command changes nothing, and the yard reads back as itself`, () => {
      new Player(start(), name.length * 7919, took, true).play(commandsFor(name));
    }, 90_000);

  test("reached every kind of command and piece", () => {
    const keys = [
      ...Object.keys(F.REFUSED).filter(outpostless),
      "collect",
      // Not a piece set down with its yard, never built (the depot, an outpost's house), nor a route's docks and the unpacker, open only with an outpost.
      ...F.KINDS.filter((k) => F.FIXED[F.kind(k)] !== 1 && k !== "loading" && k !== "cartdock" && k !== "unpacker").map(
        (k) => `piece ${k}`,
      ),
    ];
    expect(keys.filter((k) => !took.has(k))).toEqual([]);
  });

  test("every command is in its owner's hand: each changes what a tick cannot, or is told by where its owner was last there", () => {
    expect(Object.keys(F.COMMANDS).filter((k) => outpostless(k) && !took.has(`hand ${k}`))).toEqual(BY_SEEN);
  });
});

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
  return { did, after: F.FACTORY.answer?.(y, at) };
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
  return [mine, after.check, F.hear(copy, after.hung)];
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
      y.towns = { names: ["Guild Town", "Saltby"], ways: [null, 9_000], orders: [] };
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
        // A kept blueprint named, which a visitor is told with no name. The name: a tab and spaces to clean.
        const print = batch % 20 === 3 ? y.blueprints.findIndex((b) => b !== null) : -1;
        const named = print >= 0 ? [{ do: "namePrint", slot: print, name: ` Line \t${batch} ` }] : [];
        // Each stamped as the owner's page stamps them: about Leaf's clock, now and then behind it or ahead.
        const commands = [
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
            ...cleared,
            ...shared,
            ...clocked,
            ...raised,
            ...sent,
            ...bought,
          ].map((c) => Object.assign(c, { tick: Math.max(0, clock - 40 + player.int(90)) })),
          ...mouthed.map((c) => Object.assign(c, { tick: clock })),
          // Stamped with Leaf's clock, so the play draws no more for it.
          ...named.map((c) => Object.assign(c, { tick: clock })),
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
      "Handing orders over automatically is not unlocked yet",
    ]);
    // The page's copy, as the owner's page is shown the yard.
    const shown = F.readView(F.FACTORY.view(y, ctx(at0)));
    const copy = shown && F.decode(shown.yard, y.land);
    if (!copy) throw new Error("the view does not read");
    const now = at0 + 10_000;
    const [marked] = handOvers([first], F.clockOf(y, now), true).map((raw) => F.FACTORY.command(raw));
    if (!marked) throw new Error("a marked hand-over does not read");
    const refused = { refused: F.LOCKED, why: "Handing orders over automatically is not unlocked yet" };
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
