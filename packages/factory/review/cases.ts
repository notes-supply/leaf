/**
 * The Works' writer cases: yards made to take every branch of the yard's writer (`codec.ts`'s
 * `record`, `cells.ts`'s parts), not whatever play happened to leave, so that the pins hold every
 * field the writer can write and every part of a piece's bytes. Each is kept as a stored row with the
 * material it was written from (`state.ts`), which it must read as for ever.
 *
 * - `yard-v9-full`, `yard-v11-full`: a yard of each version the writer writes now, with every
 *   optional field set: the away letter, Undo's entries, a queue, a node given things, orders, plain
 *   blueprints and a plan of the whole yard; in version 11, redwoods felled, a plot cleared, another
 *   being cleared and part filled; in version 12, launches and levels too, and the first
 *   launch done (its postcard names the light in the town's sky); in version 13, belts at grade 4,
 *   standing, in a blueprint and in what Undo would put back; in version 18, a sorter sending
 *   everything but its item, standing, in a blueprint and a plan, and in Undo; in version 19,
 *   blueprints named, a plain one and a plan of the whole yard, beside one called by its place; and in
 *   version 24, crates told the most they hold, in the home, an outpost, a blueprint and Undo;
 * - `yard-v11-part-<part>`: a yard of one piece, on the guild's land, with one part of its bytes set
 *   to a value that is not its kind's new one (`PARTS`); its bytes from the piece's own on are pinned
 *   as `cells` (`bytesOf`), which is the layout itself: the part's bit, where its payload goes and how
 *   it is written;
 * - a standing, a postcard and each thing the Works logs, by the command that logs it.
 */
import { LOGGED, type Logged, readPostcard } from "@sequoia-leaf/core";
import { type Row, sawLogs, Seen, versionOf } from "@sequoia-leaf/core/review/pins.ts";

import { fromBase64 } from "../src/bytes.ts";
import { unpackCells } from "../src/cells.ts";
import * as F from "../src/index.ts";
import { keptOn } from "../src/keptland.ts";
import { answerAsks, benchBlock, benchDesign, measureAll, put } from "../test/designed.ts";
import { beforeReach } from "../test/goals.ts";
import { bareLand } from "../test/land.ts";
import { near } from "../test/near.ts";
import { boardFilled } from "../test/player.ts";
import { bought, buying, fillHand, must, staged } from "../test/yards.ts";
import { sitedLand } from "./sited.ts";
import { material } from "./state.ts";

/**
 * For each shape, the versions the Works' writers write now. The standing, the postcard and the logs
 * keep none of their own: their 1 stands for one, the postcard's 2 for one with lights in the town's
 * sky (`sky`, from tier 8), its 3 for a yard in a home of its own in the country (`home`), with its
 * lights if it has any, and its 4 for a player with cart routes (`carts`, to towns or between their yards).
 */
export const VERSIONS: Readonly<Record<string, readonly number[]>> = {
  yard: [
    F.PLACED,
    F.VERSION,
    F.LAUNCHED,
    F.FOURTH,
    F.TRANSPORT,
    F.MOUTHS,
    F.MOUTH_WAYS,
    F.BOARD_BACK,
    F.SORT_BUT,
    F.BLUEPRINT_NAMES,
    F.SITED,
    F.OUTPOSTS,
    F.NAMED_ROUTES,
    F.CRATE_SIZE,
    F.CLOCKED,
    F.SHARES_KEPT,
    F.QUEUED,
    F.DESIGNS,
    F.BOXES,
    F.PRINT_BOXES,
    F.EVERY_SIDE,
    F.LANDING,
    F.SPANNED,
    F.GOODS_STUDIED,
    F.HOPPING,
    F.SKY_ISLANDS,
    F.LARGE_TOTALS,
    F.HOP_CHOICES,
    F.REDO,
    F.ARM_PICKUP,
    F.ARM_ENDS,
    F.TOWN_HELP,
    F.DOCK_QUEUES,
    F.JOINED_MACHINES,
  ],
  cells: [F.VERSION, F.CLOCKED, F.SHARES_KEPT, F.BOXES, F.GOODS_STUDIED],
  standing: [1],
  postcard: [1, 2, 3, 4],
  [LOGGED.worksPlot]: [1],
  [LOGGED.worksOrder]: [1],
  [LOGGED.worksStory]: [1],
};
/** Within a yard, the records keyed by names of things or goals rather than by fields. */
const MAPS = new Set([
  "depot",
  "seen.depot",
  "away.made",
  "got",
  "got.*",
  "board[].want",
  "board[].filled",
  "clearing.want",
  "clearing.filled",
  "launches.ever",
  "launches.spent",
  "launches.levels",
]);
export const seenNow = (): Seen => new Seen({ yard: MAPS });

// ---------- what a pin sees of a yard ----------

/** The parts a blueprint's piece says follow its way, a bit each (`prints.ts`), by name. */
const PRINT_PARTS: readonly [number, string][] = [
  [4, "span"],
  [8, "tint"],
  [16, "ways"],
  [32, "shut"],
  [64, "recipe"],
  [128, "grade"],
];
/** A blueprint as kept, by its parts: each piece's that follow its way. A bit no name is known for stops the read there. */
function printParts(text: unknown): unknown {
  const bytes = typeof text === "string" ? fromBase64(text) : null;
  if (!bytes) return text;
  const pieces: Record<string, 1>[] = [];
  for (let at = 0; at + 4 <= bytes.length;) {
    const flags = bytes[at + 3] ?? 0;
    const parts: Record<string, 1> = {};
    for (let bit = 4; bit < 256; bit *= 2)
      if ((flags & bit) !== 0) parts[PRINT_PARTS.find(([b]) => b === bit)?.[1] ?? `bit ${bit}`] = 1;
    pieces.push(parts);
    if (Object.keys(parts).some((p) => p.startsWith("bit "))) break;
    at += 4 + PRINT_PARTS.filter(([b]) => b !== 32 && (flags & b) !== 0).length;
  }
  return pieces;
}
/** A kept blueprint as its pin sees it: a plan of the whole yard with every key beside its packed pieces, which are read into parts. */
function blueprintParts(b: unknown): unknown {
  if (typeof b !== "object" || b === null || !("whole" in b)) return printParts(b);
  return { ...b, whole: printParts(b.whole) };
}
/** A kept yard as its pin sees it: its record, with its pieces and blueprints read into the parts each keeps. */
export function pinValue(text: string, land: F.Land = F.LAND): unknown {
  const raw: unknown = JSON.parse(text);
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return raw;
  const rec: Record<string, unknown> = { ...raw };
  const on = keptOn(rec, land);
  const bytes = typeof rec.cells === "string" ? fromBase64(rec.cells) : null;
  const cells = on && bytes ? unpackCells(bytes, on.w * on.h) : null;
  // A kind past 15 is a part of its own (`high`): it is told by the kind alone.
  if (Array.isArray(cells)) rec.cells = [...cells, ...(cells.some((p) => p.kind > 15) ? [{ high: 1 }] : [])];
  if (Array.isArray(rec.blueprints)) rec.blueprints = rec.blueprints.map(blueprintParts);
  return rec;
}
/** What Leaf stores of a yard, as its writers write it: the yard (a row kept as `kept`, if given), its standing and its postcard. */
export function watch(seen: Seen, y: F.Yard, kept?: string, read: unknown = material(y)): void {
  const text = F.FACTORY.encode(y);
  const as = (row: Row): ({ readonly as: string } & Row) | undefined =>
    kept === undefined ? undefined : { as: kept, ...row };
  seen.saw("yard", versionOf(text), pinValue(text, y.land), as({ text, read }));
  // Keep the full yards' standings and postcards.
  const also = (row: Row): ({ readonly as: string } & Row) | undefined => (kept === "full" ? as(row) : undefined);
  const standing = F.FACTORY.standing?.(y);
  const rank = { text: JSON.stringify(standing), read: standing };
  seen.saw("standing", 1, standing, also(rank));
  const postcard = F.FACTORY.postcard?.(y);
  const card = postcard?.carts ? 4 : postcard?.home ? 3 : postcard?.sky ? 2 : 1;
  // Read as the town reads it: what is Leaf's alone (its carts) it leaves.
  const written = JSON.stringify(postcard);
  seen.saw("postcard", card, postcard, also({ text: written, read: readPostcard(JSON.parse(written)) }));
}
// ---------- every field of a yard of each version ----------

const PLANK = F.item("plank");

/** A command off the wire, with an id, done, or the case fails: what it logged. */
function sent(y: F.Yard, c: Record<string, unknown>): readonly Logged[] {
  const read = F.FACTORY.command({ tick: y.tick, id: `case-${y.rev}`, ...c });
  if (!read) throw new Error(`${JSON.stringify(c)} does not read`);
  const done = F.play(y, read);
  if ("refused" in done) throw new Error(`${JSON.stringify(c)} was refused: ${done.why}`);
  return done.log ?? [];
}
/**
 * The fields every yard may have set: the away letter, things delivered and seen, a node in hand
 * given things, a queue, an order part filled, a tunnel, Undo's entries, a plain blueprint and a plan
 * of the whole yard, and belts raised a grade.
 */
function everyField(y: F.Yard): void {
  const made = F.counts();
  made[PLANK] = 40;
  y.away = { seconds: 900, coins: 12, made };
  y.depot[PLANK] = (y.depot[PLANK] ?? 0) + 25;
  y.seen = F.here(y);
  const ready = (id: string): boolean => F.ready(y.open, F.goal(id)) && !y.done.includes(F.goal(id));
  const nodes = F.NODES.filter((n) => n.tier === y.open.tier && ready(n.id)).map((n) => n.id);
  if (y.hand === -1 && nodes[0]) sent(y, { do: "take", node: nodes[0] });
  const hand = y.hand;
  given(y);
  for (const node of nodes.filter((id) => F.goal(id) !== hand).slice(0, 2)) sent(y, { do: "queue", node });
  // An order part filled once it counts.
  while (y.board.some((b) => b.starts > y.tick)) F.step(y);
  const o = y.board[0];
  const n = o && F.ALL_ITEMS.find((k) => (o.want[k] ?? 0) > 1);
  if (o && n !== undefined) o.filled[n] = 1;
  // Three belts north-west of the depot, where none stand, raised to grade 2 (so v9/v11/v12 stay below grade 4).
  for (const dx of [-3, -2, -1]) {
    const [x, z] = xyOf(y, dx, -3);
    if (y.kind[F.at(y, x, z)] === F.NONE) F.build(y, F.BELT, x, z, 0, Infinity);
    const t = F.at(y, x, z);
    if (y.kind[t] === F.BELT && (y.grade[t] ?? 1) === 1)
      sent(y, { do: "upgrade", tiles: [t], grade: 2, kind: "belt", from: 1, price: F.priceAt(y, F.BELT, x, z, 2) });
  }
  const belts = F.within(y, ...xyOf(y, -3, -3), ...xyOf(y, -1, -3));
  // South of the depot, a piece with each thing a blueprint keeps of one: a belt painted and raised,
  // a splitter with a way shut, a bench told to make, a crate shut, a tunnel under two tiles.
  stood(y, "belt", -2, 4, { grade: 2 });
  y.tint[F.at(y, ...xyOf(y, -2, 4))] = 3;
  stood(y, "splitter", -1, 4);
  y.shut[F.at(y, ...xyOf(y, -1, 4))] = 2;
  stood(y, "bench", 0, 4);
  y.set[F.at(y, ...xyOf(y, 0, 4))] = F.item("tool");
  stood(y, "crate", 1, 4);
  y.holders.open[F.holderOf(y, F.at(y, ...xyOf(y, 1, 4)))] = 0;
  stood(y, "tunnel", 2, 4, { span: 2, grade: 1 });
  sent(y, { do: "saveBlueprint", slot: 0, tiles: belts });
  sent(y, { do: "saveBlueprint", slot: 2, tiles: F.within(y, ...xyOf(y, -2, 4), ...xyOf(y, 5, 4)) });
  sent(y, { do: "saveYard", slot: 1 });
}
/** A piece stood from the depot, or the case fails. */
function stood(y: F.Yard, kind: F.KindName, dx: number, dy: number, lay: F.Lay = {}): void {
  const did = F.build(y, F.kind(kind), ...xyOf(y, dx, dy), 0, Infinity, lay);
  if (!did.ok) throw new Error(`the case's ${kind} is refused: ${did.why}`);
}
const xyOf = (y: F.Yard, dx: number, dy: number): [number, number] => [y.land.depot[0] + dx, y.land.depot[1] + dy];

/** The node in hand given one of something it wants. */
function given(y: F.Yard): void {
  const hand = y.hand;
  if (hand === -1) return;
  const got = F.counts();
  const wanted = F.ALL_ITEMS.find((k) => (F.GOALS[hand]?.want[k] ?? 0) > 1);
  if (wanted !== undefined) got[wanted] = 1;
  y.got[hand] = got;
}
/** Goals done as the case says, not by play: the node or research a field needs open. */
function opened(y: F.Yard, ids: readonly string[]): void {
  for (const id of ids) if (!y.done.includes(F.goal(id))) y.done.push(F.goal(id));
  F.reopen(y);
  if (y.hand === -1 || y.done.includes(y.hand)) F.hold(y, F.nextHand(y.open));
}
/** A yard kept as version 9: the gate's, tier 4 open, a plan of the whole yard studied, and a node finished that the next command logs. */
function fullV9(): F.Yard {
  const y = beforeReach(staged("gate"));
  opened(y, ["shelves", "wholeyard"]);
  everyField(y);
  // The node in hand finished by what arrives at the depot, between commands: not logged yet (`told`).
  fillHand(y);
  F.step(y);
  given(y);
  // Keep any carried progress on 8th multiples so the v9 pin writes version 9.
  for (let i = 0; i < y.prog.length; i++)
    if ((y.prog[i] ?? 0) % 3 !== 0) y.prog[i] = Math.floor((y.prog[i] ?? 0) / 3) * 3;
  for (let i = 0; i < y.tunnels.along.length; i++)
    if ((y.tunnels.along[i] ?? 0) % 3 !== 0) y.tunnels.along[i] = Math.floor((y.tunnels.along[i] ?? 0) / 3) * 3;
  return y;
}
/**
 * A yard kept as version 11: tier 5 open, the Meadow bought and its redwood felled, The Old
 * Workings cleared and bought, and another plot being cleared, part filled.
 */
function fullV11(): F.Yard {
  const y = F.create({ seed: 5, tier: 5 });
  must(y, buying(y, "meadow"));
  opened(y, ["shelves", "wholeyard", "felling"]);
  sent(y, { do: "fell", ...near(-2, 15), price: F.fellPrice(y) });
  bought(y, "workings");
  const next = y.land.plots.find((p) => p.ring === 2 && F.clearRefusal(y, p.plot) === null);
  if (next) {
    sent(y, { do: "clearPlot", plot: F.plotName(F.LAND, next.plot) });
    const want = y.clearing?.want;
    const n = F.ALL_ITEMS.find((k) => (want?.[k] ?? 0) > 1);
    if (n !== undefined) y.clearing?.filled.set([...F.counts()].map((_, k) => (k === n ? 1 : 0)));
  }
  everyField(y);
  return y;
}
/**
 * A yard kept as version 12: version 11's, with tier 8's launch numbers in each of their three parts
 * (launches of two kinds, one spent, a level of a track), and the first launch done, whose light in
 * the town's sky its postcard names.
 */
function fullV12(): F.Yard {
  const y = fullV11();
  y.launches.ever[0] = 2;
  y.launches.ever[3] = 1;
  y.launches.spent[0] = 1;
  y.launches.levels[3] = 1;
  opened(y, ["launch"]);
  return y;
}

/**
 * A yard kept as version 13: version 12's, with grade 4 gatherers known, a gatherer raised to grade 4
 * standing, kept in its first blueprint, and another taken away so Undo holds a grade 4 gatherer.
 */
function fullV13(): F.Yard {
  const y = fullV12();
  opened(y, ["starfolio", "gatherer4"]);
  const [gx, gz] = xyOf(y, 5, 3);
  sent(y, { do: "build", kind: "gatherer", x: gx, y: gz, dir: 3, grade: 4 });
  sent(y, { do: "saveBlueprint", slot: 0, tiles: [F.at(y, gx, gz)] });
  sent(y, { do: "remove", x: gx, y: gz });
  sent(y, { do: "build", kind: "gatherer", x: gx, y: gz, dir: 3, grade: 4 });
  return y;
}

/**
 * A yard kept as version 14: version 13's, with high-grade lines known, its three belts north-west of
 * the depot raised to grade 8, kept in its first blueprint, one taken away for Undo, and an item at a
 * sub-8th 24th progress on a belt.
 */
function fullV14(): F.Yard {
  const y = fullV13();
  opened(y, ["lines4"]);
  const belts = F.within(y, ...xyOf(y, -3, -3), ...xyOf(y, -1, -3));
  sent(y, { do: "upgrade", tiles: belts, price: F.upgradePrice(y, belts) });
  sent(y, { do: "saveBlueprint", slot: 0, tiles: belts });
  const [x, z] = xyOf(y, -3, -3);
  sent(y, { do: "remove", x, y: z });
  const carry = F.at(y, ...xyOf(y, -2, -3));
  y.item[carry] = PLANK;
  y.prog[carry] = 5;
  const crateRow = F.holderOf(y, F.at(y, ...xyOf(y, 1, 4)));
  F.put(y.holders, crateRow, PLANK);
  y.holders.out[F.holderOf(y, F.at(y, ...xyOf(y, 0, 4)))] = F.item("tool");
  // A piece with each part a version 14 yard of play keeps (its line goals let it build grade 4).
  for (const [dx, name] of [
    [-6, "work"],
    [-4, "making"],
    [-2, "turn"],
    [6, "fuel"],
  ] as const) {
    const part = PART_CASES.find((c) => c.name === name);
    if (!part) throw new Error(`no part ${name}`);
    stood(y, part.kind, dx, 7);
    const i = F.at(y, ...xyOf(y, dx, 7));
    part.set?.(y, i, F.holderOf(y, i));
  }
  return y;
}

/**
 * A yard kept as version 15: version 14's, with Wide mouths known, its tunnel's far mouth turned
 * left, saved in a blueprint and a whole-yard plan, and turned right so Undo holds the sideways exit.
 */
function fullV15(): F.Yard {
  const y = fullV14();
  opened(y, ["deepculvert", "widemouths"]);
  const [fx, fz] = xyOf(y, 5, 4);
  sent(y, { do: "turn", x: fx, y: fz, dir: 3 });
  sent(y, { do: "saveBlueprint", slot: 2, tiles: F.within(y, ...xyOf(y, -2, 4), ...xyOf(y, 5, 4)) });
  sent(y, { do: "saveYard", slot: 1 });
  sent(y, { do: "turn", x: fx, y: fz, dir: 1 });
  return y;
}

/**
 * A yard kept as version 16: version 15's, with per-side tunnel mouth toggles on both mouths
 * standing, kept in a blueprint and a whole-yard plan, and toggled again for Undo.
 */
function fullV16(): F.Yard {
  const y = fullV15();
  const [nx, nz] = xyOf(y, 2, 4);
  const [fx, fz] = xyOf(y, 5, 4);
  sent(y, { do: "mouth", x: nx, y: nz, dir: 0, open: true });
  sent(y, { do: "mouth", x: nx, y: nz, dir: 3, open: false });
  sent(y, { do: "mouth", x: fx, y: fz, dir: 0, open: false });
  sent(y, { do: "saveBlueprint", slot: 2, tiles: F.within(y, ...xyOf(y, -2, 4), ...xyOf(y, 5, 4)) });
  sent(y, { do: "saveYard", slot: 1 });
  sent(y, { do: "mouth", x: fx, y: fz, dir: 3, open: false });
  return y;
}

/** A yard kept as version 17: version 16's, with its board set back a tier. */
function fullV17(): F.Yard {
  const y = fullV16();
  sent(y, { do: "boardBack", back: 1 });
  return y;
}

/**
 * A yard kept as version 18: version 17's, its board still set back, with a sorter sending everything
 * but planks out of its right standing, kept in a blueprint and a whole-yard plan, and set to send
 * only planks and back again for Undo.
 */
function fullV18(): F.Yard {
  const y = fullV17();
  const [x, z] = xyOf(y, -3, 4);
  sent(y, { do: "build", kind: "sorter", x, y: z, dir: 0, right: true });
  sent(y, { do: "sort", x, y: z, item: "plank" });
  sent(y, { do: "sortBut", x, y: z, but: true });
  sent(y, { do: "saveBlueprint", slot: 2, tiles: F.within(y, x, z, ...xyOf(y, 5, 4)) });
  sent(y, { do: "saveYard", slot: 1 });
  sent(y, { do: "sortBut", x, y: z, but: false });
  sent(y, { do: "sortBut", x, y: z, but: true });
  return y;
}

/**
 * A yard kept as version 19: version 18's, its board still set back and its sorter sending everything
 * but planks, with its plain blueprint and its plan of the whole yard named, and a place past them
 * holding one called by its place.
 */
function fullV19(): F.Yard {
  const y = fullV18();
  const [x, z] = xyOf(y, -3, 4);
  sent(y, { do: "namePrint", slot: 2, name: "Sorter: all but planks" });
  sent(y, { do: "namePrint", slot: 1, name: "The whole yard" });
  sent(y, { do: "saveBlueprint", slot: 3, tiles: F.within(y, x, z, ...xyOf(y, 5, 4)) });
  return y;
}

/**
 * The land of the version 20 case (`fullV20`): the guild land out to its second ring, laid far enough
 * out (its yard plot's corner past tile 255 across) that a plan of the whole yard on it is kept wide.
 * Its record is pinned beside the rows (`golden/lands/`), since a row of it names it.
 */
export const CASE_LAND = sitedLand({ w: 380, h: 320, ring: 2, at: [240, 220], cell: 28 });

/**
 * A yard kept as version 20: version 19's placed on a land of its own (`CASE_LAND`), with every field
 * it had, a plan of the whole yard kept again there (past tile 255, so wide), and a belt laid and
 * taken up there, so Undo holds entries made on that land.
 */
function fullV20(): F.Yard {
  const placed = F.placeOn(fullV19(), CASE_LAND.land);
  if ("refused" in placed) throw new Error(`the version 20 case is not placed: ${placed.refused}`);
  const y = placed.yard;
  sent(y, { do: "saveYard", slot: 1 });
  const [x, z] = xyOf(y, -6, 2);
  sent(y, { do: "build", kind: "belt", x, y: z, dir: 0 });
  sent(y, { do: "remove", x, y: z });
  return y;
}

/**
 * The lands of the version 21 case's outposts (`fullV21`): two review lands of their own, the
 * homestead's stamp at the heart of each, pinned beside the rows (`golden/lands/`) as the version 20
 * case's is.
 */
export const OUTPOST_CASE_LANDS = [
  sitedLand({ w: 96, h: 72, ring: 1, at: [24, 18], seed: 21 }),
  sitedLand({ w: 96, h: 72, ring: 1, at: [30, 24], seed: 22 }),
];
/** Every land a writer case stands on, each pinned beside the rows. */
export const CASE_LANDS = [CASE_LAND, ...OUTPOST_CASE_LANDS];
/** The sites of the version 21 case's outposts. */
const CASE_SITES = [7001, 7002] as const;

/**
 * A player kept as version 21: version 20's with two outposts (`addOutpost`), each with pieces of its
 * own built by commands naming its site; the first with a plan of its whole yard kept, and a belt laid
 * and taken up there, so that the player's history holds an outpost's entries.
 */
function fullV21(): F.Yard {
  const y = fullV20();
  CASE_SITES.forEach((site, k) => {
    const o = F.addOutpost(y, OUTPOST_CASE_LANDS[k]?.land ?? F.LAND, site);
    const [x, z] = xyOf(o, -4, 2);
    sent(y, { do: "build", kind: "crate", x, y: z, dir: 0, site });
    sent(y, { do: "build", kind: "belt", x: x + 1, y: z, dir: 0, site });
  });
  const [site] = CASE_SITES;
  sent(y, { do: "saveYard", slot: 2, site });
  const [x, z] = xyOf(F.yardAt(y, site) ?? y, -6, 3);
  sent(y, { do: "build", kind: "belt", x, y: z, dir: 0, site });
  sent(y, { do: "remove", x, y: z, site });
  return y;
}

/**
 * A player kept as version 23: version 21's with a route from a loading dock in its first outpost to a
 * cart dock at home, things on the road, the route named as it was joined (`Route.id`). Version 22,
 * which kept no names, is no longer written: its stored row is read.
 */
function fullV23(): F.Yard {
  const y = fullV21();
  const [site] = CASE_SITES;
  const o = F.yardAt(y, site) ?? y;
  const [lx, lz] = xyOf(o, 4, 3);
  const [dx, dz] = xyOf(y, -7, 6);
  sent(y, { do: "build", kind: "loading", x: lx, y: lz, dir: 0, site });
  sent(y, { do: "build", kind: "cartdock", x: dx, y: dz, dir: 0 });
  const joined = F.joinDocks(y, { from: site, load: F.at(o, lx, lz), to: null, drop: F.at(y, dx, dz) }, 120);
  const route = y.routes[0];
  if (joined !== null || !route) throw new Error(`the version 23 case's route is not joined: ${joined}`);
  // Existing routes keep their original unloading rules until the player opts in.
  delete route.queued;
  // Its carts begin three minutes after the join (`CARTS_WAIT`): the first leaves with nothing, and the
  // things put in after go with the next, half a round behind it (`routeRound`), on the road 5 ticks on.
  for (let k = 0; k <= F.CARTS_WAIT; k++) F.step(y);
  for (const n of [F.item("plank"), F.item("ore"), F.item("plank")]) F.push(route, F.WAITING, n);
  const behind = Math.floor(F.routeRound(route.length, route.carts) / 2);
  for (let k = 0; k < behind + 4; k++) F.step(y);
  return y;
}

export function joinedYard(): F.Yard {
  const joined = F.create({ tier: 4, seed: 39 });
  stood(joined, "mill", -3, 2);
  stood(joined, "mill", -2, 2, { grade: 2 });
  sent(joined, { do: "joinMachines", ...near(-3, 2), on: true });
  return joined;
}

/** A version 23 route switched to dock queues, with a partly unloaded cart at a full dock. */
function dockQueueYard(): F.Yard {
  const y = fullV23();
  const route = y.routes[0];
  if (!route) throw new Error("Missing the route to switch");
  sent(y, { do: "queueAtDock", route: route.id });
  for (let k = 0; k < F.CART_HOLDS; k++) F.push(route, F.WAITING, PLANK);
  F.stepTo(y, route.since + F.routeRound(route.length, route.carts) + F.oneWay(route.length));
  if (!route.queued?.some(Boolean)) throw new Error("No load waiting to unload");
  return y;
}

/**
 * A player kept as version 30 (`QUEUED`): every goal done, the order clerk known, the first ring bought,
 * and two plots lined up to clear, the first of them begun by the queue.
 */
function queuedYard(): F.Yard {
  const y = F.create({ seed: 1, tier: F.TIERS.length });
  y.done = [...F.ALL_GOALS];
  F.reopen(y);
  for (const p of F.LAND.plots)
    if (F.plotState(y, p.plot).state === "for sale" && !F.plotClearing(F.LAND, p.plot))
      sent(y, { do: "buyPlot", plot: p.id, price: F.plotPrice(y, p.plot) });
  const ready = F.LAND.plots.filter(
    (p) => F.clearingState(y, p.plot) === "to clear" && F.clearRefusal(y, p.plot) === null,
  );
  sent(y, { do: "clearQueue", plots: ready.slice(0, 2).map((p) => p.id) });
  return y;
}

/**
 * A player kept as version 31 (`DESIGNS`): a bench making gears, at three quarters of its pace and handing onto a
 * splitter with shares, kept as a design twice, and the first forgotten: the count kept past the designs.
 */
function designedYard(): F.Yard {
  const y = F.create({ seed: 1, tier: 9 });
  const [x, z] = xyOf(y, -5, -2);
  const tiles = benchBlock(y, x, z);
  F.setClocks(y, [F.at(y, x, z)], { n: 3, d: 4 });
  put(y, "splitter", x + 1, z, 0);
  sent(y, { do: "shares", x: x + 1, y: z, each: [2, 1, 0], spill: true });
  sent(y, { do: "saveDesign", tiles });
  sent(y, { do: "saveDesign", tiles });
  measureAll(y);
  sent(y, { do: "forgetDesign", design: 1 });
  return y;
}

/**
 * A player kept as version 32 (`BOXES`): version 31's, with a box of its design standing by the depot at half its
 * pace, part-way through its window, holding parts and with gears made that wait to leave.
 */
function boxedYard(): F.Yard {
  const y = designedYard();
  const [x, z] = xyOf(y, 4, 4);
  const design = y.designs[0]?.id ?? 0;
  sent(y, { do: "build", kind: "box", x, y: z, dir: 0, design });
  sent(y, { do: "clock", tiles: [F.at(y, x, z)], n: 1, d: 2 });
  const r = F.holderOf(y, F.at(y, x, z));
  for (let k = 0; k < 12; k++) for (const n of ["ingot", "brick"] as const) F.put(y.holders, r, F.item(n));
  for (let t = 0; t < 130; t++) F.step(y);
  return y;
}

/** A player kept as version 33 (`PRINT_BOXES`): version 32's, with its box kept in a blueprint and in a plan of the whole yard. */
function printBoxedYard(): F.Yard {
  const y = boxedYard();
  const [x, z] = xyOf(y, 4, 4);
  sent(y, { do: "saveBlueprint", slot: 1, tiles: F.within(y, x - 1, z - 1, x + 1, z + 1) });
  sent(y, { do: "saveYard", slot: 2 });
  return y;
}

/** A player kept as version 35 (`LANDING`): version 34's, with a design saved again and its measure on its way (`Game.asks`). */
function landingYard(): F.Yard {
  const y = printBoxedYard();
  const [x, z] = xyOf(y, -5, -2);
  sent(y, { do: "saveDesign", tiles: F.within(y, x - 1, z - 1, x + 1, z) });
  answerAsks(y);
  return y;
}

/** A player kept as version 36 (`SPANNED`): version 35's, with a design of its bench at 1% kept, come round in 6,000 ticks. */
function spannedYard(): F.Yard {
  const y = landingYard();
  const [x, z] = xyOf(y, -5, -2);
  sent(y, { do: "clock", tiles: [F.at(y, x, z)], n: 1, d: 100 });
  sent(y, { do: "saveDesign", tiles: F.within(y, x - 1, z - 1, x + 1, z) });
  measureAll(y);
  return y;
}

/** A player kept as version 37 (`GOODS_STUDIED`): version 36's, with a Study whose switch takes any goods. */
function goodsYard(): F.Yard {
  const y = spannedYard();
  const [x, z] = xyOf(y, -4, 4);
  sent(y, { do: "build", kind: "study", x, y: z, dir: 0 });
  sent(y, { do: "studyGoods", x, y: z, on: true });
  return y;
}

/**
 * A player kept as version 24: version 23's with a crate in its home told to hold at most 16, kept so
 * in a blueprint and told 256 and back for Undo, and the crate in its first outpost told to hold 64.
 */
function fullV24(): F.Yard {
  const y = fullV23();
  const [x, z] = xyOf(y, -5, 6);
  sent(y, { do: "build", kind: "crate", x, y: z, dir: 0 });
  sent(y, { do: "crateHolds", x, y: z, most: 16 });
  sent(y, { do: "saveBlueprint", slot: 3, tiles: F.within(y, x, z, x, z) });
  sent(y, { do: "crateHolds", x, y: z, most: 256 });
  sent(y, { do: "crateHolds", x, y: z, most: 16 });
  const [site] = CASE_SITES;
  const [ox, oz] = xyOf(F.yardAt(y, site) ?? y, -4, 2);
  sent(y, { do: "crateHolds", x: ox, y: oz, most: 64, site });
  return y;
}

// ---------- every part of a piece's bytes ----------

/** A part of a piece's bytes: its bit (`cells.ts`), the kind it is set on, and how it is set. */
interface Part {
  readonly bit: number;
  readonly name: string;
  readonly kind: F.KindName;
  readonly set?: (y: F.Yard, i: number, r: number) => void;
  /** For a tunnel, how many tiles it passes under. */
  readonly span?: number;
  readonly grade?: number;
  /**
   * The part can be written but no piece the rules have now puts it back (no recipe has a by-product
   * yet): what the row must read as is the piece before it was set, and the part is held by its bytes alone.
   */
  readonly wire?: true;
  /** The version whose pieces' bytes first keep it, past the first that kept parts (`F.VERSION`). */
  readonly version?: number;
  /** The tier the part yard opens below, where not 6; and what it is given before its piece stands, and the piece with (a box's design). */
  readonly tier?: number;
  readonly before?: (y: F.Yard) => F.Lay;
}
/** A machine told to make a thing and making it, holding what its recipe takes, `work` half-ticks on. */
function making(y: F.Yard, i: number, r: number, n: F.Item, work: number): void {
  const rec = F.RECIPE[n];
  if (!rec) throw new Error(`nothing makes ${F.itemName(n)}`);
  rec.from.forEach((from, p) => {
    for (let c = 0; c < (rec.need[p] ?? 1); c++) F.put(y.holders, r, from);
  });
  y.set[i] = n;
  y.holders.making[r] = n;
  y.holders.work[r] = work;
}
export const PART_CASES: readonly Part[] = [
  { bit: 0, name: "carried", kind: "belt", set: (y, i) => ((y.item[i] = PLANK), (y.prog[i] = 15)) },
  { bit: 2, name: "held", kind: "crate", set: (y, _, r) => [1, 2, 3].forEach(() => F.put(y.holders, r, PLANK)) },
  { bit: 4, name: "out", kind: "mill", set: (y, _, r) => (y.holders.out[r] = PLANK) },
  { bit: 8, name: "work", kind: "mill", set: (y, i, r) => making(y, i, r, PLANK, 3) },
  { bit: 16, name: "making", kind: "bench", set: (y, i, r) => making(y, i, r, F.item("tool"), 0) },
  { bit: 32, name: "turn", kind: "splitter", set: (y, i) => (y.turn[i] = 2) },
  { bit: 64, name: "recipe", kind: "bench", set: (y, i) => (y.set[i] = F.item("tool")) },
  { bit: 128, name: "span", kind: "tunnel", span: 3 },
  { bit: 256, name: "closed", kind: "crate", set: (y, _, r) => (y.holders.open[r] = 0) },
  { bit: 512, name: "fuel", kind: "boiler", set: (y, _, r) => (y.holders.fuel[r] = 9) },
  {
    bit: 1024,
    name: "free",
    kind: "belt",
    set: (y, i) => {
      y.free[i] = 1;
      y.spare[F.BELT] = (y.spare[F.BELT] ?? 0) - 1;
    },
  },
  { bit: 2048, name: "tint", kind: "belt", set: (y, i) => (y.tint[i] = 3) },
  { bit: 4096, name: "ways", kind: "splitter", set: (y, i) => (y.shut[i] = 2) },
  { bit: 8192, name: "grade", kind: "belt", grade: 3 },
  { bit: 16384, name: "high", kind: "assembler" },
  { bit: 32768, name: "also", kind: "still", set: (y, _, r) => (y.holders.also[r] = F.item("creosote")), wire: true },
  {
    bit: 65536,
    name: "more",
    kind: "assembler",
    set: (y, _, r) => {
      y.holders.out[r] = F.item("gear");
      y.holders.more[r] = 2;
    },
  },
  { bit: 131072, name: "mix", kind: "breaker", set: (y, _, r) => (y.holders.mix[r] = 2) },
  { bit: 131072, name: "mix-still", kind: "still", set: (y, _, r) => (y.holders.mix[r] = 2) },
  {
    bit: 524288,
    name: "clock",
    kind: "mill",
    version: F.CLOCKED,
    set: (y, _, r) => {
      F.setClock(y, y.holders.tile[r] ?? 0, { n: 3, d: 8 });
      y.holders.carry[r] = 5;
    },
  },
  {
    bit: 1048576,
    name: "shares",
    kind: "splitter",
    version: F.SHARES_KEPT,
    set: (y, i) => {
      y.shares.set(i, {
        packed: F.packShares([1, 5, 0], true),
        order: F.dealOrder(F.packShares([1, 5, 0], true)),
        dealt: 4,
      });
    },
  },
  {
    bit: 2097152,
    name: "boxed",
    kind: "box",
    version: F.BOXES,
    tier: 7,
    before: (y) => {
      const d = benchDesign();
      y.designs = [d];
      y.designsMade = d.id;
      return { design: d.id };
    },
    set: (y, i, r) => {
      const run = y.boxes.get(i);
      if (run) run.made[0] = 3;
      y.holders.work[r] = 100;
    },
  },
  { bit: 4194304, name: "goods", kind: "study", version: F.GOODS_STUDIED, set: (y, _, r) => (y.holders.goods[r] = 1) },
];

/**
 * The small bare land the part yards' bytes are pinned on, so that the whole of them (how many pieces,
 * the tiles between them) is the same for ever, as no more land round the guild's moves it.
 */
export const PART_LAND = bareLand(24, 16, [], [5, 8]);

/**
 * A yard of the one piece a part is set on, three tiles south-east of the depot, facing east, with
 * tier 6 open: on the guild's land, or another (`PART_LAND`); and what it must read as.
 */
export function partYard(part: Part, land: F.Land = F.LAND): { y: F.Yard; read: unknown } {
  const y = F.create({ seed: 1, tier: part.tier ?? 6, land });
  // Every research of tier 6 and below known, so that every kind may stand.
  opened(
    y,
    F.RESEARCH.filter((r) => r.tier <= 6).map((r) => r.id),
  );
  const [x, z] = xyOf(y, 3, 3);
  const k = F.kind(part.kind);
  const lay = part.before?.(y) ?? {};
  const did = F.build(y, k, x, z, 0, Infinity, {
    grade: part.grade ?? 1,
    ...(part.span === undefined ? {} : { span: part.span }),
    ...lay,
  });
  if (!did.ok) throw new Error(`a ${part.kind} for ${part.name} does not stand: ${did.why}`);
  const i = F.at(y, x, z);
  // The original single-part pins predate front inputs. Keep each with only its named part.
  if (F.FRONT_INPUTS[k]) y.ins[i] = 0;
  // One of the pieces to hand stood here goes back to hand: the part says whether it is one.
  if (y.free[i] === 1) {
    y.free[i] = 0;
    y.spare[k] = (y.spare[k] ?? 0) + 1;
  }
  y.history = [];
  const before = part.wire ? material(y) : null;
  part.set?.(y, i, F.holderOf(y, i));
  return { y, read: before ?? material(y) };
}

/** A varint at `at` in the bytes, and where the bytes go on after it. */
function varint(bytes: Uint8Array, at: number): [number, number] {
  let v = 0;
  let shift = 0;
  let to = at;
  for (let b = 128; (b & 128) !== 0; shift += 7) {
    b = bytes[to++] ?? 0;
    v += (b & 127) * 2 ** shift;
  }
  return [v, to];
}
/**
 * A part yard's pieces' bytes as the writer writes them, whole, as hex: how many pieces, then each
 * piece's tiles since the last, its kind and way, what it carries, the parts said to follow (a bit
 * each) and their payload; and the first piece's parts, by their bits.
 */
export function bytesOf(text: string): { hex: string; bits: number } {
  const raw: unknown = JSON.parse(text);
  const cells = typeof raw === "object" && raw !== null && "cells" in raw ? raw.cells : null;
  const bytes = typeof cells === "string" ? fromBase64(cells) : null;
  if (!bytes) throw new Error("no pieces' bytes");
  const [, afterCount] = varint(bytes, 0);
  const [, from] = varint(bytes, afterCount);
  const head = bytes[from] ?? 0;
  const carried = (head & 64) !== 0 ? 2 : 0;
  const [bits] = (head & 128) !== 0 ? varint(bytes, from + 1 + carried) : [0];
  const hex = [...bytes].map((b) => b.toString(16).padStart(2, "0")).join(" ");
  return { hex, bits: bits | ((head & 64) !== 0 ? 1 : 0) };
}

// ---------- all the cases ----------

/** Every writer case, seen by `seen`: the full yards and the part yards, each kept as a row, and each thing the Works logs. */
export function cases(seen: Seen): void {
  watch(seen, fullV9(), "full");
  watch(seen, fullV11(), "full");
  watch(seen, fullV12(), "full");
  watch(seen, fullV13(), "full");
  watch(seen, fullV14(), "full");
  watch(seen, fullV15(), "full");
  watch(seen, fullV16(), "full");
  watch(seen, fullV17(), "full");
  watch(seen, fullV18(), "full");
  watch(seen, fullV19(), "full");
  watch(seen, fullV20(), "full");
  watch(seen, fullV21(), "full");
  watch(seen, fullV23(), "full");
  watch(seen, fullV24(), "full");
  watch(seen, dockQueueYard(), "dock-queue");
  watch(seen, joinedYard(), "joined");
  watch(seen, queuedYard(), "queued");
  watch(seen, designedYard(), "designed");
  watch(seen, boxedYard(), "boxed");
  watch(seen, printBoxedYard(), "print-boxed");
  // Version 34 keeps the full yard with a front input beside the furnace's steel and slag outlets.
  const machine = fullV9();
  opened(machine, ["air", "breaker"]);
  stood(machine, "breaker", -7, -5);
  machine.holders.mix[F.holderOf(machine, F.at(machine, ...xyOf(machine, -7, -5)))] = 2;
  stood(machine, "furnace", -7, 6);
  machine.holders.also[F.holderOf(machine, F.at(machine, ...xyOf(machine, -7, 6)))] = F.item("slag");
  watch(seen, machine, "front-inputs");
  watch(seen, landingYard(), "landing");
  watch(seen, spannedYard(), "spanned");
  watch(seen, goodsYard(), "goods");
  const hop = goodsYard();
  stood(hop, "leapfrog", -3, 4);
  const r = F.holderOf(hop, F.at(hop, ...xyOf(hop, -3, 4)));
  hop.holders.also[r] = F.DEADFALL;
  hop.holders.work[r] = 6;
  watch(seen, hop, "hopping");
  // An old pin survives in the yard, but is no longer published to Top yards.
  const sky = fullV12();
  sky.sky = { flights: "o", show: 1 };
  sky.launches.spent[F.ANY_ROCKET] = 2;
  watch(seen, sky, "sky");
  const large = fullV12();
  large.launches.ever[F.ANY_ROCKET] = 2 ** 32 + 1;
  large.launches.spent[F.ANY_ROCKET] = 2 ** 32;
  watch(seen, large, "large-totals");
  const [hx, hz] = xyOf(hop, -3, 4);
  sent(hop, { do: "hop", x: hx, y: hz, reach: 3, item: F.itemName(F.DEADFALL) });
  hop.holders.work[r] = 26;
  watch(seen, hop, "hop-choices");
  const redo = fullV11();
  sent(redo, { do: "undo", entry: redo.history.at(-1)?.id });
  watch(seen, redo, "redo");
  sent(hop, { do: "hop", x: hx, y: hz, pickup: 3 });
  watch(seen, hop, "arm-pickup");
  sent(hop, { do: "hop", x: hx, y: hz, pickup: 4, reach: 0 });
  watch(seen, hop, "arm-ends");
  const early = F.create({ seed: 5 });
  const want = F.untally({ plank: 200, gear: 200 }, 200);
  early.towns = {
    names: ["Saltby"],
    ways: [150],
    orders: [{ n: 2, want, cap: want, limit: 190, last: [F.item("brick")] }],
  };
  early.townHelp = { earned: 800, used: 60 };
  sent(early, { do: "townPickup", town: 0, n: 2, send: true });
  watch(seen, early, "town-help");
  for (const part of PART_CASES) {
    const { y, read } = partYard(part);
    watch(seen, y, `part-${part.name}`, read);
    const { hex } = bytesOf(F.FACTORY.encode(partYard(part, PART_LAND).y));
    seen.saw("cells", part.version ?? F.VERSION, { [`${part.name}: ${hex}`]: 1 });
  }
  // What the Works logs: a plot bought, an order handed over, a story node finished.
  const plotted = F.create({ seed: 5, tier: 5 });
  sawLogs(seen, sent(plotted, buying(plotted, "meadow")), "meadow");
  const board = boardFilled();
  sawLogs(seen, sent(board, { do: "handOver", order: board.board[0]?.id ?? -1 }), "handed");
  const story = F.create({ seed: 1 });
  fillHand(story);
  F.step(story);
  sawLogs(seen, sent(story, { do: "collect" }), "first");
}
