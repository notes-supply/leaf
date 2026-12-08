import { isItemId, type ItemId } from "./content/items.ts";
import { isToolId, RACK_IDS, type RackItem } from "./content/tools.ts";

export type RackNote =
  | { t: "melted"; item: RackItem; acorns: number }
  | { t: "tongs"; piece: number; items: ItemId[] }
  | { t: "whetted"; piece: number; was: ItemId[]; now: ItemId[] };

export type Rack = Readonly<Partial<Record<RackItem, number>>>;

export const isRackItem = (v: unknown): v is RackItem => isItemId(v) || isToolId(v);

export const countOn = (rack: Rack, id: RackItem): number => rack[id] ?? 0;

export const kindsOn = (rack: Rack): RackItem[] => RACK_IDS.filter((id) => countOn(rack, id) > 0);

export const rackSize = (rack: Rack): number => kindsOn(rack).reduce((n, id) => n + countOn(rack, id), 0);

export function counted(rack: Rack, id: RackItem, by: number): Rack {
  const out: Partial<Record<RackItem, number>> = {};
  for (const kind of RACK_IDS) {
    const n = countOn(rack, kind) + (kind === id ? by : 0);
    if (n > 0) out[kind] = n;
  }
  return out;
}

export const withAll = (rack: Rack, items: readonly RackItem[]): Rack =>
  items.reduce((r, item) => counted(r, item, 1), rack);

export const rackOf = (items: readonly RackItem[]): Rack => withAll({}, items);
