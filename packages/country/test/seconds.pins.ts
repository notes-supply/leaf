/**
 * Every second-kind site of the capital (`secondSites`, `docs/COUNTRY.md` 6), the larger sites a yard
 * few homes hold is offered, dealt into slices, each made and checked in a process of its own
 * (`seconds-sites.ts`), as many at once as there are processors (four at most):
 *
 * - each makes its land under the home rule of a new yard without throwing, within the plots the rule
 *   allows (the largest outlines grow their plots larger, `grownWithin` in `site.ts`, at most
 *   `REGROWN_MOST` in all);
 * - every site offered (`SOUND_SECONDS`) is one of them, and passes every check a home's land is held
 *   to (`checks.ts`) for a yard reaching each ring, first to fourth, that it holds.
 *
 * `PINS_PART=k/n` runs the `k`th of `n` parts (CI runs the parts side by side, each a job of its own):
 * four slices a part, the site at place `p` in the list in slice `p % 4n`, and slice `s` in part
 * `s % n`; so a part is the same sites on any machine, and the parts together are every site, each
 * once. Unset, it is the whole: one part.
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
import { capitalSeconds, type SecondsFound } from "./seconds-sites.ts";

const median = (v: readonly number[]): number => v.toSorted((a, b) => a - b)[v.length >> 1] ?? 0;
/** How many slices' processes run at once. */
const AT_ONCE = Math.max(1, Math.min(4, availableParallelism()));

/** This run's part, `k` of `n`, from `PINS_PART` ("k/n"); the whole where it is not set. */
function partOf(said: string | undefined): readonly [number, number] {
  if (said === undefined || said === "") return [0, 1];
  const [k, n] = said.split("/").map(Number);
  if (k === undefined || n === undefined || !Number.isInteger(k) || !Number.isInteger(n) || k < 0 || k >= n)
    throw new Error(`PINS_PART is "k/n" with 0 <= k < n, not "${said}"`);
  return [k, n];
}
const [PART, PARTS] = partOf(process.env["PINS_PART"]);
/** The slices the sites are dealt into: four a part. */
const SLICES = 4 * PARTS;
/** This part's slices. */
const MINE = Array.from({ length: SLICES }, (_, s) => s).filter((s) => s % PARTS === PART);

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

/** One slice's sites, made and checked in a process of its own. */
async function slice(s: number): Promise<SecondsFound> {
  const run = Bun.spawn(
    [process.execPath, new URL("./seconds-sites.ts", import.meta.url).pathname, `${s}`, `${SLICES}`],
    { stdout: "pipe", stderr: "inherit" },
  );
  const [text, code] = await Promise.all([new Response(run.stdout).text(), run.exited]);
  if (code !== 0) throw new Error(`slice ${s} of the second-kind sites ended with ${code}`);
  const found: unknown = JSON.parse(text);
  if (!isFound(found)) throw new Error(`slice ${s} of the second-kind sites said something else`);
  return found;
}

/** This part's slices, `AT_ONCE` at a time. */
async function slices(): Promise<SecondsFound[]> {
  const found: SecondsFound[] = [];
  for (let at = 0; at < MINE.length; at += AT_ONCE)
    // oxlint-disable-next-line no-await-in-loop -- so many processes at once, then the next
    found.push(...(await Promise.all(MINE.slice(at, at + AT_ONCE).map(slice))));
  return found;
}

describe(`every second-kind site of the capital${PARTS > 1 ? `, part ${PART + 1} of ${PARTS}` : ""}`, () => {
  test("makes its land without throwing, within the plots the rule allows; and each offered passes every home check at every ring it holds", async () => {
    const all = capitalSeconds().sites.map((p) => p.n);
    const ours = all.filter((_, p) => MINE.includes(p % SLICES));
    const found = await slices();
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
    const listed = ours.filter((n) => SOUND_SECONDS.has(n));
    const kinds = new Map<string, number>();
    for (const f of faults) kinds.set(kindOf(f), (kinds.get(kindOf(f)) ?? 0) + 1);
    console.log(
      `${plots.length} of the ${all.length} second-kind sites in ${MINE.length} slices, ${AT_ONCE} at once: ${Math.min(...plots)} to ${Math.max(...plots)} plots; ` +
        `a land in ${median(times).toFixed(0)} ms (median), ${Math.max(...times).toFixed(0)} ms at most; ` +
        `${listed.length} of them offered, sound at every ring they hold: ${sound.filter((n) => SOUND_SECONDS.has(n)).length}; ` +
        `the others' faults, not held: ${[...kinds].map(([k, n]) => `${k} ×${n}`).join("; ")}`,
    );
    if (process.env.SOUND_OUT) await Bun.write(process.env.SOUND_OUT, sound.toSorted((a, b) => a - b).join("\n"));
    // Every site offered is one of the capital's second-kind sites; and this part saw each of its own once.
    expect([...SOUND_SECONDS].filter((n) => !all.includes(n))).toEqual([]);
    expect(seen.toSorted((a, b) => a - b)).toEqual(ours.toSorted((a, b) => a - b));
    expect(threw).toEqual([]);
    expect(plots.length).toBe(ours.length);
    expect(Math.max(...plots)).toBeLessThanOrEqual(homeRule().plots.most);
    expect(offered.slice(0, 20)).toEqual([]);
    expect(listed.filter((n) => !sound.includes(n))).toEqual([]);
  });
});
