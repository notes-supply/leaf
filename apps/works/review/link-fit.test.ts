import { expect, test } from "bun:test";

import { ALL_GOALS, GOALS, isNode, TIERS } from "@sequoia-leaf/factory";

import { researchListed } from "../src/figure/reach.ts";
import { roadTo, routeTo, sideLink } from "../src/ui/branches.ts";
import { linksOn } from "../src/ui/study-links.ts";
import { elbows, paperFor } from "../src/ui/study-space.ts";
import { linkFit } from "./link-fit.ts";

test("the way to every study leaves unrelated links and studies clear, even between tiers", () => {
  for (const tier of TIERS.keys())
    for (const includeReach of [false, true]) {
      const stages = roadTo(
        tier,
        ALL_GOALS.filter(
          (g) => !isNode(g) && (GOALS[g]?.tier ?? Infinity) <= tier && (includeReach || researchListed(g)),
        ),
      );
      const tree = stages.flatMap((t) => t.steps);
      for (const vertical of [false, true]) {
        const paper = paperFor(stages, tier < TIERS.length - 1, vertical);
        const boxes = [...paper.places].map(([g, p]) => ({
          id: GOALS[g]?.id ?? "",
          left: p.x - 0.49,
          top: p.y - 0.49,
          right: p.x + 0.49,
          bottom: p.y + 0.49,
        }));
        const links = tree.flatMap((b) =>
          b.parents.map((from) => {
            const a = paper.places.get(from),
              to = paper.places.get(b.goal);
            if (!a || !to) throw Error("Missing step");
            return { from, to: b.goal, side: sideLink(from, b.goal), path: elbows(paper, a, to) };
          }),
        );
        // Also check the actual ink, including the faint local branches
        // a selection leaves in the other gutters.
        const drawing = linksOn(paper, tree);
        for (const { goal } of tree.filter((s) => GOALS[s.goal]?.tier === tier)) {
          const way = routeTo(tree, goal);
          const shown = drawing.show(goal, way);
          for (const l of drawing.links) if (way.has(l.to)) expect(shown.has(l)).toBe(true);
          expect(
            linkFit(
              boxes,
              [...shown].map((l) => l.path),
              1 / 3,
            ),
          ).toEqual([]);
        }
        const fixed = links.filter((l) => !l.side).map((l) => l.path);
        expect(linkFit(boxes, fixed, 1 / 3)).toEqual([]);
        const across = links.filter((l) => l.side);
        // Each selection has the same lines as the last link on its side branch.
        for (const { to } of across) {
          const way = routeTo(tree, to);
          const visible = across.filter((l) => way.has(l.to) || l.from === to);
          expect(linkFit(boxes, [...fixed, ...visible.map((l) => l.path)], 1 / 3)).toEqual([]);
        }
      }
    }
});

test("a fork and a join can each share a stem, but a bar between them suggests a false route", () => {
  const a = { x: 0, y: 0 },
    b = { x: 0, y: 2 },
    c = { x: 2, y: 0 },
    d = { x: 2, y: 2 };
  const boxes = [a, b, c, d].map(({ x, y }, i) => ({
    id: String(i),
    left: x - 0.4,
    top: y - 0.4,
    right: x + 0.4,
    bottom: y + 0.4,
  }));
  const top = { x: 1, y: 0 },
    bottom = { x: 1, y: 2 };
  const bridge = [a, top, bottom, d];
  expect(linkFit(boxes, [bridge, [b, d]], 0.3)).toEqual([]);
  expect(linkFit(boxes, [bridge, [a, c]], 0.3)).toEqual([]);
  expect(linkFit(boxes, [bridge, [a, c], [b, d]], 0.3)).not.toEqual([]);
  expect(linkFit(boxes, [bridge, [b, bottom, top, c]], 0.3)).not.toEqual([]);
  const separate = [a, { x: 0, y: 1 }, { x: 2, y: 1 }, d];
  expect(linkFit(boxes, [separate, [a, c], [b, d]], 0.3)).toEqual([]);
});
