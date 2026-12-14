/**
 * Follow the tables in either direction. A study names its recipe, the recipe names the study,
 * and an ingredient names every recipe it goes into. The names and pictures are always the
 * entries' own. A tier the player has not reached has a number, never a list of its contents.
 */
import {
  ALL_GOALS,
  ALL_KINDS,
  BURNS,
  carries,
  CHARGED,
  forAt,
  type Goal,
  GOALS,
  GROW_OF,
  isFolio,
  isNode,
  type Item,
  ITEM_INFO,
  itemTier,
  type Kind,
  KIND_INFO,
  type Land,
  MIX_OF,
  type Open,
  REACTOR,
  RECIPE,
  RECIPES_N,
  ROCKETS_N,
  ROD,
  STUDY,
  type Unlock,
  unlockedBy,
} from "@sequoia-leaf/factory";
import type { Row } from "@sequoia-leaf/kit/card.ts";
import { coinsText } from "@sequoia-leaf/kit/say.ts";

import { researchListed } from "../figure/reach.ts";
import { plural } from "./parts.ts";
import { itemRef, machineRef, nodeRef, plotRef, recipeRef, tierRef, unlockRef } from "./refs.ts";

/** Reverse the very unlocks on the goal cards, including every plot in a group. */
const byLand = new WeakMap<Land, Map<string, Goal[]>>();
function sources(land: Land): Map<string, Goal[]> {
  const had = byLand.get(land);
  if (had) return had;
  const by = new Map<string, Goal[]>();
  const grades = new Map<Kind, Map<number, Goal>>();
  const add = (ref: string, g: Goal): void => {
    const grants = by.get(ref) ?? [];
    if (!grants.includes(g)) grants.push(g);
    by.set(ref, grants);
  };
  for (const g of ALL_GOALS) {
    const info = GOALS[g];
    if (info?.kind === "lesson" || info?.kind === "commission") add(tierRef(info.tier + 1), g);
    for (const u of unlockedBy(g, land)) {
      if (u.is === "land") for (const plot of u.plots) add(plotRef(plot), g);
      else if (u.is === "grade") {
        const of = grades.get(u.kind) ?? new Map<number, Goal>();
        of.set(u.grade, g);
        grades.set(u.kind, of);
      } else add(unlockRef(u), g);
    }
  }
  // A grant can skip a grade. Assembler III also opens Assembler II.
  for (const [k, of] of grades) {
    let next: Goal | undefined;
    for (let grade = Math.max(...of.keys()); grade >= 2; grade--) {
      next = of.get(grade) ?? next;
      if (next !== undefined) add(machineRef(k, grade), next);
    }
  }
  byLand.set(land, by);
  return by;
}

export const listedGoal = (open: Open, g: Goal): boolean =>
  (GOALS[g]?.tier ?? Infinity) <= open.tier && (isNode(g) || researchListed(g));

function goals(label: string, open: Open, all: readonly Goal[]): Row[] {
  const things = all
    .filter((g) => listedGoal(open, g))
    .map((g) =>
      open.done[g] === 1 ? { ref: nodeRef(g), lit: true, note: isNode(g) ? "Done" : "Known" } : { ref: nodeRef(g) },
    );
  return things.length ? [{ label, things }] : [];
}

/** A recipe can come with its machine or have a study of its own. */
export function openedBy(land: Land, open: Open, ref: string, maker?: Kind): Row[] {
  const by = sources(land);
  const own = by.get(ref) ?? [];
  const machines = maker === undefined ? [] : (by.get(machineRef(maker)) ?? []);
  const all = [...new Set([...own, ...machines])].filter((g) => isNode(g) || researchListed(g));
  const later = all.find((g) => !listedGoal(open, g));
  if (later !== undefined) return [{ label: "Opens in", things: [{ ref: tierRef(GOALS[later]?.tier ?? 0) }] }];
  const missing = all.filter((g) => open.done[g] !== 1);
  if (!missing.length) return goals("Unlocked by", open, all);
  return goals(missing.some(isNode) ? "Needs" : "Research needed", open, missing);
}

export function tierRows(land: Land, open: Open, tier: number): Row[] {
  if (tier > open.tier + 1) return [];
  const from = openedBy(land, open, tierRef(tier));
  if (tier > open.tier) return from;
  const here = ALL_GOALS.filter((g) => GOALS[g]?.tier === tier);
  return [
    ...from,
    ...goals(
      "Commission",
      open,
      here.filter((g) => GOALS[g]?.kind === "commission"),
    ),
    ...goals(
      "Research",
      open,
      here.filter((g) => !isNode(g)),
    ),
    ...goals(
      tier === 0 ? "Lessons" : "Projects",
      open,
      here.filter((g) => isNode(g) && GOALS[g]?.kind !== "commission"),
    ),
  ];
}

export function goalRows(open: Open, goal: Goal): Row[] {
  const needs = GOALS[goal]?.needs ?? [];
  return [
    // The goal's live list already shows unmet needs and their progress.
    ...(needs.every((g) => open.done[g] === 1) ? goals("Needs", open, needs) : []),
    ...goals(
      "Leads to",
      open,
      ALL_GOALS.filter((g) => GOALS[g]?.needs.includes(goal)),
    ),
  ];
}

/** Machines that take a thing without a recipe, such as a boiler burning coal. */
function takes(k: Kind, n: Item): boolean {
  return (
    BURNS[k]?.fuels.some((f) => f.fuel === n) === true ||
    MIX_OF[k]?.from === n ||
    GROW_OF[k]?.takes.includes(n) === true ||
    (k === REACTOR && n === ROD) ||
    (k === STUDY && isFolio(n)) ||
    (k === CHARGED.by && CHARGED.takes.includes(n))
  );
}

function usesOf(land: Land, open: Open, n: Item) {
  const by = sources(land);
  const uses = RECIPES_N.filter((r) => r.from.includes(n) && itemTier(r.out) <= open.tier);
  const pieces = ALL_KINDS.filter(
    (k) => takes(k, n) && (by.get(machineRef(k)) ?? []).every((g) => listedGoal(open, g)),
  );
  const launches = ROCKETS_N.filter(
    (r) =>
      (CHARGED.bars.includes(n) || r.parts.some((p) => p.item === n)) &&
      (r.withPad ? itemTier(r.counts) <= open.tier : by.get(`perk:rocket.${r.n}`)?.some((g) => listedGoal(open, g))),
  );
  return { uses, pieces, launches };
}

const list = new Intl.ListFormat("en-GB");
const sentence = (s: string) => s.split(/(?<=\.)\s/)[0] ?? s;

/** The same uses as the goods card, without naming anything in a later tier. */
export function studyPurpose(land: Land, open: Open, g: Goal, rewards: readonly Unlock[]): string {
  const info = GOALS[g];
  if (!info) return "";
  if (info.kind === "commission") return `Opens tier ${info.tier + 1}.`;
  const [first, more] = rewards;
  if (first?.is === "recipe") {
    const n = first.item;
    const { uses, pieces, launches } = usesOf(land, open, n);
    const many = ITEM_INFO[n]?.many ?? first.name;
    if (launches.length) return `Launch pads take ${many}.`;
    const by = pieces[0];
    if (by !== undefined) return `The ${(KIND_INFO[by]?.name ?? "").toLowerCase()} takes ${many}.`;
    if (uses.length) return sentence(forAt(n, open.tier));
    const wants = ALL_GOALS.find(
      (other) => isNode(other) && listedGoal(open, other) && (GOALS[other]?.want[n] ?? 0) > 0,
    );
    if (wants !== undefined) return `Needed for ${GOALS[wants]?.title}.`;
    return `Sell ${many} at the depot.`;
  }
  if (first?.is === "grade" && more && !carries(first.kind))
    return (
      "Speeds up " +
      list.format(rewards.map((r) => (r.is === "grade" ? plural(KIND_INFO[r.kind]?.name ?? r.name) : r.name))) +
      "."
    );
  if (first) return sentence(first.says);
  const next = ALL_GOALS.find((other) => listedGoal(open, other) && GOALS[other]?.needs.includes(g));
  if (next !== undefined) return `Leads to ${GOALS[next]?.title}.`;
  return info.pay ? `Pays ${coinsText(info.pay)}.` : "";
}

export function itemRows(land: Land, open: Open, n: Item): Row[] {
  const { uses, pieces, launches } = usesOf(land, open, n);
  const recipe = RECIPE[n];
  const beside = RECIPES_N.filter((r) => r.also === n && itemTier(r.out) <= open.tier);
  return [
    ...(recipe ? openedBy(land, open, recipeRef(n), recipe.by) : []),
    ...(beside.length ? [{ label: "Made alongside", things: beside.map((r) => ({ ref: recipeRef(r.out) })) }] : []),
    ...(uses.length
      ? [
          {
            label: "Used in recipes",
            things: uses.map((r) => ({ ref: recipeRef(r.out), note: `Takes ${r.need[r.from.indexOf(n)] ?? 1}` })),
          },
        ]
      : []),
    ...(pieces.length ? [{ label: "Used by", things: pieces.map((k) => ({ ref: machineRef(k) })) }] : []),
    ...(launches.length
      ? [
          {
            label: "For launches",
            things: launches.map((r) => ({ ref: r.withPad ? itemRef(r.counts) : `perk:rocket.${r.n}` })),
          },
        ]
      : []),
  ];
}
