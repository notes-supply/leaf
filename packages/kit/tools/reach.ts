/**
 * What a change can reach (`bun run changed`): the workspaces whose tests the change could make fail,
 * from the files it touches (`git diff` against the base `ratchet.ts` holds counts to, and files git
 * does not track yet) and from what the repository reads:
 *
 * - a file a TypeScript project or a build reads (`graph.ts`), changed in place, reaches every
 *   workspace with a file that imports it, through any number of files, types too;
 * - any other file of a workspace (data, a style, a picture, a manifest), and any file added or
 *   removed, which changes what its folder lists, reaches its workspace and every workspace that
 *   depends on it (by `package.json`, or by an import between the two);
 * - a file that a test reads by its path rather than by an import, from another workspace or from
 *   outside them, reaches the workspaces whose tests read it (`READS`);
 * - a file outside the workspaces reaches every workspace, but those no test reads (`NOTHING`).
 *
 * A file's own workspace is always reached. Where the graph cannot be made (a project that does not
 * typecheck, as when a file it imports is gone), everything is. `READS` is what `reach-audit.ts`
 * found the tests read: it runs each workspace's tests with every file they open recorded, and fails
 * a file opened that this would not have reached them for.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { built, entries, root, typed } from "./graph.ts";
import { baseCommit } from "./ratchet.ts";
import { runTests } from "./tests.ts";

/** The games' rules, which a test working out a rules version reads file by file (core's `version.ts`). */
const RULES = "packages/{core,factory,raid,town,pulls,land,country}/**";

/**
 * What tests read by path, outside their own workspace and what it depends on: whose tests, and a
 * glob from the repository's root. As `reach-audit.ts` found them on 2026-12-06.
 */
export const READS: readonly (readonly [reader: string, pattern: string])[] = [
  // Every file of every workspace: the kit's guards (styles, pages, the notes, the import graph) and
  // the raid's catalogue (no list of figures is named outside it).
  ["packages/kit", "{apps,packages}/**"],
  ["packages/raid", "{apps,packages}/**"],
  // A copy of every package, type-checked and its replays run with a kind added (`new-kind.test.ts`).
  ["apps/works", "packages/**"],
  // Every source file of the three games (`folk.test.ts`).
  ["apps/town", "apps/{town,works,battler}/src/**"],
  ["apps/battler", RULES],
  ["packages/core", RULES],
  ["packages/factory", RULES],
  // The contracts clients test against: the API's tests write them, the pages' read them.
  ["apps/api", "contracts/**"],
  ["apps/town", "contracts/**"],
  ["apps/works", "contracts/**"],
  ["packages/kit", "contracts/**"],
  // The pages the image builds (`pages.test.ts`).
  ["packages/kit", "Dockerfile"],
];

/**
 * Files outside the workspaces that no test reads but by `READS`, and that change nothing a test
 * runs. Any other file outside them (the lockfile, a root config, the patches) reaches everything.
 */
const NOTHING = [
  "docs/**",
  "infra/**",
  ".github/**",
  "*.md",
  "LICENSE",
  ".gitignore",
  ".dockerignore",
  "contracts/**",
  "Dockerfile",
];

/** The workspace a file is in (`apps/town`, `packages/kit`), or null for one outside them. */
export function home(f: string, all: ReadonlySet<string>): string | null {
  const at = f.split("/").slice(0, 2).join("/");
  return all.has(at) ? at : null;
}

const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null;
const keys = (x: unknown): string[] => (isRecord(x) ? Object.keys(x) : []);

/** What a change is read against: every workspace, what depends on each, and who imports each file. */
export interface Repository {
  readonly workspaces: ReadonlySet<string>;
  /** By workspace, every workspace that depends on it, through any number of others, itself too. */
  readonly dependents: ReadonlyMap<string, ReadonlySet<string>>;
  /** By file, the files that import it; a file no project or build reads is not here. */
  readonly importers: ReadonlyMap<string, readonly string[]>;
}

/** Each workspace's direct dependencies on others: its manifest's, and its files' imports. */
function dependencies(at: string, all: ReadonlySet<string>, edges: Iterable<readonly [string, string]>) {
  const named = new Map<string, string>();
  const manifests = new Map<string, unknown>();
  for (const w of all) {
    const manifest: unknown = JSON.parse(readFileSync(join(at, w, "package.json"), "utf8"));
    manifests.set(w, manifest);
    if (isRecord(manifest) && typeof manifest.name === "string") named.set(manifest.name, w);
  }
  const on = new Map([...all].map((w) => [w, new Set<string>()]));
  for (const [w, manifest] of manifests) {
    const listed = isRecord(manifest) ? [...keys(manifest.dependencies), ...keys(manifest.devDependencies)] : [];
    for (const name of listed) {
      const dep = named.get(name);
      if (dep !== undefined) on.get(w)?.add(dep);
    }
  }
  for (const [from, to] of edges) {
    const [a, b] = [home(from, all), home(to, all)];
    if (a !== null && b !== null && a !== b) on.get(a)?.add(b);
  }
  return on;
}

/** The repository at `at`, as its projects and builds read it; throws where a project does not typecheck. */
export async function repository(at = root): Promise<Repository> {
  const workspaces = new Set(
    [...new Bun.Glob("{apps,packages}/*/package.json").scanSync({ cwd: at })].map((m) =>
      m.split("/").slice(0, 2).join("/"),
    ),
  );
  const edges: (readonly [string, string])[] = (await typed(at)).flatMap((p) => p.edges);
  for (const g of await Promise.all(entries(at).map((e) => built(e, at))))
    for (const [from, imports] of g) for (const { to } of imports) edges.push([from, to]);
  const importers = new Map<string, string[]>();
  for (const [from, to] of edges) {
    importers.set(to, [...(importers.get(to) ?? []), from]);
    if (!importers.has(from)) importers.set(from, []);
  }
  const on = dependencies(at, workspaces, edges);
  const dependents = new Map<string, Set<string>>();
  for (const w of workspaces) {
    const users = new Set([w]);
    for (const r of users) for (const [other, deps] of on) if (deps.has(r)) users.add(other);
    dependents.set(w, users);
  }
  return { workspaces, dependents, importers };
}

/** How a file changed: in place, or added or removed (which changes what its folder lists). */
export type How = "changed" | "added" | "removed";

/** The workspaces a change to one file reaches. */
export function reach(repo: Repository, file: string, how: How): Set<string> {
  const out = new Set<string>();
  for (const [reader, pattern] of READS) if (new Bun.Glob(pattern).match(file)) out.add(reader);
  const at = home(file, repo.workspaces);
  if (at !== null) out.add(at);
  const importers = how === "changed" ? repo.importers.get(file) : undefined;
  if (importers === undefined) {
    if (at === null) return NOTHING.some((p) => new Bun.Glob(p).match(file)) ? out : new Set(repo.workspaces);
    for (const w of repo.dependents.get(at) ?? []) out.add(w);
    return out;
  }
  const seen = new Set([file]);
  for (const f of seen) {
    const w = home(f, repo.workspaces);
    if (w !== null) out.add(w);
    for (const by of repo.importers.get(f) ?? []) seen.add(by);
  }
  return out;
}

/** Runs git in the repository. */
const git = (...args: string[]): string => {
  const run = Bun.spawnSync(["git", ...args], { cwd: root, stdout: "pipe", stderr: "pipe" });
  if (run.exitCode !== 0) throw new Error(`git ${args.join(" ")}: ${run.stderr.toString()}`);
  return run.stdout.toString();
};

/** The files the working tree changes from `base`, each with how, files git does not track yet too. */
export function changes(base: string): [string, How][] {
  const words = git("diff", "--name-status", "--no-renames", "-z", base).split("\0").filter(Boolean);
  const out: [string, How][] = [];
  for (let i = 0; i + 1 < words.length; i += 2) {
    const status = words[i] ?? "";
    out.push([words[i + 1] ?? "", status === "A" ? "added" : status === "D" ? "removed" : "changed"]);
  }
  for (const f of git("ls-files", "--others", "--exclude-standard", "-z").split("\0").filter(Boolean))
    out.push([f, "added"]);
  return out;
}

/** The workspaces a change reaches, each with the first of its files that reached it; everything where no graph can be made. */
export async function reached(changed: readonly (readonly [string, How])[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  try {
    const repo = await repository();
    for (const [file, how] of changed) for (const w of reach(repo, file, how)) if (!out.has(w)) out.set(w, file);
  } catch (e) {
    console.error(`No graph to read the change against, so every workspace is reached: ${String(e).slice(0, 2000)}`);
    for (const w of everyWorkspace()) out.set(w, "(no graph)");
  }
  return new Map([...out].filter(([w]) => tested(w)).toSorted(([a], [b]) => a.localeCompare(b)));
}

/** Every workspace of the repository. */
const everyWorkspace = (): string[] =>
  [...new Bun.Glob("{apps,packages}/*/package.json").scanSync({ cwd: root })].map((m) =>
    m.split("/").slice(0, 2).join("/"),
  );

/** The files `bun test` takes for tests. */
const TESTS = "**/*{.test,.spec,_test_,_spec_}.{js,ts,jsx,tsx}";

/** Whether a workspace has tests: `bun test` fails in one that has none. */
const tested = (w: string): boolean => new Bun.Glob(TESTS).scanSync({ cwd: join(root, w) }).next().done !== true;

if (import.meta.main) {
  // `--all`: every workspace with tests, as main's run and a change to CI take them.
  const all = process.argv.includes("--all");
  // `--base=<commit>` reads the change against another commit than the base branch's.
  const base = process.argv.find((a) => a.startsWith("--base="))?.slice("--base=".length) ?? baseCommit();
  if (!all && base === null) {
    console.error("No base to read the change against: `git fetch origin main`, then run it again.");
    process.exit(1);
  }
  const found =
    all || base === null
      ? new Map(
          everyWorkspace()
            .filter(tested)
            .toSorted()
            .map((w) => [w, "(all)"]),
        )
      : await reached(changes(base));
  // Why each is reached, where it does not take the place of the answer (`--json`, for CI).
  const json = process.argv.includes("--json");
  for (const [w, by] of found) (json ? console.error : console.log)(`${w.padEnd(18)} reached by ${by}`);
  if (found.size === 0) (json ? console.error : console.log)("No workspace's tests are reached.");
  if (json) console.log(JSON.stringify([...found.keys()]));
  else if (process.argv.includes("--test") && found.size > 0) {
    const args = process.argv
      .slice(2)
      .filter((a) => a.startsWith("-") && a !== "--test" && a !== "--all" && !a.startsWith("--base="));
    process.exit((await runTests([...found.keys()], args)) ? 0 : 1);
  }
}
