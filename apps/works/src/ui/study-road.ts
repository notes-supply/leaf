/** The tier rail and the lines on the paper. A new selection changes the
 * route's ink, never the positions of the steps or the camera. */
import { type Goal, GOALS, isNode, tierName, TIERS } from "@sequoia-leaf/factory";
import { el, icon } from "@sequoia-leaf/kit/dom.ts";
import { tip } from "@sequoia-leaf/kit/tip.ts";

import { S } from "../state.ts";
import type { Branch, Stage } from "./branches.ts";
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
  const links: { from: Goal; to: Goal; path: SVGPathElement }[] = [];
  const ink = (points: Point[]): SVGPathElement => {
    const path = document.createElementNS(SVG, "path");
    path.setAttribute("d", "M" + points.map((p) => p.x + " " + p.y).join(" L"));
    graph.append(path);
    return path;
  };
  for (const step of tree) {
    const b = paper.places.get(step.goal);
    if (!b) continue;
    for (const from of step.parents) {
      const a = paper.places.get(from);
      if (!a) continue;
      const path = ink(elbows(paper, a, b));
      // Cross-tier side requirements surface only while following that path.
      const parent = GOALS[from];
      if (parent?.tier !== GOALS[step.goal]?.tier && parent?.kind !== "commission" && parent?.kind !== "lesson")
        path.classList.add("distant");
      links.push({ from, to: step.goal, path });
    }
  }
  if (paper.lock) {
    const gate = tree.findLast((s) => ["commission", "lesson"].includes(GOALS[s.goal]?.kind ?? ""));
    const point = gate && paper.places.get(gate.goal);
    if (point) ink(elbows(paper, point, paper.lock)).classList.add("closed");
  }
  function mark(selected: Goal, way: ReadonlySet<Goal>): void {
    for (const { path, from, to } of links) {
      const toward = way.has(to);
      const next = from === selected;
      path.classList.toggle("toward", toward);
      path.classList.toggle("next", next);
      if (toward || next) graph.append(path);
    }
  }
  return { graph, mark };
}
