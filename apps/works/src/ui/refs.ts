/**
 * The names cards go by. A card is named by a reference, by its number in the rules' tables:
 *
 * - `item:<item>` a thing;
 * - `recipe:<item>` how a machine makes it, by the one thing its recipe names;
 * - `machine:<kind>` a kind of piece, and `machine:<kind>.<grade>` that kind at a grade above the
 *   first ("Belt II");
 * - `tile:<index>` whatever stands on a tile of the yard;
 * - `plot:<plot>` a plot of land;
 * - `node:<goal>` a goal: a lesson, a project, a commission or a piece of research; `order:story` is
 *   the node in hand, and `order:<id>` a side order, by the id it keeps wherever it hangs on the
 *   board (the rules' `orderAt`);
 * - `tool:<tool>` a tool a goal unlocks;
 * - `perk:<what>.<number>` a number a goal raises, as it will be (`perk:blueprints.<count>.<pieces>`,
 *   `perk:board`, `perk:tracks`, and a rocket a launch pad may be set to, `perk:rocket.<n>`);
 * - `tier:<n>` a tier, `step:<n>` a good's pricing step, and `gift:<goal>` what a finished goal leaves in town;
 * - `clock:<index>` the clock of whatever stands on a tile, and `clock:marked` the clocks of the
 *   area Select has marked: the Clock section, as a card of its own;
 * - `shares:<index>` the shares of the splitter on a tile: the Shares section, as a card of its own;
 * - `designs:all` the member's designs (`designs/designs.ts`), listed.
 *
 * What each prints is in `prints.ts`, and how each is drawn in `cards.ts`.
 */
import {
  ALL_ITEMS,
  type Goal,
  GOALS,
  type Item,
  ITEM_INFO,
  type Kind,
  KIND_INFO,
  type Land,
  type Plot,
  ROCKETS_N,
  type Tool,
  type Unlock,
  unlocked,
} from "@sequoia-leaf/factory";

export const itemRef = (k: Item): string => `item:${k}`;

/** A count may use the plural. Keep the speaker's words while opening the same good. */
export function itemNames(k: Item): { ref: string; name: string }[] {
  const info = ITEM_INFO[k];
  if (!info) return [];
  return [...new Set([info.name, info.name.toLowerCase(), info.many])].map((name) => ({ ref: itemRef(k), name }));
}

export const recipeRef = (k: Item): string => `recipe:${k}`;
/** A kind of piece; with a grade above the first, that kind at that grade. */
/** A kind, at a grade, and for a tunnel the tiles it passes under, which its price goes by: `machine:<kind>.<grade>.<span>`. */
export const machineRef = (k: Kind, grade = 1, span = 0): string =>
  span > 0 ? `machine:${k}.${grade}.${span}` : grade > 1 ? `machine:${k}.${grade}` : `machine:${k}`;
/** A piece named in a sentence. Its card keeps the name from the build menu. */
export const machineMention = (k: Kind) => ({ ref: machineRef(k), name: (KIND_INFO[k]?.name ?? "").toLowerCase() });
export const tileRef = (i: number): string => `tile:${i}`;
export const plotRef = (id: Plot): string => `plot:${id}`;
export const plotMention = ({ plot, name }: { plot: Plot; name: string }) => ({ ref: plotRef(plot), name });
/** A goal: a lesson, a project, a commission or a piece of research. */
export const nodeRef = (g: Goal): string => `node:${g}`;
/** A side order by its id, or the node in hand. */
export const orderRef = (id: number | "story"): string => `order:${id}`;
export const toolRef = (tool: Tool): string => `tool:${tool}`;
export const tierRef = (tier: number): string => `tier:${tier}`;
export const stepRef = (step: number): string => `step:${step}`;
/** What a finished goal leaves in town. */
export const giftRef = (g: Goal): string => `gift:${g}`;
/** The clock of the piece on a tile, or the clocks of the area Select has marked. */
export const clockRef = (of: number | "marked"): string => `clock:${of}`;
/** The member's designs, listed: one card. */
export const DESIGNS_REF = "designs:all";
/** The shares of the splitter on a tile. */
export const sharesRef = (i: number): string => `shares:${i}`;

/** The unlocks that are one thing or none, each its own card. */
type Flag = Extract<
  Unlock,
  {
    is:
      "board" | "first" | "ins" | "joining" | "felling" | "mouths" | "autohand" | "tracks" | "underclock" | "overclock";
  }
>;
const FLAGS: ReadonlySet<string> = new Set([
  "board",
  "first",
  "ins",
  "joining",
  "felling",
  "mouths",
  "autohand",
  "tracks",
  "underclock",
  "overclock",
]);
const isFlag = (u: Unlock): u is Flag => FLAGS.has(u.is);

/** The card of a thing unlocked: a kind's, an item's, a plot's (of plots, the cheapest's), a tool's, or the card of a number as it will be. */
export function unlockRef(u: Unlock): string {
  // Each that is one thing or none (the board, a splitter's flags, felling, wide mouths, the order clerk, endless research): by its name.
  if (isFlag(u)) return `perk:${u.is}`;
  switch (u.is) {
    case "kind":
      return machineRef(u.kind);
    case "grade":
      return machineRef(u.kind, u.grade);
    case "recipe":
      return recipeRef(u.item);
    case "plot":
      return plotRef(u.plot);
    // Plots put up for sale together: the card of the cheapest, which says how the rest are priced.
    case "land":
      return plotRef(u.first);
    case "tool":
      return toolRef(u.tool);
    case "blueprints":
      return `perk:blueprints.${u.count}.${u.pieces}`;
    case "number":
      return `perk:${u.of}.${u.to}`;
    // Overclock slots, as many as it adds.
    case "slots":
      return `perk:slots.${u.slots}`;
    // A rocket a launch pad may be set to: its own card, by its place among the rockets.
    case "rocket":
      return `perk:rocket.${u.rocket}`;
  }
}

/** What a launch pad may be set to the rocket of a place among the rockets unlocks, as `perk:rocket.<n>` names it: nothing for no rocket. */
export const rocketUnlock = (n: number, land: Land): Unlock | null =>
  unlocked({ rockets: [ROCKETS_N[n]?.id ?? ""] }, land)[0] ?? null;

/**
 * The thing whose picture stands for a goal: the first thing it unlocks, which is what the yard gets
 * for it; for a goal that unlocks nothing, the first thing it asks for.
 */
export function pictureRef(g: Goal, [first]: readonly Unlock[]): string | null {
  if (first) return unlockRef(first);
  const want = GOALS[g]?.want;
  const wanted = ALL_ITEMS.find((k) => (want?.[k] ?? 0) > 0);
  return wanted === undefined ? null : itemRef(wanted);
}
