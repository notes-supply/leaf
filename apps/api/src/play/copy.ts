import { outpostOf, type Yard } from "@sequoia-leaf/factory";
import { townsKept } from "@sequoia-leaf/factory/towns.ts";

export function copyYard(y: Yard): Yard {
  const { land, wire: _, outposts, ...rest } = y;
  const copy: Yard = { ...structuredClone(rest), land, wire: null, outposts: [] };
  for (const o of outposts) {
    const { land: on, wire: _w, home: _h, outposts: _o, ...own } = o;
    outpostOf(copy, { ...structuredClone(own), land: on, wire: null });
  }
  return copy;
}

// For yards held by Play. A command increments rev and running the yard moves tick.
// A stopped yard can still move its saved time. Opening it can also refresh the towns
// a cart delivers to, without moving any of those three numbers.
export function yardEncoder(encode: (yard: Yard) => string): (yard: Yard) => string {
  const saved = new WeakMap<Yard, { rev: number; tick: number; at: number; towns: string; text: string }>();
  return (yard) => {
    const { rev, tick, at } = yard;
    const towns = yard.routes.some((r) => r.town !== null) ? JSON.stringify(townsKept(yard.towns)) : "";
    const last = saved.get(yard);
    if (last && last.rev === rev && last.tick === tick && last.at === at && last.towns === towns) return last.text;
    const text = encode(yard);
    saved.set(yard, { rev, tick, at, towns, text });
    return text;
  };
}
