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
  const early = ![...found.keys()].some((g) => GOALS[g]?.kind === "research" && !GOALS[g]?.equipment);
  for (const g of studies) {
    for (const p of GOALS[g]?.needs ?? []) if (isNode(p) && GOALS[p]?.tier === tier) add(p);
  }
  let lesson: Goal | undefined;
  for (const g of ALL_GOALS) {
    const info = GOALS[g];
    if (info?.tier !== tier || !isNode(g)) continue;
    if (early || info.kind !== "project") add(g);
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
    const last = ALL_GOALS.findLast(
      (g) => GOALS[g]?.tier === t && (GOALS[g]?.kind === "commission" || GOALS[g]?.kind === "lesson"),
    );
    const local = (g: Goal) => (family.get(g) ?? []).filter((p) => GOALS[p]?.tier === t);
    const depth = (g: Goal): number => Math.max(0, ...local(g).map((p) => 1 + depth(p)));
    const width = Math.max(2, 1 + Math.max(...here.map(depth)));
    const column = (g: Goal) => (g === last ? width - 1 : depth(g));
    const steps: Branch[] = [];
    for (const goal of here.toSorted((a, b) => column(a) - column(b))) {
      const parents = (family.get(goal) ?? []).filter((p) => !already.has(p));
      if (!local(goal).length && gate !== undefined) parents.push(gate);
      steps.push({ goal, column: column(goal), row: 0, parents });
    }
    road.push({ tier: t, width, steps });
    gate = last;
  }
  // Lay out a chain of upgrades on the same side of each tier.
  const onward = new Set(
    road.flatMap((s) =>
      s.steps.filter((b) => !GOALS[b.goal]?.equipment).flatMap((b) => b.parents.filter((p) => acrossTier(p, b.goal))),
    ),
  );
  const earlier = new Map<Goal, number>();
  return road.map((stage) => {
    // A terminal drawing can have several independent supply lines.
    // Put it on the edge nearest its parents, outside any through route.
    const leaves = stage.steps.filter(
      (s) => GOALS[s.goal]?.equipment && !stage.steps.some((o) => o.parents.includes(s.goal)),
    );
    const trunk = stage.steps.filter((s) => !leaves.includes(s));
    const rows = lanes({ ...stage, steps: trunk }, earlier, onward);
    for (const s of leaves) {
      const col = stage.steps
        .filter(
          (o) =>
            o.column <= s.column &&
            (o.column === s.column || stage.steps.some((n) => n.column > s.column && n.parents.includes(o.goal))) &&
            rows.has(o.goal),
        )
        .map((o) => rows.get(o.goal) ?? 0);
      const parents = s.parents.map((g) => rows.get(g) ?? earlier.get(g) ?? 0);
      const mean = parents.reduce((a, b) => a + b, 0) / Math.max(parents.length, 1);
      const lo = Math.min(0, ...col),
        hi = Math.max(0, ...col);
      rows.set(s.goal, mean < 0 || (!mean && hi >= -lo) ? lo - 1 : hi + 1);
    }
    const steps = stage.steps.map((s) => {
      const row = rows.get(s.goal) ?? 0;
      earlier.set(s.goal, row);
      return { goal: s.goal, column: s.column, row, parents: s.parents };
    });
    return { tier: stage.tier, width: stage.width, steps };
  });
}

/** Every tier entrance stays on the page. Other branches share the
 * gutters with the path being inspected, which has first claim on them. */
export function sideLink(from: Goal, to: Goal): boolean {
  const parent = GOALS[from]?.kind;
  return !!GOALS[to]?.equipment || (parent !== "lesson" && parent !== "commission");
}
const acrossTier = (from: Goal, to: Goal) => GOALS[from]?.tier !== GOALS[to]?.tier && sideLink(from, to);

/** Give each fork its own rows up to the join. A long link still owns a
 * row while it runs past intervening columns. Keep the centre clear for
 * the route to the commission, including the tiers with no requirements. */
function lanes({ steps, width }: Stage, earlier: ReadonlyMap<Goal, number>, onward: ReadonlySet<Goal>) {
  const last = steps.findLast((b) => ["commission", "lesson"].includes(GOALS[b.goal]?.kind ?? ""));
  const main = last ? routeTo(steps, last.goal) : new Set<Goal>();
  const required = (b: Branch) => main.has(b.goal);
  const end = new Map(
    steps.map((b) => [
      b,
      Math.max(b.column, ...steps.filter((s) => s.parents.includes(b.goal)).map((s) => s.column - 1)),
    ]),
  );
  const live = (b: Branch, c: number) => b.column <= c && c <= (end.get(b) ?? b.column);
  const span = (part: Branch[]) => Math.max(0, ...part.map((b) => part.filter((s) => live(s, b.column)).length));
  const rows = new Map<Goal, number>();
  // A lone step on the way to the commission separates two forks.
  const left = new Set(steps);
  for (const b of steps.filter(required))
    if (!steps.some((s) => s !== b && required(s) && live(s, b.column))) {
      rows.set(b.goal, 0);
      left.delete(b);
    }
  function split(b: Branch, group: Branch[]) {
    if (!left.delete(b)) return;
    group.push(b);
    for (const s of left) if (s.parents.includes(b.goal) || b.parents.includes(s.goal)) split(s, group);
  }
  const groups = [];
  for (const b of left) {
    const group: Branch[] = [];
    split(b, group);
    const first = Math.min(...group.map((s) => s.column));
    const stop = Math.max(...group.map((s) => end.get(s) ?? s.column));
    const back = group.flatMap((s) => s.parents.filter((p) => acrossTier(p, s.goal)))[0];
    const side = back === undefined ? undefined : earlier.get(back);
    const edge = side !== undefined ? 2 : Number(group.some((s) => onward.has(s.goal)));
    groups.push({ group, first, stop, side, edge, size: span(group), trunk: span(group.filter(required)) });
  }
  // Main forks work in toward the centre. Leave their side branches outside.
  const trunk = groups
    .filter((g) => g.trunk)
    .toSorted((a, b) => b.edge - a.edge || b.size - b.trunk - (a.size - a.trunk));
  const above = Array.from(
    { length: width },
    (_, c) => trunk.reduce((n, g) => n + (g.first <= c && g.stop >= c ? g.trunk : 0), 0) / 2,
  );
  const below = [...above];
  for (const part of trunk) {
    const { first, stop, trunk: n, side, size } = part;
    const top = side !== undefined ? side < 0 : (above[first] ?? 0) >= (below[first] ?? 0);
    const free = top ? above : below;
    const edge = (free[first] ?? 0) - n;
    free.fill(edge, first, stop + 1);
    lay(part.group, top ? -edge - 0.5 : edge + 0.5, size, top ? -1 : 1);
  }
  for (let c = 0; c < width; c++) {
    const occupied = steps.filter((s) => live(s, c)).map((s) => rows.get(s.goal) ?? 0);
    above[c] = -Math.min(0, ...occupied);
    below[c] = Math.max(0, ...occupied);
  }
  for (const part of groups.filter((g) => !g.trunk).toSorted((a, b) => a.edge - b.edge)) {
    const { first, stop, side, size } = part;
    if (!last && groups.length === 1) {
      lay(part.group, (1 - size) / 2, size, 1);
      continue;
    }
    const distance = (a: number[]) => Math.max(...a.slice(first, stop + 1));
    const top = side !== undefined ? side < 0 : distance(above) <= distance(below);
    const used = top ? above : below;
    const edge = distance(used);
    const dir = top ? -1 : 1;
    used.fill(edge + size, first, stop + 1);
    lay(part.group, dir * (edge + 1), size, dir);
  }
  function lay(group: Branch[], start: number, count: number, dir: number) {
    const order = group.toSorted(
      (a, b) => a.column - b.column || Number(required(b)) - Number(required(a)) || steps.indexOf(a) - steps.indexOf(b),
    );
    for (const b of order) {
      const want = group.filter((s) => b.parents.includes(s.goal)).map((s) => rows.get(s.goal) ?? 0);
      const at = want.length ? want.reduce((sum, row) => sum + row) / want.length : last ? start : 0;
      if (!last && group.filter((s) => live(s, b.column)).length === 1) {
        rows.set(b.goal, 0);
        continue;
      }
      const taken = new Set(group.filter((s) => live(s, b.column)).map((s) => rows.get(s.goal)));
      const free = Array.from({ length: count }, (_, i) => start + dir * i).filter((r) => !taken.has(r));
      rows.set(b.goal, free.toSorted((x, y) => Math.abs(x - at) - Math.abs(y - at))[0] ?? start);
    }
  }
  return rows;
}
