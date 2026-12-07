/**
 * Every second-kind site of the capital (`secondSites`, `docs/COUNTRY.md` 6), the larger sites a yard
 * few homes hold is offered, dealt into slices, each made and checked in a process of its own
 * (`seconds-sites.ts`, `parts.ts`):
 *
 * - each makes its land under the home rule of a new yard without throwing, within the plots the rule
 *   allows (the largest outlines grow their plots larger, `grownWithin` in `site.ts`, at most
 *   `REGROWN_MOST` in all);
 * - every site offered (`SOUND_SECONDS`) is one of them, and passes every check a home's land is held
 *   to (`checks.ts`) for a yard reaching each ring, first to fourth, that it holds.
 *
 * `PINS_PART=k/n` runs the `k`th of `n` parts (`parts.ts`; CI runs two side by side): each checks
 * every site of its own, and that every site offered is one of the capital's.
 *
 * The others' faults are counted by kind, not held: their large, irregular outlines leave plots no chain
 * from the yard reaches, or none beside them, or a ring short of a thing, and they are not offered
 * until second-kind lands are made for such outlines. With `SOUND_ALL=1`, every site is tried at every
 * ring, and the list of those that pass is written to `$SOUND_OUT` (to make `src/sound.ts` again).
 * With `site.pins.ts` and `outpost.pins.ts`, every site of every kind in the country makes its land.
 */
import { describe, expect, test } from "bun:test";

import { homeRule, SOUND_SECONDS } from "../src/index.ts";
import { ours, partName, slices, slicesSaid } from "./parts.ts";
import { capitalSeconds, type SecondsFound } from "./seconds-sites.ts";

const median = (v: readonly number[]): number => v.toSorted((a, b) => a - b)[v.length >> 1] ?? 0;

/** Whether what a slice said is what it finds. */
const isFound = (v: unknown): v is SecondsFound =>
  typeof v === "object" &&
  v !== null &&
  ["seen", "threw", "faults", "offered", "times", "plots", "sound"].every((key) => Array.isArray(Reflect.get(v, key)));

/** A check's fault as its kind: the site, ring, plot and counts in it taken out. */
const kindOf = (fault: string): string =>
  fault
    .replace(/^site \d+, ring \d+: /, "")
    .replace(/^\S+ touches no other plot$/, "a plot touches no other plot")
    .replace(/\d+/g, "N");

describe(`every second-kind site of the capital${partName()}`, () => {
  test("makes its land without throwing, within the plots the rule allows; and each offered passes every home check at every ring it holds", async () => {
    const all = capitalSeconds().sites.map((p) => p.n);
    const mine = ours(all);
    const found = await slices(new URL("./seconds-sites.ts", import.meta.url), isFound, "the second-kind sites");
    const [seen, threw, faults, offered] = [
      found.flatMap((s) => s.seen),
      found.flatMap((s) => s.threw),
      found.flatMap((s) => s.faults),
      found.flatMap((s) => s.offered),
    ];
    const [times, plots, sound] = [
      found.flatMap((s) => s.times),
      found.flatMap((s) => s.plots),
      found.flatMap((s) => s.sound),
    ];
    const listed = mine.filter((n) => SOUND_SECONDS.has(n));
    const kinds = new Map<string, number>();
    for (const f of faults) kinds.set(kindOf(f), (kinds.get(kindOf(f)) ?? 0) + 1);
    console.log(
      `${plots.length} of the ${all.length} second-kind sites in ${slicesSaid()}: ${Math.min(...plots)} to ${Math.max(...plots)} plots; ` +
        `a land in ${median(times).toFixed(0)} ms (median), ${Math.max(...times).toFixed(0)} ms at most; ` +
        `${listed.length} of them offered, sound at every ring they hold: ${sound.filter((n) => SOUND_SECONDS.has(n)).length}; ` +
        `the others' faults, not held: ${[...kinds].map(([k, n]) => `${k} ×${n}`).join("; ")}`,
    );
    if (process.env.SOUND_OUT) await Bun.write(process.env.SOUND_OUT, sound.toSorted((a, b) => a - b).join("\n"));
    // Every site offered is one of the capital's second-kind sites; and this part saw each of its own once.
    expect([...SOUND_SECONDS].filter((n) => !all.includes(n))).toEqual([]);
    expect(seen.toSorted((a, b) => a - b)).toEqual(mine.toSorted((a, b) => a - b));
    expect(threw).toEqual([]);
    expect(plots.length).toBe(mine.length);
    expect(Math.max(...plots)).toBeLessThanOrEqual(homeRule().plots.most);
    expect(offered.slice(0, 20)).toEqual([]);
    expect(listed.filter((n) => !sound.includes(n))).toEqual([]);
  });
});
