/**
 * Every second-kind site of the capital (`secondSites`, `docs/COUNTRY.md` 6), the larger sites a yard
 * few homes hold is offered, in as many processes as there are processors (four at most), each a share
 * (`seconds-sites.ts`): each makes its land under the home rule of a new yard without throwing, within
 * the plots the rule allows. Most grow their natural plots at the rule's size and are made as they always
 * were; the largest outlines grow them larger (`grownWithin`, `site.ts`), at most `REGROWN_MOST` plots
 * in all. With `site.pins.ts` (every home site of the capital and towns 24 and 39) and `outpost.pins.ts`
 * (every outpost site), every site of every kind in the country makes its land.
 *
 * The checks a home's land is held to (`checks.ts`) are run too, and their faults counted by kind but
 * not yet held: second-kind lands have had them since they were first offered (plots with no other plot
 * beside them, plots no chain of plots from the yard reaches, a few things short by ring), on 218 of the
 * 381 lands made before plots could be grown larger, which this pin found. What to do with them is a
 * question of their own.
 */
import { describe, expect, test } from "bun:test";
import { availableParallelism } from "node:os";

import { homeRule } from "../src/index.ts";
import type { SecondsFound } from "./seconds-sites.ts";

const median = (v: readonly number[]): number => v.toSorted((a, b) => a - b)[v.length >> 1] ?? 0;
/** The processes the sites are shared among. */
const SHARES = Math.max(1, Math.min(4, availableParallelism()));

/** Whether what a share said is what it finds. */
const isFound = (v: unknown): v is SecondsFound =>
  typeof v === "object" &&
  v !== null &&
  ["threw", "faults", "times", "plots"].every((key) => Array.isArray(Reflect.get(v, key)));

/** A check's fault as its kind: the plot and the counts in it taken out. */
const kindOf = (fault: string): string =>
  fault
    .replace(/^site \d+: /, "")
    .replace(/^\S+ touches no other plot$/, "a plot touches no other plot")
    .replace(/\d+/g, "N");

/** One share's sites, made and checked in a process of its own. */
async function share(k: number): Promise<SecondsFound> {
  const run = Bun.spawn(
    [process.execPath, new URL("./seconds-sites.ts", import.meta.url).pathname, `${k}`, `${SHARES}`],
    { stdout: "pipe", stderr: "inherit" },
  );
  const [text, code] = await Promise.all([new Response(run.stdout).text(), run.exited]);
  if (code !== 0) throw new Error(`share ${k} of the second-kind sites ended with ${code}`);
  const found: unknown = JSON.parse(text);
  if (!isFound(found)) throw new Error(`share ${k} of the second-kind sites said something else`);
  return found;
}

describe("every second-kind site of the capital", () => {
  test("makes its land under the home rule without throwing, within the plots the rule allows", async () => {
    const shares = await Promise.all(Array.from({ length: SHARES }, (_, k) => share(k)));
    const [threw, faults, times, plots] = [
      shares.flatMap((s) => s.threw),
      shares.flatMap((s) => s.faults),
      shares.flatMap((s) => s.times),
      shares.flatMap((s) => s.plots),
    ];
    const kinds = new Map<string, number>();
    for (const f of faults) kinds.set(kindOf(f), (kinds.get(kindOf(f)) ?? 0) + 1);
    const faulty = new Set(faults.map((f) => f.split(":")[0])).size;
    console.log(
      `${plots.length} second-kind sites in ${SHARES} processes: ${Math.min(...plots)} to ${Math.max(...plots)} plots; ` +
        `a land in ${median(times).toFixed(0)} ms (median), ${Math.max(...times).toFixed(0)} ms at most; ` +
        `the home checks' faults, not held: ${faulty} lands, ${[...kinds].map(([k, n]) => `${k} ×${n}`).join("; ")}`,
    );
    if (process.env.FAULTS) await Bun.write(process.env.FAULTS, faults.join("\n"));
    expect(threw).toEqual([]);
    expect(plots.length).toBeGreaterThan(400);
    expect(Math.max(...plots)).toBeLessThanOrEqual(homeRule().plots.most);
  });
});
