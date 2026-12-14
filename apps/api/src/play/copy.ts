import type { Yard } from "@sequoia-leaf/factory";
import { type Steps, together } from "@sequoia-leaf/factory/steps.ts";
import { townsKept } from "@sequoia-leaf/factory/towns.ts";

// For yards held by Play. A command increments rev and running the yard moves tick.
// A stopped yard can still move its saved time. Opening it can also refresh the towns
// a cart delivers to, without moving any of those three numbers.
export function yardEncoder(encode: (yard: Yard) => string | Steps<string>) {
  const saved = new WeakMap<Yard, { rev: number; tick: number; at: number; towns: string; text: string }>();
  function* steps(yard: Yard): Steps<string> {
    const { rev, tick, at } = yard;
    const towns = yard.routes.some((r) => r.town !== null) ? JSON.stringify(townsKept(yard.towns)) : "";
    const last = saved.get(yard);
    if (last && last.rev === rev && last.tick === tick && last.at === at && last.towns === towns) return last.text;
    const made = encode(yard);
    const text = typeof made === "string" ? made : yield* made;
    saved.set(yard, { rev, tick, at, towns, text });
    return text;
  }
  return Object.assign((yard: Yard) => together(steps(yard)), { steps });
}
