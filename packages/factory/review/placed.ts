/**
 * The placed check (`docs/COUNTRY.md`, section 9), the second kind of `exact.ts`: each yard is run an
 * hour on the guild land, and placed on a land of its own (`placeOn`) and run the same hour; the two
 * are equal in the ticks run, till, sold, paid, the Coins the chore moved, the goals, the board's
 * orders, each plot of the stamp's state, price and smog, and every piece and what it holds, every
 * redwood felled and every piece of a plan of the whole yard, tile for tile through the offset from
 * the yard plot's corner.
 *
 *     bun review/exact.ts placed <folder>              each yard placed on a land of its stamp
 *     bun review/exact.ts placed <folder> --without 2  each that has reached past the first ring, on a
 *                                                      land without two unbought plots of its stamp
 *     bun review/exact.ts placed --ours                the repository's own yards (`against.ts`)
 *
 * Until site lands exist the land is made here (`sited.ts`): the guild land out to the furthest ring
 * the yard has reached (a plot owned, cleared, being cleared or smoggy there), laid at (90, 80) in a
 * land of 330 by 290 tiles with irregular plots round it. Exits 1 on any difference, or a yard that
 * is refused.
 */
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { fromBase64 } from "../src/bytes.ts";
import { unpackCells } from "../src/cells.ts";
import * as F from "../src/index.ts";
import { ours } from "./against.ts";
import { anHour, type Difference, fieldsApart, forgetting, inWords, type Line, yardsIn, yardText } from "./exact.ts";
import { sitedLand } from "./sited.ts";

/** The review land a yard is placed on: its size, and where the stamp's box lies on it. */
const SIZE = { w: 330, h: 290, at: [90, 80] as const, cell: 26 };

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => typeof v === "object" && v !== null && !Array.isArray(v);

/** The plots a yard holds anything of: owns, has cleared, is clearing, or has smog on. */
const held = (y: F.Yard): F.Plot[] =>
  y.land.plots.flatMap((p) =>
    y.plots.includes(p.plot) ||
    y.cleared.includes(p.plot) ||
    y.clearing?.plot === p.plot ||
    (y.smog.level[p.plot] ?? 0) > 0 ||
    (y.smog.made[p.plot] ?? 0) > 0
      ? [p.plot]
      : [],
  );

/** The furthest ring of the guild land a yard has reached: 1 at least, the homestead. */
export const ringOf = (y: F.Yard): number => Math.max(1, ...held(y).map((p) => y.land.plots[p]?.ring ?? 1));

/** `n` plots of a yard's stamp it holds nothing of, from its furthest ring inward (never the first): those a land may leave out. */
export function unbought(y: F.Yard, n: number): string[] {
  const ring = ringOf(y);
  const mine = new Set(held(y));
  return y.land.plots
    .filter((p) => p.ring >= 2 && p.ring <= ring && !mine.has(p.plot))
    .toSorted((a, b) => b.ring - a.ring || a.plot - b.plot)
    .slice(0, n)
    .map((p) => p.id);
}

/** A tile as far east and south of the yard plot's corner as `i` is on `land`. */
const fromCorner = (land: F.Land, i: number): string =>
  `${(i % land.w) - land.origin[0]},${Math.floor(i / land.w) - land.origin[1]}`;

/** A yard after its hour, as the placed check compares it: every tile as its offset from the yard plot's corner, the stamp's plots by id. */
function sameLine(yard: string, y: F.Yard, ids: readonly string[], hour: { ran: number; coins: unknown[] }): Line {
  const { land } = y;
  const rec: unknown = JSON.parse(F.encode(y));
  if (!isRec(rec)) throw new Error("a yard that is no record");
  const bytes = typeof rec.cells === "string" ? fromBase64(rec.cells) : null;
  const cells = bytes ? unpackCells(bytes, land.w * land.h) : null;
  const pieces = (Array.isArray(cells) ? cells : []).map(
    ({ tile, ...rest }) => `${fromCorner(land, tile)} ${JSON.stringify(rest)}`,
  );
  const plans = y.blueprints.flatMap((b) =>
    b?.whole
      ? F.piecesOf(b.pieces).map(
          ({ x, y: z, ...rest }) => `${x - land.origin[0]},${z - land.origin[1]} ${JSON.stringify(rest)}`,
        )
      : [],
  );
  const felled = land.trees.flatMap((tiles, t) => (y.felled[t] === 1 ? [fromCorner(land, tiles[0] ?? 0)] : []));
  const plots = ids.map((id) => {
    const p = F.plotNamed(land, id);
    return p === null
      ? [id, null]
      : [id, F.plotState(y, p).state, F.plotPrice(y, p), y.smog.level[p] ?? 0, y.smog.made[p] ?? 0];
  });
  return {
    yard,
    ran: hour.ran,
    tick: rec.tick,
    till: rec.till,
    sold: rec.sold,
    paid: rec.paid,
    coins: hour.coins,
    done: rec.done,
    board: rec.board,
    plots,
    pieces: pieces.toSorted(),
    felled: felled.toSorted(),
    plans: plans.toSorted(),
  };
}

/** The review land a yard on the guild land is placed on: its stamp out to the furthest ring it reached, without the plots named. */
export const placedLand = (y: F.Yard, without: readonly string[] = []): { land: F.Land; text: string } =>
  sitedLand({ ...SIZE, ring: ringOf(y), without });

/**
 * A yard on the guild land, and placed on a land of its stamp (without some unbought plots of it;
 * or `on`, a land given, such as the one Leaf made for a site the yard took), each run an hour;
 * every difference, or why it was refused.
 */
export function placedDifferences(yard: string, text: string, without = 0, on?: F.Land): Difference[] {
  const kept = forgetting(text);
  const guild = F.decode(kept);
  const twin = F.decode(kept);
  if (!guild || !twin) return [];
  const out = without > 0 ? unbought(guild, without) : [];
  if (without > 0 && (ringOf(guild) < 2 || out.length < without)) return [];
  const land = on ?? placedLand(guild, out).land;
  const did = F.placeOn(twin, land);
  if ("refused" in did) return [{ yard, field: "(placed)", a: "placed", b: did.refused }];
  const ids = land.plots.filter((p) => F.LAND.plots.some((q) => q.id === p.id)).map((p) => p.id);
  const [a, b] = [anHour(guild), anHour(did.yard)];
  if ("refused" in a || "refused" in b) return [{ yard, field: "(hour)", a: JSON.stringify(a), b: JSON.stringify(b) }];
  return fieldsApart(sameLine(yard, a.y, ids, a), sameLine(yard, b.y, ids, b));
}

/**
 * A yard moved (`docs/COUNTRY.md` 8, moving a home): placed on `first`, then moved to `second`,
 * against the same yard placed straight on `second`. The two are kept alike (every field and tile,
 * the kept text whole), and each run an hour, equal in all the placed check compares; every
 * difference, or why one was refused.
 */
export function movedDifferences(yard: string, text: string, first: F.Land, second: F.Land): Difference[] {
  const kept = forgetting(text);
  const [straight, via] = [F.decode(kept), F.decode(kept)];
  if (!straight || !via) return [];
  const direct = F.placeOn(straight, second);
  const placed = F.placeOn(via, first);
  const moved = "refused" in placed ? placed : F.placeOn(placed.yard, second);
  if ("refused" in direct || "refused" in moved)
    return [{ yard, field: "(moved)", a: JSON.stringify(direct), b: JSON.stringify(moved) }];
  if (F.encode(direct.yard) !== F.encode(moved.yard))
    return [{ yard, field: "(kept)", a: "placed straight", b: "moved" }];
  const ids = second.plots.filter((p) => F.LAND.plots.some((q) => q.id === p.id)).map((p) => p.id);
  const [a, b] = [anHour(direct.yard), anHour(moved.yard)];
  if ("refused" in a || "refused" in b) return [{ yard, field: "(hour)", a: JSON.stringify(a), b: JSON.stringify(b) }];
  return fieldsApart(sameLine(yard, a.y, ids, a), sameLine(yard, b.y, ids, b));
}

/** Runs the placed check on each yard of a folder, a process each, `jobs` at a time; every difference, by yard. */
export async function placedAll(folder: string, without: number, jobs: number): Promise<Difference[]> {
  const yards = yardsIn(folder);
  const found: Difference[][] = [];
  let next = 0;
  const worker = async (): Promise<void> => {
    const k = next++;
    const one = yards[k];
    if (!one) return;
    const run = Bun.spawn([process.execPath, import.meta.path, "one", one.yard, one.file, String(without)], {
      stdout: "pipe",
    });
    const [out, code] = await Promise.all([new Response(run.stdout).text(), run.exited]);
    if (code !== 0) throw new Error(`${one.yard} stopped the placed check (exit ${code})`);
    const v: unknown = JSON.parse(out);
    found[k] = Array.isArray(v) ? v.filter((d): d is Difference => isRec(d) && typeof d.yard === "string") : [];
    return worker();
  };
  await Promise.all(Array.from({ length: Math.min(jobs, yards.length) }, worker));
  return found.flat();
}

if (import.meta.main) {
  const [how, yard = "", file = "", without = "0"] = process.argv.slice(2);
  if (how === "one") process.stdout.write(JSON.stringify(placedDifferences(yard, yardText(file), Number(without))));
  else console.error("bun review/exact.ts placed <folder> [--without n]");
}

/** Runs the placed check over a folder, or with `--ours` the repository's own yards (`against.ts`), and says what it found; 1 for any difference. */
export async function placedOver(where: string, without: number, jobs: number): Promise<number> {
  const work = where === "--ours" ? mkdtempSync(join(process.env.TMPDIR ?? tmpdir(), "placed-")) : null;
  try {
    const folder = work ? join(work, "yards") : where;
    if (work) ours(folder);
    const found = await placedAll(folder, without, jobs);
    for (const d of found) console.log(inWords(d));
    const yards = yardsIn(folder).length;
    console.log(found.length === 0 ? `${yards} yards placed, no difference` : `${found.length} differences`);
    return found.length === 0 ? 0 : 1;
  } finally {
    if (work) rmSync(work, { recursive: true, force: true });
  }
}
