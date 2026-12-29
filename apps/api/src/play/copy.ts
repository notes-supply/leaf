import type { Yard } from "@sequoia-leaf/factory";
import { type Steps, together } from "@sequoia-leaf/factory/steps.ts";
export function yardEncoder(encode: (yard: Yard) => string | Steps<string>) {
  const saved = new WeakMap<Yard, { rev: number; tick: number; at: number; text: string }>();
  function* steps(yard: Yard): Steps<string> {
    const { rev, tick, at } = yard;
    const last = saved.get(yard);
    if (last && last.rev === rev && last.tick === tick && last.at === at) return last.text;
    const made = encode(yard);
    const text = typeof made === "string" ? made : yield* made;
    saved.set(yard, { rev, tick, at, text });
    return text;
  }
  return Object.assign((yard: Yard) => together(steps(yard)), { steps });
}
