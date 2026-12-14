/** The scrollable paper in the research book. The grid and its lines are measured
 * in kit pixels. Panning moves the paper, without painting another frame of art. */
import { type Goal, GOALS, isNode, ready } from "@sequoia-leaf/factory";
import { el, icon } from "@sequoia-leaf/kit/dom.ts";
import type { Scope } from "@sequoia-leaf/kit/scope.ts";
import { tip } from "@sequoia-leaf/kit/tip.ts";

import { S } from "../state.ts";
import { type Branch, routeTo } from "./branches.ts";
import { goalPicture } from "./goal.ts";
import { gives } from "./standing.ts";

// Leave three lines for the name and a separate row for the status or picture.
const NAMES = { width: 112, height: 58, gap: 22, step: 66, margin: 8 };
const SMALL = { width: 40, height: 46, gap: 12, step: 52, margin: 4 };
const size = (n: number): string => `calc(var(--u) * ${n})`;
const SVG = "http://www.w3.org/2000/svg";

export const titleOf = (g: Goal): string => GOALS[g]?.title ?? "";

/** The little stamp stays legible when the names are small, and never relies on colour alone. */
export function seal(g: Goal): { mark: Node; status: string; tone: string } {
  const { open, line, hand } = S.world;
  const n = line.indexOf(g);
  if (open.done[g] === 1) return { mark: icon("check"), status: isNode(g) ? "Done" : "Known", tone: "known" };
  if (n === 0 || hand === g) return { mark: icon("play"), status: isNode(g) ? "In hand" : "Studying", tone: "current" };
  if (n > 0) return { mark: el("b", "", { text: n + 1 }), status: "In line", tone: "queued" };
  if (!ready(open, g)) return { mark: icon("lock"), status: "Locked", tone: "waiting" };
  return { mark: el("i", "study-dot"), status: "Ready", tone: "ready" };
}

function stamp(g: Goal, choose: (g: Goal) => void, tier: number): HTMLButtonElement {
  const info = GOALS[g];
  const { mark, tone, status } = seal(g);
  const title = titleOf(g);
  const unlocks = gives(g)
    .map((u) => u.name)
    .join(", ");
  const where = isNode(g)
    ? info?.kind === "commission"
      ? "Commission"
      : info?.kind === "lesson"
        ? "Lesson"
        : "Project"
    : info?.tier === tier
      ? ""
      : `Tier ${info?.tier}`;
  const node = el(
    "button",
    `study-step ${tone}${isNode(g) ? " project" : ""}`,
    {
      type: "button",
      "data-step": info?.id,
      "aria-label": [title, where, status, unlocks].filter(Boolean).join(". "),
      onclick: () => choose(g),
    },
    el("span", "study-pic", {}, goalPicture(g, 21)),
    el("span", "study-name", { text: title }),
    el("span", "study-status k-s", {}, mark, el("span", "", { text: [status, where].filter(Boolean).join(" · ") })),
  );
  tip(node, title, unlocks ? `Unlocks ${unlocks}.` : status);
  return node;
}

/** One elbow per connection. Forks and joins use the same trunk. */
function arrow(group: SVGSVGElement, x: number, y: number, to: number, end: number): SVGPathElement {
  const path = document.createElementNS(SVG, "path");
  const mid = Math.floor((x + to) / 2);
  path.setAttribute("d", `M${x} ${y} H${mid} V${end} H${to - 2} m-3 -3 l3 3 -3 3`);
  group.append(path);
  return path;
}

/** Take over the press only after a drag. A tap on a study still goes to its
 * own button, even on a browser that captures the finger there on contact. */
function pan(view: HTMLElement, life: Scope): void {
  let drag: { id: number; x: number; y: number; left: number; top: number; moving: boolean } | null = null;
  life.on(view, "pointerdown", (e) => {
    if (!e.isPrimary || e.button !== 0) return;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, left: view.scrollLeft, top: view.scrollTop, moving: false };
  });
  life.on(view, "pointermove", (e) => {
    if (!drag || e.pointerId !== drag.id || !(e.buttons & 1)) return;
    const dx = drag.x - e.clientX;
    const dy = drag.y - e.clientY;
    if (!drag.moving) {
      if (Math.hypot(dx, dy) < 4) return;
      drag.moving = true;
      view.setPointerCapture(e.pointerId);
      view.classList.add("dragging");
    }
    view.scrollTo(drag.left + dx, drag.top + dy);
  });
  const end = (): void => {
    drag = null;
    view.classList.remove("dragging");
  };
  life.on(view, "pointerup", end);
  life.on(view, "pointercancel", end);
  life.on(view, "lostpointercapture", (e) => {
    if (e.target === view) end();
  });
}

const nearestGap = (a: number, b: number, start: number, room: number) =>
  [a, b].filter((d) => start + d >= 0 && start + d <= room).toSorted((u, v) => Math.abs(u) - Math.abs(v))[0];

export function studyMap(view: HTMLElement, life: Scope, choose: (goal: Goal) => void) {
  const paper = el("div", "study-paper");
  const nodes = new Map<Goal, HTMLButtonElement>();
  const paths = new Map<SVGPathElement, { from: Goal; to: Goal }>();
  let tree: readonly Branch[] = [];
  let picked: Goal | null = null;
  let pressed: DOMRect | null = null;
  view.append(paper);
  pan(view, life);

  const centre = (): void => {
    const node = picked === null ? null : nodes.get(picked);
    if (!node || !view.clientWidth) return;
    const r = node.getBoundingClientRect();
    const box = view.getBoundingClientRect();
    const x = view.scrollLeft + r.left + r.width / 2 - box.left - view.clientWidth / 2;
    const y = view.scrollTop + r.top + r.height / 2 - box.top - view.clientHeight / 2;
    // Keep an edge of the paper in view when centring would cut a little off its first card.
    view.scrollTo(x < r.width / 2 ? 0 : x, y < r.height / 2 ? 0 : y);
  };
  // When entering from a card, put the gap between studies where Show in tree
  // was pressed. A second press there should leave the selection alone.
  function leaveClear(from: DOMRect): void {
    pressed = from;
    const x = from.left + from.width / 2;
    const y = from.top + from.height / 2;
    const box = view.getBoundingClientRect();
    if (x < box.left || x > box.right || y < box.top || y > box.bottom) return;
    const under = [...nodes.values()]
      .map((n) => n.getBoundingClientRect())
      .find((r) => r.left <= x && x <= r.right && r.top <= y && y <= r.bottom);
    if (!under) return;
    const dy = nearestGap(
      under.top - y - 6,
      under.bottom - y + 6,
      view.scrollTop,
      view.scrollHeight - view.clientHeight,
    );
    const dx = nearestGap(
      under.left - x - 10,
      under.right - x + 10,
      view.scrollLeft,
      view.scrollWidth - view.clientWidth,
    );
    if (dy !== undefined && (dx === undefined || Math.abs(dy) < Math.abs(dx))) view.scrollTop += dy;
    else if (dx !== undefined) view.scrollLeft += dx;
  }
  life.observe(view, "size", () => {
    centre();
    if (pressed) leaveClear(pressed);
  });

  function draw(layout: readonly Branch[], compact: boolean, tier: number): void {
    tree = layout;
    nodes.clear();
    paths.clear();
    const { width, height, step, gap, margin } = compact ? SMALL : NAMES;
    const across = (width + gap) * Math.max(0, ...tree.map((n) => n.column)) + width + 2 * margin;
    const down = step * Math.max(0, ...tree.map((n) => n.row)) + height + 2 * margin;
    const graph = document.createElementNS(SVG, "svg");
    graph.setAttribute("viewBox", `0 0 ${across} ${down}`);
    graph.setAttribute("aria-hidden", "true");
    const x = (n: Branch): number => margin + (width + gap) * n.column;
    const y = (n: Branch): number => margin + step * n.row;
    for (const n of tree) {
      const node = stamp(n.goal, choose, tier);
      node.style.left = size(x(n));
      node.style.top = size(y(n));
      nodes.set(n.goal, node);
      for (const from of n.parents) {
        const p = tree.find((b) => b.goal === from);
        if (!p) continue;
        const path = arrow(graph, x(p) + width, y(p) + height / 2, x(n), y(n) + height / 2);
        paths.set(path, { from, to: n.goal });
      }
    }
    paper.classList.toggle("compact", compact);
    paper.style.width = size(across);
    paper.style.height = size(down);
    paper.style.setProperty("--step-width", size(width));
    paper.style.setProperty("--step-height", size(height));
    paper.replaceChildren(graph, ...nodes.values());
  }

  function select(g: Goal, move: boolean): void {
    pressed = null;
    picked = g;
    const route = routeTo(tree, g);
    for (const [other, node] of nodes) {
      node.setAttribute("aria-pressed", String(g === other));
      node.classList.toggle("along", route.has(other));
    }
    for (const [path, { from, to }] of paths) {
      const toward = route.has(to);
      const next = from === g;
      path.classList.toggle("toward", toward);
      path.classList.toggle("next", next);
      if (toward || next) path.parentNode?.appendChild(path);
    }
    if (move) centre();
  }
  return { draw, select, centre, leaveClear };
}
