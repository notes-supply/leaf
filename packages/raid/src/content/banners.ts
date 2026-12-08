// Every other `from` and `until` is a release's moment, so a banner is open for the whole of an era or none of it.
import type { FigureId } from "./figures.ts";
import { ALL_OPEN, CLOSES, type ReleaseId } from "./releases.ts";

export interface Banner {
  readonly id: string;
  readonly name?: string;
  readonly opens: ReleaseId;
  readonly from: number;
  readonly until: number;
  readonly headliner: FigureId;
  readonly look: Look;
  readonly shows: "name" | "title";
  readonly featured: readonly FigureId[];
}
export type Look = "set" | "skin";

export const BANNERS: readonly Banner[] = [
  {
    id: "banner-1",
    opens: "base",
    from: Date.UTC(2026, 10, 23),
    until: CLOSES["banner-1"],
    headliner: "banner-1",
    look: "skin",
    shows: "name",
    featured: [],
  },
  {
    id: "groot-night",
    name: "Groot Night",
    opens: "groot-night",
    from: ALL_OPEN,
    until: CLOSES["groot-night"],
    headliner: "commodore",
    look: "skin",
    shows: "title",
    featured: ["crab8", "clutch", "crab31", "munch", "peep", "seqwawa"],
  },
  {
    id: "penguin-month",
    name: "Penguin Month",
    opens: "penguin-month",
    from: ALL_OPEN,
    until: CLOSES["penguin-month"],
    headliner: "yule",
    look: "set",
    shows: "title",
    featured: ["flurry", "pomp", "larp", "jet", "dibs"],
  },
  {
    id: "up-the-tree",
    name: "Up The Tree",
    opens: "up-the-tree",
    from: ALL_OPEN,
    until: CLOSES["up-the-tree"],
    headliner: "leetanns",
    look: "set",
    shows: "title",
    featured: ["unc", "ace", "bhlue", "flop", "vi"],
  },
];

export const GROVE = "grove";
