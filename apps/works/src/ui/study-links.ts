import { type Goal, GOALS } from "@sequoia-leaf/factory";

import { type Branch, sideLink } from "./branches.ts";
import { elbows, type Paper, type Point } from "./study-space.ts";

interface Link {
  readonly from: Goal;
  readonly to: Goal;
  readonly path: Point[];
  readonly local: boolean;
  readonly permanent: boolean;
  readonly fork: boolean;
  readonly join: boolean;
  readonly first: number;
  readonly last: number;
  readonly conflicts: Link[];
}

/** Two different suppliers can share a destination, or one supplier
 * can feed several studies. Never suggest the fourth side of a junction. */
function conflict(a: Link, b: Link) {
  if (a.first > b.last + 1 / 3 || b.first > a.last + 1 / 3) return false;
  if (a.from === b.to || b.from === a.to) return false;
  const fork = a.from === b.from;
  const join = a.to === b.to;
  if (fork) return a.join || b.join;
  if (join) return a.fork || b.fork;
  // Elbows are axis-aligned. Keep parallel runs a third of a step apart.
  for (let i = 1; i < a.path.length; i++) {
    const p = a.path[i - 1],
      q = a.path[i];
    if (!p || !q || (p.x === q.x && p.y === q.y)) continue;
    for (let j = 1; j < b.path.length; j++) {
      const u = b.path[j - 1],
        v = b.path[j];
      if (!u || !v || (u.x === v.x && u.y === v.y)) continue;
      const x = Math.min(Math.max(p.x, q.x), Math.max(u.x, v.x)) - Math.max(Math.min(p.x, q.x), Math.min(u.x, v.x));
      const y = Math.min(Math.max(p.y, q.y), Math.max(u.y, v.y)) - Math.max(Math.min(p.y, q.y), Math.min(u.y, v.y));
      if ((x >= 0 && y >= 0) || (x > 1 / 3 && y > -1 / 3) || (y > 1 / 3 && x > -1 / 3)) return true;
    }
  }
  return false;
}

/** Lay the ink once. A different selection reuses every bend.
 * Keep entrance lines, then the highlighted path, the next steps,
 * and as many other local branches as their gutters can show. */
export function linksOn(paper: Paper, tree: readonly Branch[]) {
  const links: Link[] = [];
  for (const step of tree) {
    const to = step.goal;
    const dest = paper.places.get(to);
    if (!dest) continue;
    for (const from of step.parents) {
      const source = paper.places.get(from);
      if (!source) continue;
      const path = elbows(paper, source, dest);
      const axis = paper.vertical ? "y" : "x";
      const link: Link = {
        from,
        to,
        path,
        fork: paper.forks.has(source),
        join: paper.joins.has(dest),
        first: source[axis],
        last: dest[axis] + 0.5,
        local: GOALS[from]?.tier === GOALS[to]?.tier,
        permanent: !sideLink(from, to),
        conflicts: [],
      };
      for (const other of links)
        if (conflict(link, other)) {
          link.conflicts.push(other);
          other.conflicts.push(link);
        }
      links.push(link);
    }
  }
  function show(selected: Goal, way: ReadonlySet<Goal>) {
    const visible = new Set<Link>();
    for (const link of links) if (link.permanent || way.has(link.to)) visible.add(link);
    for (const link of links) if (link.from === selected && link.local) visible.add(link);
    for (const link of links) if (link.local && !link.conflicts.some((l) => visible.has(l))) visible.add(link);
    return visible;
  }
  return { links, show };
}
