/**
 * Which parts of the country's plan are kept, and the line of those still to keep (`PlanLine`):
 * plain state, changed one thing at a time by the plan's service (`plan.ts`), which does the
 * keeping. The line begins in the order a page needs the parts (`HEAD`: the waters, the base, the
 * region's and the capital's far maps, the capital's part, then the country's far map, which takes
 * longest and is wanted only far out), and once those are kept the rest is put in the order the
 * plan's thread says (nearest the capital first). A part a page asks for goes to the front.
 *
 * It says how long a page should wait before it asks again for a part not kept yet (`wait`), from
 * how long each kind of part took to work out (`TYPICAL_MS` until one has been).
 */
import { BASE, COUNTRY_MAP, MAPS, townPart, WATERS } from "@sequoia-leaf/country";

/** The parts kept first, in this order, before the rest is put in order. */
export const HEAD: readonly string[] = [
  WATERS,
  BASE,
  ...MAPS.filter((m) => m !== COUNTRY_MAP),
  townPart(0),
  COUNTRY_MAP,
];

/** A part's kind, as its name begins: `waters`, `base`, `map`, `town`, `land` or `stretch`. */
const kindOf = (part: string): string => part.split("-")[0] ?? part;

/**
 * Milliseconds each kind of part takes to work out, until one has been here: as `bun run bake`
 * took on a loaded machine of 32 threads (`docs/COUNTRY.md`, section 8).
 */
export const TYPICAL_MS: Readonly<Record<string, number>> = {
  waters: 1_000,
  base: 45_000,
  map: 2_000,
  town: 15_000,
  stretch: 3_000,
  land: 200,
};

/** Seconds a page is told to wait at least and at most before it asks again. */
const WAIT_LEAST = 1;
const WAIT_MOST = 30;

/** Being worked out now: which, and since when (milliseconds, Leaf's clock). */
interface Now {
  readonly part: string;
  readonly since: number;
}

export class PlanLine {
  readonly #kept: Set<string>;
  /** Not kept, in the order they are to be: the front first. */
  #line: string[];
  /** Asked for by a page and not kept yet: they keep their place at the front when the line is put in order. */
  readonly #asked = new Set<string>();
  readonly #typical = new Map(Object.entries(TYPICAL_MS));
  #now: Now | null = null;
  #ordered = false;

  /** `parts` in the order a page needs them; `kept` those already kept. */
  constructor(parts: readonly string[], kept: ReadonlySet<string>) {
    this.#kept = new Set(kept);
    const missing = parts.filter((part) => !kept.has(part));
    this.#line = [...HEAD.filter((part) => missing.includes(part)), ...missing.filter((part) => !HEAD.includes(part))];
  }

  isKept(part: string): boolean {
    return this.#kept.has(part);
  }

  /** How many are not kept, the one being worked out among them. */
  get missing(): number {
    return this.#line.length + (this.#now === null ? 0 : 1);
  }

  /** Whether the rest of the line waits to be put in order: every part of `HEAD` is kept, and it has not been yet. */
  get toOrder(): boolean {
    return !this.#ordered && this.#now === null && !this.#line.some((part) => HEAD.includes(part));
  }

  /** The rest of the line, to be put in order. */
  get rest(): readonly string[] {
    return this.#line;
  }

  /** The line in the order given (what was not given keeps its place after), the parts asked for still first. */
  ordered(order: readonly string[]): void {
    this.#ordered = true;
    const given = order.filter((part) => this.#line.includes(part));
    const left = this.#line.filter((part) => !given.includes(part));
    const all = [...given, ...left];
    this.#line = [...all.filter((part) => this.#asked.has(part)), ...all.filter((part) => !this.#asked.has(part))];
  }

  /** The next part to work out, taken from the front, being worked out from `at`; null where none is left. */
  next(at: number): string | null {
    const part = this.#line.shift();
    if (part === undefined) return null;
    this.#now = { part, since: at };
    return part;
  }

  /** The part worked out now is kept, and took `ms` (worked out now, not found kept: `made`). */
  kept(part: string, ms: number, made: boolean): void {
    this.#now = null;
    this.#kept.add(part);
    this.#asked.delete(part);
    const kind = kindOf(part);
    if (made) this.#typical.set(kind, Math.round(((this.#typical.get(kind) ?? ms) * 3 + ms) / 4));
  }

  /** The part worked out now failed: it is not kept, and goes back in the line only when asked for again. */
  failed(): void {
    this.#now = null;
  }

  /** A part kept that is not there after all: not kept. */
  lost(part: string): void {
    this.#kept.delete(part);
  }

  /** A page asked for a part not kept: it goes to the front of the line, unless it is being worked out now. */
  asked(part: string): void {
    if (this.#kept.has(part)) return;
    this.#asked.add(part);
    if (this.#now?.part === part) return;
    this.#line = [part, ...this.#line.filter((p) => p !== part)];
  }

  /** Seconds a page should wait at `at` before it asks for a part not kept again: until it is likely kept. */
  wait(part: string, at: number): number {
    const typical = (p: string): number => this.#typical.get(kindOf(p)) ?? TYPICAL_MS.town ?? 0;
    const now = this.#now;
    let ms = now === null ? 0 : Math.max(0, typical(now.part) - (at - now.since));
    if (now?.part !== part)
      for (const p of this.#line) {
        ms += typical(p);
        if (p === part) break;
      }
    return Math.min(WAIT_MOST, Math.max(WAIT_LEAST, Math.ceil(ms / 1000)));
  }
}
