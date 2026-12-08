import type { Catalog } from "./catalog.ts";
import { ITEM_IDS, type ItemId, itemName, sortOf } from "./items.ts";

export const TOOL_IDS = ["tongs", "whetstone"] as const;
export type ToolId = (typeof TOOL_IDS)[number];
export type RackItem = ItemId | ToolId;

export interface ToolSpec {
  readonly name: string;
  readonly text: string;
  readonly quip: string;
}

export const TOOLS: Readonly<Record<ToolId, ToolSpec>> = {
  tongs: {
    name: "Tongs",
    text: "Drop on a figure: everything it holds goes back to the rack as it is.",
    quip: "For things too hot to hold by hand.",
  },
  whetstone: {
    name: "Whetstone",
    text: "Drop on a figure: each component and finished item it holds becomes another of the same sort, at random. Emblems stay.",
    quip: "Same blade, other edge.",
  },
};

export const isToolId = (v: unknown): v is ToolId => TOOL_IDS.some((id) => id === v);
// The one order a rack keeps its kinds in, any release's: only an order, never what is open.
export const RACK_IDS: readonly RackItem[] = [...ITEM_IDS, ...TOOL_IDS];
export const rackName = (cat: Catalog, id: RackItem): string => (isToolId(id) ? TOOLS[id].name : itemName(cat, id));
export const rackSortOf = (id: RackItem): "component" | "finished" | "emblem" | "tool" =>
  isToolId(id) ? "tool" : sortOf(id);

export const MELT = { component: 1, finished: 3, emblem: 3, tool: 2 } as const;
export const meltValue = (id: RackItem): number => MELT[rackSortOf(id)];

export const TOOL_ODDS = { boss: 2, trouble: 10, endlessPast: 15, endlessEvery: 10 } as const;
