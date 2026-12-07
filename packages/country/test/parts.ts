/**
 * A pin's part, for a pin whose sites are made in processes of their own (`outpost.pins.ts`,
 * `seconds.pins.ts`): `PINS_PART=k/n` is the `k`th of `n` parts (CI runs the parts side by side, a job
 * each); unset, it is the whole, one part. The sites are dealt into slices, four a part: the site at
 * place `p` in its list is in slice `p % 4n`, and slice `s` in part `s % n`; so a part is the same sites
 * on any machine, and the parts together are every site, each once. A part's slices run each in a
 * process of its own, as many at once as there are processors (four at most).
 */
import { availableParallelism } from "node:os";

/** This run's part, `k` of `n`, from what `PINS_PART` says ("k/n"); the whole where it says nothing. */
export function partOf(said: string | undefined): readonly [number, number] {
  if (said === undefined || said === "") return [0, 1];
  const [k, n] = said.split("/").map(Number);
  if (k === undefined || n === undefined || !Number.isInteger(k) || !Number.isInteger(n) || k < 0 || k >= n)
    throw new Error(`PINS_PART is "k/n" with 0 <= k < n, not "${said}"`);
  return [k, n];
}

export const [PART, PARTS] = partOf(process.env["PINS_PART"]);
/** The slices the sites are dealt into: four a part. */
export const SLICES = 4 * PARTS;
/** This part's slices. */
const MINE = Array.from({ length: SLICES }, (_, s) => s).filter((s) => s % PARTS === PART);
/** How many slices' processes run at once. */
const AT_ONCE = Math.max(1, Math.min(4, availableParallelism()));

/** What a pin's name says of its part: nothing for the whole. */
export const partName = (): string => (PARTS > 1 ? `, part ${PART + 1} of ${PARTS}` : "");

/** The sites of a list (in its order) that are this part's. */
export const ours = <T>(all: readonly T[]): T[] => all.filter((_, p) => MINE.includes(p % SLICES));

/** How this part's slices ran: how many, and how many at once. */
export const slicesSaid = (): string => `${MINE.length} slices, ${AT_ONCE} at once`;

/** One slice, made and checked in a process of its own (`script <slice> <slices>`), which says one line of JSON. */
async function slice<F>(script: URL, s: number, read: (v: unknown) => v is F, what: string): Promise<F> {
  const run = Bun.spawn([process.execPath, script.pathname, `${s}`, `${SLICES}`], {
    stdout: "pipe",
    stderr: "inherit",
  });
  const [text, code] = await Promise.all([new Response(run.stdout).text(), run.exited]);
  if (code !== 0) throw new Error(`slice ${s} of ${what} ended with ${code}`);
  const found: unknown = JSON.parse(text);
  if (!read(found)) throw new Error(`slice ${s} of ${what} said something else`);
  return found;
}

/** This part's slices of `script`, `AT_ONCE` at a time, each read as what it finds. */
export async function slices<F>(script: URL, read: (v: unknown) => v is F, what: string): Promise<F[]> {
  const found: F[] = [];
  for (let at = 0; at < MINE.length; at += AT_ONCE)
    // oxlint-disable-next-line no-await-in-loop -- so many processes at once, then the next
    found.push(...(await Promise.all(MINE.slice(at, at + AT_ONCE).map((s) => slice(script, s, read, what)))));
  return found;
}
