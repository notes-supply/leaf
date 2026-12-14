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

/** Each tier gets one band on the paper. A root needs the preceding commission,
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
    // Pull short forks up to the study that takes them. A join such as the
    // launch pad should have its three parents side by side, with a direct
    // line from each one, even if one of them has a longer branch behind it.
    const columns = new Map<Goal, number>();
    for (const g of here.toSorted((a, b) => depth(b) - depth(a))) {
      const after = here.filter((child) => local(child).includes(g));
      const next = after.map((child) => columns.get(child) ?? width);
      columns.set(g, g === last ? width - 1 : next.length ? Math.min(...next) - 1 : depth(g));
    }
    const steps: Branch[] = [];
    const main = new Set<Goal>();
    const trace = (g: Goal): void => {
      if (main.has(g)) return;
      main.add(g);
      for (const p of local(g)) trace(p);
    };
    if (last !== undefined) trace(last);
    for (let column = 0; column < width; column++) {
      const inColumn = here.filter((g) => columns.get(g) === column);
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
