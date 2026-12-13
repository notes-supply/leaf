/**
 * The rules at a git ref against the rules in the working tree, over a folder of yards: one command
 * proves that the old code and the new do the same to every yard (`exact.ts` says what is compared).
 *
 *     bun review/against.ts <ref> <folder>    public fixtures, detailed differences
 *     bun review/against.ts <ref> <folder> --private    ordinals and deltas, require every yard on both sides
 *     bun review/against.ts <ref> --ours      the repository's own: staged, written and frozen yards
 *
 * The ref's code is exported to a folder of its own under `TMPDIR`, its packages installed there from
 * the lockfile, and this checkout's `exact.ts` copied beside its rules, so both sides record alike;
 * both record at once, and the two recordings are compared. Exits 1 on any difference. Everything it
 * wrote, the recordings too, is deleted at the end, unless `--keep` is given.
 *
 * `--ours` writes, with the working tree's rules, every staged yard the goldens run on (`YARDS`, in
 * `golden.ts`), every yard row the writer cases stored (`golden/stored/`), and every frozen save
 * (`test/saves/`). CI runs it against the pull request's base.
 */
import { copyFileSync, cpSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import * as F from "../src/index.ts";
import { compare, gate, inWords, newerIn, yardsIn, yardText } from "./exact.ts";
import { YARDS } from "./golden.ts";

const factory = join(import.meta.dir, "..");
const root = join(factory, "..", "..");

/** Runs a command to its end; throws with what it said if it fails. */
function run(cmd: string[], cwd: string): string {
  const done = Bun.spawnSync(cmd, { cwd, stdout: "pipe", stderr: "pipe" });
  if (done.exitCode !== 0) throw new Error(`${cmd.join(" ")} failed:\n${done.stderr.toString()}`);
  return done.stdout.toString();
}

/** The code at `ref`, exported to `to` with its packages installed and this `exact.ts` beside its rules. */
function exported(ref: string, to: string, quiet: boolean): void {
  const sha = run(["git", "rev-parse", "--verify", `${ref}^{commit}`], root).trim();
  const tar = join(to, "..", "rules.tar");
  run(["git", "archive", "--format=tar", "-o", tar, sha], root);
  mkdirSync(to);
  run(["tar", "-xf", tar, "-C", to], root);
  rmSync(tar);
  run([process.execPath, "install", "--frozen-lockfile", "--ignore-scripts"], to);
  copyFileSync(join(factory, "review", "exact.ts"), join(to, "packages", "factory", "review", "exact.ts"));
  if (!quiet) console.log(`${ref} is ${sha.slice(0, 8)}`);
}

/** Writes the repository's own yards to a folder, one text a file. */
export function ours(to: string): number {
  mkdirSync(to, { recursive: true });
  let n = 0;
  const put = (name: string, text: string): void => {
    writeFileSync(join(to, `${name}.json`), text);
    n++;
  };
  for (const [name, make] of YARDS) put(`staged-${name.replaceAll(" ", "-")}`, F.FACTORY.encode(make()));
  const stored = join(factory, "review", "golden", "stored");
  for (const f of readdirSync(stored).filter((name) => name.startsWith("yard-")))
    put(`stored-${f.replace(/\.json$/, "")}`, yardText(join(stored, f)));
  const saves = join(factory, "test", "saves");
  for (const f of readdirSync(saves)) put(`save-${f.replace(/\.json$/, "")}`, yardText(join(saves, f)));
  // The land records the stored yards name, beside them (`landsBeside`).
  cpSync(join(factory, "review", "golden", "lands"), join(to, "lands"), { recursive: true });
  return n;
}

/** Records a folder with the `exact.ts` under `factoryAt`, into a file. */
async function recorded(factoryAt: string, folder: string, out: string, quiet: boolean): Promise<void> {
  const rec = Bun.spawn(
    [process.execPath, join(factoryAt, "review", "exact.ts"), "record", folder, ...(quiet ? ["--private"] : [])],
    {
      cwd: factoryAt,
      stdout: Bun.file(out),
      stderr: quiet ? "ignore" : "inherit",
    },
  );
  if ((await rec.exited) !== 0) throw new Error(`recording with ${factoryAt} failed`);
}

async function main(ref: string, where: string, keep: boolean, quiet: boolean): Promise<number> {
  const started = performance.now();
  const work = mkdtempSync(join(process.env.TMPDIR ?? tmpdir(), "exact-"));
  try {
    const folder = where === "--ours" ? join(work, "yards") : resolve(where);
    if (where === "--ours") console.log(`${ours(folder)} of the repository's own yards`);
    const old = join(work, "rules");
    exported(ref, old, quiet);
    const [a, b] = [join(work, "old.txt"), join(work, "new.txt")];
    await Promise.all([
      recorded(join(old, "packages", "factory"), folder, a, quiet),
      recorded(factory, folder, b, quiet),
    ]);
    const [left, right] = [await Bun.file(a).text(), await Bun.file(b).text()];
    if (quiet) {
      const result = gate(
        yardsIn(folder).map(({ yard }) => yard),
        left,
        right,
      );
      console.log(JSON.stringify(result));
      return result.passed ? 0 : 1;
    }
    const apart = compare(left, right);
    for (const d of apart) console.log(inWords(d));
    // A yard kept by a version the ref's rules do not know (the new version's writer case) has nothing to compare.
    const newer = newerIn(left, right);
    if (newer.length > 0) console.log(`not compared, newer than one side's rules: ${newer.join(", ")}`);
    const yards = yardsIn(folder).length;
    const secs = ((performance.now() - started) / 1000).toFixed(0);
    console.log(`${ref} against the working tree, ${yards} yards: ${apart.length} differences (${secs} s)`);
    return apart.length === 0 ? 0 : 1;
  } finally {
    if (keep) console.log(`kept in ${work}`);
    else rmSync(work, { recursive: true, force: true });
  }
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const quiet = args.includes("--private");
  const [ref, where] = args.filter((a) => a !== "--keep" && a !== "--private");
  if (!ref || !where || (quiet && (args.includes("--keep") || where === "--ours"))) {
    console.error("bun review/against.ts <ref> <folder | --ours> [--keep | --private]");
    process.exit(2);
  }
  try {
    process.exitCode = await main(ref, where, args.includes("--keep"), quiet);
  } catch (error) {
    if (!quiet) throw error;
    console.log(JSON.stringify({ passed: false, incomplete: true }));
    process.exitCode = 1;
  }
}
