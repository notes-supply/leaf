/** The tier rail and the lines on the paper. A new selection changes the
 * route's ink, never the positions of the steps or the camera. */
import { type Goal, GOALS, isNode, tierName, TIERS } from "@sequoia-leaf/factory";
import { el, icon } from "@sequoia-leaf/kit/dom.ts";
import { tip } from "@sequoia-leaf/kit/tip.ts";

import { S } from "../state.ts";
import type { Branch, Stage } from "./branches.ts";
import { linksOn } from "./study-links.ts";
import { elbows, type Paper, type Point } from "./study-space.ts";

const SVG = "http://www.w3.org/2000/svg";

export function heading(stage: Stage, vertical: boolean, go: (tier: number, at: Event) => void): HTMLButtonElement {
  const { open } = S.world;
  const { tier, steps } = stage;
  const here = tier === open.tier;
  const studies = steps.filter((s) => !isNode(s.goal));
  const all = studies.length ? studies : steps;
  const count = all.filter((s) => open.done[s.goal] === 1).length;
  const how = `${count} / ${all.length}`;
  const name = tierName(tier);
  const status = how + (studies.length ? " known" : " done");
  const button = el(
    "button",
    `road-tier${here ? " here" : ""}`,
    {
      type: "button",
      "data-road-tier": tier,
      "aria-label": `${name}. ${status}${here ? ". You are here" : ""}`,
      onclick: (event) => go(tier, event),
    },
    el(
      "span",
      "road-title",
      {},
      el(
        "span",
        "road-number",
        {},
        here ? icon("play") : icon("check"),
        el("span", "", { text: "Tier " }),
        String(tier),
      ),
      el("span", "road-name", { text: TIERS[tier]?.name }),
      el("span", "road-count k-s", { text: how }),
      here
        ? el(
            "span",
            "road-here k-s",
            {},
            vertical ? null : el("span", "", { text: "You are " }),
            vertical ? "Here" : "here",
          )
        : null,
    ),
  );
  tip(button, name, status);
  return button;
}

export function connections(paper: Paper, tree: readonly Branch[]) {
  const graph = document.createElementNS(SVG, "svg");
  graph.setAttribute("viewBox", `0 0 ${paper.width} ${paper.height}`);
  graph.setAttribute("preserveAspectRatio", "none");
  graph.setAttribute("aria-hidden", "true");
  const { links, show } = linksOn(paper, tree);
  const ink = (points: Point[]): SVGPathElement => {
    const path = document.createElementNS(SVG, "path");
    path.setAttribute("d", "M" + points.map((p) => p.x + " " + p.y).join(" L"));
    graph.append(path);
    return path;
  };
  const strokes = links.map((link) => ({ link, path: ink(link.path) }));
  if (paper.lock) {
    const gate = tree.findLast((s) => ["commission", "lesson"].includes(GOALS[s.goal]?.kind ?? ""));
    const point = gate && paper.places.get(gate.goal);
    if (point) ink(elbows(paper, point, paper.lock)).classList.add("closed");
  }
  function mark(selected: Goal, way: ReadonlySet<Goal>): void {
    const drawn = show(selected, way);
    for (const { path, link } of strokes) {
      const { from, to } = link;
      path.classList.toggle("distant", !drawn.has(link));
      const toward = way.has(to);
      const next = from === selected && drawn.has(link);
      path.classList.toggle("toward", toward);
      path.classList.toggle("next", next);
      if (toward || next) graph.append(path);
    }
  }
  return { graph, mark };
}
