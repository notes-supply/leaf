import { outpostOf, type Yard } from "@sequoia-leaf/factory";

export function copyYard(y: Yard): Yard {
  const { land, wire: _, outposts, ...rest } = y;
  const copy: Yard = { ...structuredClone(rest), land, wire: null, outposts: [] };
  for (const o of outposts) {
    const { land: on, wire: _w, home: _h, outposts: _o, ...own } = o;
    outpostOf(copy, { ...structuredClone(own), land: on, wire: null });
  }
  return copy;
}
