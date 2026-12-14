import { expect, test } from "bun:test";

import { ALL_GOALS, GOALS, isNode, TIERS } from "@sequoia-leaf/factory";

import { researchListed } from "../src/figure/reach.ts";
import { roadTo, routeTo, sideLink } from "../src/ui/branches.ts";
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

test("a fork shares a stem, but two links through the same gutter do not make a fork", () => {
  const boxes = [
    { x: 0, y: 0 },
    { x: 0, y: 2 },
    { x: 2, y: 0 },
    { x: 2, y: 2 },
  ].map(({ x, y }, i) => ({ id: String(i), left: x - 0.4, top: y - 0.4, right: x + 0.4, bottom: y + 0.4 }));
  const join = [
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: 1, y: 2 },
    { x: 2, y: 2 },
  ];
  expect(
    linkFit(
      boxes,
      [
        join,
        [
          { x: 0, y: 2 },
          { x: 2, y: 2 },
        ],
      ],
      0.3,
    ),
  ).toEqual([]);
  expect(
    linkFit(
      boxes,
      [
        join,
        [
          { x: 0, y: 2 },
          { x: 1, y: 2 },
          { x: 1, y: 0 },
          { x: 2, y: 0 },
        ],
      ],
      0.3,
    ),
  ).not.toEqual([]);
});
