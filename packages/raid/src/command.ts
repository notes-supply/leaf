import type { Met } from "@sequoia-leaf/core";

import type { EndlessWay } from "./content/endless.ts";
import { isItemId, type ItemId } from "./content/items.ts";
import type { LookKind } from "./content/looks.ts";
import type { RackItem } from "./content/tools.ts";
import { feed } from "./feed.ts";
import { isRecord, isWhole } from "./party.ts";
import { forgeItems, melt, useTongs, useWhetstone } from "./rack.ts";
import { isRackItem } from "./racks.ts";
import {
  abandon,
  beginFight,
  buy,
  buyXp,
  choose,
  type Done,
  giveItem,
  hold,
  move,
  redraw,
  type Run,
  type RunView,
  rustle,
  sell,
  type Spot,
  stopItems,
  takeTakings,
  toBench,
} from "./run.ts";
import type { Slot } from "./way.ts";

export type { Slot } from "./way.ts";

export type RunCommand =
  | { do: "choose"; option: number }
  | { do: "redraw" }
  | { do: "buy"; offer: number }
  | { do: "sell"; from: Spot }
  | { do: "feed"; from: Spot; to: Spot }
  | { do: "move"; from: Spot; to: Spot }
  | { do: "bench"; seat: number }
  | { do: "rustle" }
  | { do: "hold"; on: boolean }
  | { do: "noItems"; on: boolean }
  | { do: "xp" }
  | { do: "give"; item: ItemId; to: Spot }
  | { do: "forge"; item: ItemId; with: ItemId }
  | { do: "melt"; item: RackItem }
  | { do: "tongs"; to: Spot }
  | { do: "whetstone"; to: Spot }
  | { do: "fight" }
  | { do: "take" }
  | { do: "abandon" };
type RunDo = RunCommand["do"];
type CommandOf<D extends RunDo> = Extract<RunCommand, { do: D }>;

export interface RunCtx {
  readonly met?: Met | undefined;
}

export type Spec<C extends RunCommand> = {
  readonly read: (v: Record<string, unknown>) => C | null;
} & (
  | { readonly whose: "plan"; readonly draws: false; readonly run: (run: RunView, c: C) => Done }
  | { readonly whose: "plan" | "clock"; readonly draws: true; readonly run: (run: Run, c: C, ctx: RunCtx) => Done }
);

function spotOf(v: unknown): Spot | null {
  if (!isRecord(v) || (v.on !== "board" && v.on !== "bench") || !isWhole(v.at, 0, 63)) return null;
  return { on: v.on, at: v.at };
}
const itemOf = (v: unknown): ItemId | null => (isItemId(v) ? v : null);

export const COMMANDS = {
  choose: {
    read: (v) => (isWhole(v.option, 0, 15) ? { do: "choose", option: v.option } : null),
    whose: "plan",
    draws: true,
    run: (run, c) => choose(run, c.option),
  },
  redraw: { read: () => ({ do: "redraw" }), whose: "plan", draws: true, run: (run) => redraw(run) },
  buy: {
    read: (v) => (isWhole(v.offer, 0, 15) ? { do: "buy", offer: v.offer } : null),
    whose: "plan",
    draws: false,
    run: (run, c) => buy(run, c.offer),
  },
  sell: {
    read: (v) => {
      const from = spotOf(v.from);
      return from && { do: "sell", from };
    },
    whose: "plan",
    draws: false,
    run: (run, c) => sell(run, c.from),
  },
  feed: {
    read: (v) => {
      const from = spotOf(v.from);
      const to = spotOf(v.to);
      return from && to && { do: "feed", from, to };
    },
    whose: "plan",
    draws: false,
    run: (run, c) => feed(run, c.from, c.to),
  },
  move: {
    read: (v) => {
      const from = spotOf(v.from);
      const to = spotOf(v.to);
      return from && to && { do: "move", from, to };
    },
    whose: "plan",
    draws: false,
    run: (run, c) => move(run, c.from, c.to),
  },
  bench: {
    read: (v) => (isWhole(v.seat, 0, 63) ? { do: "bench", seat: v.seat } : null),
    whose: "plan",
    draws: false,
    run: (run, c) => toBench(run, c.seat),
  },
  rustle: { read: () => ({ do: "rustle" }), whose: "plan", draws: true, run: (run) => rustle(run) },
  hold: {
    read: (v) => (typeof v.on === "boolean" ? { do: "hold", on: v.on } : null),
    whose: "plan",
    draws: false,
    run: (run, c) => hold(run, c.on),
  },
  noItems: {
    read: (v) => (typeof v.on === "boolean" ? { do: "noItems", on: v.on } : null),
    whose: "plan",
    draws: false,
    run: (run, c) => stopItems(run, c.on),
  },
  xp: { read: () => ({ do: "xp" }), whose: "plan", draws: false, run: (run) => buyXp(run) },
  give: {
    read: (v) => {
      const item = itemOf(v.item);
      const to = spotOf(v.to);
      return to && item !== null ? { do: "give", item, to } : null;
    },
    whose: "plan",
    draws: false,
    run: (run, c) => giveItem(run, c.item, c.to),
  },
  forge: {
    read: (v) => {
      const item = itemOf(v.item);
      const other = itemOf(v.with);
      return item !== null && other !== null ? { do: "forge", item, with: other } : null;
    },
    whose: "plan",
    draws: false,
    run: (run, c) => forgeItems(run, c.item, c.with),
  },
  melt: {
    read: (v) => (isRackItem(v.item) ? { do: "melt", item: v.item } : null),
    whose: "plan",
    draws: false,
    run: (run, c) => melt(run, c.item),
  },
  tongs: {
    read: (v) => {
      const to = spotOf(v.to);
      return to && { do: "tongs", to };
    },
    whose: "plan",
    draws: false,
    run: (run, c) => useTongs(run, c.to),
  },
  whetstone: {
    read: (v) => {
      const to = spotOf(v.to);
      return to && { do: "whetstone", to };
    },
    whose: "plan",
    draws: true,
    run: (run, c) => useWhetstone(run, c.to),
  },
  fight: { read: () => ({ do: "fight" }), whose: "clock", draws: true, run: (run) => beginFight(run) },
  take: { read: () => ({ do: "take" }), whose: "clock", draws: true, run: (run, _, ctx) => takeTakings(run, ctx.met) },
  abandon: { read: () => ({ do: "abandon" }), whose: "clock", draws: true, run: (run) => abandon(run) },
} as const satisfies { readonly [D in RunDo]: Spec<CommandOf<D>> };

const SPECS: { readonly [D in RunDo]: Spec<CommandOf<D>> } = COMMANDS;
const specOf = <D extends RunDo>(name: D): Spec<CommandOf<D>> => SPECS[name];
const isRunDo = (name: unknown): name is RunDo => typeof name === "string" && Object.hasOwn(SPECS, name);
const specNamed = (name: unknown): Spec<RunCommand> | null => (isRunDo(name) ? specOf(name) : null);

type Specs = typeof COMMANDS;
type Planning = { [D in RunDo]: Specs[D]["whose"] extends "plan" ? D : never }[RunDo];
type DrawsNothing = { [D in RunDo]: Specs[D]["draws"] extends false ? D : never }[RunDo];
export type PlanningCommand = CommandOf<Planning>;
export type Predicted = CommandOf<DrawsNothing>;

export const isPlanning = <C extends { do: string }>(c: C): c is Extract<C, { do: Planning }> =>
  specNamed(c.do)?.whose === "plan";
export const isPredicted = <C extends { do: string }>(c: C): c is Extract<C, { do: DrawsNothing }> =>
  specNamed(c.do)?.draws === false;

export type Aimed<C extends RunCommand = RunCommand> = C extends unknown ? C & { slot?: Slot } : never;
export const aimedAt = (c: Aimed): Slot => c.slot ?? "main";

export type TableCommand =
  | { do: "start"; trail: number; own?: boolean }
  | { do: "start"; course: EndlessWay; own?: boolean }
  | { do: "trail"; trail: number }
  | { do: "look"; kind: LookKind; look: string }
  | { do: "buyLook"; kind: LookKind; look: string };

export type RaidCommand = TableCommand | Aimed;
export type RaidCommandName = RaidCommand["do"];

export const isRunCommand = (c: RaidCommand): c is Aimed => isRunDo(c.do);

export function plan(run: RunView, c: RunCommand): Done | null {
  const spec = specOf(c.do);
  return spec.draws ? null : spec.run(run, c);
}

export function act(run: Run, c: RunCommand, ctx: RunCtx = {}): Done {
  const spec = specOf(c.do);
  return spec.draws ? spec.run(run, c, ctx) : spec.run(run, c);
}

export const legal = (run: RunView, c: Predicted): boolean => plan(structuredClone(run), c)?.ok === true;

export const readRunCommand = (v: Record<string, unknown>): RunCommand | null => specNamed(v.do)?.read(v) ?? null;

function slotSaid(v: Record<string, unknown>): Slot | null {
  if (v.slot === undefined) return v.endless === true ? "endless" : "main";
  return v.slot === "main" || v.slot === "endless" ? v.slot : null;
}

export function readAimed(v: Record<string, unknown>): Aimed | null {
  const c = readRunCommand(v);
  const slot = slotSaid(v);
  if (c === null || slot === null) return null;
  return slot === "main" ? c : { ...c, slot };
}
