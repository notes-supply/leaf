/** Every fitting is a normal research goal and a recipe. The material names live here,
 * on the factory side of the boundary. The country only needs the finished pieces. */
import { gearName, patterns, type Product, products } from "@sequoia-leaf/core/field.ts";

import type { Wants } from "./items.ts";
import type { RecipeInfo } from "./recipes.ts";
import type { ResearchInfo } from "./research.ts";

const designs: Record<Product, { from: Wants; needs: readonly string[] }> = {
  mallet: { from: { plank: 2, ingot: 1 }, needs: ["ingots"] },
  sling: { from: { plank: 1, stone: 2 }, needs: ["ingots"] },
  hook: { from: { tool: 1, brick: 1 }, needs: [] },
  bow: { from: { frame: 1, plank: 2 }, needs: [] },
  blunderbuss: { from: { shell: 2, ingot: 2 }, needs: [] },
  pike: { from: { lantern: 1, pole: 1 }, needs: ["workshop", "oilpress"] },
  pistol: { from: { ingot: 1, oil: 1, tool: 1 }, needs: ["workshop", "oilpress"] },
  rifle: { from: { spyglass: 1, gear: 2 }, needs: ["lenses"] },
  hammer: { from: { coil: 1, tool: 2 }, needs: ["windings", "sparkfolio"] },
  arc: { from: { wire: 2, coil: 1, pipe: 1 }, needs: ["windings", "pipework", "workshop", "sparkfolio"] },
  pitchgun: {
    from: { varnish: 1, pipe: 1, firework: 1 },
    needs: ["varnishing", "pipework", "fireworks", "workshop", "sparkfolio"],
  },
  prism: { from: { lattice: 1, clock: 1 }, needs: ["lattices", "clockmaking", "starfolio"] },
  plasma: { from: { cell: 2, hull: 1, bulb: 1 }, needs: ["cells", "hulls", "bulbs", "workshop", "starfolio"] },
  rail: { from: { girder: 1, coil: 2, cable: 1 }, needs: ["girders", "windings", "workshop", "turbines"] },
  nova: {
    from: { steelhull: 1, dish: 1, fuel: 1 },
    needs: ["hullplates", "dishes", "rocketfuel", "workshop", "turbines"],
  },
  sabre: { from: { steelhull: 1, lattice: 2 }, needs: ["hullplates", "lattices", "turbines"] },
  canvas: { from: { plank: 1, brick: 2 }, needs: ["ingots"] },
  shell: { from: { frame: 1, brick: 2 }, needs: [] },
  glaze: { from: { shell: 2, frame: 1 }, needs: [] },
  silk: { from: { oil: 1, hamper: 1 }, needs: ["oilpress"] },
  mantle: { from: { clock: 1, brass: 1 }, needs: ["clockmaking", "brassfolio"] },
  mesh: { from: { wire: 2, shell: 1 }, needs: ["breaker", "sparkfolio"] },
  oilskin: { from: { varnish: 2, hamper: 1 }, needs: ["varnishing", "sparkfolio"] },
  mirror: { from: { lattice: 1, glass: 2 }, needs: ["lattices", "starfolio"] },
  flight: { from: { hull: 1, cell: 1 }, needs: ["cells", "hulls", "starfolio"] },
  plate: { from: { steel: 2, cable: 1 }, needs: ["girders", "turbines"] },
  halo: { from: { steelhull: 1, cell: 2 }, needs: ["hullplates", "cells", "turbines"] },
  work: { from: { plank: 1, ingot: 2 }, needs: ["ingots"] },
  reed: { from: { tool: 1, plank: 2 }, needs: [] },
  clogs: { from: { hamper: 1, frame: 1 }, needs: [] },
  skates: { from: { lantern: 1, gear: 2 }, needs: ["workshop", "oilpress"] },
  spring: { from: { clock: 1, tool: 1 }, needs: ["clockmaking"] },
  spur: { from: { coil: 2, gear: 1 }, needs: ["windings", "sparkfolio"] },
  grips: { from: { tarmac: 1, tool: 1 }, needs: ["tarring", "sparkfolio"] },
  skip: { from: { lattice: 1, sleeper: 1 }, needs: ["lattices", "sleepers", "starfolio"] },
  jets: { from: { fuel: 1, cell: 1 }, needs: ["rocketfuel", "cells", "starfolio"] },
  piston: { from: { steel: 2, pipe: 1 }, needs: ["steel", "pipework", "turbines"] },
  phase: { from: { steelhull: 1, dish: 1 }, needs: ["hullplates", "dishes", "turbines"] },
  buggy: {
    from: { engine: 2, lattice: 1, sleeper: 2 },
    needs: ["ridgepath", "lattices", "sleepers", "workshop", "starfolio"],
  },
};

// Before the first Study the depot sets aside spare goods for the same queue.
const studyCost: readonly Wants[] = [
  { plank: 4 },
  { gear: 6 },
  { shell: 8 },
  { timber: 60 },
  { brass: 175 },
  { spark: 500 },
  { spark: 1500 },
  { star: 3000 },
  { star: 6200 },
  { steelfolio: 8500 },
  { steelfolio: 12500 },
];
export const GEAR_RESEARCH: readonly ResearchInfo[] = products.map((piece) => {
  const id = gearName(piece);
  const { name, tier } = patterns[piece];
  const cost = studyCost[tier];
  if (!cost) throw Error("No research cost for " + id);
  return { id, name, tier, cost, needs: designs[piece].needs, unlocks: { recipes: [id] }, equipment: piece };
});
export const GEAR_RECIPES: readonly RecipeInfo[] = products.map((piece) => {
  const { from } = designs[piece];
  const workshop = Object.keys(from).length > 2;
  return {
    out: gearName(piece),
    from,
    by: workshop ? "workshop" : "bench",
    ticks: piece === "buggy" ? 100 : workshop ? 40 : 20,
  };
});
