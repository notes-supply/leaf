import {
  cpSync,
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const ROOT = join(import.meta.dir, "..", "..", "..");

export type Counts = Record<string, Record<string, number>>;

export interface Change {
  readonly group: string;
  readonly key: string;
  readonly was: number;
  readonly now: number;
}

export type Rekey = (group: string, key: string, moved: (path: string) => string) => readonly [string, string];
export const byWord: Rekey = (group, key, moved) => [group, key.split(" ").map(moved).join(" ")];

const keysOf = (a: Counts, b: Counts): [string, string][] => {
  const all = new Set<string>();
  for (const counts of [a, b])
    for (const [group, keys] of Object.entries(counts))
      for (const key of Object.keys(keys)) all.add(`${group}\0${key}`);
  return [...all].toSorted().map((both) => {
    const [group = "", key = ""] = both.split("\0");
    return [group, key];
  });
};

export function compare(held: Counts, now: Counts): { worse: Change[]; better: Change[] } {
  const worse: Change[] = [];
  const better: Change[] = [];
  for (const [group, key] of keysOf(held, now)) {
    const was = held[group]?.[key] ?? 0;
    const is = now[group]?.[key] ?? 0;
    if (is > was) worse.push({ group, key, was, now: is });
    else if (is < was) better.push({ group, key, was, now: is });
  }
  return { worse, better };
}

export function withMoves(counts: Counts, renamed: ReadonlyMap<string, string>, rekey: Rekey = byWord): Counts {
  const to = (path: string): string => renamed.get(path) ?? path;
  const out: Counts = {};
  for (const [group, keys] of Object.entries(counts))
    for (const [key, n] of Object.entries(keys)) {
      const [g, k] = rekey(group, key, to);
      count(out, g, k, n);
    }
  return out;
}

export function lowered(baseline: Counts, now: Counts): Counts {
  const out: Counts = {};
  for (const [group, keys] of Object.entries(baseline))
    for (const [key, was] of Object.entries(keys)) {
      const is = Math.min(was, now[group]?.[key] ?? 0);
      if (is > 0) (out[group] ??= {})[key] = is;
    }
  return out;
}

export function count(counts: Counts, group: string, key: string, by = 1): void {
  const keys = (counts[group] ??= {});
  keys[key] = (keys[key] ?? 0) + by;
}

const git = (...args: string[]) => Bun.spawnSync(["git", ...args], { cwd: ROOT, stdout: "pipe", stderr: "pipe" });

export function baseCommit(): string | null {
  const pull = process.env.GITHUB_ACTIONS === "true" && process.env.ACT === undefined && process.env.GITHUB_BASE_REF;
  const base = git("merge-base", "HEAD", pull ? "HEAD^1" : "origin/main");
  const sha = base.stdout.toString().trim();
  return base.exitCode === 0 && git("cat-file", "-e", `${sha}^{tree}`).exitCode === 0 ? sha : null;
}

function baseOr(name: string): string | null {
  const sha = baseCommit();
  if (sha === null)
    console.error(
      `The ${name} check holds its counts to origin/main, and cannot read it: \`git fetch origin main\`, then run it again.`,
    );
  return sha;
}

export function renamesSince(base: string): Map<string, string> {
  const out = git("diff", "-M", "--name-status", "-z", base);
  if (out.exitCode !== 0) throw new Error(`git diff -M ${base}: ${out.stderr.toString()}`);
  const words = out.stdout.toString().split("\0");
  const renamed = new Map<string, string>();
  for (let i = 0; i < words.length; i++) {
    const status = words[i] ?? "";
    if (status.startsWith("R")) {
      renamed.set(words[i + 1] ?? "", words[i + 2] ?? "");
      i += 2;
    } else if (status.startsWith("C")) i += 2;
    else i += 1;
  }
  return renamed;
}

const MANIFESTS = ["bun.lock", "package.json", "apps/*/package.json", "packages/*/package.json"];
const manifestsAt = (at: string): string =>
  MANIFESTS.flatMap((pattern) => [...new Bun.Glob(pattern).scanSync({ cwd: at })].toSorted())
    .map((f) => `${f}\0${readFileSync(join(at, f), "utf8")}`)
    .join("\0");

async function inTree<T>(sha: string, use: (at: string) => T | Promise<T>): Promise<T> {
  const at = mkdtempSync(join(tmpdir(), "leaf-base-"));
  try {
    const archive = Bun.spawn(["git", "archive", "--format=tar", sha], { cwd: ROOT, stdout: "pipe" });
    const tar = Bun.spawn(["tar", "-x", "-C", at], { stdin: archive.stdout, stderr: "pipe" });
    if ((await archive.exited) !== 0 || (await tar.exited) !== 0) throw new Error(`could not read the tree of ${sha}`);
    if (manifestsAt(at) === manifestsAt(ROOT)) {
      symlinkSync(join(ROOT, "node_modules"), join(at, "node_modules"));
      for (const folder of ["apps", "packages"])
        for (const w of existsSync(join(ROOT, folder)) ? readdirSync(join(ROOT, folder)) : []) {
          const from = join(ROOT, folder, w, "node_modules");
          if (existsSync(from) && existsSync(join(at, folder, w)))
            cpSync(from, join(at, folder, w, "node_modules"), { recursive: true, verbatimSymlinks: true });
        }
    } else {
      const install = Bun.spawn([process.execPath, "install", "--frozen-lockfile"], {
        cwd: at,
        stdout: "ignore",
        stderr: "pipe",
      });
      if ((await install.exited) !== 0)
        throw new Error(`could not install the base's packages: ${await new Response(install.stderr).text()}`);
    }
    return await use(at);
  } finally {
    rmSync(at, { recursive: true, force: true });
  }
}

function sayWorse(worse: readonly Change[]): void {
  for (const c of worse)
    console.error(
      c.was === 0 ? `new: ${c.group} ${c.key} (${c.now})` : `more: ${c.group} ${c.key}, ${c.now} (was ${c.was})`,
    );
}

export async function holdToBase(
  name: string,
  now: Counts,
  counter: (at: string) => Counts | Promise<Counts>,
  rekey: Rekey = byWord,
): Promise<boolean> {
  const sha = baseOr(name);
  if (sha === null) return false;
  const { worse } = compare(withMoves(await inTree(sha, counter), renamesSince(sha), rekey), now);
  sayWorse(worse);
  if (worse.length > 0)
    console.error(`Fix what is new or more above: the ${name} counts only go down from the base branch's (${sha}).`);
  return worse.length === 0;
}

const sorted = (counts: Counts): Counts =>
  Object.fromEntries(
    Object.keys(counts)
      .toSorted()
      .map((group) => [
        group,
        Object.fromEntries(Object.entries(counts[group] ?? {}).toSorted(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))),
      ]),
  );

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isCounts = (x: unknown): x is Counts =>
  isRecord(x) && Object.values(x).every((keys) => isRecord(keys) && Object.values(keys).every(Number.isInteger));

function countsIn(text: string, where: string): Counts {
  const parsed: unknown = JSON.parse(text);
  if (!isCounts(parsed)) throw new Error(`${where} is not counts by group and key`);
  return parsed;
}

export function holdToBaseline(name: string, now: Counts, command: string, rekey: Rekey = byWord): boolean {
  const path = join(import.meta.dir, "baseline", `${name}.json`);
  const write = (counts: Counts): void => writeFileSync(path, `${JSON.stringify(sorted(counts), null, 2)}\n`);
  if (!existsSync(path)) {
    if (!process.argv.includes("--start")) {
      console.error(`No ${name} baseline at ${path}: start one with \`${command} --start\` and commit it.`);
      return false;
    }
    write(now);
    console.log(`Started the ${name} baseline with what there is now: ${path}`);
    return true;
  }
  const sha = baseOr(name);
  if (sha === null) return false;
  const renamed = renamesSince(sha);
  const committed = countsIn(readFileSync(path, "utf8"), path);
  const baseline = withMoves(committed, renamed, rekey);
  const atBase = git("show", `${sha}:packages/kit/tools/baseline/${name}.json`);
  if (atBase.exitCode === 0) {
    const before = withMoves(countsIn(atBase.stdout.toString(), `${sha}'s ${name} baseline`), renamed, rekey);
    const raised = compare(before, baseline).worse;
    for (const c of raised)
      console.error(`raised in the baseline: ${c.group} ${c.key}, ${c.now} (the base branch has ${c.was})`);
    if (raised.length > 0) {
      console.error(`The ${name} baseline only goes down: put back the base branch's counts and fix what is new.`);
      return false;
    }
  }
  const lowering = process.argv.includes("--lower");
  if (lowering) write(lowered(baseline, now));
  const held = lowering ? lowered(baseline, now) : baseline;
  const { worse, better } = compare(held, now);
  const oldPaths = !lowering && JSON.stringify(sorted(baseline)) !== JSON.stringify(sorted(committed));
  sayWorse(worse);
  for (const c of better) console.error(`fewer: ${c.group} ${c.key}, ${c.now} (was ${c.was})`);
  if (worse.length > 0)
    console.error(`Fix what is new or more above: ${path} only goes down, and \`${command} --lower\` never raises it.`);
  if (better.length > 0) console.error(`Fewer than the baseline: lower it with \`${command} --lower\` and commit it.`);
  if (oldPaths)
    console.error(`The baseline names moved files by their old paths: \`${command} --lower\` writes the new ones.`);
  return worse.length === 0 && better.length === 0 && !oldPaths;
}
