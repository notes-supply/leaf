import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { root } from "./graph.ts";
import { count, type Counts, holdToBaseline, type Rekey } from "./ratchet.ts";

export const RUN = 70;

const TOKEN =
  /(\/\/[^\n]*|\/\*[\s\S]*?\*\/|\s+)|("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|[$A-Za-z_][$\w]*|\d+(?:\.\d+)?|>>>=|(?:\*\*|<<|>>|&&|\|\||\?\?)=|===|!==|>>>|\.\.\.|=>|[-+*/%&|^<>=!]=|\+\+|--|\*\*|<<|>>|&&|\|\||\?\?|\?\.|.)/g;

export function tokens(text: string): string[] {
  return [...text.matchAll(TOKEN)].flatMap((m) => (m[2] === undefined ? [] : [m[2]]));
}

const NAME = /^[$A-Za-z_][$\w]*$/;

function importAt(all: readonly string[], i: number): boolean {
  const before = all[i - 1];
  const next = all[i + 1] ?? "";
  if (all[i] !== "import" || (before !== undefined && before !== ";" && before !== "}")) return false;
  if (next === "{" || next === "*" || next === "type" || /^["'`]/.test(next)) return true;
  const after = all[i + 2];
  return NAME.test(next) && (after === "from" || after === ",");
}

export function code(text: string): string[] {
  const all = tokens(text);
  const out: string[] = [];
  for (let i = 0; i < all.length; i++) {
    if (importAt(all, i)) {
      while (i < all.length && all[i] !== ";") i++;
      continue;
    }
    out.push(all[i] ?? "");
  }
  return out;
}

function tracked(): string[] {
  const out = Bun.spawnSync(["git", "ls-files", "-z"], { cwd: root, stdout: "pipe" });
  return out.stdout
    .toString()
    .split("\0")
    .filter((f) => f !== "" && existsSync(join(root, f)));
}

const home = (f: string): string => f.split("/").slice(0, 2).join("/");

export function shared(sources: ReadonlyMap<string, string>): Counts {
  const ids = new Map<string, number>();
  const runs = new Map<string, Set<bigint>>();
  for (const [file, text] of sources) {
    const t = Uint32Array.from(code(text), (tok) => ids.get(tok) ?? ids.set(tok, ids.size).size - 1);
    const mine = new Set<bigint>();
    for (let i = 0; i + RUN <= t.length; i++) mine.add(Bun.hash.wyhash(t.subarray(i, i + RUN)));
    runs.set(file, mine);
  }
  const where = new Map<bigint, string[]>();
  const firstHome = new Map<bigint, string>();
  for (const [file, mine] of runs)
    for (const run of mine) {
      const first = firstHome.get(run);
      if (first === undefined) firstHome.set(run, home(file));
      const files = where.get(run);
      if (files) files.push(file);
      else where.set(run, [file]);
    }
  const out: Counts = {};
  for (const [run, files] of where) {
    if (files.every((f) => home(f) === firstHome.get(run))) continue;
    for (const [i, a] of files.entries()) for (const b of files.slice(i + 1)) if (home(a) !== home(b)) pair(out, a, b);
  }
  return out;
}

const ordered = (a: string, b: string): readonly [string, string] => (a < b ? [a, b] : [b, a]);
const pair = (out: Counts, a: string, b: string): void => count(out, ...ordered(a, b));

export const rekey: Rekey = (a, b, moved) => {
  if (a !== "copied") return ordered(moved(a), moved(b));
  const [first = "", other = ""] = b.split(" ");
  return ordered(moved(first), moved(other));
};

if (import.meta.main) {
  const files = tracked().filter((f) => /^(apps|packages)\/.*\.ts$/.test(f));
  const found = shared(new Map(files.map((f) => [f, readFileSync(join(root, f), "utf8")])));
  if (!holdToBaseline("clones", found, "bun run clones", rekey)) process.exit(1);
  const pairs = Object.values(found).reduce((sum, keys) => sum + Object.keys(keys).length, 0);
  console.log(`Clones: nothing new copied between workspaces; ${pairs} pairs held to the baseline.`);
}
