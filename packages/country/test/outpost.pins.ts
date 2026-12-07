/**
 * Every outpost site of the plan (`outpostRule`, `docs/COUNTRY.md` 10): every home site of every town
 * but the capital, 5,249 of them, dealt into slices, each made and checked in a process of its own
 * (`outpost-sites.ts`, `parts.ts`; `PINS_PART=k/n` runs the `k`th of `n` parts, as CI runs two side by
 * side, each checking every site of its own). Each land is held to the home checks that apply to a land with no stamp
 * (its shape, clearings and names, `checks.ts`); its house stands on nine clear tiles of its first plot,
 * with a bed two tiles by two of each of its town's two things within its power; and its natural plots
 * hold its town's two things `OUTPOST_SHARE` times what a home's are owed on rings of the same number.
 * How long each took, and how many times its share each thing came to, are said.
 */
import { describe, expect, test } from "bun:test";

import { type Found, outpostList } from "./outpost-sites.ts";
import { ours, partName, slices, slicesSaid } from "./parts.ts";

const median = (v: readonly number[]): number => v.toSorted((a, b) => a - b)[v.length >> 1] ?? 0;

/** Whether what a slice said is what it finds. */
const isFound = (v: unknown): v is Found =>
  typeof v === "object" &&
  v !== null &&
  ["seen", "faults", "times", "rich", "plots", "fill"].every((key) => Array.isArray(Reflect.get(v, key)));

describe(`every outpost site of the plan${partName()}`, () => {
  test("is sound, its house stands with a bed of each of its town's two things by it, and it holds four times a home's share of them", async () => {
    const all = outpostList().sites.map((o) => o.site.n);
    const mine = ours(all);
    const shares = await slices(new URL("./outpost-sites.ts", import.meta.url), isFound, "the outpost sites");
    const [seen, faults] = [shares.flatMap((s) => s.seen), shares.flatMap((s) => s.faults)];
    const [times, rich, plots, fill] = [
      shares.flatMap((s) => s.times),
      shares.flatMap((s) => s.rich),
      shares.flatMap((s) => s.plots),
      shares.flatMap((s) => s.fill),
    ];
    console.log(
      `${times.length} of the ${all.length} outposts in ${slicesSaid()}: a land in ${median(times).toFixed(0)} ms (median), ${Math.max(...times).toFixed(0)} ms at most; ` +
        `${Math.min(...plots)} to ${Math.max(...plots)} plots; each of the two things ${Math.min(...rich).toFixed(1)} to ` +
        `${Math.max(...rich).toFixed(1)} times what a home is owed (median ${median(rich).toFixed(1)}); ` +
        `held over its town's share ${Math.min(...fill).toFixed(3)} at least, short at ${fill.filter((f) => f < 1).length} things of ${fill.length}`,
    );
    // Every outpost site of the plan: this part saw each of its own once, and made its land.
    expect(all.length).toBeGreaterThan(5000);
    expect(seen.toSorted((a, b) => a - b)).toEqual(mine.toSorted((a, b) => a - b));
    expect(times.length).toBe(mine.length);
    expect(faults.slice(0, 20)).toEqual([]);
  });
});
