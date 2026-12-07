/**
 * `bun run bake`: bakes the parts of a seed's plan into a folder, each written whole under the name
 * `cache.ts` keeps it by (the versions, the plan's mark, the code's mark, the seed and the part), and
 * skips a part already there under that name. Taken from Outworks' `tools/plans.ts` at `eff89a0`.
 *
 * - `bun run bake [--seed 7] [--into <folder>] [--at-once <n>] [part ...]` bakes the parts named,
 *   or with none named the whole plan: the waters, the base, the far maps (`map-region`,
 *   `map-town`, `map-country`), every town (`town-<n>`), the land kept round the capital (`land-<k>`,
 *   256 pieces) and every stretch (`stretch-<i>-<j>`, 256 of them). The
 *   folder is the repository's `.cache/plans` unless one is given.
 * - `bun tools/bake.ts tested` bakes into `.cache/plans` what `bun run pins` reads, before it runs.
 * - `bun tools/bake.ts mark` prints the plan's mark.
 * - `bun tools/bake.ts check [--seed 14] <folder>` says how many of the plan's parts the folder keeps
 *   for this build (the code's mark as it is here, `codeMark`) and how many files are another build's,
 *   and fails unless it keeps them all: run from the commit that will run, before a folder is copied in
 *   and the country is opened.
 *
 * The base comes first, alone: every other part is made on it, and it says how many towns there are.
 * Then each part is baked in a process of its own, as many at once as `--at-once` says (the
 * machine's processors, at least 2 and at most 8, by default). The stretches go in bands of rows, a
 * process to a band, so that a band reads the land between its stretches once (`held.ts`). The kept
 * land goes last, in bands too, each on a region with the towns it touches laid from their baked parts.
 */
import { existsSync, readdirSync } from "node:fs";
import { availableParallelism } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";

import {
  codeMark,
  keptLand,
  keptMap,
  keptName,
  keptRegion,
  keptStretch,
  keptTown,
  keptWaters,
  PLANS,
  WATERS,
} from "../src/cache.ts";
import {
  Held,
  KEPT_KEYS,
  keptOf,
  MAP_KINDS,
  mapKey,
  partKey,
  REGION,
  STARTER,
  STRETCH,
  touchesKept,
} from "../src/index.ts";

/** The seed of the tests' region. */
export const SEED = 7;

/** The region's maps, by their keys among a seed's parts. */
const MAPS = MAP_KINDS.map(mapKey);
/** Stretches along a side of the region. */
const STRETCHES = REGION / STRETCH;

/** What `bun run pins` reads of the tests' region: its base, its waters, the metropolis's part and the first smaller town's, and the far maps. */
export const TESTED = ["base", WATERS, "town-0", "town-1", ...MAPS] as const;

/** Bakes parts of a seed's plan into a folder in this process, on one region: a stretch's region has nothing but its base laid, and its stretches share one `Held`. */
function make(seed: number, dir: string, parts: readonly string[]): void {
  const keeping = { dir, code: codeMark() };
  const towns = parts.some((part) => part.startsWith("town-"));
  const region = keptRegion(STARTER, seed, keeping, towns);
  let held: Held | null = null;
  let laid = false;
  for (const part of parts) {
    const [is, a = "", b = ""] = part.split("-");
    const map = MAP_KINDS.find((kind) => mapKey(kind) === part);
    const piece = keptOf(part);
    if (piece !== null) {
      laid ||= layKept(seed, region, keeping);
      keptLand(STARTER, region, piece, keeping);
    } else if (part === WATERS) keptWaters(STARTER, seed, keeping);
    else if (map !== undefined) keptMap(STARTER, region, map, keeping);
    else if (is === "town") keptTown(STARTER, region, Number(a), keeping);
    else if (is === "stretch")
      keptStretch(STARTER, region, { i: Number(a), j: Number(b) }, (held ??= new Held(region.land)), keeping);
    else if (part !== "base") throw new Error(`The plan has no part "${part}".`);
  }
}

/**
 * Lays every town the square kept round the capital touches, as a page has them there: each from its
 * baked part, baked first where it is not yet, on a region with its base alone, as `town-<n>` is.
 */
function layKept(seed: number, region: ReturnType<typeof keptRegion>, keeping: { dir: string; code: string }): true {
  const capital = region.layout.towns[0];
  const touching = region.layout.towns.filter((town) => capital !== undefined && touchesKept(capital, town));
  const missing = touching.filter(
    (t) => !existsSync(join(keeping.dir, keptName(STARTER, seed, partKey({ town: t.id }), keeping.code))),
  );
  if (missing.length > 0) {
    const bare = keptRegion(STARTER, seed, keeping, true);
    for (const town of missing) keptTown(STARTER, bare, town.id, keeping);
  }
  for (const town of touching) keptTown(STARTER, region, town.id, keeping);
  return true;
}

/** Every part of a seed's plan, once its base is baked: the base, the waters, the far maps, each town's part (the metropolis's first), and each stretch's, row by row. */
function wholeOf(seed: number, dir: string): string[] {
  const { towns } = keptRegion(STARTER, seed, { dir, code: codeMark() }, false).layout;
  const stretches: string[] = [];
  for (let j = 0; j < STRETCHES; j++) for (let i = 0; i < STRETCHES; i++) stretches.push(partKey({ i, j }));
  return ["base", WATERS, ...MAPS, ...towns.map((town) => partKey({ town: town.id })), ...KEPT_KEYS, ...stretches];
}

/** How many of a seed's plan's parts a folder keeps for this build, how many it lacks, and how many of its files are another build's. */
function checked(seed: number, dir: string): { kept: number; missing: number | null; other: number } {
  const code = codeMark();
  const files = existsSync(dir) ? readdirSync(dir).filter((f) => /^plan-.+\.bin$/.test(f)) : [];
  // The whole plan's names, from its base as this build keeps it: with none, nothing is opened or made here.
  const based = files.includes(keptName(STARTER, seed, "base", code));
  const parts = based ? wholeOf(seed, dir) : [];
  const mine = new Set(parts.map((part) => keptName(STARTER, seed, part, code)));
  const kept = files.filter((f) => mine.has(f)).length;
  const prefix = keptName(STARTER, seed, "", code).replace(/\.bin$/, "");
  return {
    kept,
    missing: based ? parts.length - kept : null,
    other: files.filter((f) => !f.startsWith(prefix)).length,
  };
}

/** The parts not yet baked in a folder. */
const missingOf = (seed: number, dir: string, parts: readonly string[]): string[] =>
  parts.filter((part) => !existsSync(join(dir, keptName(STARTER, seed, part, codeMark()))));

/**
 * The work that bakes some parts, a process to each piece: each part but a stretch on its own, and
 * the stretches in as many bands as processes run at once, each band of stretches that lie
 * together. The bands come last: they take longest.
 */
function jobsOf(parts: readonly string[], atOnce: number): string[][] {
  const banded = (kind: string): string[][] => {
    const of = parts.filter((part) => part.startsWith(kind));
    const each = Math.ceil(of.length / Math.max(1, Math.min(atOnce, of.length)));
    const bands: string[][] = [];
    for (let k = 0; k < of.length; k += each) bands.push(of.slice(k, k + each));
    return bands;
  };
  const alone = parts.filter((part) => !part.startsWith("stretch-") && !part.startsWith("land-"));
  return [...alone.map((part) => [part]), ...banded("stretch-"), ...banded("land-")];
}

/** Bakes parts, a process to each piece of the work, `atOnce` at a time; gives whether every one ended well. */
async function workOut(seed: number, dir: string, parts: readonly string[], atOnce: number): Promise<boolean> {
  const jobs = jobsOf(parts, atOnce);
  /** Bakes the next piece of work not yet taken, and then the next, until none is left. */
  const worker = async (): Promise<boolean> => {
    const job = jobs.shift();
    if (job === undefined) return true;
    const child = Bun.spawn([process.execPath, import.meta.path, "make", String(seed), dir, job.join(",")], {
      stdout: "inherit",
      stderr: "inherit",
    });
    const ok = (await child.exited) === 0;
    return (await worker()) && ok;
  };
  const done = await Promise.all(Array.from({ length: Math.min(atOnce, jobs.length) }, worker));
  return done.every(Boolean);
}

/** How many of something, as words: none where there are none. */
const many = (n: number, one: string, more: string): string[] => (n === 0 ? [] : [`${n} ${n === 1 ? one : more}`]);

/** Some parts as one line says them: those that are one of a kind by name, the towns and the stretches by how many. */
function said(parts: readonly string[]): string {
  const [towns, stretches, kept] = ["town-", "stretch-", "land-"].map(
    (kind) => parts.filter((part) => part.startsWith(kind)).length,
  );
  const rest = parts.filter((part) => !["town-", "stretch-", "land-"].some((kind) => part.startsWith(kind)));
  return [
    ...rest,
    ...many(towns ?? 0, "town", "towns"),
    ...many(kept ?? 0, "kept piece", "kept pieces"),
    ...many(stretches ?? 0, "stretch", "stretches"),
  ].join(", ");
}

/** Bakes the parts named (the whole plan where none is) that are not in the folder yet: the base alone first. Says what it baked and how long it took; gives whether it has them all. */
async function bake(seed: number, dir: string, named: readonly string[], atOnce: number): Promise<boolean> {
  const began = performance.now();
  const first = missingOf(seed, dir, ["base"]);
  if (!(await workOut(seed, dir, first, atOnce))) return false;
  const parts = named.length === 0 ? wholeOf(seed, dir) : named;
  const rest = missingOf(seed, dir, parts);
  // The kept land after the rest: its pieces read the towns' baked parts.
  const kept = rest.filter((part) => keptOf(part) !== null);
  const ok =
    (await workOut(
      seed,
      dir,
      rest.filter((part) => keptOf(part) === null),
      atOnce,
    )) && (await workOut(seed, dir, kept, atOnce));
  const baked = [...first, ...rest.filter((part) => part !== "base")];
  const took = `${((performance.now() - began) / 1000).toFixed(1)} s`;
  const there = parts.filter((part) => !first.includes(part) && !rest.includes(part)).length;
  console.log(
    `seed ${seed}: baked ${baked.length === 0 ? "nothing" : `${said(baked)} in ${took}`} into ${dir}; ${there} of the ${parts.length} parts asked for were there already`,
  );
  return ok;
}

if (import.meta.main) {
  const { values, positionals } = parseArgs({
    args: process.argv.slice(2),
    options: { seed: { type: "string" }, into: { type: "string" }, "at-once": { type: "string" } },
    allowPositionals: true,
  });
  const [verb, ...rest] = positionals;
  const seed = Number(values.seed ?? SEED);
  const dir = values.into ?? PLANS;
  const atOnce = Number(values["at-once"] ?? Math.max(2, Math.min(8, availableParallelism())));
  if (verb === "mark") console.log(STARTER.planMark);
  else if (verb === "check") {
    const where = rest[0] ?? dir;
    const { kept, missing, other } = checked(seed, where);
    const of = missing === null ? "the plan's (no base for this build)" : String(kept + missing);
    console.log(
      `${where}: ${kept} of ${of} parts kept for this build (code ${codeMark()}); ${other} files of another build.`,
    );
    if (missing !== 0) console.log("Not ready: the first start would make what is missing. Bake it at this commit.");
    process.exit(missing === 0 ? 0 : 1);
  } else if (verb === "make") make(Number(rest[0]), rest[1] ?? PLANS, (rest[2] ?? "").split(","));
  else if (verb === "tested") process.exit((await bake(SEED, PLANS, TESTED, atOnce)) ? 0 : 1);
  else process.exit((await bake(seed, dir, positionals, atOnce)) ? 0 : 1);
}
