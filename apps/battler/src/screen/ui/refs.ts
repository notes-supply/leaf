import { type BoonId, type FigureId, isRackItem, isTraitId, type RackItem, type TraitId } from "@sequoia-leaf/raid";

import type { Aim } from "../making.ts";

export const figureRef = (kind: FigureId): string => `figure:${kind}`;
export const pieceRef = (id: number): string => `piece:${id}`;
export const foeRef = (seat: number): string => `foe:${seat}`;
export const unitRef = (id: number): string => `unit:${id}`;
export const traitRef = (id: TraitId): string => `trait:${id}`;
// The almanac's lore card is in Leaf's era, never an idle run's.
export const traitRefFrom = (id: TraitId, lore: boolean | undefined, own: boolean): string =>
  lore === true ? `${traitRef(id)}/lore${own ? "/own" : ""}` : traitRef(id);
export const itemRef = (id: RackItem, onRack = false): string => (onRack ? `item:${id}@rack` : `item:${id}`);
export const boonRef = (id: BoonId): string => `boon:${id}`;
export const dropRef = (item: RackItem, aim: Aim): string =>
  "piece" in aim ? `drop:${item}:piece:${aim.piece}` : `drop:${item}:rack:${aim.rack}`;

export const traitOfRef = (ref: string | null): TraitId | null => {
  const id = ref?.startsWith("trait:") ? (ref.slice(6).split("/")[0] ?? "") : "";
  return isTraitId(id) ? id : null;
};
export const itemOfRef = (ref: string | null): RackItem | null => {
  const id = ref?.startsWith("item:") ? (ref.slice(5).split(/[@/]/)[0] ?? "") : "";
  return isRackItem(id) ? id : null;
};
export function dropOfId(id: string): { item: RackItem; aim: Aim } | null {
  const [item, what, n] = id.split(":");
  if (!isRackItem(item) || n === undefined) return null;
  if (what === "piece") return { item, aim: { piece: Number(n) } };
  return what === "rack" && isRackItem(n) ? { item, aim: { rack: n } } : null;
}
