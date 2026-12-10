// How many lines the Worker judges a UTC day and a second, whoever holds the secret. Change a ceiling here and deploy.
export const CEILING = { day: 20_000, second: 20 } as const;

export interface Count {
  readonly day: number;
  readonly usedToday: number;
  readonly second: number;
  readonly usedThisSecond: number;
}

export const FRESH: Count = { day: 0, usedToday: 0, second: 0, usedThisSecond: 0 };

export type Taken = { readonly ok: true; readonly count: Count } | { readonly ok: false; readonly retryAfter: number };

const DAY_MS = 86_400_000;

// One call to the model, counted against the UTC day and the current second. A refused call is not counted.
export function take(count: Count, now: number, ceiling: { day: number; second: number } = CEILING): Taken {
  const day = Math.floor(now / DAY_MS);
  const second = Math.floor(now / 1000);
  const usedToday = count.day === day ? count.usedToday : 0;
  const usedThisSecond = count.second === second ? count.usedThisSecond : 0;
  if (usedToday >= ceiling.day) return { ok: false, retryAfter: Math.ceil(((day + 1) * DAY_MS - now) / 1000) };
  if (usedThisSecond >= ceiling.second) return { ok: false, retryAfter: 1 };
  return { ok: true, count: { day, usedToday: usedToday + 1, second, usedThisSecond: usedThisSecond + 1 } };
}

const isCount = (x: unknown): x is Count =>
  typeof x === "object" &&
  x !== null &&
  "day" in x &&
  typeof x.day === "number" &&
  "usedToday" in x &&
  typeof x.usedToday === "number" &&
  "second" in x &&
  typeof x.second === "number" &&
  "usedThisSecond" in x &&
  typeof x.usedThisSecond === "number";

// The part of a SQLite-backed Durable Object's state the ceiling uses.
export interface CeilingState {
  readonly storage: { readonly kv: { get(key: string): unknown; put(key: string, value: unknown): void } };
}

// One instance for the whole Worker, so every call anywhere is counted in one place, one at a time. The storage
// calls are synchronous, so nothing can run between reading the count and writing it back.
export class Ceiling {
  readonly #state: CeilingState;
  readonly #now: () => number;

  constructor(state: CeilingState, _env: unknown, now: () => number = Date.now) {
    this.#state = state;
    this.#now = now;
  }

  fetch(): Response {
    const before = this.#state.storage.kv.get("count");
    const taken = take(isCount(before) ? before : FRESH, this.#now());
    if (!taken.ok) return new Response(null, { status: 429, headers: { "retry-after": String(taken.retryAfter) } });
    this.#state.storage.kv.put("count", taken.count);
    return new Response(null, { status: 204 });
  }
}
