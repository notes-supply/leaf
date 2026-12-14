/** All reached tiers on the same page. At phone width a whole branch is one
 * touch target. Its small plan and the larger map use the very same steps. */
import { type Goal, GOALS, isNode, tierName, TIERS } from "@sequoia-leaf/factory";
import { el, icon } from "@sequoia-leaf/kit/dom.ts";
import { tip } from "@sequoia-leaf/kit/tip.ts";

import { S } from "../state.ts";
import { type Branch, routeTo, type Stage } from "./branches.ts";
import { goalPicture } from "./goal.ts";
import { seal, titleOf } from "./study-map.ts";

const SVG = "http://www.w3.org/2000/svg";
const percent = (n: number) => `${100 * n}%`;
const pad = 0.35;
const spanOf = (stage: Stage) => Math.max(3, stage.width) + 2 * pad;
const tierOf = (g: Goal) => GOALS[g]?.tier ?? 0;

function paper(width: number, height: number) {
  const page = document.createElementNS(SVG, "svg");
  page.setAttribute("viewBox", `0 0 ${width} ${height}`);
  page.setAttribute("preserveAspectRatio", "none");
  page.setAttribute("aria-hidden", "true");
  return page;
}

function ink(page: SVGSVGElement, d: string): SVGPathElement {
  const path = document.createElementNS(SVG, "path");
  path.setAttribute("d", d);
  page.append(path);
  return path;
}

/** One pressable heading at either scale. */
function heading(stage: Stage, go: (t: number) => void): HTMLButtonElement {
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
      onclick: () => go(tier),
    },
    el("span", "road-number", {}, here ? icon("play") : icon("check"), el("span", "", { text: "Tier " }), String(tier)),
    el(
      "span",
      "road-place",
      {},
      el("span", "", { text: TIERS[tier]?.name }),
      here ? el("span", "road-here k-s", { text: "You are here" }) : null,
    ),
    el("span", "road-count k-s", { text: how }),
  );
  tip(button, name, status);
  return button;
}

function point(g: Goal, choose: (g: Goal) => void): HTMLButtonElement {
  const { status, tone } = seal(g);
  const title = titleOf(g);
  const node = el(
    "button",
    `road-step ${tone}`,
    { type: "button", "data-road-step": GOALS[g]?.id, "aria-label": `${title}. ${status}`, onclick: () => choose(g) },
    goalPicture(g, 14),
  );
  tip(node, title, status);
  return node;
}

interface Link {
  path: SVGPathElement;
  from: Goal;
  to: Goal;
}

interface Position {
  x: number;
  y: number;
}

/** When a connection skips columns, run beside the nearest intervening
 * picture. Otherwise a long line would pass straight through another study. */
function join(a: Position, b: Position, positions: Map<Goal, Position>): string {
  const between = [...positions.values()].filter((p) => p.x > a.x && p.x < b.x);
  if (!between.length) return `H${(a.x + b.x) / 2}`;
  const lanes = [a.y, b.y, ...between.flatMap((p) => [p.y - 1, p.y + 1])];
  const distance = (y: number) => Math.abs(a.y - y) + Math.abs(y - b.y);
  const y = lanes
    .toSorted((u, v) => distance(u) - distance(v))
    .find((v) => between.every((p) => Math.abs(v - p.y) >= 1));
  return `H${a.x + 0.5} V${y} H${b.x - 0.5}`;
}

export function studyRoad(host: HTMLElement, choose: (g: Goal) => void, go: (tier: number) => void) {
  const headings = new Map<number, HTMLButtonElement>();
  const points = new Map<Goal, Element>();
  const links: Link[] = [];
  let tree: Branch[] = [];

  function small(stage: Stage, button: HTMLElement): void {
    const { steps, width } = stage;
    const half = Math.max(2, ...steps.map((s) => Math.abs(s.row))) + 1;
    const page = paper(width, 2 * half);
    for (const step of steps) {
      const x = step.column + 0.5;
      const y = step.row + half;
      for (const from of step.parents) {
        const p = steps.find((s) => s.goal === from);
        const path = ink(
          page,
          p ? `M${p.column + 0.5} ${p.row + half} H${x - 0.5} V${y} H${x}` : `M0 ${half} H0.15 V${y} H${x}`,
        );
        links.push({ path, from, to: step.goal });
      }
      const dot = ink(page, `M${x} ${y}h0.01`);
      dot.classList.add("road-dot");
      if (S.world.open.done[step.goal] === 1) dot.classList.add("known");
      points.set(step.goal, dot);
    }
    page.append(...steps.flatMap((s) => points.get(s.goal) ?? []));
    button.append(page);
  }

  function draw(stages: Stage[], narrow: boolean): void {
    tree = stages.flatMap((stage) => stage.steps);
    points.clear();
    links.length = 0;
    headings.clear();
    const half = Math.max(3, ...tree.map((s) => Math.abs(s.row))) + 1;
    // Leave room for just one lock. Even the length of the road stays a surprise.
    const beyond = stages.length < TIERS.length ? 2.5 : 0;
    const width = stages.reduce((sum, stage) => sum + spanOf(stage), beyond);
    const page = paper(width, 2 * half);
    const bands = el("div", "road-bands");
    const graph = el("div", "road-graph", {}, page);
    graph.style.setProperty("--road-across", `${78 / width}cqw`);
    graph.style.setProperty("--road-down", `${78 / (2 * half)}cqh`);
    const locations = new Map<Goal, Position>();
    let left = 0;
    for (const stage of stages) {
      const button = heading(stage, go);
      headings.set(stage.tier, button);
      bands.append(button);
      if (narrow) {
        small(stage, button);
        continue;
      }
      const span = spanOf(stage);
      button.style.width = percent(span / width);
      const band = el("div", "road-band");
      band.style.left = percent(left / width);
      band.style.width = button.style.width;
      graph.append(band);
      for (const step of stage.steps) {
        const x = left + (span - stage.width) / 2 + step.column + 0.5;
        const y = half + step.row;
        const node = point(step.goal, choose);
        node.style.left = percent(x / width);
        node.style.top = percent(y / (2 * half));
        points.set(step.goal, node);
        locations.set(step.goal, { x, y });
      }
      left += span;
    }
    if (beyond) {
      const closed = el("div", "road-tier road-closed", {}, narrow ? icon("lock") : null, "Next tier");
      bands.append(closed);
      if (!narrow) {
        closed.style.width = percent(beyond / width);
        const end = el("div", "road-end", {}, icon("lock"));
        end.style.left = percent((left + beyond / 2) / width);
        graph.append(end);
        const gate = tree.findLast((s) => GOALS[s.goal]?.kind === "commission");
        const at = gate && locations.get(gate.goal);
        if (at) ink(page, `M${at.x} ${at.y} H${left + beyond / 2}`).classList.add("road-further");
      }
    }
    for (const step of tree) {
      const b = locations.get(step.goal);
      if (!b) continue;
      for (const from of step.parents) {
        const a = locations.get(from);
        if (!a) continue;
        // Keep distant prerequisites folded away until a selection needs them.
        const across = tierOf(step.goal) !== tierOf(from);
        const gate = GOALS[from]?.kind === "commission" || GOALS[from]?.kind === "lesson";
        const path = ink(page, `M${a.x} ${a.y} ${join(a, b, locations)} V${b.y} H${b.x}`);
        if (across && !gate) path.classList.add("distant");
        links.push({ path, from, to: step.goal });
      }
    }
    if (!narrow) graph.append(...points.values());
    host.classList.toggle("folded", narrow);
    host.replaceChildren(bands);
    if (!narrow) host.append(graph);
  }

  function select(g: Goal): void {
    const way = routeTo(tree, g);
    for (const [t, button] of headings) button.setAttribute("aria-pressed", String(tierOf(g) === t));
    for (const [step, node] of points) {
      node.classList.toggle("along", way.has(step));
      node.setAttribute("aria-pressed", String(g === step));
    }
    for (const { path, from, to } of links) {
      const toward = way.has(to);
      const next = from === g;
      path.classList.toggle("toward", toward);
      path.classList.toggle("next", next);
      if ((toward || next) && !host.classList.contains("folded")) path.parentNode?.appendChild(path);
    }
  }

  return { draw, select };
}
