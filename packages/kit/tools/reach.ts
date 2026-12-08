import { readFileSync } from "node:fs";
import { join } from "node:path";

import { built, entries, root, typed } from "./graph.ts";
import { baseCommit } from "./ratchet.ts";
import { runTests } from "./tests.ts";

const RULES = "packages/{core,factory,raid,town,pulls,land,country}/**";

export const READS: readonly (readonly [reader: string, pattern: string])[] = [
  ["packages/kit", "{apps,packages}/**"],
  ["packages/raid", "{apps,packages}/**"],
  ["apps/works", "packages/**"],
  ["apps/town", "apps/{town,works,battler}/src/**"],
  ["apps/battler", RULES],
  ["packages/core", RULES],
  ["packages/factory", RULES],
  ["apps/api", "contracts/**"],
  ["apps/town", "contracts/**"],
  ["apps/works", "contracts/**"],
  ["packages/kit", "contracts/**"],
  ["packages/kit", "Dockerfile"],
];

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

export function home(f: string, all: ReadonlySet<string>): string | null {
  const at = f.split("/").slice(0, 2).join("/");
  return all.has(at) ? at : null;
}

const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null;
const keys = (x: unknown): string[] => (isRecord(x) ? Object.keys(x) : []);

export interface Repository {
  readonly workspaces: ReadonlySet<string>;
  readonly dependents: ReadonlyMap<string, ReadonlySet<string>>;
  readonly importers: ReadonlyMap<string, readonly string[]>;
}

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

export type How = "changed" | "added" | "removed";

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

const git = (...args: string[]): string => {
  const run = Bun.spawnSync(["git", ...args], { cwd: root, stdout: "pipe", stderr: "pipe" });
  if (run.exitCode !== 0) throw new Error(`git ${args.join(" ")}: ${run.stderr.toString()}`);
  return run.stdout.toString();
};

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

const everyWorkspace = (): string[] =>
  [...new Bun.Glob("{apps,packages}/*/package.json").scanSync({ cwd: root })].map((m) =>
    m.split("/").slice(0, 2).join("/"),
  );

const TESTS = "**/*{.test,.spec,_test_,_spec_}.{js,ts,jsx,tsx}";

const tested = (w: string): boolean => new Bun.Glob(TESTS).scanSync({ cwd: join(root, w) }).next().done !== true;

if (import.meta.main) {
  const all = process.argv.includes("--all");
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
