/** The study map. Keep the actual prerequisites, including projects and
 * the earlier studies where a branch comes in from another tier. */
import { ALL_GOALS, type Goal, GOALS, isNode } from "@sequoia-leaf/factory";

export interface Branch {
  readonly goal: Goal;
  readonly column: number;
  readonly row: number;
  readonly parents: readonly Goal[];
}

/**
 * Show a project when it stands between two studies or opens one. Include the
 * lessons and commissions that open tiers. Earlier tiers stop at their point of entry. The player can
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
  const early = !found.size;
  for (const g of studies) {
    for (const p of GOALS[g]?.needs ?? []) if (isNode(p) && GOALS[p]?.tier === tier) add(p);
  }
  let lesson: Goal | undefined;
  for (const g of ALL_GOALS) {
    const info = GOALS[g];
    if (info?.tier !== tier || !isNode(g)) continue;
    if (early || info.kind === "commission") add(g);
    if (info.kind === "lesson") {
      if (lesson !== undefined) found.get(g)?.push(lesson);
      lesson = g;
    }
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
  const parents = new Map(tree.map((step) => [step.goal, step.parents]));
  const route = new Set<Goal>();
  const add = (g: Goal): void => {
    if (route.has(g)) return;
    route.add(g);
    for (const p of parents.get(g) ?? []) add(p);
  };
  add(goal);
  return route;
}

export interface Stage {
  readonly tier: number;
  readonly width: number;
  readonly steps: readonly Branch[];
}

/** At a distance each tier gets one band. A root needs the preceding commission,
 * or the last lesson. A side branch never becomes a requirement of the next tier.
 * Put the route to each commission in the middle and its side branches above and below. */
export function roadTo(tier: number, studies: readonly Goal[]): Stage[] {
  const road: Stage[] = [];
  let gate: Goal | undefined;
  for (let t = 0; t <= tier; t++) {
    const family = direct(familyOf(t, studies));
    const already =
      gate === undefined
        ? new Set<Goal>()
        : routeTo(
            road.flatMap((s) => s.steps),
            gate,
          );
    const here = [...family.keys()].filter((g) => GOALS[g]?.tier === t);
    const last = here.findLast((g) => GOALS[g]?.kind === "commission" || GOALS[g]?.kind === "lesson");
    const local = (g: Goal) => (family.get(g) ?? []).filter((p) => GOALS[p]?.tier === t);
    const depth = (g: Goal): number => Math.max(0, ...local(g).map((p) => 1 + depth(p)));
    const width = Math.max(2, 1 + Math.max(...here.map(depth)));
    const steps: Branch[] = [];
    const main = new Set<Goal>();
    const trace = (g: Goal): void => {
      if (main.has(g)) return;
      main.add(g);
      for (const p of local(g)) trace(p);
    };
    if (last !== undefined) trace(last);
    for (let column = 0; column < width; column++) {
      const inColumn = here.filter((g) => (g === last ? width - 1 : depth(g)) === column);
      const middle = inColumn.filter((g) => main.has(g));
      const sides = inColumn.filter((g) => !main.has(g));
      // Centre short forks too, even when they have no commission to lead to.
      const above = Math.ceil(sides.length / 2);
      const order = [...sides.slice(0, above), ...middle, ...sides.slice(above)];
      const centre = middle.length ? above + (middle.length - 1) / 2 : (sides.length - 1) / 2;
      const through = last !== undefined && !local(last).length && column < width - 1;
      for (const [i, goal] of order.entries()) {
        const parents = (family.get(goal) ?? []).filter((p) => !already.has(p));
        if (!local(goal).length && gate !== undefined) parents.push(gate);
        const row = through ? i - above + (i >= above ? 1 : 0) : i - centre;
        steps.push({ goal, column, row, parents });
      }
    }
    road.push({ tier: t, width, steps });
    gate = last;
  }
  return road;
}
