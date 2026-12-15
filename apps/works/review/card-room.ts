import { goal, item, kind, type Yard } from "@sequoia-leaf/factory";

/** One example of each kind the yard registers, apart from the plot
 * opened by tapping its sign. All ids belong to the same staged yard. */
export const cardSamples = {
  blueprint: () => "First line",
  road: () => 120,
  carts: (w: Yard) => w.routes[0]?.id,
  item: () => item("gear"),
  step: () => 1,
  recipe: () => item("gear"),
  machine: () => kind("smelter"),
  tile: (w: Yard) => w.kind.indexOf(kind("smelter")),
  node: () => goal("kits"),
  order: (w: Yard) => w.board[0]?.id,
  tool: () => "select",
  perk: () => "board",
  tier: () => 4,
  gift: () => goal("kits"),
  clock: (w: Yard) => w.kind.indexOf(kind("smelter")),
  shares: (w: Yard) => w.kind.indexOf(kind("splitter")),
  designs: () => "all",
  signs: () => "all",
};
