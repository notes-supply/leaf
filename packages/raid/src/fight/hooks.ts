import { pick } from "@sequoia-leaf/core";

import type { BoonId } from "../content/boons.ts";
import { type Catalog, catalogAt } from "../content/catalog.ts";
import { abilityNumber, type UnitKind } from "../content/figures.ts";
import { carries, type ItemId, type ItemStats } from "../content/items.ts";
import { type TraitId, traitNumber } from "../content/traits.ts";
import type { Side } from "../hex.ts";
import type { Placed } from "../party.ts";
import { withAll } from "../racks.ts";
import type { Fought, Note, Run } from "../run.ts";
import type { Fight, Unit } from "./types.ts";

export interface Switching {
  readonly side: Side;
  readonly mine: readonly Unit[];
  readonly members: readonly Unit[];
  readonly step: number;
  readonly v: (name: string) => number;
}
export type Numbers = Pick<Switching, "side" | "step" | "v">;
export type Grows = Partial<ItemStats>;
export type Rise = { readonly up: "now" } | { readonly up: "later"; readonly back: number };

export interface Hooks {
  sits?: (f: Fight, p: Placed, s: Numbers) => Grows | null;
  on?: (f: Fight, s: Switching) => readonly Unit[];
  seated?: (f: Fight, s: Switching) => void;
  second?: (f: Fight, u: Unit, s: Switching) => void;
  attacks?: (f: Fight, u: Unit, s: Switching) => number;
  casts?: (f: Fight, u: Unit, s: Switching) => void;
  struck?: (f: Fight, u: Unit, by: Unit, s: Switching) => boolean;
  hurt?: (f: Fight, u: Unit, s: Switching) => void;
  falls?: (f: Fight, u: Unit, s: Switching) => Rise | null;
  fell?: (f: Fight, u: Unit, s: Switching) => void;
}
export type Moment = keyof Hooks;

export interface Tables {
  readonly traits: Readonly<Record<TraitId, Hooks>>;
  readonly items: Readonly<Partial<Record<ItemId, Hooks>>>;
  readonly boons: Readonly<Partial<Record<BoonId, Hooks>>>;
  readonly kinds: Readonly<Partial<Record<UnitKind, Hooks>>>;
}

export type From = "trait" | "item" | "boon" | "kind" | "ability";
const PLAIN = ["trait", "item", "boon", "kind"] as const;
// The order each moment asks: traits in the catalogue's order, items figure by figure and each figure's in the catalogue's order, boons in the catalogue's order, and a figure's own.
export const ORDER: Readonly<Record<Moment, readonly From[]>> = {
  sits: PLAIN,
  on: PLAIN,
  seated: ["kind", "trait", "item", "boon"],
  second: PLAIN,
  attacks: PLAIN,
  casts: PLAIN,
  struck: [...PLAIN, "ability"],
  hurt: PLAIN,
  falls: ["boon", "trait", "item", "kind"],
  fell: PLAIN,
};

export interface Armed {
  readonly from: Exclude<From, "kind">;
  readonly hooks: Hooks;
  readonly s: Switching;
  readonly touches: readonly number[];
}
export const actsLater = (h: Hooks): boolean =>
  h.seated !== undefined ||
  h.second !== undefined ||
  h.attacks !== undefined ||
  h.casts !== undefined ||
  h.struck !== undefined ||
  h.hurt !== undefined ||
  h.falls !== undefined ||
  h.fell !== undefined;
export type UnitMoment = Exclude<Moment, "sits" | "on" | "seated">;
interface Asked {
  readonly hooks: Hooks;
  readonly s: Switching;
}
export interface Hooked {
  readonly tables: Tables;
  readonly sides: [SideHooks, SideHooks];
  asked: Record<UnitMoment, (readonly Asked[] | undefined)[]>;
}
export interface SideHooks {
  readonly mine: readonly Unit[];
  readonly armed: readonly Armed[];
}

const NONE: readonly Asked[] = [];
const notAsked = (): Hooked["asked"] => ({
  second: [],
  attacks: [],
  casts: [],
  struck: [],
  hurt: [],
  falls: [],
  fell: [],
});
export const unarmed = (tables: Tables): Hooked => ({
  tables,
  sides: [
    { mine: [], armed: [] },
    { mine: [], armed: [] },
  ],
  asked: notAsked(),
});
export function arm(f: Fight, side: Side, mine: readonly Unit[], armed: readonly Armed[]): void {
  f.hooks.sides[side] = { mine, armed };
  f.hooks.asked = notAsked();
}

export function armMore(f: Fight, side: Side, more: Armed): void {
  const { mine, armed } = f.hooks.sides[side];
  arm(f, side, mine, [...armed, more]);
}

export const ownOf = (f: Fight, u: Unit, mine = f.hooks.sides[u.side].mine): Switching => ({
  side: u.side,
  mine,
  members: [u],
  step: 1,
  v: (name) => abilityNumber(f.cat, u.kind, name, u.stars),
});

const askedOf = (f: Fight, u: Unit, m: UnitMoment): readonly Asked[] => f.hooks.asked[m][u.id] ?? build(f, u, m);
function build(f: Fight, u: Unit, m: UnitMoment): readonly Asked[] {
  const { armed } = f.hooks.sides[u.side];
  const own = f.hooks.tables.kinds[u.kind];
  const out: Asked[] = [];
  for (const from of ORDER[m]) {
    if (from === "kind") {
      if (own?.[m]) out.push({ hooks: own, s: ownOf(f, u) });
    } else for (const a of armed) if (a.from === from && a.hooks[m] && a.touches.includes(u.id)) out.push(a);
  }
  const asked = out.length > 0 ? out : NONE;
  f.hooks.asked[m][u.id] = asked;
  return asked;
}

export function whenSecond(f: Fight, u: Unit): void {
  for (const { hooks, s } of askedOf(f, u, "second")) hooks.second?.(f, u, s);
}
export function whenAttacks(f: Fight, u: Unit): number {
  let more = 0;
  for (const { hooks, s } of askedOf(f, u, "attacks")) more += hooks.attacks?.(f, u, s) ?? 0;
  return more;
}
export function whenCasts(f: Fight, u: Unit): void {
  for (const { hooks, s } of askedOf(f, u, "casts")) hooks.casts?.(f, u, s);
}
export function whenStruck(f: Fight, u: Unit, by: Unit): boolean {
  for (const { hooks, s } of askedOf(f, u, "struck")) if (hooks.struck?.(f, u, by, s) === true) return true;
  return false;
}
export function whenHurt(f: Fight, u: Unit): void {
  for (const { hooks, s } of askedOf(f, u, "hurt")) hooks.hurt?.(f, u, s);
}
export function whenFalls(f: Fight, u: Unit): Rise | null {
  for (const { hooks, s } of askedOf(f, u, "falls")) {
    const rise = hooks.falls?.(f, u, s) ?? null;
    if (rise) return rise;
  }
  return null;
}
export function whenFell(f: Fight, u: Unit): void {
  for (const { hooks, s } of askedOf(f, u, "fell")) hooks.fell?.(f, u, s);
}

export type RoomHook = (run: Run, fight: Fought, step: number, cat: Catalog) => Note[];
export const ROOM_HOOKS: Readonly<Partial<Record<TraitId, RoomHook>>> = {
  crafter: (run, _fight, step, cat) => {
    const every = traitNumber(cat, "crafter", "every", step);
    const notes: Note[] = [];
    for (const p of run.board) {
      if (!p || !carries(cat, p.kind, p.items, "crafter")) continue;
      p.fights++;
      if (every <= 0 || p.fights % every !== 0) continue;
      const item = pick(run, cat.ids.components);
      run.rack = withAll(run.rack, [item]);
      notes.push({ t: "items", why: "crafter", items: [item] });
    }
    return notes;
  },
  gnome: (run, fight, step, cat) => {
    const won = fight.outcome.result === "win";
    const amount = traitNumber(cat, "gnome", won ? "win" : "loss", step);
    if (amount <= 0) return [];
    run.acorns += amount;
    return [{ t: "acorns", why: "gnomes", amount }];
  },
};
// Every trait's doing after a room is by the catalogue of the era the fight was locked in (its setup's), never the clock's.
export function afterRoom(run: Run, fight: Fought, steps: Partial<Record<TraitId, number>>): Note[] {
  const cat = catalogAt(fight.setup.era);
  return cat.ids.traits.flatMap((trait) => {
    const step = steps[trait] ?? 0;
    const hook = ROOM_HOOKS[trait];
    return hook && step > 0 ? hook(run, fight, step, cat) : [];
  });
}
