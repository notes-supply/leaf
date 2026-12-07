/**
 * Every outpost site of the plan (`outpostRule`, `docs/COUNTRY.md` 10): every home site of every town
 * but the capital, 5,249 of them, in as many processes as there are processors (four at most), each a
 * share (`outpost-sites.ts`). Each land is held to the home checks that apply to a land with no stamp
 * (its shape, clearings and names, `checks.ts`); its house stands on nine clear tiles of its first plot,
 * with a bed two tiles by two of each of its town's two things within its power; and its natural plots
 * hold its town's two things `OUTPOST_SHARE` times what a home's are owed on rings of the same number.
 * How long each took, and how many times its share each thing came to, are said.
 */
import { describe, expect, test } from "bun:test";
import { availableParallelism } from "node:os";

import type { Found } from "./outpost-sites.ts";

const median = (v: readonly number[]): number => v.toSorted((a, b) => a - b)[v.length >> 1] ?? 0;
/** The processes the sites are shared among. */
const SHARES = Math.max(1, Math.min(4, availableParallelism()));

/** One share's sites, made and checked in a process of its own. */
async function share(k: number): Promise<Found> {
  const run = Bun.spawn(
    [process.execPath, new URL("./outpost-sites.ts", import.meta.url).pathname, `${k}`, `${SHARES}`],
    {
      stdout: "pipe",
      stderr: "inherit",
    },
  );
  const [text, code] = await Promise.all([new Response(run.stdout).text(), run.exited]);
  if (code !== 0) throw new Error(`share ${k} of the outpost sites ended with ${code}`);
  const found: unknown = JSON.parse(text);
  if (!isFound(found)) throw new Error(`share ${k} of the outpost sites said something else`);
  return found;
}

/** Whether what a share said is what it finds. */
const isFound = (v: unknown): v is Found =>
  typeof v === "object" &&
  v !== null &&
  ["faults", "times", "rich", "plots", "fill"].every((key) => Array.isArray(Reflect.get(v, key)));

describe("every outpost site of the plan", () => {
  test("is sound, its house stands with a bed of each of its town's two things by it, and it holds four times a home's share of them", async () => {
    const shares = await Promise.all(Array.from({ length: SHARES }, (_, k) => share(k)));
    const faults = shares.flatMap((s) => s.faults);
    const [times, rich, plots, fill] = [
      shares.flatMap((s) => s.times),
      shares.flatMap((s) => s.rich),
      shares.flatMap((s) => s.plots),
      shares.flatMap((s) => s.fill),
    ];
    console.log(
      `${times.length} outposts in ${SHARES} processes: a land in ${median(times).toFixed(0)} ms (median), ${Math.max(...times).toFixed(0)} ms at most; ` +
        `${Math.min(...plots)} to ${Math.max(...plots)} plots; each of the two things ${Math.min(...rich).toFixed(1)} to ` +
        `${Math.max(...rich).toFixed(1)} times what a home is owed (median ${median(rich).toFixed(1)}); ` +
        `held over its town's share ${Math.min(...fill).toFixed(3)} at least, short at ${fill.filter((f) => f < 1).length} things of ${fill.length}`,
    );
    expect(times.length).toBeGreaterThan(5000);
    expect(faults.slice(0, 20)).toEqual([]);
  });
});
