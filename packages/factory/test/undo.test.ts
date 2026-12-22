/**
 * Undo, done by the rules (`history.ts`): one command, all of it or none, that puts back what the
 * player set and moves exactly the opposite Coins. Random play undone all the way back stands as it
 * began, each Undo moving back just the Coins its command moved, the yard's running state its own
 * but on pieces stood again, which stand as new; what reviews found wrong, each by name; the history
 * kept with the yard, its caps, and its check.
 */
import { describe, expect, test } from "bun:test";

import * as F from "../src/index.ts";
import { generate } from "./gen.ts";
import { bareLand } from "./land.ts";
import { near, xy } from "./near.ts";
import { Player } from "./player.ts";
import { rng } from "./random.ts";
import { bought, buying, delivering, give, junctions, lay, must, saved, staged, upgrading, walked } from "./yards.ts";

type Rec = Record<string, unknown>;

/** A yard of its lines laid, with nothing yet to undo. */
function laid(seed = 1): F.Yard {
  const y = delivering(seed);
  y.history = [];
  return y;
}

/** Buys every plot the generator's yard may, each cleared first where it must be, until none is for sale. */
function buyEvery(gen: { y: F.Yard }): void {
  for (let more = true; more;) {
    const p = walked(gen.y.land).find((q) => F.plotState(gen.y, q.plot).state === "for sale");
    more = p !== undefined;
    if (p) bought(gen.y, p.id);
  }
}
/**
 * Every plot of the land bought, each cleared first where it must be and each bought touching the
 * land before it, with the generator's pieces on them; tier 7 open (past tier 4, where an area may be
 * upgraded, and tier 6's commission, which puts the fourth ring up for sale), and nothing yet to undo.
 */
function large(): F.Yard {
  const y = generate(F.LAND, 600, 20_261_122, buyEvery, F.create({ seed: 20_261_122, tier: 7 })).y;
  expect(y.plots.toSorted((a, b) => a - b)).toEqual(F.LAND.plots.map((p) => p.plot).toSorted((a, b) => a - b));
  y.history = [];
  return y;
}

/** The delivering yard's lines laid in a yard with every goal done: a plan of the whole yard may be kept, and put back. */
function knowing(seed: number): F.Yard {
  const y = F.create({ seed, tier: 5 });
  const depot = y.land.depot;
  must(y, { do: "build", kind: "gatherer", ...near(-5, -3), dir: 0 });
  lay(y, xy(-4, -3), depot);
  must(y, { do: "build", kind: "gatherer", ...near(5, 3), dir: 3 });
  must(y, { do: "build", kind: "mill", ...near(5, 2), dir: 2 });
  lay(y, xy(4, 2), depot);
  must(y, { do: "build", kind: "pylon", ...near(3, -3), dir: 0 });
  must(y, { do: "build", kind: "gatherer", ...near(6, -4), dir: 2 });
  must(y, { do: "build", kind: "crate", ...near(5, -4), dir: 2 });
  lay(y, xy(4, -4), depot);
  for (let k = 0; k < 600; k++) F.step(y);
  return y;
}

/** The commands with an Undo. */
const UNDONE: ReadonlySet<string> = new Set([
  "build",
  "lay",
  "stand",
  "placeBlueprint",
  "move",
  "copy",
  "remove",
  "clear",
  "upgrade",
  "turn",
  "paint",
  "side",
  "sortBut",
  "sortPass",
  "crateHolds",
  "way",
  "first",
  "wayIn",
  "mouth",
]);

/** The Coins a command moved to the player, the till paid in with it left out. */
const coinsOf = (did: ReturnType<typeof F.play>): number =>
  "refused" in did ? 0 : (did.coins ?? []).reduce((n, c) => n + (c.reason === "Earned in the Works" ? 0 : c.amount), 0);

/** Plays a command at the yard's tick with `purse` Coins to spend; one that does not read throws. */
function play(y: F.Yard, c: Rec, purse = Infinity): ReturnType<typeof F.play> {
  const read = F.readCommand({ tick: y.tick, ...c });
  if (!read) throw new Error(`${JSON.stringify(c)} does not read`);
  return F.play(y, read, purse);
}
/** Undoes the newest entry with `purse` Coins to spend. */
const undo = (y: F.Yard, purse = Infinity): ReturnType<typeof F.play> =>
  play(y, { do: "undo", entry: y.history.at(-1)?.id ?? "" }, purse);

const redo = (y: F.Yard, purse = Infinity): ReturnType<typeof F.play> =>
  play(y, { do: "redo", entry: y.redo.at(-1)?.id ?? "" }, purse);

/** What the Coins of a command come to with as many as it may take: what a purse must hold for it. */
function priceOf(y: F.Yard, c: Rec, spare: F.Yard | null = null): { price: number; spare: F.Yard | null } {
  const copy = spare ?? F.decode(F.encode(y), y.land);
  if (!copy) throw new Error("the yard does not read back");
  const did = play(copy, c);
  // Refused, the command changed nothing: the copy is still the yard read back.
  return { price: Math.max(0, -coinsOf(did)), spare: "refused" in did ? copy : null };
}

/** Says the yard is in the form reading it back gives: the same text, and the same check. Gives the yard read back. */
function readsBack(y: F.Yard): F.Yard {
  const text = F.encode(y);
  const back = F.decode(text, y.land);
  if (!back) throw new Error("the yard does not read back");
  expect([F.encode(back), F.check(back)]).toEqual([text, F.check(y)]);
  return back;
}

/**
 * The tiles of the plots a yard owns: every tile a command can stand a piece on or take one from, and
 * so all a step can touch (`tilesOff` says nothing else on the map moved).
 */
function ownTiles(y: F.Yard): number[] {
  return y.land.plots
    .flatMap((p) => {
      if (!y.plots.includes(p.plot)) return [];
      return Array.from({ length: p.w * p.h }, (_, k) => (p.y + Math.floor(k / p.w)) * y.land.w + p.x + (k % p.w));
    })
    .toSorted((a, b) => a - b);
}

/** How many pieces stand anywhere on the map: with the pieces of a yard's own tiles, a piece anywhere else would show. */
function piecesOnMap(y: F.Yard): number {
  let n = 0;
  for (const k of y.kind) if (F.isKind(k)) n++;
  return n;
}

/** How every piece stands, as the player set it, the pieces to hand and the redwoods felled: all Undo puts back. */
function settings(y: F.Yard): string {
  const pieces = ownTiles(y).flatMap((i) =>
    F.isKind(y.kind[i] ?? F.NONE) ? [[i, y.kind[i], y.dir[i], y.span[i], y.free[i], F.keptAt(y, i)]] : [],
  );
  return JSON.stringify([piecesOnMap(y), pieces, Array.from(y.spare), Array.from(y.felled)]);
}

/** Whether anything stands on a tile, or is carried or under way there, or a way in or a turn is kept there. */
const busy = (y: F.Yard, i: number): boolean =>
  F.isKind(y.kind[i] ?? F.NONE) || y.item[i] !== F.NONE || y.prog[i] !== 0 || y.via[i] !== 0 || y.turn[i] !== 0;

/** The tiles off the yard's own plots on which anything stands, carries or is under way, in either of two yards: none, ever. */
function tilesOff(was: F.Yard, now: F.Yard): number[] {
  const own = new Uint8Array(now.kind.length);
  for (const i of ownTiles(now)) own[i] = 1;
  const off: number[] = [];
  for (let i = 0; i < now.kind.length; i++) if (own[i] !== 1 && (busy(was, i) || busy(now, i))) off.push(i);
  return off;
}

/** What the piece on a tile carries, holds and is doing: its running state, none of which Undo sets. */
function running(y: F.Yard, i: number, cursor = true): unknown {
  const r = F.holderOf(y, i);
  const h = y.holders;
  const t = F.tunnelOf(y, i);
  const holds =
    r < 0 ? [] : [h.out[r], h.making[r], h.work[r], h.fuel[r], h.count[r], ...F.ALL_ITEMS.map((n) => F.held(h, r, n))];
  const under = t < 0 ? [] : Array.from(y.tunnels.under.subarray(t * F.SPAN_MOST, (t + 1) * F.SPAN_MOST));
  return [y.item[i], y.prog[i], y.via[i], (y.turn[i] ?? 0) & (cursor ? 255 : 3), holds, under];
}

/** Whether the piece on a tile is as one new-stood: carrying, holding and doing nothing. */
function isNew(y: F.Yard, i: number): boolean {
  const r = F.holderOf(y, i);
  const h = y.holders;
  const empty = r < 0 || (h.count[r] === 0 && h.out[r] === F.NONE && h.making[r] === F.NONE && h.work[r] === 0);
  return y.item[i] === F.NONE && y.prog[i] === 0 && y.turn[i] === 0 && empty;
}

/**
 * Says an Undo left the yard's running state its own: unchanged on every piece that stands where it
 * stood (but for a splitter's next way in, which goes with its last way in), and every piece stood
 * again new. Pieces moved back carry what they carried: every piece of the yard, wherever it stands,
 * carries, holds and is doing what one did before, but for the side a thing came in from, which
 * moving forgets.
 */
function ranOn(was: F.Yard, now: F.Yard, moved: boolean, took: ReadonlySet<number>): void {
  expect(tilesOff(was, now)).toEqual([]);
  const tiles = ownTiles(now);
  if (moved) {
    const carried = (y: F.Yard): string[] =>
      tiles
        .filter((i) => F.isKind(y.kind[i] ?? F.NONE))
        .map((i) => JSON.stringify([y.kind[i], Object.assign([], running(y, i), { 2: 0 })]))
        .toSorted((a, b) => a.localeCompare(b));
    expect(carried(now)).toEqual(carried(was));
    return;
  }
  // Exactly the pieces the command took up are stood again, each new, however like what stood in their place.
  const remade = tiles.filter((t) => now.made[t] !== was.made[t] && now.kind[t] !== F.NONE);
  expect(remade).toEqual([...took].toSorted((p, q) => p - q));
  expect(remade.filter((i) => !isNew(now, i))).toEqual([]);
  // Every other tile of the yard's own, empty or not, as it was: looked over in one pass, any tile
  // whose running state is not its own named.
  const unlike = tiles.filter((i) => {
    if (now.kind[i] !== was.kind[i] || took.has(i)) return false;
    const cursor = (now.ins[i] ?? 0) !== 0 && (was.ins[i] ?? 0) !== 0;
    return !Bun.deepEquals(running(now, i, cursor), running(was, i, cursor));
  });
  expect(unlike).toEqual([]);
}

/**
 * Random play of commands with an Undo, each under an id of its own with a purse of just what it
 * costs, or now and then one Coin short of it first (refused, and nothing changed), and `ticks`
 * between; then each undone, newest first, each with just the Coins it takes back, or one short of
 * them first. After every Undo the pieces stand as they did before its command, the Undo moved back
 * just the Coins that command moved, and the running state is the yard's own (`ranOn`). After every
 * command and every Undo the yard reads back as itself. Every entry kept is undone.
 */
function undoneAll(
  start: F.Yard,
  seed: number,
  ticks: ((y: F.Yard, r: () => number) => void) | null = null,
): { kinds: Set<string>; short: number; undone: number } {
  // Its owner there at its last tick, with nothing in its till or to undo: only the commands move
  // anything. It owns the Meadow where it may buy it.
  const y = start;
  give(y, buying(y, "meadow"));
  y.till = 0;
  y.history = [];
  const r = rng(seed);
  const p = new Player(y, seed, new Map());
  // Blueprints kept of what stands, to be set down; and where the yard may, a plan of all of it.
  for (const slot of [0, 1, 2]) give(y, { do: "saveBlueprint", slot, tiles: p.box() });
  give(y, { do: "saveYard", slot: 3 });
  y.seen = F.here(y);
  const first = settings(y);
  const done: { stood: string; coins: number; kind: string; took: Set<number> }[] = [];
  // The yard read back after its last command or Undo, while nothing has changed it since: what a
  // command's price is found on, and what the yard was before an Undo.
  let spare: F.Yard | null = null;
  for (let k = 0; k < 600 && done.length < 18; k++) {
    const c: Rec = { ...p.command(), id: `c-${seed}-${k}` };
    if (!UNDONE.has(String(c.do)) || !F.readCommand({ tick: y.tick, ...c })) continue;
    const priced = priceOf(y, c, spare);
    const price = priced.price;
    spare = priced.spare;
    if (price > 0 && r() < 0.3) {
      const was = F.encode(y);
      expect(play(y, c, price - 1)).toMatchObject({ refused: expect.any(String) });
      expect(F.encode(y)).toBe(was);
    }
    const stood = settings(y);
    const length = y.history.length;
    // What the command takes up, it clears the tile of (`made`): whatever it stands there in its place.
    const made = Uint8Array.from(y.made);
    const had = ownTiles(y).filter((i) => F.isKind(y.kind[i] ?? F.NONE) && y.kind[i] !== F.DEPOT);
    const did = play(y, c, price);
    if ("refused" in did) continue;
    spare = readsBack(y);
    const took = new Set(had.filter((i) => y.made[i] !== made[i]));
    // A command that changed nothing keeps no entry; none here is over the cap.
    if (y.history.at(-1)?.id === c.id) done.push({ stood, coins: coinsOf(did), kind: String(c.do), took });
    expect([y.history.length, y.history.length - length]).toEqual([done.length, y.history.at(-1)?.id === c.id ? 1 : 0]);
    if (ticks) {
      ticks(y, r);
      spare = null;
    }
  }
  const last = settings(y);
  let short = 0;
  const kinds = new Set<string>();
  for (const was of done.toReversed()) {
    const before = spare ?? F.decode(F.encode(y), y.land);
    if (!before) throw new Error("the yard does not read back");
    // A copy read back stands every piece anew: what each tile was cleared to so far is this yard's own.
    before.made.set(y.made);
    const free = undo(y, 0);
    const shortBy = "refused" in free ? /^Not enough Coins: (\d+) short$/.exec(free.why) : null;
    // Refused for nothing but Coins, ever.
    expect("refused" in free && !shortBy ? free.why : null).toBeNull();
    if (shortBy) {
      short++;
      const text = F.encode(y);
      if (r() < 0.5) expect(undo(y, Number(shortBy[1]) - 1)).toMatchObject({ refused: "cannot_undo" });
      expect(F.encode(y)).toBe(text);
    }
    const did = shortBy ? undo(y, Number(shortBy[1])) : free;
    expect(did).not.toHaveProperty("refused");
    spare = readsBack(y);
    expect(settings(y)).toBe(was.stood);
    // Each Undo moves back just what its own command moved.
    expect([was.kind, coinsOf(did)]).toEqual([was.kind, 0 - was.coins]);
    ranOn(before, y, was.kind === "move", was.took);
    kinds.add(was.kind);
  }
  expect([y.history.length, settings(y)]).toEqual([0, first]);
  // Play the entire branch forward on another device. No tick's work is replayed.
  const next = readsBack(y);
  for (const [i, change] of done.entries()) {
    const did = redo(next);
    expect(did).not.toHaveProperty("refused");
    expect(coinsOf(did)).toBe(change.coins);
    expect(settings(next)).toBe(done[i + 1]?.stood ?? last);
  }
  expect(next.redo).toHaveLength(0);
  return { kinds, short, undone: done.length };
}

describe("Undo", () => {
  test("the check of the tiles off the yard's plots sees anything kept on one: a piece, a thing carried, work under way, a way in or a turn", () => {
    const was = laid();
    const own = new Set(ownTiles(was));
    const off = was.kind.findIndex((_, i) => !own.has(i));
    const marks: [string, (y: F.Yard) => void][] = [
      ["a piece", (y) => (y.kind[off] = F.BELT)],
      ["a thing carried", (y) => (y.item[off] = F.item("plank"))],
      ["work under way", (y) => (y.prog[off] = 1)],
      ["a way in", (y) => (y.via[off] = 1)],
      ["a turn", (y) => (y.turn[off] = 1)],
    ];
    for (const [name, mark] of marks) {
      const now = F.decode(F.encode(was), was.land);
      if (!now) throw new Error("the yard does not read back");
      mark(now);
      expect([name, tilesOff(was, now)]).toEqual([name, [off]]);
    }
  });

  // Random play from four kinds of yard, six seeds each, a kind to a test: a test's work, not the
  // machine's load, keeps it inside its time. Pieces to hand, some standing and some not: a yard
  // begun (with a gatherer), one with its lines laid, one with every kind of meeting of lines
  // (splitters, sorters, joiners, tunnels), and one with its lines laid that may put a plan of the
  // whole yard back. A run of belt and a copy are seldom done at random: a test below does them.
  test.each([
    [
      "a yard begun",
      0,
      (seed: number) => {
        const y = F.create({ seed, tier: 4 });
        must(y, { do: "build", kind: "gatherer", ...near(-5, -3), dir: 0 });
        return y;
      },
      ["build", "stand", "placeBlueprint", "move", "remove", "clear", "upgrade", "turn", "paint", "way"],
    ],
    [
      "a yard with its lines laid",
      1,
      delivering,
      ["build", "stand", "placeBlueprint", "move", "remove", "clear", "upgrade", "turn", "paint"],
    ],
    [
      "every kind of meeting of lines",
      2,
      () => junctions(),
      ["build", "placeBlueprint", "remove", "clear", "upgrade", "turn", "paint", "way", "first", "wayIn"],
    ],
    [
      "a yard that may put a plan of the whole yard back",
      3,
      knowing,
      ["build", "stand", "placeBlueprint", "remove", "clear", "upgrade", "turn", "paint", "way", "first", "wayIn"],
    ],
  ] as const)(
    "random play undone all the way back stands as it began, each Undo moving back just what its command moved, the yard's running state its own: %s",
    (_, kind, startOf, done) => {
      let undone = 0;
      let short = 0;
      const kinds = new Set<string>();
      // Seeds 1 to 24, each kind of yard the six whose remainder by 4 is its own.
      for (let seed = kind === 0 ? 4 : kind; seed <= 24; seed += 4) {
        const got = undoneAll(startOf(seed), seed);
        undone += got.undone;
        short += got.short;
        for (const k of got.kinds) kinds.add(k);
      }
      expect(undone).toBeGreaterThan(100);
      expect(short).toBeGreaterThan(10);
      expect([...kinds]).toEqual(expect.arrayContaining([...done]));
    },
  );

  test("with the yard running between, every Undo is done, its running state its own: ticks change no setting", () => {
    for (const seed of [11, 12, 13, 14]) {
      const got = undoneAll(delivering(seed), seed, (y, r) => {
        for (let t = Math.floor(r() * 120); t > 0; t--) F.step(y);
      });
      expect(got.undone).toBeGreaterThan(5);
    }
  });

  test("a splitter's ways shut, put first and turned in, and a sorter's side, undone one at a time, stand as they did", () => {
    const y = junctions();
    y.history = [];
    const first = settings(y);
    for (const c of [
      { do: "side", right: false, ...near(-3, 3) },
      { do: "way", way: 0, open: false, ...near(4, -5) },
      { do: "first", way: null, ...near(4, -5) },
      { do: "wayIn", way: 2, on: false, ...near(4, -5) },
      { do: "turn", dir: 1, ...near(-10, 2) },
    ]) {
      const was = settings(y);
      must(y, c);
      expect(settings(y)).not.toBe(was);
    }
    for (let k = 0; k < 5; k++) expect(undo(y)).not.toHaveProperty("refused");
    expect(settings(y)).toBe(first);
  });

  test("a run of belt, a tunnel and a copy, undone newest first, are taken away again, the Coins netting to nothing", () => {
    const y = laid();
    y.till = 0;
    const first = settings(y);
    const { w, h } = y.land;
    const tiles = [...Array(w * h).keys()];
    const may = (k: F.Kind, i: number, d = 0): boolean =>
      F.refusal(y, k, i % w, Math.floor(i / w), Infinity, d) === null;
    // A run of belt from bare ground to bare ground three tiles east.
    const legs = tiles
      .filter((i) => may(F.BELT, i) && may(F.BELT, i + 3))
      .map((i) => F.route(y, [i % w, Math.floor(i / w)], [(i % w) + 3, Math.floor(i / w)]))
      .find((l) => l !== null && l.length > 0);
    const placeOf = (i: number): Rec => ({ x: i % w, y: Math.floor(i / w) });
    // Each on bare ground as the yard stands once the one before is done.
    const tunnel = (): number =>
      tiles.find((i) => may(F.TUNNEL, i) && F.tunnelExit(y, i % w, Math.floor(i / w), 0)) ?? 0;
    const to = (): number => tiles.find((i) => may(F.CRATE, i, 2)) ?? 0;
    let net = 0;
    for (const c of [
      () => F.writeAct({ do: "lay", legs: legs ?? [] }),
      () => ({ do: "build", kind: "tunnel", dir: 0, ...placeOf(tunnel()) }),
      () => ({ do: "copy", tiles: [F.at(y, ...xy(5, -4))], turns: 0, ...placeOf(to()) }),
    ]) {
      const did = give(y, c());
      expect(did).not.toHaveProperty("refused");
      net += coinsOf(did);
    }
    expect([y.history.length, net < 0]).toEqual([3, true]);
    for (let k = 0; k < 3; k++) net += coinsOf(undo(y));
    expect([settings(y), net]).toEqual([first, 0]);
  });

  test("the till is counted once: a purse and the till's whole Coins pay for it exactly, and a Coin less is short by one", () => {
    const y = F.create({ seed: 1 });
    must(y, { do: "build", kind: "mill", ...near(-3, -3), dir: 0 });
    must(y, { do: "build", kind: "mill", ...near(0, -6), dir: 0 });
    must(y, { do: "remove", ...near(0, -6) });
    // 5 whole Coins and a part in the till: with 14 in the purse, 19 of the 20 to take back.
    y.till = 5 * F.MILLI + 400;
    expect(undo(y, 14)).toEqual({ refused: "cannot_undo", why: "Not enough Coins: 1 short" });
    const did = undo(y, 15);
    expect("refused" in did ? did : (did.coins ?? []).map((c) => [c.amount, c.reason, c.free === true])).toEqual([
      [5, "Earned in the Works", true],
      [-20, "Undone in the Works", false],
    ]);
    expect(y.till).toBe(400);
  });

  test("short of Coins, the whole Undo is refused and nothing of it is done; with enough, all of it is, as one command", () => {
    const y = laid();
    y.till = 0;
    const tiles = F.within(y, ...xy(3, -5), ...xy(7, -3));
    const pieces = F.piecesAt(y, tiles).length;
    const gave = coinsOf(play(y, { do: "clear", tiles }));
    expect([pieces > 2, gave > 0]).toEqual([true, true]);
    const text = F.encode(y);
    expect(undo(y, gave - 1)).toMatchObject({ refused: "cannot_undo" });
    expect(F.encode(y)).toBe(text);
    const did = undo(y, gave);
    expect("refused" in did ? did : (did.coins ?? []).map((c) => c.amount)).toEqual([-gave]);
    expect(F.piecesAt(y, tiles).length).toBe(pieces);
  });

  test("short of Coins, it says how many for the whole Undo, not for one piece of it", () => {
    const y = F.create({ seed: 1, tier: 4 });
    // The mill to hand first, then two paid for, 20 Coins each, taken away together.
    must(y, { do: "build", kind: "mill", ...near(-3, -3), dir: 0 });
    must(y, { do: "build", kind: "mill", ...near(0, -6), dir: 0 });
    must(y, { do: "build", kind: "mill", ...near(1, -6), dir: 0 });
    expect(coinsOf(play(y, { do: "clear", tiles: [F.at(y, ...xy(0, -6)), F.at(y, ...xy(1, -6))] }))).toBe(40);
    expect(undo(y, 16)).toEqual({ refused: "cannot_undo", why: "Not enough Coins: 24 short" });
    expect(undo(y, 16)).toEqual({ refused: "cannot_undo", why: "Not enough Coins: 24 short" });
    expect(undo(y, 40)).not.toHaveProperty("refused");
  });

  test("the mill to hand comes back to hand, and the paid one paid for: undone, neither swaps with the other", () => {
    const y = F.create({ seed: 1 });
    const hand = F.at(y, ...xy(-3, -3));
    const paid = F.at(y, ...xy(0, -6));
    must(y, { do: "build", kind: "mill", ...near(-3, -3), dir: 0 });
    must(y, { do: "build", kind: "mill", ...near(0, -6), dir: 0 });
    expect([y.free[hand], y.free[paid], y.spare[F.MILL]]).toEqual([1, 0, 0]);
    // Taken away one at a time, the paid one first: only it gives Coins back.
    expect(coinsOf(play(y, { do: "remove", ...near(0, -6) }))).toBe(20);
    expect(coinsOf(play(y, { do: "remove", ...near(-3, -3) }))).toBe(0);
    expect(y.spare[F.MILL]).toBe(1);
    expect(coinsOf(undo(y))).toBe(0);
    expect(coinsOf(undo(y))).toBe(-20);
    expect([y.free[hand], y.free[paid], y.spare[F.MILL]]).toEqual([1, 0, 0]);
    // And so taking them away again gives back what it gave the first time.
    expect(coinsOf(play(y, { do: "remove", ...near(-3, -3) }))).toBe(0);
    expect(coinsOf(play(y, { do: "remove", ...near(0, -6) }))).toBe(20);
  });
});

/** The first tile of each of `n` lines of belt in a yard, no two on one line. */
function linesIn(y: F.Yard, n: number): number[] {
  const seen = new Set<number>();
  const out: number[] = [];
  for (const i of y.kind.keys()) {
    if (y.kind[i] !== F.BELT || seen.has(i) || out.length >= n) continue;
    for (const j of F.lineOf(y, i)) seen.add(j);
    out.push(i);
  }
  return out;
}
const xyOf = (y: F.Yard, i: number): Rec => ({ x: i % y.land.w, y: Math.floor(i / y.land.w) });

describe("what Undo puts back", () => {
  test("Redo charges the original price once. A refused press keeps both stacks, a new edit closes the branch", () => {
    const yard = F.create({ seed: 1 });
    must(yard, { do: "build", kind: "mill", ...near(-3, -3), dir: 0, id: "free" });
    const cost = -coinsOf(play(yard, { do: "build", kind: "mill", ...near(0, -6), dir: 0, id: "paid" }));
    expect(cost).toBeGreaterThan(0);
    const old = JSON.parse(F.encode(yard));
    expect(old.redo).toBeUndefined();
    const y = F.decode(JSON.stringify(old), yard.land);
    if (!y) throw new Error("could not load the yard");
    const undone = play(y, { do: "undo", entry: "paid", id: "back" });
    expect(coinsOf(undone)).toBe(cost);
    const saved = F.encode(y);
    expect(JSON.parse(saved).v).toBe(F.REDO);
    const next = readsBack(y);
    expect(redo(next, cost - 1)).toMatchObject({ refused: "cannot_redo" });
    expect(play(next, { do: "redo", entry: "paid" })).toMatchObject({ refused: "cannot_redo" });
    expect(F.encode(next)).toBe(saved);
    const command = { do: "redo", entry: "back", id: "forward" };
    expect(coinsOf(play(next, command, cost))).toBe(-cost);
    expect(play(next, command)).toMatchObject({ refused: "cannot_redo" });
    expect(play(next, { do: "undo", entry: "paid" })).toMatchObject({ refused: "cannot_undo" });
    must(next, { do: "undo", entry: "forward", id: "other-back" });
    expect(play(next, command)).toMatchObject({ refused: "cannot_redo" });
    must(next, { do: "build", kind: "belt", ...near(0, -6), dir: 0, id: "new" });
    expect(redo(next)).toMatchObject({ refused: "cannot_redo" });
    expect(JSON.parse(F.encode(next)).redo).toBeUndefined();
  });

  test("is read from the entry before it is done: a piece built is taken away, a piece taken away stands again", () => {
    const y = laid();
    must(y, { do: "remove", ...near(5, -4) });
    expect(F.undoneOf(y)).toMatchObject({ gone: [], back: [F.CRATE] });
    undo(y);
    expect(F.undoneOf(y, "redo")).toMatchObject({ gone: [F.CRATE], back: [], tiles: [F.at(y, ...xy(5, -4))] });
    must(y, { do: "build", kind: "crate", ...near(5, 4), dir: 0 });
    expect(F.undoneOf(y)).toMatchObject({ gone: [F.CRATE], back: [] });
  });

  test("a piece taken away comes back as new, holding nothing; pieces moved go back with what they hold now", () => {
    const y = laid();
    const crate = F.at(y, ...xy(5, -4));
    const plank = F.item("plank");
    for (let k = 0; k < 6; k++) F.put(y.holders, F.holderOf(y, crate), plank);
    const holds = (i: number): number => F.held(y.holders, F.holderOf(y, i), plank);
    must(y, { do: "remove", ...near(5, -4) });
    undo(y);
    expect([y.kind[crate], holds(crate)]).toEqual([F.CRATE, 0]);
    // Holding planks again, moved to bare ground, some tipped out: moved back, it holds what it holds now.
    for (let k = 0; k < 6; k++) F.put(y.holders, F.holderOf(y, crate), plank);
    const to =
      [...y.kind.keys()].find(
        (i) => F.refusal(y, F.CRATE, i % y.land.w, Math.floor(i / y.land.w), Infinity, 2) === null,
      ) ?? 0;
    must(y, { do: "move", tiles: [crate], turns: 0, ...xyOf(y, to) });
    F.take(y.holders, F.holderOf(y, to), plank, 2);
    expect(undo(y)).not.toHaveProperty("refused");
    expect([y.kind[crate], holds(crate)]).toEqual([F.CRATE, 4]);
    F.take(y.holders, F.holderOf(y, crate), plank, 1);
    expect(redo(y)).not.toHaveProperty("refused");
    expect([y.kind[to], holds(to)]).toEqual([F.CRATE, 3]);
  });

  test("a stroke of the brush is one entry, named by its first command: each after it names it, and one Undo puts every line back", () => {
    const y = laid();
    const lines = linesIn(y, 3);
    expect(lines.length).toBe(3);
    const tints = lines.map((i) => y.tint[i]);
    const [a = 0, b = 0, c = 0] = lines;
    must(y, { do: "paint", tint: 4, ...xyOf(y, a), id: "s-1" });
    must(y, { do: "paint", tint: 4, onto: "s-1", ...xyOf(y, b), id: "s-2" });
    must(y, { do: "paint", tint: 4, onto: "s-1", ...xyOf(y, c), id: "s-3" });
    expect(y.history.map((e) => e.id)).toEqual(["s-1"]);
    // A stroke naming an entry that is not the newest begins one of its own.
    must(y, { do: "paint", tint: 5, onto: "elsewhere-1", ...xyOf(y, a), id: "s-4" });
    expect(y.history.map((e) => e.id)).toEqual(["s-1", "s-4"]);
    undo(y);
    undo(y);
    expect(lines.map((i) => y.tint[i])).toEqual(tints);
    expect(redo(y)).not.toHaveProperty("refused");
    expect(lines.map((i) => y.tint[i])).toEqual([4, 4, 4]);
    expect(redo(y)).not.toHaveProperty("refused");
    expect(lines.map((i) => y.tint[i])).toEqual([5, 4, 4]);
  });

  test("a command with no Undo that changes a piece or the Coins forgets them all; one that does not, keeps them", () => {
    const y = laid();
    must(y, { do: "turn", ...near(5, 2), dir: 1 });
    F.put(y.holders, F.holderOf(y, F.at(y, ...xy(5, -4))), F.item("plank"));
    must(y, { do: "tipOut", item: null, ...near(5, -4) });
    must(y, { do: "collect" });
    expect(y.history.length).toBe(1);
    undo(y);
    must(y, { do: "collect" });
    expect(y.redo).toHaveLength(1);
    must(y, { do: "crate", open: false, ...near(5, -4) });
    expect([y.history, y.redo]).toEqual([[], []]);
  });

  test("a splitter set down on a belt, undone after it has handed things on, gives back the belt as new: no way of a splitter's", () => {
    const y = laid();
    y.history = [];
    // A belt of the crate's line, carrying.
    const belt = [...y.kind.keys()].find((i) => y.kind[i] === F.BELT && y.item[i] !== F.NONE) ?? -1;
    must(y, { do: "build", kind: "splitter", dir: y.dir[belt], ...xyOf(y, belt) });
    let ran = 0;
    for (; y.turn[belt] === 0 && ran < 600; ran++) F.step(y);
    expect([ran < 600, y.kind[belt]]).toEqual([true, F.SPLITTER]);
    expect(undo(y)).not.toHaveProperty("refused");
    expect([y.kind[belt], y.turn[belt], y.first[belt], y.ins[belt], y.item[belt]]).toEqual([F.BELT, 0, 0, 0, F.NONE]);
    readsBack(y);
  });

  test("a joiner set down on a belt, undone after it has handled a thing, gives back the belt as new: no way of a joiner's", () => {
    const y = laid();
    const belt = [...y.kind.keys()].find((i) => y.kind[i] === F.BELT && y.item[i] !== F.NONE) ?? -1;
    must(y, { do: "build", kind: "joiner", dir: y.dir[belt], ...xyOf(y, belt) });
    let ran = 0;
    for (; y.turn[belt] === 0 && ran < 600; ran++) F.step(y);
    expect([ran < 600, y.kind[belt]]).toEqual([true, F.JOINER]);
    expect(undo(y)).not.toHaveProperty("refused");
    expect([y.kind[belt], y.turn[belt], y.first[belt], y.ins[belt]]).toEqual([F.BELT, 0, 0, 0]);
    readsBack(y);
  });
});

describe("the history", () => {
  test("is kept with the yard, and a yard kept before it had one reads with none", () => {
    const y = laid();
    must(y, { do: "turn", ...near(5, 2), dir: 1, id: "h-1" });
    const back = F.decode(F.encode(y), y.land);
    expect(back?.history).toEqual(y.history);
    expect(back?.history.map((e) => e.id)).toEqual(["h-1"]);
    for (const name of ["v7-small", "v7-mid", "v6-mid"] as const) {
      const old = saved(name);
      expect([old.history, "history" in JSON.parse(F.encode(old))]).toEqual([[], false]);
    }
    // One entry that is not one, and the yard reads all the same, with none.
    const raw = { ...JSON.parse(F.encode(y)), history: ["AAAA", "nope"] };
    expect(F.decode(JSON.stringify(raw), y.land)?.history).toEqual([]);
  });

  test("never outlives its land: read on a map where a mill taken away would stand on the stream, there is nothing to undo, and nothing changes", () => {
    const land = bareLand(15, 9, [], [12, 4]);
    const y = F.create({ land, tier: 4, seed: 1 });
    must(y, { do: "build", kind: "mill", x: 4, y: 4, dir: 0 });
    must(y, { do: "build", kind: "mill", x: 6, y: 4, dir: 0 });
    must(y, { do: "remove", x: 6, y: 4 });
    // The same map, but the stream runs where the mill stood.
    const water = land.water.slice();
    water[F.at(y, 6, 4)] = 1;
    const other: F.Land = { ...land, water };
    const back = F.decode(F.encode(y), other);
    if (!back) throw new Error("the yard does not read back");
    expect(back.history).toEqual([]);
    const text = F.encode(back);
    expect(undo(back)).toEqual({ refused: "cannot_undo", why: "Nothing to undo" });
    expect([F.encode(back), back.kind[F.at(back, 6, 4)]]).toEqual([text, F.NONE]);
    // On its own map, the same yard keeps its history.
    expect(F.decode(F.encode(y), land)?.history).toEqual(y.history);
  });

  test("never outlives its rules: kept under other rules (a starter allowance since lowered), there is nothing to undo, and nothing changes", () => {
    const y = F.create({ seed: 1 });
    must(y, { do: "build", kind: "mill", ...near(-3, -3), dir: 0 });
    must(y, { do: "remove", ...near(-3, -3) });
    expect(y.history.length).toBe(2);
    const rec: Rec = JSON.parse(F.encode(y));
    expect(typeof rec.stamp).toBe("string");
    const back = F.decode(JSON.stringify({ ...rec, stamp: `elsewhere.${String(rec.stamp).split(".")[1]}` }), y.land);
    if (!back) throw new Error("the yard does not read back");
    const text = F.encode(back);
    expect([back.history, undo(back)]).toEqual([[], { refused: "cannot_undo", why: "Nothing to undo" }]);
    expect([F.encode(back), back.kind[F.at(back, ...xy(-3, -3))], back.spare[F.MILL]]).toEqual([text, F.NONE, 1]);
  });

  test("is undone newest first: an Undo naming another entry than the newest, as another tab would send, is refused", () => {
    const y = laid();
    must(y, { do: "turn", ...near(5, 2), dir: 1, id: "n-1" });
    must(y, { do: "turn", ...near(5, 2), dir: 2, id: "n-2" });
    expect(play(y, { do: "undo", entry: "n-1" })).toEqual({
      refused: "cannot_undo",
      why: "Cannot undo: that is no longer the last thing done",
    });
    expect(play(y, { do: "undo", entry: "n-2" })).not.toHaveProperty("refused");
    expect(play(y, { do: "undo", entry: "n-1" })).not.toHaveProperty("refused");
    expect(undo(y)).toEqual({ refused: "cannot_undo", why: "Nothing to undo" });
  });

  test("refuses an entry that no longer matches the yard: it never happens in play, and here a piece is turned behind the rules' back", () => {
    const y = laid();
    must(y, { do: "turn", ...near(5, 2), dir: 1 });
    y.dir[F.at(y, ...xy(5, 2))] = 3;
    const text = F.encode(y);
    expect(undo(y)).toEqual({ refused: "cannot_undo", why: "Cannot undo: it has changed since" });
    expect(F.encode(y)).toBe(text);
  });

  test("keeps 20 entries at most and 32,768 bytes in all, the oldest let go first", () => {
    const y = F.create({ seed: 1, tier: 4 });
    must(y, { do: "build", kind: "splitter", ...near(0, -6), dir: 0 });
    for (let k = 0; k < 30; k++) must(y, { do: "turn", ...near(0, -6), dir: (k + 1) % 4 });
    expect(y.history.length).toBe(F.UNDO_MOST);
    for (let k = 0; k < F.UNDO_MOST; k++) undo(y);
    // The oldest ten turns and the splitter were let go: it faces as the tenth turn left it.
    expect([y.history.length, y.dir[F.at(y, ...xy(0, -6))]]).toEqual([0, 10 % 4]);
    const many = large();
    must(many, upgrading(many, F.within(many, 0, 0, many.land.w, many.land.h)));
    // And a belt of it turned.
    const belt = many.kind.indexOf(F.BELT);
    const turned = ((many.dir[belt] ?? 0) + 1) % 4;
    must(many, { do: "turn", x: belt % many.land.w, y: Math.floor(belt / many.land.w), dir: turned });
    expect(many.history.reduce((n, e) => n + e.bytes.length, 0)).toBeLessThanOrEqual(F.UNDO_BYTES);
  });

  test("a command whose own entry is over the cap is done, and Undo then says it cannot undo that", () => {
    // A yard of four times the guild's land laid with coloured belts, every one taken away at once:
    // on the guild's land itself, every entry fits (`whole.test.ts`).
    const y = F.create({ land: bareLand(96, 72, [], [94, 70]), tier: 4, seed: 1 });
    for (let z = 0; z < 68; z++)
      for (let x = 0; x < 96; x++) if (F.build(y, F.BELT, x, z, 0, Infinity).ok) y.tint[F.at(y, x, z)] = 3;
    const all = F.within(y, 0, 0, y.land.w, y.land.h);
    // More tiles than the wire names on the guild's land: the command is given as the rules take it.
    expect(F.play(y, { do: "clear", tiles: all, tick: y.tick, id: "big-1" })).not.toHaveProperty("refused");
    expect(F.piecesAt(y, all)).toEqual([]);
    expect(y.history.map((e) => e.id)).toEqual(["big-1"]);
    expect(undo(y)).toEqual({ refused: "cannot_undo", why: "Cannot undo: that changed too much at once" });
  });
});

describe("an entry's name", () => {
  test("is the id of the command that made it: a stroke on two copies of the yard a tick apart is one entry on both, under one name", () => {
    const page = laid();
    const leaf = F.decode(F.encode(page), page.land);
    if (!leaf) throw new Error("the yard does not read back");
    const [a = 0, b = 0] = linesIn(page, 2);
    // Leaf does each command a tick later than the page did: what the belts carry has moved on.
    for (const [y, late] of [
      [page, 0],
      [leaf, 1],
    ] as const) {
      for (let t = 0; t < late; t++) F.step(y);
      must(y, { do: "paint", tint: 3, ...xyOf(y, a), id: "p-1" });
      must(y, { do: "paint", tint: 3, onto: "p-1", ...xyOf(y, b), id: "p-2" });
    }
    expect([page.history.map((e) => e.id), leaf.history.map((e) => e.id)]).toEqual([["p-1"], ["p-1"]]);
  });

  test("a stale tab's Undo of a mill since undone and built again is refused: the mill built again stands", () => {
    const y = F.create({ seed: 1 });
    must(y, { do: "build", kind: "mill", ...near(-3, -3), dir: 0, id: "a-1" });
    // Another tab undoes the mill and builds it again, the same mill on the same tile the same way.
    expect(play(y, { do: "undo", entry: "a-1", id: "b-1" })).not.toHaveProperty("refused");
    must(y, { do: "build", kind: "mill", ...near(-3, -3), dir: 0, id: "b-2" });
    expect(play(y, { do: "undo", entry: "a-1", id: "a-2" })).toEqual({
      refused: "cannot_undo",
      why: "Cannot undo: that is no longer the last thing done",
    });
    expect(y.kind[F.at(y, ...xy(-3, -3))]).toBe(F.MILL);
  });

  test("an Undo naming a command that was turned down is refused: what another page built where it was aimed stands", () => {
    const y = F.create({ seed: 1 });
    must(y, { do: "build", kind: "belt", ...near(-3, -3), dir: 0, id: "a-1" });
    // The other page, not yet told of the belt, builds a mill there and undoes it.
    expect(play(y, { do: "build", kind: "mill", ...near(-3, -3), dir: 0, id: "b-1" })).toMatchObject({
      refused: "cannot_build",
    });
    expect(play(y, { do: "undo", entry: "b-1", id: "b-2" })).toEqual({
      refused: "cannot_undo",
      why: "Cannot undo: that is no longer the last thing done",
    });
    expect(y.kind[F.at(y, ...xy(-3, -3))]).toBe(F.BELT);
  });
});

describe("a stroke of the brush", () => {
  test("over the cap stays one entry, under its name, that cannot be undone: no line of it is undone", () => {
    const y = F.create({ land: bareLand(128, 128, [], [126, 126]), tier: 4, seed: 1 });
    const rows = Array.from({ length: 60 }, (_, k) => 2 * k);
    for (const z of rows) for (let x = 0; x < 120; x++) F.build(y, F.BELT, x, z, 0, Infinity);
    must(y, { do: "paint", tint: 2, x: 0, y: 0, id: "s-0" });
    rows.slice(1).forEach((z, k) => must(y, { do: "paint", tint: 2, onto: "s-0", x: 0, y: z, id: `s-${k + 1}` }));
    expect(y.history.map((e) => e.id)).toEqual(["s-0"]);
    expect(undo(y)).toEqual({ refused: "cannot_undo", why: "Cannot undo: that changed too much at once" });
    expect(rows.every((z) => y.tint[F.at(y, 30, z)] === 2)).toBe(true);
  });

  test("that colours a line and colours it back as it was takes nothing up: undone, every belt stands, carrying what it carries", () => {
    const y = laid();
    // A running line: a belt on it carrying a thing.
    const belt = [...y.kind.keys()].find((i) => y.kind[i] === F.BELT && y.item[i] !== F.NONE && y.tint[i] === 0) ?? -1;
    expect(belt).toBeGreaterThanOrEqual(0);
    must(y, { do: "paint", tint: 4, ...xyOf(y, belt), id: "s-1" });
    must(y, { do: "paint", tint: 0, onto: "s-1", ...xyOf(y, belt), id: "s-2" });
    const line = F.lineOf(y, belt);
    const carried = (): unknown => line.map((i) => [y.kind[i], y.made[i], y.item[i], y.prog[i]]);
    const was = carried();
    expect(y.history.map((e) => e.id)).toEqual(["s-1"]);
    expect(undo(y)).not.toHaveProperty("refused");
    expect(carried()).toEqual(was);
  });

  test("undone sets back the colour alone: a splitter's next way out is as the yard left it", () => {
    const y = junctions();
    y.history = [];
    const splitter = F.at(y, ...xy(4, -5));
    must(y, { do: "paint", tint: 5, ...near(4, -5) });
    let ran = 0;
    for (const turn = y.turn[splitter]; y.turn[splitter] === turn && ran < 600; ran++) F.step(y);
    const turn = y.turn[splitter];
    expect(ran).toBeLessThan(600);
    expect(undo(y)).not.toHaveProperty("refused");
    expect([y.tint[splitter], y.turn[splitter]]).toEqual([0, turn]);
  });

  test("gone on over a splitter after its next way moved on keeps that move: undone, the colours go back and the splitter's next way is as the yard left it", () => {
    const y = junctions();
    y.history = [];
    const splitter = F.at(y, ...xy(4, -5));
    const [line = 0] = linesIn(y, 1);
    const tints = [y.tint[line], y.tint[splitter]];
    must(y, { do: "paint", tint: 6, ...xyOf(y, line), id: "g-1" });
    let ran = 0;
    for (const turn = y.turn[splitter]; y.turn[splitter] === turn && ran < 600; ran++) F.step(y);
    expect(ran).toBeLessThan(600);
    must(y, { do: "paint", tint: 6, onto: "g-1", ...near(4, -5), id: "g-2" });
    for (let t = 0; t < 7; t++) F.step(y);
    const turn = y.turn[splitter];
    expect(y.history.map((e) => e.id)).toEqual(["g-1"]);
    expect(undo(y)).not.toHaveProperty("refused");
    expect([y.tint[line], y.tint[splitter], y.turn[splitter]]).toEqual([...tints, turn]);
  });
});

describe("a splitter's way turned in or out", () => {
  test("undone sets back its ways in alone: its next way out is as the yard left it", () => {
    // A splitter at (4, 4) facing east, planks coming from a crate behind it, sending them ahead and
    // to its right by turns, into shut crates; its left way turned in, then the yard run on.
    const y = F.create({ land: bareLand(15, 9, [], [12, 4]), tier: 5, seed: 1 });
    must(y, { do: "build", kind: "splitter", x: 4, y: 4, dir: 0 });
    for (const [x, z, dir] of [
      [3, 4, 0],
      [5, 4, 0],
      [4, 5, 1],
    ] as const)
      must(y, { do: "build", kind: "belt", x, y: z, dir });
    for (const [x, z] of [
      [6, 4],
      [4, 6],
    ] as const) {
      must(y, { do: "build", kind: "crate", x, y: z, dir: 0 });
      must(y, { do: "crate", x, y: z, open: false });
    }
    must(y, { do: "build", kind: "crate", x: 2, y: 4, dir: 0 });
    for (let k = 0; k < 40; k++) F.put(y.holders, F.holderOf(y, F.at(y, 2, 4)), F.item("plank"));
    const splitter = F.at(y, 4, 4);
    must(y, { do: "wayIn", way: 1, on: true, x: 4, y: 4 });
    let ran = 0;
    for (const turn = y.turn[splitter] ?? 0; ((y.turn[splitter] ?? 0) & 3) === (turn & 3) && ran < 600; ran++)
      F.step(y);
    expect(ran).toBeLessThan(600);
    const out = (y.turn[splitter] ?? 0) & 3;
    expect(undo(y)).not.toHaveProperty("refused");
    expect([y.ins[splitter], (y.turn[splitter] ?? 0) & 3]).toEqual([0, out]);
    readsBack(y);
  });
});

describe("a piece stood again", () => {
  test("is stood as new: a Study taken away mid-folio comes back holding nothing and doing nothing, and gives the research in line no work", () => {
    const y = staged("study");
    y.history = [];
    const i = [...y.kind.keys()].find((t) => y.kind[t] === F.STUDY) ?? -1;
    const r = (): number => F.holderOf(y, i);
    for (let k = 0; k < 600 && (y.holders.work[r()] ?? 0) === 0; k++) F.step(y);
    expect([(y.holders.count[r()] ?? 0) > 0, (y.holders.work[r()] ?? 0) > 0]).toEqual([true, true]);
    // Taken away, its research taken out of line, and undone.
    must(y, { do: "remove", ...xyOf(y, i) });
    while (y.line.length > 0) must(y, { do: "unstudy", research: F.GOALS[y.line[0] ?? 0]?.id });
    expect(undo(y)).not.toHaveProperty("refused");
    expect([y.kind[i], y.holders.count[r()], y.holders.making[r()], y.holders.work[r()]]).toEqual([
      F.STUDY,
      0,
      F.NONE,
      0,
    ]);
    readsBack(y);
  });

  test("is put back, not built: a paid belt coloured before the yard may paint, taken away and undone, stands again coloured, its Coin taken back", () => {
    // A saved yard, a paid belt built in it and coloured; read back as an old save is that kept a
    // colour from before Paint was unlocked (Signs not done): the colour is carried.
    const start = saved("v7-mid");
    start.spare[F.BELT] = 0;
    const t =
      [...start.kind.keys()].find(
        (i) => F.refusal(start, F.BELT, i % start.land.w, Math.floor(i / start.land.w), Infinity, 0) === null,
      ) ?? -1;
    must(start, { do: "build", kind: "belt", dir: 0, ...xyOf(start, t) });
    must(start, { do: "paint", tint: 4, ...xyOf(start, t) });
    const rec: Rec = JSON.parse(F.encode(start));
    const done = Array.isArray(rec.done) ? rec.done.filter((g) => g !== "signs") : [];
    const y = F.decode(JSON.stringify({ ...rec, done }), start.land);
    if (!y) throw new Error("the yard does not read back");
    y.history = [];
    expect([F.locked(y.open, { use: "paint" }) !== null, y.kind[t], y.tint[t], y.free[t]]).toEqual([
      true,
      F.BELT,
      4,
      0,
    ]);
    const gave = coinsOf(play(y, { do: "remove", ...xyOf(y, t) }));
    expect(gave).toBeGreaterThan(0);
    const did = undo(y);
    expect([coinsOf(did), y.kind[t], y.tint[t], y.free[t], y.history]).toEqual([-gave, F.BELT, 4, 0, []]);
    readsBack(y);
  });

  test("a tunnel taken away and undone stands again with each mouth's own colour", () => {
    const y = laid();
    const { w } = y.land;
    const at =
      [...y.kind.keys()].find(
        (i) =>
          F.refusal(y, F.TUNNEL, i % w, Math.floor(i / w), Infinity, 0) === null &&
          F.tunnelExit(y, i % w, Math.floor(i / w), 0),
      ) ?? -1;
    must(y, { do: "build", kind: "tunnel", dir: 0, ...xyOf(y, at) });
    const far = F.otherMouth(y, at);
    y.tint[at] = 3;
    y.tint[far] = 4;
    y.history = [];
    must(y, { do: "remove", ...xyOf(y, at) });
    expect(undo(y)).not.toHaveProperty("refused");
    expect([y.kind[at], y.kind[far], y.tint[at], y.tint[far], F.otherMouth(y, at)]).toEqual([
      F.TUNNEL,
      F.TUNNEL,
      3,
      4,
      far,
    ]);
    readsBack(y);
  });
});
