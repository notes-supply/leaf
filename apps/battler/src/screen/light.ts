import { carries, type Catalog, type ItemId, type TraitId, type UnitKind } from "@sequoia-leaf/raid";

export interface Light {
  pointed: TraitId | null;
  kept: TraitId | null;
  since: number;
}

export const light: Light = { pointed: null, kept: null, since: -9 };

export const litTrait = (l: Light = light): TraitId | null => l.pointed ?? l.kept;

const changing = (l: Light, now: number, change: () => void): boolean => {
  const was = litTrait(l);
  change();
  if (litTrait(l) !== was) l.since = now;
  return litTrait(l) !== was;
};

export const point = (trait: TraitId, now: number, l: Light = light): boolean =>
  changing(l, now, () => {
    l.pointed = trait;
  });
export const unpoint = (trait: TraitId, now: number, l: Light = light): boolean =>
  changing(l, now, () => {
    if (l.pointed === trait) l.pointed = null;
  });
export function toggle(trait: TraitId, now: number, l: Light = light): boolean {
  changing(l, now, () => {
    l.kept = l.kept === trait ? null : trait;
  });
  return l.kept === trait;
}
export const keep = (trait: TraitId, now: number, l: Light = light): boolean =>
  changing(l, now, () => {
    l.kept = trait;
  });
export const letGo = (now: number, l: Light = light): boolean =>
  changing(l, now, () => {
    l.kept = null;
  });
export const lightUp = (pointed: TraitId | null, kept: TraitId | null, now: number, l: Light = light): boolean =>
  changing(l, now, () => {
    l.pointed = pointed;
    l.kept = kept;
  });
export const forget = (now: number, l: Light = light): boolean =>
  changing(l, now, () => {
    l.kept = null;
    l.pointed = null;
  });

export function hopOf(since: number, now: number, order: number): number {
  const k = (now - since - order * 0.05) / 0.28;
  return k <= 0 || k >= 1 ? 0 : Math.sin(k * Math.PI) * 4;
}

export const DIM = 0.45;
export function shineOf(
  cat: Catalog,
  kind: UnitKind,
  items: readonly ItemId[],
  x: number,
  now: number,
  l: Light = light,
): { lit: boolean; dim: boolean; hop: number } {
  const trait = litTrait(l);
  if (!trait) return { lit: false, dim: false, hop: 0 };
  const has = carries(cat, kind, items, trait);
  return { lit: has, dim: !has, hop: has ? hopOf(l.since, now, Math.max(0, Math.round(x / 18))) : 0 };
}
