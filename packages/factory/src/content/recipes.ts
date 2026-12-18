import { designs, gearName } from "./gear/index.ts";
/**
 * How each thing is made. Every item that does not come from the ground has exactly one recipe:
 * what goes in and how many of each, which machine does it, and how long that machine takes to make
 * one. A recipe may make one thing more beside it, one with each (`also`): steel's slag.
 */
import type { ItemName, Wants } from "./items.ts";

/**
 * The machines that make things: one thing in, two in, three in; the cracker, which turns one of a
 * still's things into the next lighter; and tier 9's blast furnace, and its air works, which makes
 * oxygen from nothing but power (a recipe of no parts).
 */
export type Maker = "mill" | "bench" | "workshop" | "cracker" | "furnace" | "airworks";

export interface RecipeInfo {
  readonly out: ItemName;
  readonly from: Wants;
  readonly by: Maker;
  /** A by-product: one of it is made with every one of `out`, and leaves by its maker's own way out for it (`KindDef.ports`). */
  readonly also?: ItemName;
  /** Ticks of work at grade 1. Ten ticks are a second. */
  readonly ticks: number;
  /** For a mill, which of its faces the work shows: it saws, fires or presses by what arrives. */
  readonly face?: "saw" | "kiln" | "press";
}

export const RECIPES: readonly RecipeInfo[] = [
  { out: "plank", from: { deadfall: 1 }, by: "mill", ticks: 12, face: "saw" },
  { out: "brick", from: { stone: 1 }, by: "mill", ticks: 12, face: "kiln" },
  { out: "ingot", from: { ore: 1 }, by: "mill", ticks: 12, face: "kiln" },
  { out: "pot", from: { clay: 1 }, by: "mill", ticks: 12, face: "kiln" },
  { out: "glass", from: { sand: 1 }, by: "mill", ticks: 12, face: "kiln" },
  { out: "oil", from: { resin: 1 }, by: "mill", ticks: 12, face: "press" },
  { out: "tool", from: { plank: 1, ingot: 1 }, by: "bench", ticks: 20 },
  { out: "gear", from: { ingot: 1, brick: 1 }, by: "bench", ticks: 20 },
  { out: "frame", from: { plank: 1, brick: 1 }, by: "bench", ticks: 20 },
  { out: "hamper", from: { plank: 2, pot: 1 }, by: "bench", ticks: 20 },
  { out: "shell", from: { pot: 1, glass: 2 }, by: "bench", ticks: 20 },
  { out: "lantern", from: { glass: 2, ingot: 1, oil: 1 }, by: "workshop", ticks: 30 },
  { out: "engine", from: { tool: 1, gear: 1 }, by: "bench", ticks: 30 },
  { out: "pole", from: { frame: 1, gear: 1 }, by: "bench", ticks: 30 },
  { out: "kit", from: { tool: 1, lantern: 1, hamper: 2 }, by: "workshop", ticks: 40 },
  { out: "beacon", from: { pole: 1, lantern: 1, engine: 1 }, by: "workshop", ticks: 80 },
  { out: "crab", from: { engine: 1, shell: 1, lantern: 1 }, by: "workshop", ticks: 80 },
  { out: "timber", from: { frame: 1, pot: 1 }, by: "bench", ticks: 30 },
  { out: "brass", from: { gear: 1, lantern: 1, ingot: 1 }, by: "workshop", ticks: 40 },
  // Tier 4's long works. Each is after every older recipe of its machine, so that a machine fed for
  // an older one goes on making it.
  { out: "pipe", from: { ingot: 2, oil: 1 }, by: "bench", ticks: 20 },
  { out: "firework", from: { pot: 1, oil: 1 }, by: "bench", ticks: 20 },
  { out: "spyglass", from: { pipe: 1, glass: 2 }, by: "bench", ticks: 30 },
  { out: "clock", from: { gear: 2, frame: 1, glass: 1 }, by: "workshop", ticks: 40 },
  { out: "orrery", from: { clock: 2, spyglass: 1, brass: 1 }, by: "workshop", ticks: 80 },
  // Tier 5, the wire: what is made of a breaker's copper and slag. Each is after every older recipe
  // of its machine, and no new one's parts are all found in another's of its machine.
  { out: "gravel", from: { slag: 1 }, by: "mill", ticks: 12, face: "press" },
  { out: "wire", from: { copper: 1 }, by: "mill", ticks: 12, face: "press" },
  { out: "coil", from: { wire: 2, ingot: 1 }, by: "bench", ticks: 20 },
  { out: "bulb", from: { wire: 1, glass: 1 }, by: "bench", ticks: 20 },
  { out: "spark", from: { coil: 1, bulb: 1, gear: 1 }, by: "workshop", ticks: 40 },
  { out: "telegraph", from: { coil: 2, bulb: 1, frame: 1 }, by: "workshop", ticks: 80 },
  { out: "lights", from: { bulb: 2, wire: 1, pole: 1 }, by: "workshop", ticks: 40 },
  // Tier 6, the still: a cracker turns pitch into creosote and creosote into spirit (a still makes all
  // three, and the planner plans creosote and spirit from it); a bench makes one good of each.
  { out: "creosote", from: { pitch: 2 }, by: "cracker", ticks: 10 },
  { out: "spirit", from: { creosote: 2 }, by: "cracker", ticks: 10 },
  { out: "tarmac", from: { gravel: 1, pitch: 1 }, by: "bench", ticks: 20 },
  { out: "sleeper", from: { plank: 2, creosote: 1 }, by: "bench", ticks: 20 },
  { out: "varnish", from: { spirit: 1, oil: 1 }, by: "bench", ticks: 20 },
  // Tier 7, the signal: what a grower is fed, and what star crystal is for. Star crystal itself has no
  // recipe: it lies in the ground, and a grower grows it (`grow.ts`).
  { out: "feed", from: { spirit: 1, glass: 1 }, by: "bench", ticks: 20 },
  { out: "lattice", from: { crystal: 2, wire: 1 }, by: "bench", ticks: 20 },
  { out: "star", from: { lattice: 1, coil: 1, varnish: 1 }, by: "workshop", ticks: 40 },
  { out: "dish", from: { lattice: 2, telegraph: 1, sleeper: 1 }, by: "workshop", ticks: 80 },
  // Tier 8, the launch: a cell, which a charger charges (`charge.ts`); a hull section, of a breaker's
  // copper and a still's pitch; rocket fuel, of its spirit and creosote. A rocket has no recipe: a
  // launch pad launches it at once from its parts (`rockets.ts`).
  { out: "cell", from: { crystal: 1, coil: 1 }, by: "bench", ticks: 20 },
  { out: "hull", from: { copper: 2, pitch: 1, frame: 1 }, by: "workshop", ticks: 40 },
  { out: "fuel", from: { spirit: 2, creosote: 1 }, by: "bench", ticks: 20 },
  // Tier 9, the furnace: an air works makes oxygen from power alone, of no parts; a blast furnace makes
  // steel of ingots, coal and oxygen, with 1 slag beside each by a way out of its own (the first recipe
  // with a by-product), and anneals copper with coal; a bench and a workshop make the rest. Steel and
  // oxygen are known from the start, their machines locked; the rest each tier 9 lesson unlocks in turn.
  { out: "oxygen", from: {}, by: "airworks", ticks: 20 },
  { out: "steel", from: { ingot: 2, coal: 2, oxygen: 1 }, by: "furnace", also: "slag", ticks: 40 },
  { out: "annealed", from: { copper: 2, coal: 1 }, by: "furnace", ticks: 40 },
  { out: "girder", from: { steel: 2, frame: 1 }, by: "bench", ticks: 20 },
  { out: "cable", from: { annealed: 2, varnish: 1 }, by: "bench", ticks: 20 },
  { out: "turbine", from: { girder: 1, coil: 1, gear: 2 }, by: "workshop", ticks: 40 },
  { out: "steelfolio", from: { girder: 1, cable: 1, lattice: 1 }, by: "workshop", ticks: 40 },
  // Tier 10, the long road: a bench bolts a girder to a hull section, as long at it as a workshop is
  // at the hull, so a rocket of steel hulls is as many line-hours as one of hull sections.
  { out: "steelhull", from: { hull: 1, girder: 1 }, by: "bench", ticks: 40 },
  // The reactor (`reactor.ts`): a fuel rod, of star crystal in a steel can.
  { out: "rod", from: { crystal: 4, steel: 1 }, by: "workshop", ticks: 80 },
  ...designs.map(({ id, make: { from, by, ticks } }) => ({ out: gearName(id), from, by, ticks })),
];
