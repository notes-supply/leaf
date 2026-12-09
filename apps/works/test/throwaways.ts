/**
 * The throwaway kinds of more than one tile `kinds/new-kind.test.ts` adds to a copy of the
 * repository: each one module of the rules and one of the page, as any kind is, and the recipes they
 * make, which are content. A sifter of two tiles by two sifts stone into sand, with clay beside it out
 * of a second way out; a forge of three by three makes resin of deadfall and stone, out of the middle
 * of its front. And what plays them by the rules, in the copy.
 */

/** The content they make: the makers' names, and a recipe each, the sifter's with a by-product. */
export const MAKERS = `"mill" | "bench" | "workshop" | "sifter" | "forge"`;
export const RECIPE_LINES = [
  `  { out: "sand", also: "clay", from: { stone: 1 }, by: "sifter", ticks: 10 },`,
  `  { out: "resin", from: { deadfall: 1, stone: 1 }, by: "forge", ticks: 10 },`,
];

/** A throwaway machine's rules: `size` tiles, taking parts on its back and sides, and its ways out. */
const rules = (
  name: string,
  size: number,
  what: string,
  outs: string,
): string => `/** A throwaway kind for the test that a kind may cover many tiles. */
import { BIG_MAKER } from "./big.ts";
import { kind } from "./kind.ts";
import { backAndSides, front } from "./ports.ts";

export const ${name} = kind({
  name: "${name}",
  info: { name: "${name[0]?.toUpperCase()}${name.slice(1)}", cost: 40, draw: 2, gives: 0, what: "${what}" },
  graded: true,
  holds: true,
  size: [${size}, ${size}],
  ports: { in: backAndSides(${size}, ${size}), out: [${outs}] },
  rules: BIG_MAKER,
});
`;
export const RULES_SIFTER = rules(
  "sifter",
  2,
  "Sifts stone into sand, and clay beside it.",
  `{ at: front(2, 0), sends: "out" }, { at: front(2, 1), sends: "also" }`,
);
export const RULES_FORGE = rules("forge", 3, "Makes resin of deadfall and stone.", `{ at: front(3, 1), sends: "out" }`);
/** A throwaway of two tiles across by three down, not square, so that turning it moves its tiles: a chute that sells what it takes, as the depot does. */
export const RULES_CHUTE = `/** A throwaway kind for the test that a kind may cover many tiles, not square. */
import { kind } from "./kind.ts";
import { around } from "./ports.ts";
import { always, sell, sold } from "./sink.ts";

export const chute = kind({
  name: "chute",
  info: { name: "Chute", cost: 30, draw: 0, gives: 0, what: "Takes every item the town buys, as the depot does." },
  starters: 1,
  size: [2, 3],
  ports: { in: around(2, 3), out: [] },
  rules: { wants: sold, room: always, give: sell },
});
`;

/** A throwaway machine on the page: a picture of its own, drawn once over its tiles. */
const page = (
  name: string,
  dock: number,
): string => `/** A throwaway kind for the test that a kind may cover many tiles. */
import { GOLD, INK } from "@sequoia-leaf/kit/palette.ts";
import { makeCanvas } from "@sequoia-leaf/kit/util.ts";

import { bm } from "../art/pal.ts";
import type { KindPage } from "./kind.ts";

const PLATE = ["nnnn", "nyyn", "nyyn", "nnnn"];
/** A plate as big as its box, made once for each size. */
const plates = new Map<string, HTMLCanvasElement>();
function plate(w: number, h: number): HTMLCanvasElement {
  const had = plates.get(\`\${w}x\${h}\`);
  if (had) return had;
  const { c, g } = makeCanvas(w, h);
  g.fillStyle = INK;
  g.fillRect(0, 0, w, h);
  g.fillStyle = GOLD[0] ?? INK;
  g.fillRect(2, 2, w - 4, h - 4);
  g.fillStyle = GOLD[2] ?? INK;
  g.fillRect(4, 4, w - 8, 4);
  plates.set(\`\${w}x\${h}\`, c);
  return c;
}

export const ${name}: KindPage = {
  picture: () => bm(PLATE, 4, 4).c,
  draw(_art, _y, at) {
    at.put(plate(at.w, at.h), at.x, at.top, at.z, at.a);
    return at.top + 4;
  },
  pointer: "bare",
  lamps: (_y, _i, x, foot, _at, out) => out.push({ x, y: foot - 4, r: 9, power: 0.4, reach: false }),
  map: [GOLD[1], GOLD[2]],
  dock: ${dock},
  faces: true,
};
`;
export const PAGE_SIFTER = page("sifter", 32);
export const PAGE_FORGE = page("forge", 33);
export const PAGE_CHUTE = page("chute", 34);

/**
 * Plays both throwaways by the rules, in the copy, and prints what it found as one line of JSON, each
 * part true where it holds: built and refused where they do not fit, fed on their backs and sides and
 * never their fronts, working and handing out of their ways out (the sifter its by-product out of its
 * second, and stopping while that one is blocked), standing as one from any tile, and removed, moved,
 * copied, blueprinted, coded, kept in a plan of the whole yard and put back, undone, kept and read
 * back, checked and walked round.
 */
export const PLAY_BIG = `import * as F from "./packages/factory/src/index.ts";
import { act } from "./packages/factory/src/game.ts";
import { after } from "./packages/factory/src/history.ts";
import { REASON } from "./packages/factory/src/reasons.ts";
import { bareLand } from "./packages/factory/test/land.ts";

const kindOf = (name) => {
  const k = F.kindNamed(name);
  if (k === null) throw new Error("no " + name);
  return k;
};
const land = bareLand(34, 20, [], [26, 10]);
// A yard made at tier 4 or later knows Long reach, which a Leaf of version 10 did not: forgotten here,
// so that what is past version 10 in a yard is the throwaway kinds alone.
const noReach = (y) => {
  y.done = y.done.filter(
    (g) => !["longreach", "longerreach", "rollers", "gearedlines", "woundlines", "tarlines", "launchlines"].includes(F.GOALS[g]?.id),
  );
  y.told = Math.min(y.told, y.done.length);
  F.reopen(y);
  return y;
};
const fresh = () => {
  const y = noReach(F.create({ land, tier: 4, seed: 1 }));
  const kinds = Uint8Array.from(y.open.kinds);
  for (const n of ["sifter", "forge", "chute"]) kinds[kindOf(n)] = 1;
  y.open = { ...y.open, kinds };
  return y;
};
const tile = (y, x, z) => F.at(y, x, z);
const run = (y, n) => {
  for (let t = 0; t < n; t++) F.step(y);
};
const belts = (y, x0, x1, z) => {
  for (let x = x0; x <= x1; x++) if (!F.build(y, F.BELT, x, z, 0, Infinity).ok) throw new Error("no belt at " + x + "," + z);
};
/** Every tile from (x0, z0) to (x1, z1) holds the kind and knows the piece on (ox, oz) as its own. */
const covers = (y, k, x0, z0, x1, z1, ox, oz) => {
  for (let z = z0; z <= z1; z++)
    for (let x = x0; x <= x1; x++) if (y.kind[tile(y, x, z)] !== k || F.pieceOf(y, tile(y, x, z)) !== tile(y, ox, oz)) return false;
  return true;
};
const bare = (y, x0, z0, x1, z1) => {
  for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) if (y.kind[tile(y, x, z)] !== F.NONE || y.part[tile(y, x, z)] !== 0) return false;
  return true;
};
const out = {};

// The sifter, two by two, its own tile (20, 10) facing east: it covers 20 to 21 across and 10 to 11 down,
// in reach of the depot's power; its two ways out lead on belts into the depot, which covers 25 to 27.
const SIFTER = kindOf("sifter");
const sifting = (byproduct) => {
  const y = fresh();
  if (!F.build(y, F.CRATE, 18, 10, 0, Infinity).ok) throw new Error("no crate");
  for (let n = 0; n < 40; n++) F.put(y.holders, F.holderOf(y, tile(y, 18, 10)), F.item("stone"));
  belts(y, 19, 19, 10);
  out.built = F.build(y, SIFTER, 20, 10, 0, Infinity).ok;
  belts(y, 22, 24, 10);
  if (byproduct) belts(y, 22, 24, 11);
  return y;
};
const y = sifting(true);
out.covers = covers(y, SIFTER, 20, 10, 21, 11, 20, 10);
out.overBelt = F.refusal(y, F.BELT, 21, 11, Infinity) === "Something is here already";
out.overlap = F.refusal(y, SIFTER, 19, 9, Infinity) === "Something is here already";
out.offMap = F.refusal(y, SIFTER, 33, 5, Infinity) === "That is off the map";
out.takesBack = F.takes(y, tile(y, 20, 10), tile(y, 19, 10));
out.takesSides = F.takes(y, tile(y, 21, 10), tile(y, 21, 9)) && F.takes(y, tile(y, 20, 11), tile(y, 20, 12));
out.refusesFront = !F.takes(y, tile(y, 21, 10), tile(y, 22, 10)) && !F.takes(y, tile(y, 21, 11), tile(y, 22, 11));
run(y, 600);
out.sand = (y.depot[F.item("sand")] ?? 0) > 5;
out.clay = (y.depot[F.item("clay")] ?? 0) > 5;
out.both = Math.abs((y.depot[F.item("sand")] ?? 0) - (y.depot[F.item("clay")] ?? 0)) <= 1;
out.sameStatus = F.status(y, tile(y, 21, 11))?.line === F.status(y, tile(y, 20, 10))?.line;
out.solid = [[20, 10], [21, 11]].every(([x, z]) => F.yardSolid(y).at(x * 16 + 8, z * 16 + 8) === "in-the-way");

// Its second way out blocked: one sand made, and it stops; once a belt takes the clay, it goes on.
const stuck = sifting(false);
run(stuck, 600);
out.stops = (stuck.depot[F.item("sand")] ?? 0) === 1;
// It says so, of its clay and its way out for it, and is in trouble.
const said = F.status(stuck, tile(stuck, 21, 11));
out.saysBlocked = said?.state === "blocked" && said.trouble && said.stuck === F.item("clay") && said.line.includes("clay");
belts(stuck, 22, 24, 11);
run(stuck, 600);
out.goesOn = (stuck.depot[F.item("sand")] ?? 0) > 5;

// A tunnel passes under it, as under any piece but the depot.
const under = fresh();
F.build(under, SIFTER, 20, 10, 0, Infinity);
out.tunnelUnder = F.build(under, F.TUNNEL, 19, 11, 0, Infinity, { span: 2 }).ok && under.kind[tile(under, 22, 11)] === F.TUNNEL && covers(under, SIFTER, 20, 10, 21, 11, 20, 10);

// Kept and read back, and the check the same.
const read = F.decode(F.encode(y), land);
out.readBack = read !== null && covers(read, SIFTER, 20, 10, 21, 11, 20, 10) && F.check(read) === F.check(y);

// Turned from a tile it covers: an even side keeps its tiles, the middle's top left its own tile, whichever way it faces.
const turned = sifting(true);
out.turns = F.turn(turned, 21, 11, 2) && turned.dir[tile(turned, 20, 10)] === 2 && covers(turned, SIFTER, 20, 10, 21, 11, 20, 10);

// Removed from a tile it covers: every tile bare, its price back.
const gone = sifting(true);
const refund = F.remove(gone, 21, 11);
out.removed = refund.ok && refund.refund === 40 && bare(gone, 20, 10, 21, 11);

// Moved and turned, copied, kept as a blueprint and set down, and as a code.
const moving = sifting(true);
out.moved = F.move(moving, F.within(moving, 20, 10, 21, 11), 1, 4, 14) === null && covers(moving, SIFTER, 4, 14, 5, 15, 4, 14) && bare(moving, 20, 10, 21, 11);
const copying = sifting(true);
const copy = F.copyOf(copying, F.within(copying, 20, 10, 21, 11), 0, 4, 14);
out.copied = copy !== null && F.stand(copying, copy, Infinity).ok && covers(copying, SIFTER, 4, 14, 5, 15, 4, 14) && covers(copying, SIFTER, 20, 10, 21, 11, 20, 10);
const printing = sifting(true);
out.saved = F.saveBlueprint(printing, 1, F.within(printing, 20, 10, 21, 11)) === null;
const pieces = F.blueprintAt(printing, 1, 0, 4, 14) ?? [];
out.blueprinted = F.stand(printing, pieces, Infinity).ok && covers(printing, SIFTER, 4, 14, 5, 15, 4, 14);
const code = F.blueprintCode(printing.blueprints[1]);
out.coded = code !== null && JSON.stringify(F.codePieces(code)) === JSON.stringify(F.piecesOf(printing.blueprints[1].pieces));

// Kept in a plan of the whole yard (tier 5, where its research is done), taken away, and the plan put back: it stands again, whole, where it stood.
const whole = F.create({ land, tier: 5, seed: 1 });
F.build(whole, SIFTER, 20, 10, 0, Infinity);
const planned = F.saveYard(whole, 1) === null;
F.remove(whole, 21, 11);
const print = whole.blueprints[1];
out.wholeYard = planned && print !== null && F.placeYard(whole, print, Infinity).ok && covers(whole, SIFTER, 20, 10, 21, 11, 20, 10);

// Undone: built by a command, then undone; removed by one, and stood again.
const undoing = fresh();
act(undoing, { do: "build", kind: SIFTER, x: 10, y: 10, dir: 0 }, Infinity, "b1");
const builtByCommand = covers(undoing, SIFTER, 10, 10, 11, 11, 10, 10);
act(undoing, { do: "undo", entry: "b1" }, Infinity, "u1");
out.undoBuild = builtByCommand && bare(undoing, 10, 10, 11, 11);
F.build(undoing, SIFTER, 10, 10, 0, Infinity);
act(undoing, { do: "remove", x: 11, y: 11 }, Infinity, "r1");
const removedByCommand = bare(undoing, 10, 10, 11, 11);
act(undoing, { do: "undo", entry: "r1" }, Infinity, "u2");
out.undoRemove = removedByCommand && covers(undoing, SIFTER, 10, 10, 11, 11, 10, 10);

// The forge, three by three, its own tile its middle (20, 10): fed deadfall on its back and stone on its side, its resin out of the middle of its front.
const FORGE = kindOf("forge");
const forge = fresh();
for (const [x, z, d, raw] of [[17, 10, 0, "deadfall"], [20, 7, 1, "stone"]]) {
  if (!F.build(forge, F.CRATE, x, z, d, Infinity).ok) throw new Error("no crate");
  for (let n = 0; n < 40; n++) F.put(forge.holders, F.holderOf(forge, tile(forge, x, z)), F.item(raw));
}
F.build(forge, F.BELT, 18, 10, 0, Infinity);
F.build(forge, F.BELT, 20, 8, 1, Infinity);
out.forgeBuilt = F.build(forge, FORGE, 20, 10, 0, Infinity).ok && covers(forge, FORGE, 19, 9, 21, 11, 20, 10);
belts(forge, 22, 24, 10);
out.forgeRefusesFront = !F.takes(forge, tile(forge, 21, 9), tile(forge, 22, 9));
run(forge, 900);
out.resin = (forge.depot[F.item("resin")] ?? 0) > 5;
// A forge whose way out leads onto a belt that leads nowhere waits for room on it once it is full: the
// belt takes from the tile its resin leaves by, so it is no trouble.
const dead = fresh();
for (const [x, z, d, raw] of [[17, 10, 0, "deadfall"], [20, 7, 1, "stone"]]) {
  F.build(dead, F.CRATE, x, z, d, Infinity);
  for (let n = 0; n < 40; n++) F.put(dead.holders, F.holderOf(dead, tile(dead, x, z)), F.item(raw));
}
F.build(dead, F.BELT, 18, 10, 0, Infinity);
F.build(dead, F.BELT, 20, 8, 1, Infinity);
F.build(dead, FORGE, 20, 10, 0, Infinity);
F.build(dead, F.BELT, 22, 10, 0, Infinity);
run(dead, 900);
const waits = F.status(dead, tile(dead, 20, 10));
out.saysWaiting = dead.item[tile(dead, 22, 10)] === F.item("resin") && waits?.state === "waiting" && !waits.trouble;
const forgeRead = F.decode(F.encode(forge), land);
out.forgeReadBack = forgeRead !== null && F.check(forgeRead) === F.check(forge);
out.forgeRemoved = F.remove(forge, 19, 9).ok && bare(forge, 19, 9, 21, 11);

// The chute, two across by three down facing east, its own tile (20, 14): it covers 20 to 21 across and 13 to 15 down.
// Turned south by a command it covers 19 to 21 across and 14 to 15 down; undone, it covers what it did,
// as a turn would put it, and reads back so.
const CHUTE = kindOf("chute");
const chuting = fresh();
F.build(chuting, CHUTE, 20, 14, 0, Infinity);
act(chuting, { do: "turn", x: 21, y: 15, dir: 1 }, Infinity, "t1");
const turnedSouth = covers(chuting, CHUTE, 19, 14, 21, 15, 20, 14) && bare(chuting, 20, 13, 21, 13);
act(chuting, { do: "undo", entry: "t1" }, Infinity, "t2");
const chuteRead = F.decode(F.encode(chuting), land);
out.undoTurn =
  turnedSouth &&
  chuting.dir[tile(chuting, 20, 14)] === 0 &&
  covers(chuting, CHUTE, 20, 13, 21, 15, 20, 14) &&
  bare(chuting, 19, 14, 19, 15) &&
  chuteRead !== null &&
  covers(chuteRead, CHUTE, 20, 13, 21, 15, 20, 14) &&
  F.check(chuteRead) === F.check(chuting);

// An entry as a command that took a sifter up from its own tile alone would leave (its other tiles
// none of the entry's): Undo would stand it over what covers those now, a belt or the depot. It refuses.
const standsOver = (x, z, onto) => {
  const y = fresh();
  const own = tile(y, x, z);
  if (onto) F.build(y, F.BELT, onto[0], onto[1], 0, Infinity);
  const was = new Map([[own, { tile: own, kind: SIFTER, dir: 0, span: 0, free: false, kept: {} }]]);
  after(y, { do: "remove", x, y: z }, { tiles: [own], was, made: [(y.made[own] + 255) & 255], back: null }, [], "s1");
  const did = act(y, { do: "undo", entry: "s1" }, Infinity, "s2");
  return "refused" in did && y.kind[own] === F.NONE;
};
out.undoFits = standsOver(20, 10, [21, 11]) && standsOver(24, 9, null);

// A starter chute stood again by a plan of the whole yard over a belt on its corner, and that undone,
// goes back to hand: what it is, read from its own tile, though Undo names the corner first.
const starter = F.create({ land, tier: 5, seed: 1 });
const hadSpare = starter.spare[CHUTE];
F.build(starter, CHUTE, 20, 14, 0, Infinity);
F.saveYard(starter, 1);
F.remove(starter, 20, 14);
F.build(starter, F.BELT, 20, 13, 0, Infinity);
act(starter, { do: "placeBlueprint", slot: 1, turns: 0, x: 0, y: 0 }, Infinity, "p1");
const stoodFree = starter.free[tile(starter, 20, 14)] === 1 && starter.spare[CHUTE] === 0;
act(starter, { do: "undo", entry: "p1" }, Infinity, "p2");
out.undoStarter =
  hadSpare === 1 && stoodFree && starter.spare[CHUTE] === 1 && starter.kind[tile(starter, 20, 13)] === F.BELT && bare(starter, 20, 14, 21, 15);

// A plan of the whole yard with a forge on (10, 10) put back over the forge moved one tile east, and
// over each big kind set down anywhere near facing any way (a chute one of the pieces to hand), then
// undone: every time the yard stands as it did, its pieces, ways and starters, the Coins all back.
const settled = (y) => JSON.stringify([[...y.kind], [...y.part], [...y.dir], [...y.free], [...y.spare]]);
const coinsOf = (did) => ("refused" in did ? NaN : did.coins.reduce((n, c) => n + (c.reason === REASON.till ? 0 : c.amount), 0));
const planOver = (set) => {
  const y = F.create({ land, tier: 5, seed: 1 });
  F.build(y, FORGE, 10, 10, 0, Infinity);
  F.saveYard(y, 1);
  F.remove(y, 10, 10);
  if (!set(y)) return null;
  const was = settled(y);
  const put = act(y, { do: "placeBlueprint", slot: 1, turns: 0, x: 0, y: 0 }, Infinity, "p1");
  if ("refused" in put) return null;
  const back = act(y, { do: "undo", entry: "p1" }, Infinity, "p2");
  return !("refused" in back) && settled(y) === was && coinsOf(put) + coinsOf(back) === 0;
};
out.undoPlanOver = planOver((y) => F.build(y, FORGE, 11, 10, 0, Infinity).ok) === true;
const placements = [];
for (const k of [FORGE, CHUTE, SIFTER])
  for (let x = 7; x <= 13; x++)
    for (let z = 7; z <= 13; z++) for (let d = 0; d < 4; d++) placements.push(planOver((y) => F.build(y, k, x, z, d, Infinity).ok));
const legal = placements.filter((p) => p !== null);
out.undoPlanSweep = legal.length > 300 && legal.every((p) => p === true);
// The same rule for a move and a copy: the forge, or the forge and a chute beside it, moved or copied
// to every corner near, turned every way, beside a sifter, and that undone, stands as it did.
const shifted = (name, tiles, turns, x, z) => {
  const y = fresh();
  F.build(y, FORGE, 10, 10, 0, Infinity);
  F.build(y, CHUTE, 13, 10, 0, Infinity);
  F.build(y, SIFTER, 8, 13, 0, Infinity);
  const was = settled(y);
  const did = act(y, { do: name, tiles: F.within(y, ...tiles), turns, x, y: z }, Infinity, "m1");
  // Refused, or a copy onto what it copies: nothing done, nothing to undo.
  if ("refused" in did || (settled(y) === was && y.history.length === 0)) return null;
  const back = act(y, { do: "undo", entry: "m1" }, Infinity, "m2");
  return !("refused" in back) && settled(y) === was && coinsOf(did) + coinsOf(back) === 0;
};
const shifts = [];
for (const name of ["move", "copy"])
  for (const tiles of [[9, 9, 11, 11], [9, 9, 14, 11]])
    for (let turns = 0; turns < 4; turns++)
      for (let x = 5; x <= 13; x++) for (let z = 6; z <= 14; z++) shifts.push(shifted(name, tiles, turns, x, z));
const shiftedLegal = shifts.filter((p) => p !== null);
out.undoShiftSweep = shiftedLegal.length > 300 && shiftedLegal.every((p) => p === true);

// Kept: a yard whose only kind past 15 is in a plan of the whole yard, in a blueprint, or in what Undo
// would undo is kept as this version, which a Leaf of version 10 leaves as a newer one's; one with
// none as 9, as before there could be one.
const planOnly = noReach(F.create({ land, tier: 5, seed: 1 }));
F.build(planOnly, FORGE, 20, 10, 0, Infinity);
F.saveYard(planOnly, 1);
F.remove(planOnly, 20, 10);
const printOnly = fresh();
F.build(printOnly, FORGE, 20, 10, 0, Infinity);
F.saveBlueprint(printOnly, 1, F.within(printOnly, 19, 9, 21, 11));
F.remove(printOnly, 20, 10);
const historyOnly = fresh();
act(historyOnly, { do: "build", kind: FORGE, x: 20, y: 10, dir: 0 }, Infinity, "h1");
act(historyOnly, { do: "remove", x: 20, y: 10 }, Infinity, "h2");
const wide = [planOnly, printOnly, historyOnly];
const versions = [...wide, fresh()].map((v) => JSON.parse(F.encode(v)).v);
// Each with its plan, blueprint and Undo record taken out names nothing past version 10: kept as 9.
const cleared = wide.map((v) => {
  const c = F.decode(F.encode(v), v.land);
  c.blueprints = c.blueprints.map(() => null);
  c.history = [];
  return JSON.parse(F.encode(c)).v;
});
out.keptWide =
  JSON.stringify(versions) === JSON.stringify([F.VERSION, F.VERSION, F.VERSION, F.PLACED]) &&
  cleared.every((v) => v === F.PLACED) &&
  wide.every((v) => !v.kind.some((k) => k > 15 && k !== F.NONE));
console.log(JSON.stringify({ texts: wide.map((v) => F.encode(v)) }));

console.log(JSON.stringify(out));
`;

/**
 * What the page makes of the forge, in the copy, and prints as one line of JSON, each part true where
 * it holds: both throwaways in the dock; one card, its own tile's, from any of its tiles; drawn from
 * its own tile alone, over its box of three by three; reach counted on every tile it would cover and
 * every tile it does; its map colour its module's; and one lamp, from the middle of its box.
 */
export const PAGE_BIG = `import * as F from "./packages/factory/src/index.ts";
import { bareLand } from "./packages/factory/test/land.ts";
import { withArm } from "./apps/works/src/art/belts.ts";
import { aimBox, drawnFrom, pieceBox } from "./apps/works/src/big.ts";
import { beltArms } from "./apps/works/src/kinds/carrier.ts";
import { asIf } from "./apps/works/src/layout.ts";
import { drawPlanMarks } from "./apps/works/src/far.ts";
import { markEnd, markOver, markStart, pickFrom, setTool, turnAt } from "./apps/works/src/tools.ts";
import { footprint } from "./apps/works/src/figure/reach.ts";
import { PAGES } from "./apps/works/src/kinds/index.ts";
import { lampsIn } from "./apps/works/src/lamps.ts";
import { blockColour } from "./apps/works/src/plan.ts";
import { DRAWN, S } from "./apps/works/src/state.ts";
import { refAt } from "./apps/works/src/ui/card.ts";
import { tileRef } from "./apps/works/src/ui/refs.ts";

const FORGE = F.kindNamed("forge");
const SIFTER = F.kindNamed("sifter");
const y = F.create({ land: bareLand(34, 20, [], [26, 10]), tier: 4, seed: 1 });
if (FORGE === null || SIFTER === null || !F.build(y, FORGE, 20, 10, 0, Infinity).ok) throw new Error("no forge");
S.world = y;
const own = F.at(y, 20, 10);
const tiles = [];
for (let z = 9; z <= 11; z++) for (let x = 19; x <= 21; x++) tiles.push(F.at(y, x, z));
const nine = (list) => list.length === 9 && tiles.every((t) => list.includes(t));
const lamps = lampsIn(y, { x: 0, y: 0 }, { x: 0, y: 0, w: 34 * 16, h: 20 * 16 }, 1, () => true, () => false).filter((l) => l.r === 9);
// A forge in hand, turned south, aimed at (10, 5): the preview lays it as building it lays it, each of its
// tiles its kind and part, and draws it once; the aim marks its whole box, and the spade's the whole forge.
const hand = { kind: FORGE, x: 10, y: 5, dir: 1, span: 0 };
const preview = asIf(y, { as: "copy", tiles: [], at: [hand] });
const built = F.create({ land: bareLand(34, 20, [], [26, 10]), tier: 4, seed: 1 });
F.build(built, FORGE, 10, 5, 1, Infinity);
const laid = (v) => { const out = []; for (let z = 4; z <= 6; z++) for (let x = 9; x <= 11; x++) out.push([v.kind[F.at(v, x, z)], v.part[F.at(v, x, z)]]); return JSON.stringify(out); };
const previewOnce = [...preview.kind.keys()].filter((t) => preview.kind[t] === FORGE && drawnFrom(preview, t)).length;
const boxes = [aimBox(y, FORGE, 1, 10, 5), aimBox(y, "remove", 0, 21, 11)].map((b) => JSON.stringify(b));
// Q over a corner of a forge facing south takes it up facing south, at its grade; R over another turns
// it on to the west. (The page's own yard, as a review page's: what it does is done to it.)
S.alone = true;
F.build(y, FORGE, 10, 15, 1, Infinity);
const picked = pickFrom(11, 16) && S.dir === 1 && S.grades[FORGE] === 1;
const turnedOn = turnAt(9, 14) && y.dir[F.at(y, 10, 15)] === 2;
// Building a chute facing south over one facing east counts reach on every tile it will cover turned,
// as well as those it covers now.
const CHUTE = F.kindNamed("chute");
F.build(y, CHUTE, 14, 14, 0, Infinity);
const relaid = footprint(y, { do: "build", kind: CHUTE, x: 14, y: 14, dir: 1 });
const reachTurned = [[13, 14], [13, 15], [14, 13], [15, 15]].every(([x, z]) => relaid.includes(F.at(y, x, z)));
// A sifter on (4, 4) facing east hands sand out of (5, 4) and clay out of (5, 5), each east: a belt by
// each, turned across it (north, south), is drawn fed from the west, as each takes from it.
F.build(y, SIFTER, 4, 4, 0, Infinity);
F.build(y, F.BELT, 6, 4, 3, Infinity);
F.build(y, F.BELT, 6, 5, 1, Infinity);
const fedFromWest = (x, z, d) => beltArms(y, F.at(y, x, z), false) === withArm(withArm(0, d, 2), 2, 1);
const portArms = fedFromWest(6, 4, 3) && fedFromWest(6, 5, 1);
// At map zoom (four pixels a tile) the forge on (20, 10), marked with Select, is lit on all nine of its tiles.
S.view.z = 0.25;
const rects = () => {
  const drawn = new Set();
  const g = new Proxy({}, { get: (_t, k) => (k === "rect" ? (x, z, w, h) => drawn.add([x, z, w, h].join(",")) : () => {}), set: () => true });
  drawPlanMarks(g, y, 0, 0);
  return drawn;
};
const unmarked = rects();
setTool("select");
markStart(19, 9);
markOver(21, 11);
markEnd();
// The boxes a tile wide that marking it adds: its tiles lit (the dashes round the mark are a pixel each).
const lit = [...rects()].filter((r) => !unmarked.has(r) && r.endsWith(",4,4"));
const farMark = lit.length === 9 && tiles.every((t) => lit.includes([(t % 34) * 4, Math.floor(t / 34) * 4, 4, 4].join(",")));
console.log(
  JSON.stringify({
    preview: laid(preview) === laid(built) && previewOnce === 2,
    pointerPiece: picked && turnedOn,
    reachTurned,
    portArms,
    farMark,
    aimBoxes: boxes[0] === JSON.stringify({ x: 9, y: 4, w: 3, h: 3 }) && boxes[1] === JSON.stringify({ x: 19, y: 9, w: 3, h: 3 }),
    docked: DRAWN.includes(FORGE) && DRAWN.includes(SIFTER),
    card: tiles.every((t) => refAt(t % 34, Math.floor(t / 34)) === tileRef(own)),
    drawnOnce: tiles.filter((t) => drawnFrom(y, t)).length === 1 && drawnFrom(y, own),
    box: JSON.stringify(pieceBox(y, F.at(y, 21, 11))) === JSON.stringify({ x: 19, y: 9, w: 3, h: 3 }),
    reachBuild: nine(footprint(y, { do: "build", kind: FORGE, x: 20, y: 10, dir: 0 })),
    reachRemove: nine(footprint(y, { do: "remove", x: 21, y: 11 })),
    colour: blockColour(FORGE) === PAGES.forge.map?.[0],
    lamp: lamps.length === 1 && lamps[0]?.x === 20 * 16 + 8 && lamps[0]?.y === 12 * 16 - 4,
  }),
);
`;
export const PAGED_BIG = Object.fromEntries(
  [
    "preview",
    "aimBoxes",
    "pointerPiece",
    "reachTurned",
    "portArms",
    "farMark",
    "docked",
    "card",
    "drawnOnce",
    "box",
    "reachBuild",
    "reachRemove",
    "colour",
    "lamp",
  ].map((k) => [k, true]),
);

/** Every part `PLAY_BIG` prints, each to hold. */
export const PLAYED_BIG = Object.fromEntries(
  [
    "built",
    "covers",
    "overBelt",
    "overlap",
    "offMap",
    "takesBack",
    "takesSides",
    "refusesFront",
    "sand",
    "clay",
    "both",
    "sameStatus",
    "solid",
    "stops",
    "goesOn",
    "tunnelUnder",
    "readBack",
    "turns",
    "removed",
    "moved",
    "copied",
    "saved",
    "blueprinted",
    "coded",
    "wholeYard",
    "undoBuild",
    "undoRemove",
    "forgeBuilt",
    "forgeRefusesFront",
    "resin",
    "forgeReadBack",
    "forgeRemoved",
    "undoTurn",
    "keptWide",
    "undoFits",
    "undoStarter",
    "undoPlanOver",
    "undoPlanSweep",
    "undoShiftSweep",
    "saysBlocked",
    "saysWaiting",
  ].map((k) => [k, true]),
);

/**
 * The planner in the copy, run once its clay is no thing from the ground (`step` 1), so the sifter's
 * by-product is made by nothing else: what makes it is the sifter, by its recipe for sand, as many as
 * make that much a minute at one with each sifting, fed by gatherers of stone; and sand, from the
 * ground still, is gathered, with nothing under it, though the sifter makes it too.
 */
export const PLAN_BIG = `import * as F from "./packages/factory/src/index.ts";
import { bareLand } from "./packages/factory/test/land.ts";
const clay = F.item("clay");
const sand = F.item("sand");
const sifter = F.kindNamed("sifter");
const out: Record<string, boolean> = {};
const maker = F.makerOf(clay);
out.byProduct = !F.isRaw(clay) && maker.kind === sifter && maker.recipe?.out === sand && maker.recipe.also === clay;
const sifting = maker.recipe;
const pots = F.tree(F.item("pot"), 30);
const fed = pots.from[0];
const sifts = sifting ? F.makes(sifter, 1, sifting) : 0;
out.sized = fed?.item === clay && fed.kind === sifter && sifts > 0 && Math.abs((fed.count ?? 0) * sifts - fed.perMinute) < 1e-9;
const stone = fed?.from[0];
out.fedStone = fed?.from.length === 1 && stone?.item === F.item("stone") && stone.kind === F.GATHERING && stone.from.length === 0;
out.billed = JSON.stringify(F.bill(pots).map((b) => F.kindName(b.kind))) === JSON.stringify(["sifter", "gatherer"]);
const glass = F.tree(F.item("glass"), 30).from[0];
out.groundFirst = F.makerOf(sand).kind === F.GATHERING && F.makerOf(sand).recipe === null && glass?.kind === F.GATHERING && glass.from.length === 0;
// And everything else that asks what makes a thing asks the same: with stone and no clay in the
// ground, a yard can make clay and pots; one clay is the sifting's work and the stone's; a pot is made of clay, of stone.
const y = F.create({ land: bareLand(20, 9, [[3, 3, "stone"]], [15, 4]), tier: 4, seed: 1 });
y.open = { ...y.open, kinds: Uint8Array.from(y.open.kinds, (v, i) => (i === (sifter ?? 0) ? 1 : v)), recipes: Uint8Array.from(y.open.recipes, (v, i) => (i === sand ? 1 : v)) };
out.makeable = F.makeable(y).includes(clay) && F.makeable(y).includes(F.item("pot"));
out.work = F.workOf(clay) === (sifting?.ticks ?? 0) + F.workOf(F.item("stone"));
out.parts = JSON.stringify(F.partsOf(F.item("pot")).map((n) => F.itemName(n))) === JSON.stringify(["pot", "clay", "stone"]);
console.log(JSON.stringify(out));
`;
export const PLANNED_BIG = {
  byProduct: true,
  sized: true,
  fedStone: true,
  billed: true,
  groundFirst: true,
  makeable: true,
  work: true,
  parts: true,
};
