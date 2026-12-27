// Every other `from` and `until` is a release's moment, so a banner is open for the whole of an era or none of it.
import type { FigureId } from "./figures.ts";
import { ALL_OPEN, CLOSES, NEXUS_OPENS, type ReleaseId } from "./releases.ts";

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
  readonly again?: string;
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
  {
    id: "nexus",
    name: "Nexus of Light",
    opens: "nexus",
    from: NEXUS_OPENS,
    until: CLOSES.nexus,
    headliner: "firstlight",
    look: "skin",
    shows: "name",
    featured: [
      "caller",
      "lastlight",
      "suspenders",
      "redcoat",
      "lunamoth",
      "fallenangel",
      "nightcoat",
      "longshot",
      "banker",
      "suit",
      "flowers",
      "stripes",
      "sketch",
      "paws",
      "fieldkit",
      "oracle",
      "sergeant",
      "violet",
    ],
  },
  {
    id: "groot-night-again",
    name: "Groot Night",
    again: "groot-night",
    opens: "nexus",
    from: NEXUS_OPENS,
    until: CLOSES["groot-night-again"],
    headliner: "commodore",
    look: "skin",
    shows: "title",
    featured: ["ribbon", "hamster", "ranger", "cape", "knight", "suit", "star"],
  },
];

export const GROVE = "grove";
