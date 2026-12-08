import { rigOf } from "@sequoia-leaf/figures/sprites.ts";
import { CREAM, GOLD } from "@sequoia-leaf/kit/palette.ts";
import { lightOf, PALE, type Tone } from "@sequoia-leaf/kit/tones.ts";
import type { UnitKind } from "@sequoia-leaf/raid";
import type { Catalog } from "@sequoia-leaf/raid/content/catalog.ts";

import { colourOf } from "./board.ts";

export interface Livery {
  readonly main: Tone;
  readonly trim: Tone;
  readonly core: Tone;
  readonly spark: Tone;
}

export function liveryFrom(tones: readonly Tone[]): Livery {
  const [main = PALE, ...rest] = tones;
  const light = rest.toSorted((a, b) => lightOf(b[1]) - lightOf(a[1]));
  const core = light[0] ?? PALE;
  return { main, core, trim: light.length > 1 ? (light.at(-1) ?? main) : main, spark: light[1] ?? core };
}

const worn = new WeakMap<object, Livery>();

export function liveryOf(cat: Catalog, kind: UnitKind): Livery {
  const body = rigOf(kind);
  if (!body) {
    const col = colourOf(cat, kind);
    return { main: [col, col], trim: [col, col], core: [GOLD[1], CREAM], spark: [col, CREAM] };
  }
  let l = worn.get(body);
  if (!l) {
    l = liveryFrom(body.tones);
    worn.set(body, l);
  }
  return l;
}

export const ownOf = (cat: Catalog, kind: UnitKind): readonly string[] => {
  const l = liveryOf(cat, kind);
  return [l.main[1], l.trim[1], l.core[1], l.spark[1]];
};
