/**
 * Proof that a change to the rules changed nothing a yard does: every
 * yard in a folder is read, woken, run on for an hour and written back, by the rules checked out
 * beside this file, and what it came to is written down as one line; two such recordings are then
 * compared field by field.
 *
 *     bun review/exact.ts record <folder> > a.txt    a line for each yard in the folder
 *     bun review/exact.ts compare a.txt b.txt        each difference by yard and field; exits 1 on any
 *
 * `review/against.ts` does both for the rules at a git ref and the working tree's, in one command.
 * This file imports nothing but the rules' own index: `FACTORY` (the game as Leaf plays it) and the
 * two functions that say where a plot stands (`plotState`, `plotPrice`), so the same file records with
 * any version of the rules it is copied beside.
 *
 * A yard is a file holding its stored text, or a stored row (`{ "text": ... }`), named for it: use unrelated
 * sequence numbers for private yards. The land records the yards name (a yard on a land
 * of its own, and a player's outposts) are in a folder `lands` beside them, each named by its id. Its line holds what the yard came to and never its
 * text: the check number read and after the hour, its tick, till and earnings, the Coins the command
 * moved, the goals done, the orders on the board, each plot of its land by name
 * with where it stands (owned, for sale, not yet) and its price, which an hour of ticks never asks,
 * the same of each outpost by its site for a player with outposts, and a SHA-256 of the text it is
 * written back as. A yard the rules do not read has a line saying so.
 *
 * Each yard is run as Leaf would run it the moment its owner came back, with Leaf's clock fixed at the
 * moment the yard's tick stands for (its `at`), so nothing depends on when the check is run:
 * `advance`, then the page's once-a-minute chore, `collect`, which every yard may do and which wakes
 * a yard that stands still (`seen`), then `advance` again, an hour (36,000 ticks) on.
 *
 * Undo's history is let go before the yard is read (`forgetting`). It is kept stamped with a hash of
 * the rules' every module (`stampOf`), so new rules never read it: the rules a change replaces would
 * keep it and the new ones drop it, for any change at all, even to a comment. Leaf drops it on the
 * deploy that brings a change, so dropping it on both sides is what really happens.
 *
 * Only one kind of check is written now, `unchanged`: the same yard by two versions of the rules.
 * A check is what it records of a yard (`line`) and how it compares two lines of a yard (`differ`),
 * so the check of a yard placed on other land, compared tile by tile through a mapping of tiles, is
 * another `Check` beside it.
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { basename, dirname, join } from "node:path";

import type { Ctx } from "@sequoia-leaf/core";

import * as F from "../src/index.ts";

/** An hour of the yard's time. */
export const TICKS = 36_000;

/** One yard's line, by field. `yard` names it. */
export type Line = Readonly<Record<string, unknown>> & { readonly yard: string };

/** A field in which two lines of one yard differ, with each side as JSON. */
export interface Difference {
  readonly yard: string;
  readonly field: string;
  readonly a: string;
  readonly b: string;
}

/** A kind of check: what it records of a yard, and each field two lines of one yard differ in. */
export interface Check {
  readonly name: string;
  readonly line: (yard: string, text: string, lands?: F.Lands) => Line;
  readonly differ: (a: Line, b: Line) => Difference[];
}

const ctxAt = (now: number): Ctx => ({
  now,
  player: { id: "00000000-0000-4000-8000-0000000e7ac7", guest: false },
  seed: 1,
  room: 1e12,
  awards: [],
  postcards: {},
});

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => typeof v === "object" && v !== null && !Array.isArray(v);

/** A yard's stored text, from a file of the text or of a stored row. */
export function yardText(file: string): string {
  const text = readFileSync(file, "utf8");
  const raw: unknown = JSON.parse(text);
  return isRec(raw) && !("v" in raw) && typeof raw.text === "string" ? raw.text : text;
}

/** The land records kept in a folder `lands` beside a yard's file, by id (each file named by its id); none where there is no such folder. */
export function landsBeside(file: string): F.Lands {
  const folder = join(dirname(file), "lands");
  const lands = new Map<string, F.Land>();
  for (const f of existsSync(folder) ? readdirSync(folder) : []) {
    const id = f.replace(/\.txt$/, "");
    const land = F.landFromRecord(readFileSync(join(folder, f), "utf8"), id);
    if (land) lands.set(id, land);
  }
  return lands;
}

/** The yards of a folder, in name order: each file's name without its extension, and its text. */
export const yardsIn = (folder: string): { yard: string; file: string }[] =>
  readdirSync(folder)
    .filter((f) => f.endsWith(".json") || f.endsWith(".txt"))
    .toSorted()
    .map((f) => ({ yard: basename(f).replace(/\.(json|txt)$/, ""), file: join(folder, f) }));

const sha256 = (text: string): string => new Bun.CryptoHasher("sha256").update(text).digest("hex");

/** A yard's stored text without its Undo history, which no other rules read; text that is not a record as it is. */
export function forgetting(text: string): string {
  const raw: unknown = JSON.parse(text);
  if (!isRec(raw) || !("history" in raw)) return text;
  const { history: _history, stamp: _stamp, ...rest } = raw;
  return JSON.stringify(rest);
}

/** A yard woken and run on an hour (`anHour`): it, the ticks it ran, the chore's Coins moved, and its check read and after. */
export interface Hour {
  readonly y: F.Yard;
  readonly ran: number;
  readonly coins: unknown[];
  readonly read: number | null;
  readonly check: number | null;
}

/** A yard woken by the chore and run on an hour, as Leaf would the moment its owner came back; or what refused the chore. */
export function anHour(yard: F.Yard): Hour | { readonly refused: string } {
  const start = ctxAt(yard.at);
  const from = yard.tick;
  const read = F.FACTORY.answer?.(yard, start).check ?? null;
  const y = F.FACTORY.advance(yard, start);
  const c = F.FACTORY.command({ do: "collect", tick: y.tick, id: "exact" });
  if (!c) throw new Error("the wire does not read a collect");
  const done = F.FACTORY.apply(y, c, start);
  if ("refused" in done) return { refused: done.refused };
  const end = ctxAt(y.at + (TICKS + F.LEAD) * F.TICK_MS);
  const after = F.FACTORY.advance(done.state, end);
  return {
    y: after,
    ran: after.tick - from,
    coins: (done.coins ?? []).map((m) => [m.amount, m.reason, m.key, m.free === true]),
    read,
    check: F.FACTORY.answer?.(after, end).check ?? null,
  };
}

/** Each outpost of a player as a line has it: its site and its plots, as the home's. */
function outpostsOf(y: F.Yard): Rec {
  // Rules before outposts have none: the line is as it was.
  const outposts: readonly F.Yard[] = y.outposts ?? [];
  if (outposts.length === 0) return {};
  return {
    outposts: outposts.map((o) => ({
      site: o.site,
      land: o.land.plots.map((p) => [p.name, F.plotState(o, p.plot).state, F.plotPrice(o, p.plot)]),
    })),
  };
}

/**
 * A yard read on the lands given, woken by the chore, run on an hour, and written back; what it came
 * to. A yard these rules leave as a newer Leaf's (`keptLater`: one kept by a version past theirs, the
 * new version's own writer case among the repository's yards) has a line saying so, and nothing else.
 */
function unchangedLine(yard: string, text: string, lands: F.Lands = new Map()): Line {
  if (F.keptLater(text)) return { yard, newer: true };
  const read = F.FACTORY.decode(forgetting(text), lands);
  if (!read) return { yard, read: null };
  const hour = anHour(read);
  if ("refused" in hour) return { yard, refused: hour.refused };
  const { y } = hour;
  const kept = F.FACTORY.encode(y);
  const rec: unknown = JSON.parse(kept);
  const at = (k: string): unknown => (isRec(rec) ? (rec[k] ?? null) : null);
  return {
    yard,
    read: hour.read,
    check: hour.check,
    ran: hour.ran,
    tick: at("tick"),
    till: at("till"),
    sold: at("sold"),
    paid: at("paid"),
    coins: hour.coins,
    done: at("done"),
    board: at("board"),
    land: y.land.plots.map((p) => [p.name, F.plotState(y, p.plot).state, F.plotPrice(y, p.plot)]),
    ...outpostsOf(y),
    text: sha256(kept),
  };
}

const json = (v: unknown): string => JSON.stringify(v) ?? "undefined";

/** Each field of either line whose values are not the same. */
export function fieldsApart(a: Line, b: Line): Difference[] {
  const fields = [...new Set([...Object.keys(a), ...Object.keys(b)])];
  return fields.flatMap((field) => {
    const [x, z] = [json(a[field]), json(b[field])];
    return x === z ? [] : [{ yard: a.yard, field, a: x, b: z }];
  });
}

/** The same yard by two versions of the rules: every field the same. */
export const UNCHANGED: Check = { name: "unchanged", line: unchangedLine, differ: fieldsApart };
export const CHECKS: readonly Check[] = [UNCHANGED];

/** A recording as text: the check's name, then a line of JSON a yard. */
export const recording = (check: Check, lines: readonly Line[]): string =>
  [`# ${check.name} ${TICKS}`, ...lines.map((l) => JSON.stringify(l))].join("\n") + "\n";

/** A recording read back: its check and its lines by yard. */
export function readRecording(text: string): { check: Check; lines: Map<string, Line> } {
  const [head = "", ...rest] = text.split("\n").filter((l) => l !== "");
  const [, name, ticks] = head.split(" ");
  const check = CHECKS.find((c) => c.name === name);
  if (!check || Number(ticks) !== TICKS) throw new Error(`not a recording of a check this file knows: ${head}`);
  const lines = new Map<string, Line>();
  for (const l of rest) {
    const v: unknown = JSON.parse(l);
    if (!isRec(v) || typeof v.yard !== "string") throw new Error(`not a yard's line: ${l.slice(0, 80)}`);
    if (lines.has(v.yard)) throw new Error("duplicate yard in recording");
    lines.set(v.yard, { ...v, yard: v.yard });
  }
  return { check, lines };
}

/** The yards either recording's rules left as a newer Leaf's (`unchangedLine`): no two lines of them to compare. */
export function newerIn(a: string, b: string): string[] {
  const [x, z] = [readRecording(a), readRecording(b)];
  return [...new Set([...x.lines.keys(), ...z.lines.keys()])]
    .filter((yard) => x.lines.get(yard)?.["newer"] === true || z.lines.get(yard)?.["newer"] === true)
    .toSorted();
}

/** Every difference between two recordings, by yard: a yard in one alone is one too; a yard either's rules left as newer is none (`newerIn`). */
export function compare(a: string, b: string): Difference[] {
  const [x, z] = [readRecording(a), readRecording(b)];
  if (x.check !== z.check) throw new Error(`a recording of ${x.check.name} against one of ${z.check.name}`);
  const yards = [...new Set([...x.lines.keys(), ...z.lines.keys()])].toSorted();
  return yards.flatMap((yard) => {
    const [l, r] = [x.lines.get(yard), z.lines.get(yard)];
    if (!l || !r) return [{ yard, field: "(yard)", a: l ? "there" : "missing", b: r ? "there" : "missing" }];
    if (l["newer"] === true || r["newer"] === true) return [];
    return x.check.differ(l, r);
  });
}

/** Private gates require evidence for every input, even if both versions skipped the same yard. */
export function gate(expected: readonly string[], a: string, b: string) {
  const yards = expected.length;
  const [left, right] = [readRecording(a), readRecording(b)];
  if (new Set(expected).size !== yards || left.lines.size !== yards || right.lines.size !== yards)
    throw new Error("recording size mismatch");
  let compared = 0;
  let newer = 0;
  let unreadable = 0;
  let differences = 0;
  const changes: { ordinal: number; field: string; delta?: number }[] = [];
  for (const [index, name] of expected.entries()) {
    const l = left.lines.get(name);
    const r = right.lines.get(name);
    if (!l || !r) throw new Error("recording incomplete");
    if (l.newer || r.newer) newer++;
    else if (l.ran !== TICKS || r.ran !== TICKS || !l.text || !r.text) unreadable++;
    else {
      compared++;
      const apart = left.check.differ(l, r);
      if (apart.length) differences++;
      for (const { field } of apart) {
        const before = l[field];
        const after = r[field];
        const delta = typeof before === "number" && typeof after === "number" ? after - before : undefined;
        changes.push({ ordinal: index + 1, field, ...(delta === undefined ? {} : { delta }) });
      }
    }
  }
  return {
    yards,
    compared,
    newer,
    unreadable,
    differences,
    changes,
    passed: yards > 0 && compared === yards && differences === 0,
  };
}

const cut = (s: string): string => (s.length > 160 ? `${s.slice(0, 157)}...` : s);
export const inWords = (d: Difference): string => `${d.yard} ${d.field}: ${cut(d.a)} | ${cut(d.b)}`;

/** One yard's line, made in a process of its own. */
async function lineApart(yard: string, file: string): Promise<Line> {
  const run = Bun.spawn([process.execPath, import.meta.path, "one", yard, file], { stdout: "pipe" });
  const [out, code] = await Promise.all([new Response(run.stdout).text(), run.exited]);
  const v: unknown = code === 0 ? JSON.parse(out) : null;
  if (!isRec(v)) throw new Error(`${yard} stopped the check (exit ${code})`);
  return { ...v, yard };
}

/** Runs the check on each yard of a folder, `jobs` at a time; the lines in the folder's order. */
async function record(folder: string, jobs: number): Promise<Line[]> {
  // Start the biggest saves together. Starting a busy factory last leaves
  // the other worker idle for most of that factory's hour.
  const queue = yardsIn(folder)
    .map(({ yard, file }, index) => ({ yard, file, index, size: statSync(file).size }))
    .toSorted((a, b) => b.size - a.size);
  const lines: Line[] = [];
  let next = 0;
  const worker = async (): Promise<void> => {
    const one = queue[next++];
    if (!one) return;
    lines[one.index] = await lineApart(one.yard, one.file);
    return worker();
  };
  await Promise.all(Array.from({ length: Math.min(jobs, queue.length) }, worker));
  return lines;
}

const JOBS = Math.max(1, Math.min(16, navigator.hardwareConcurrency - 1));

if (import.meta.main) {
  const [how, x = "", z = ""] = process.argv.slice(2);
  if (how === "gate") {
    try {
      const after = process.argv[5];
      if (!after) throw new Error();
      const result = gate(
        yardsIn(x).map(({ yard }) => yard),
        readFileSync(z, "utf8"),
        readFileSync(after, "utf8"),
      );
      console.log(JSON.stringify(result));
      process.exitCode = result.passed ? 0 : 1;
    } catch {
      console.log(JSON.stringify({ passed: false, incomplete: true }));
      process.exitCode = 1;
    }
  } else if (how === "one") {
    process.stdout.write(JSON.stringify(UNCHANGED.line(x, yardText(z), landsBeside(z))));
  } else if (how === "record" && x) {
    const jobs = z === "--private" ? (process.argv[5] === "--pair" ? 2 : 1) : JOBS;
    process.stdout.write(recording(UNCHANGED, await record(x, jobs)));
  } else if (how === "compare" && x && z) {
    const apart = compare(readFileSync(x, "utf8"), readFileSync(z, "utf8"));
    for (const d of apart) console.log(inWords(d));
    const yards = readRecording(readFileSync(x, "utf8")).lines.size;
    console.log(apart.length === 0 ? `${yards} yards, no difference` : `${apart.length} differences`);
    process.exit(apart.length === 0 ? 0 : 1);
  } else if (how === "placed" && x) {
    // The second kind (`placed.ts`), loaded only here: it reads rules an older Leaf's tree lacks.
    const { placedOver } = await import("./placed.ts");
    const without = process.argv.includes("--without") ? Number(process.argv.at(-1)) : 0;
    process.exit(await placedOver(x, without, JOBS));
  } else {
    console.error(
      "bun review/exact.ts record <folder> [--private [--pair]] | gate <folder> <a> <b> | compare <a> <b> | placed <folder> [--without n]",
    );
    process.exit(2);
  }
}
