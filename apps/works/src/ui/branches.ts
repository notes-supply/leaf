/** The study map of one tier. Keep the actual prerequisites, including projects and
 * the earlier studies where a branch comes in from another tier. */
import { ALL_GOALS, type Goal, GOALS, isNode } from "@sequoia-leaf/factory";

export interface Branch {
  readonly goal: Goal;
  readonly column: number;
  readonly row: number;
  readonly parents: readonly Goal[];
}

/**
 * Show a project when it stands between two studies or opens one, and the commission
 * when research opens it. Earlier tiers stop at their point of entry. The player can
 * follow the rest of that branch in its own tier.
 */
function familyOf(tier: number, studies: readonly Goal[]): Map<Goal, Goal[]> {
  const listed = new Set(studies);
  const found = new Map<Goal, Goal[]>();
  const add = (g: Goal): void => {
    if (found.has(g)) return;
    const info = GOALS[g];
    const parents = info?.tier === tier ? info.needs.filter((p) => isNode(p) || listed.has(p)) : [];
    found.set(g, parents);
    for (const p of parents) add(p);
  };
  for (const g of studies) if (GOALS[g]?.tier === tier) add(g);
  for (const g of ALL_GOALS) {
    const info = GOALS[g];
    if (info?.tier === tier && info.kind === "commission" && info.needs.length) add(g);
  }
  return found;
}

/** One path is enough. If the commission needs a study and its parent, the
 * parent's arrow to the study already shows the way through to the commission.
 * The card still lists every requirement. */
function direct(family: ReadonlyMap<Goal, Goal[]>): Map<Goal, Goal[]> {
  function through(g: Goal, from: Goal): boolean {
    return family.get(g)?.some((p) => p === from || through(p, from)) ?? false;
  }
  const lines = new Map<Goal, Goal[]>();
  for (const [g, parents] of family)
    lines.set(
      g,
      parents.filter((p) => !parents.some((other) => through(other, p))),
    );
  return lines;
}

/** Keep a fork and its branches together. Roots belonging to no branch share
 * the last rows, so finding an independent study never means panning past a
 * whole column of empty space. */
export function branches(tier: number, studies: readonly Goal[]): Branch[] {
  const before = direct(familyOf(tier, studies));
  const after = new Map<Goal, Goal[]>();
  for (const [child, parents] of before) {
    for (const parent of parents) {
      const children = after.get(parent) ?? [];
      children.push(child);
      after.set(parent, children);
    }
  }
  const placed: Branch[] = [];
  const free = new Set(before.keys());
  const loose: Goal[] = [];
  let top = 0;
  let width = 3;
  for (const g of free) {
    const kin: Goal[] = [];
    function collect(one: Goal): void {
      if (!free.delete(one)) return;
      kin.push(one);
      for (const parent of before.get(one) ?? []) collect(parent);
      for (const child of after.get(one) ?? []) collect(child);
    }
    collect(g);
    if (kin.length === 1) {
      loose.push(g);
      continue;
    }
    const depth = (one: Goal): number => 1 + Math.max(-1, ...(before.get(one) ?? []).map(depth));
    const last = Math.max(...kin.map(depth));
    // Pull short branches forward until their next step is in the next column.
    const place = (one: Goal): number => {
      const children = after.get(one);
      return children ? Math.min(...children.map(place)) - 1 : depth(one);
    };
    const columns = Array.from({ length: last + 1 }, (_, col) => kin.filter((k) => place(k) === col));
    const height = Math.max(...columns.map((col) => col.length));
    const rows = new Map<Goal, number>();
    for (const col of columns) for (const [i, one] of col.entries()) rows.set(one, (height - col.length) / 2 + i);
    const mid = (near: readonly Goal[], fallback: number): number =>
      near.length ? near.reduce((sum, k) => sum + (rows.get(k) ?? 0), 0) / near.length : fallback;
    // Sweep down the branches and back. Keep all the parents of a join near
    // it and preserve the table order for ties.
    for (const forward of [true, false, true]) {
      for (const col of forward ? columns : columns.toReversed()) {
        const near = forward ? before : after;
        const want = (one: Goal): number => mid(near.get(one) ?? [], rows.get(one) ?? 0);
        col.sort((a, b) => want(a) - want(b));
        let next = 0;
        for (const [i, one] of col.entries()) {
          const y = Math.max(next, Math.min(height - col.length + i, Math.round(want(one) * 2) / 2));
          rows.set(one, y);
          next = y + 1;
        }
      }
    }
    for (const [column, col] of columns.entries())
      for (const goal of col)
        placed.push({ goal, column, row: top + (rows.get(goal) ?? 0), parents: before.get(goal) ?? [] });
    top += height;
    width = Math.max(width, columns.length);
  }
  for (const [i, goal] of loose.entries())
    placed.push({ goal, column: i % width, row: top + Math.floor(i / width), parents: [] });
  return placed;
}

/** The path to a selection, through all of its forks. */
export function routeTo(tree: readonly Branch[], goal: Goal): ReadonlySet<Goal> {
  const route = new Set<Goal>();
  const add = (g: Goal): void => {
    if (route.has(g)) return;
    route.add(g);
    for (const p of tree.find((b) => b.goal === g)?.parents ?? []) add(p);
  };
  add(goal);
  return route;
}
