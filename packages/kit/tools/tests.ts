import { statSync } from "node:fs";
import { availableParallelism } from "node:os";
import { join } from "node:path";

import { root } from "./graph.ts";

const WORKERS = 4;
const AT_ONCE = Math.max(1, Math.floor(availableParallelism() / 8));

const TESTS = new Bun.Glob("**/*{.test,.spec,_test,_spec}.{js,ts,jsx,tsx,cjs,mjs,cts,mts}");

export function withTests(at = root): Map<string, number> {
  const out = new Map<string, number>();
  for (const manifest of new Bun.Glob("{apps,packages}/*/package.json").scanSync({ cwd: at })) {
    const w = manifest.slice(0, -"/package.json".length);
    let bytes = 0;
    for (const f of TESTS.scanSync({ cwd: join(at, w) }))
      if (!f.includes("node_modules/")) bytes += statSync(join(at, w, f)).size;
    if (bytes > 0) out.set(w, bytes);
  }
  return out;
}

// Bun's transpiler cache, off for the tests: it is one folder for every process on the machine, keyed by a file's text alone, so a file transpiled with macros off (Bun 1.4.5 turns them off under a runtime plugin) is served without its macro's answer to every later run, in any checkout.
export const UNCACHED = { BUN_RUNTIME_TRANSPILER_CACHE_PATH: "0" };
export const childEnv = (parent: Readonly<Record<string, string | undefined>>): Record<string, string | undefined> => ({
  ...parent,
  ...UNCACHED,
});

export async function runTests(workspaces: readonly string[], args: readonly string[]): Promise<boolean> {
  const sizes = withTests();
  // Remaking the world from seed takes a whole lane for over a minute, despite its small test file.
  const weight = (w: string): number => (w === "packages/world" ? Number.MAX_SAFE_INTEGER : (sizes.get(w) ?? 0));
  const queue = (workspaces.length > 0 ? workspaces.filter((w) => sizes.has(w)) : [...sizes.keys()]).toSorted(
    (a, b) => weight(b) - weight(a),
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
