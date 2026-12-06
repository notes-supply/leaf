/**
 * Runs workspaces' tests (`bun run test`, in `bun run verify`): each workspace's in its own folder,
 * as `bun test` there runs them (a test may read that folder's settings: `Bun.Transpiler` reads its
 * tsconfig), the largest first, `AT_ONCE` workspaces at a time, each test file in a process of its
 * own, `WORKERS` at once (`--parallel`): half as many processes as the machine has processors, and
 * four at least (sixteen here, about 5 GB; on CI's runners of four, one workspace at a time). A
 * workspace's output is printed whole once it ends, so two never interleave. Arguments go to
 * `bun test`; workspaces (`packages/factory`) named first are the only ones run.
 */
import { statSync } from "node:fs";
import { availableParallelism } from "node:os";
import { join } from "node:path";

import { root } from "./graph.ts";

const WORKERS = 4;
/** One workspace at a time for every eight processors: more would only wait, and a test bound in time with them. */
const AT_ONCE = Math.max(1, Math.floor(availableParallelism() / 8));

/** Every workspace with tests, by its folder, and how many bytes of tests it has: the largest take longest. */
export function withTests(at = root): Map<string, number> {
  const out = new Map<string, number>();
  for (const manifest of new Bun.Glob("{apps,packages}/*/package.json").scanSync({ cwd: at })) {
    const w = manifest.slice(0, -"/package.json".length);
    let bytes = 0;
    for (const f of new Bun.Glob("**/*.test.ts").scanSync({ cwd: join(at, w) }))
      if (!f.includes("node_modules/")) bytes += statSync(join(at, w, f)).size;
    if (bytes > 0) out.set(w, bytes);
  }
  return out;
}

/**
 * Bun's transpiler cache, off for the tests: it is one folder for every process on the machine,
 * keyed by a file's text alone, so a file transpiled with macros off (Bun 1.4.5 turns them off under
 * a runtime plugin) is served without its macro's answer to every later run, in any checkout. Off,
 * the tests of kit, town, works and raid took 105 s and 91 s against 126 s and 101 s with it warm:
 * it saves them nothing.
 */
export const UNCACHED = { BUN_RUNTIME_TRANSPILER_CACHE_PATH: "0" };
/** What a workspace's test process is given to run in: this process's environment, the cache off whatever it says. */
export const childEnv = (parent: Readonly<Record<string, string | undefined>>): Record<string, string | undefined> => ({
  ...parent,
  ...UNCACHED,
});

/** Runs the tests of `workspaces` (all with tests when empty), with `args` for `bun test`; says whether all passed. */
export async function runTests(workspaces: readonly string[], args: readonly string[]): Promise<boolean> {
  const sizes = withTests();
  const queue = (workspaces.length > 0 ? workspaces.filter((w) => sizes.has(w)) : [...sizes.keys()]).toSorted(
    (a, b) => (sizes.get(b) ?? 0) - (sizes.get(a) ?? 0),
  );
  const failed: string[] = [];
  const began = performance.now();
  const one = async (w: string): Promise<void> => {
    const run = Bun.spawn(["bun", "test", `--parallel=${WORKERS}`, ...args], {
      cwd: join(root, w),
      env: childEnv(process.env),
      stdout: "pipe",
      stderr: "pipe",
    });
    const [out, err, code] = await Promise.all([
      new Response(run.stdout).text(),
      new Response(run.stderr).text(),
      run.exited,
    ]);
    const took = ((performance.now() - began) / 1000).toFixed(0);
    console.log(`\n${"-".repeat(20)} ${w}: ${code === 0 ? "passed" : "FAILED"} (${took} s in)\n${out}${err}`);
    if (code !== 0) failed.push(w);
  };
  const lane = async (): Promise<void> => {
    // oxlint-disable-next-line no-await-in-loop -- a lane runs one workspace at a time; `AT_ONCE` lanes run side by side
    for (let w = queue.shift(); w !== undefined; w = queue.shift()) await one(w);
  };
  await Promise.all(Array.from({ length: AT_ONCE }, lane));
  const took = ((performance.now() - began) / 1000).toFixed(0);
  if (failed.length > 0) console.error(`\nTests failed in ${failed.join(", ")} (${took} s).`);
  else console.log(`\nEvery workspace's tests passed (${took} s).`);
  return failed.length === 0;
}

if (import.meta.main) {
  const named = process.argv.slice(2).filter((a) => !a.startsWith("-"));
  const args = process.argv.slice(2).filter((a) => a.startsWith("-"));
  process.exit((await runTests(named, args)) ? 0 : 1);
}
