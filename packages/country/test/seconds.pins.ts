/**
 * Every second-kind site of the capital (`secondSites`, `docs/COUNTRY.md` 6), the larger sites a yard
 * few homes hold is offered, in as many processes as there are processors (four at most), each a share
 * (`seconds-sites.ts`):
 *
 * - each makes its land under the home rule of a new yard without throwing, within the plots the rule
 *   allows (the largest outlines grow their plots larger, `grownWithin` in `site.ts`, at most
 *   `REGROWN_MOST` in all);
 * - every site offered (`SOUND_SECONDS`) passes every check a home's land is held to (`checks.ts`) for
 *   a yard reaching each ring, first to fourth, that it holds.
 *
 * The others' faults are counted by kind, not held: their large, irregular outlines leave plots no chain
 * from the yard reaches, or none beside them, or a ring short of a thing, and they are not offered
 * until second-kind lands are made for such outlines. With `SOUND_ALL=1`, every site is tried at every
 * ring, and the list of those that pass is written to `$SOUND_OUT` (to make `src/sound.ts` again).
 * With `site.pins.ts` and `outpost.pins.ts`, every site of every kind in the country makes its land.
 */
import { describe, expect, test } from "bun:test";
import { availableParallelism } from "node:os";

import { homeRule, SOUND_SECONDS } from "../src/index.ts";
import type { SecondsFound } from "./seconds-sites.ts";

const median = (v: readonly number[]): number => v.toSorted((a, b) => a - b)[v.length >> 1] ?? 0;
/** The processes the sites are shared among. */
const SHARES = Math.max(1, Math.min(4, availableParallelism()));

/** Whether what a share said is what it finds. */
const isFound = (v: unknown): v is SecondsFound =>
  typeof v === "object" &&
  v !== null &&
  ["threw", "faults", "offered", "times", "plots", "sound"].every((key) => Array.isArray(Reflect.get(v, key)));

/** A check's fault as its kind: the site, ring, plot and counts in it taken out. */
const kindOf = (fault: string): string =>
  fault
    .replace(/^site \d+, ring \d+: /, "")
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
  test("makes its land without throwing, within the plots the rule allows; and each offered passes every home check at every ring it holds", async () => {
    const shares = await Promise.all(Array.from({ length: SHARES }, (_, k) => share(k)));
    const [threw, faults, offered] = [
      shares.flatMap((s) => s.threw),
      shares.flatMap((s) => s.faults),
      shares.flatMap((s) => s.offered),
    ];
    const [times, plots, sound] = [
      shares.flatMap((s) => s.times),
      shares.flatMap((s) => s.plots),
      shares.flatMap((s) => s.sound),
    ];
    const kinds = new Map<string, number>();
    for (const f of faults) kinds.set(kindOf(f), (kinds.get(kindOf(f)) ?? 0) + 1);
    console.log(
      `${plots.length} second-kind sites in ${SHARES} processes: ${Math.min(...plots)} to ${Math.max(...plots)} plots; ` +
        `a land in ${median(times).toFixed(0)} ms (median), ${Math.max(...times).toFixed(0)} ms at most; ` +
        `${SOUND_SECONDS.size} offered, sound at every ring they hold: ${sound.filter((n) => SOUND_SECONDS.has(n)).length}; ` +
        `the others' faults, not held: ${[...kinds].map(([k, n]) => `${k} ×${n}`).join("; ")}`,
    );
    if (process.env.SOUND_OUT) await Bun.write(process.env.SOUND_OUT, sound.toSorted((a, b) => a - b).join("\n"));
    expect(threw).toEqual([]);
    expect(plots.length).toBeGreaterThan(400);
    expect(Math.max(...plots)).toBeLessThanOrEqual(homeRule().plots.most);
    expect(offered.slice(0, 20)).toEqual([]);
    expect(sound.filter((n) => SOUND_SECONDS.has(n)).length).toBe(SOUND_SECONDS.size);
  });
});
