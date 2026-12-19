/** One pan and zoom surface from the first lesson to the last reached tier.
 * Only the camera moves during a drag. A zoom changes how much of each
 * study can be read in place, keeping the very same buttons and lines. */
import { type Goal, GOALS, isNode, ready, TIERS } from "@sequoia-leaf/factory";
import { el, icon } from "@sequoia-leaf/kit/dom.ts";
import type { Scope } from "@sequoia-leaf/kit/scope.ts";
import { tip } from "@sequoia-leaf/kit/tip.ts";

import { S } from "../state.ts";
import { type Branch, routeTo, type Stage } from "./branches.ts";
import { goalPicture } from "./goal.ts";
import { studyPurpose } from "./relations.ts";
import { gives } from "./standing.ts";
import { studyInput } from "./study-input.ts";
import { connections, heading } from "./study-road.ts";
import {
  type Camera,
  fitPaper,
  frameDrawing,
  type Lens,
  lensFor,
  look,
  middleOf,
  nameScale,
  paperAt,
  paperFor,
  type Point,
  screenAt,
  studyTile,
} from "./study-space.ts";

export const titleOf = (g: Goal): string => GOALS[g]?.title ?? "";

/** The little stamp stays legible when the names are small, and never relies on colour alone. */
function seal(g: Goal): { mark: () => Node; status: string; tone: string; position?: number } {
  const { open, line, hand } = S.world;
  const n = line.indexOf(g);
  if (open.done[g] === 1) return { mark: () => icon("check"), status: isNode(g) ? "Done" : "Known", tone: "known" };
  if (n === 0 || hand === g)
    return { mark: () => icon("play"), status: isNode(g) ? "In hand" : "Studying", tone: "current" };
  if (n > 0) return { mark: () => el("b", "", { text: n + 1 }), status: "In line", tone: "queued", position: n + 1 };
  if (!ready(open, g)) return { mark: () => icon("lock"), status: "Locked", tone: "waiting" };
  return { mark: () => el("i", "study-dot"), status: "Ready", tone: "ready" };
}

function stamp(g: Goal, choose: (g: Goal) => void) {
  const info = GOALS[g];
  const title = titleOf(g);
  const where = isNode(g)
    ? info?.kind === "commission"
      ? "Commission"
      : info?.kind === "lesson"
        ? "Lesson"
        : "Project"
    : "";
  const name = el("span", "study-name", { text: title, hidden: true });
  const node = el(
    "button",
    "study-step" + (isNode(g) ? " project" : ""),
    {
      type: "button",
      "data-step": info?.id,
      onclick: () => choose(g),
    },
    name,
  );
  let tone = "";
  let description = "";
  let fill: () => void;
  let parts: { use: HTMLElement; status: HTMLElement } | undefined;
  function refresh() {
    const next = seal(g);
    const rewards = gives(g);
    const purpose = studyPurpose(S.world.land, S.world.open, g, rewards);
    const unlocks = rewards.map((u) => u.name).join(", ");
    const only = rewards.length === 1 && rewards[0]?.name === title ? rewards[0] : null;
    const label = [title, where, next.status, next.position, unlocks, purpose].filter(Boolean).join(". ");
    const detail = only?.says || (unlocks ? `Unlocks ${unlocks}.` : next.status);
    const key = label + "\n" + detail;
    if (key === description) return;
    description = key;
    node.setAttribute("aria-label", label);
    if (tone) node.classList.remove(tone);
    tone = next.tone;
    node.classList.add(tone);
    tip(node, title, detail);
    fill = () => {
      if (!parts) return;
      parts.use.textContent = purpose;
      parts.status.replaceChildren(
        next.mark(),
        el("span", "", { text: [next.status, where].filter(Boolean).join(" · ") }),
      );
    };
    fill();
  }
  refresh();
  function show() {
    if (parts) return;
    parts = { use: el("span", "study-use k-s"), status: el("span", "study-status k-s") };
    node.prepend(el("span", "study-pic", {}, goalPicture(g, 21)));
    name.hidden = false;
    node.append(parts.use, parts.status);
    fill();
  }
  return { node, name, show, refresh, measured: "" };
}

type Stamp = ReturnType<typeof stamp>;

interface Actions {
  choose: (g: Goal) => void;
  preferred(t: number): Goal | undefined;
  home: () => void;
  fitted(all: boolean): void;
}

export function studyMap(view: HTMLElement, life: Scope, actions: Actions) {
  const rail = el("div", "road-bands");
  const plane = el("div", "study-paper", { hidden: true });
  const chart = el("div", "study-chart", {}, plane);
  const closed = el("span", "study-lock", {}, icon("lock"));
  const steps = new Map<Goal, Stamp>();
  const titles = new Map<number, ReturnType<typeof heading>>();
  const upright = window.matchMedia("(max-width: 659px) and (height > 500px)");
  view.append(rail, chart);
  let stages: readonly Stage[] = [];
  let tree: Branch[] = [];
  let paper = paperFor([], false, false);
  let paths = connections(paper, tree);
  let lens: Lens | null = null;
  let current: Camera | null = null;
  let picked: Goal | null = null;
  let unit = 2;
  let readingWidth = Infinity;
  let fitted = false;
  let waiting = false;
  let painted = 0;
  let nameSize = "";
  let settle: (() => void) | undefined;
  let avoid: DOMRect | undefined;

  // Only the selected study matters to the phone's caption. Observe that
  // one card without measuring the paper on every frame of a drag.
  const inView = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (picked !== null && entry.target === steps.get(picked)?.node)
          view.classList.toggle("in-view", entry.intersectionRatio >= 0.99);
      }
    },
    { root: chart, threshold: 0.99 },
  );
  life.hold(() => inView.disconnect());

  // The last word often distinguishes two studies. If the whole name
  // doesn't fit, leave the picture and let the tip and card give the name.
  // Read all the boxes together, once per type size, never while panning.
  function reveal(c: Camera, size: string) {
    if (!lens || Math.min(c.pitch.width, c.pitch.height) < 14) return;
    const fitting: Stamp[] = [];
    for (const [g, p] of paper.places) {
      const at = screenAt(c, p);
      if (
        at.x < -c.pitch.width ||
        at.x > lens.window.width + c.pitch.width ||
        at.y < -c.pitch.height ||
        at.y > lens.window.height + c.pitch.height
      )
        continue;
      const step = steps.get(g);
      if (!step) continue;
      step.show();
      if (size && step.measured !== size) {
        step.measured = size;
        fitting.push(step);
      }
    }
    const hide = fitting.map(
      ({ name }) => name.scrollWidth > name.clientWidth || name.scrollHeight > name.clientHeight,
    );
    fitting.forEach(({ node }, i) => node.classList.toggle("picture-only", hide[i]));
  }

  function paint(still = false) {
    const c = current;
    if (!c || !lens) return;
    if (plane.hidden) plane.hidden = false;
    const { x, y, pitch } = c;
    // Keep the camera precise, but land the composited paper on pixels.
    // Half a pixel at the centre of an odd-height window blurs every name.
    const ratio = window.devicePixelRatio;
    const pixel = (v: number) => Math.round(v * ratio) / ratio;
    plane.style.transform = `translate3d(${pixel(x)}px,${pixel(y)}px,0)`;
    const along = paper.vertical ? "height" : "width";
    const start = paper.vertical ? y : x;
    const length = lens.window[along];
    // Clip the heading to the visible part of its tier. A long tier keeps
    // its name on screen even when its centre is several screens away.
    for (const band of paper.bands) {
      const title = titles.get(band.tier)?.button;
      if (!title) continue;
      const a = Math.round(start + band.start * pitch[along]);
      const b = Math.round(start + (band.start + band.length) * pitch[along]);
      const first = Math.max(0, a);
      const visible = Math.max(0, Math.min(length, b) - first);
      title.hidden = !visible;
      if (!visible) continue;
      title.style[along] = visible + "px";
      title.style.transform = paper.vertical ? `translateY(${first}px)` : `translateX(${first}px)`;
    }
    if (c.zoom === painted && !still) return reveal(c, nameSize);
    painted = c.zoom;
    plane.style.width = pitch.width * paper.width + "px";
    plane.style.height = pitch.height * paper.height + "px";
    // Ascending through a picture, a labelled tile and a full card changes
    // only the type and the marks. Their centres stay on the same grid.
    const full = Math.min(pitch.width / 121, pitch.height / 70);
    const tile = Math.min(pitch.width / studyTile.width, pitch.height / studyTile.height);
    const small = Math.min(pitch.width / 59, pitch.height / 46);
    const mode = full >= nameScale ? "named" : tile >= 0.95 ? "compact" : small >= 0.8 ? "compact small" : "distant";
    const close = full >= 2.4;
    const tiny = Math.min(pitch.width, pitch.height) < 14;
    const scale =
      (close
        ? Math.min(pitch.width / 154, pitch.height / 90, lens.window.width / 154, readingWidth / 144)
        : mode === "named"
          ? Math.min(full, 2.1, readingWidth / 112)
          : mode === "compact"
            ? tile
            : mode === "compact small"
              ? small
              : Math.min(pitch.width, pitch.height) / 32) / unit;
    plane.className = "study-paper " + mode + (close ? " near" : tiny ? " tiny" : "");
    // Scale a laid-out label during a gesture. Typesetting every line on
    // every frame costs Firefox a second frame. Set the type at its exact
    // size on the pixel grid once the fingers or wheel come to rest.
    settle?.();
    // At phone Fit a step may only be four pixels high. Give it a simple
    // block of ink in its lane instead of shrinking a picture to noise.
    const density = still && !tiny ? scale : 1;
    const sx = tiny ? Math.min(scale * 2.5, pitch.width / (32 * unit)) : scale / density;
    const sy = tiny ? Math.min(scale * 2.5, pitch.height / (32 * unit)) : scale / density;
    plane.style.setProperty("--density", String(density));
    function place(node: HTMLElement, p: Point, width = sx, height = sy) {
      node.style.transform = `translate(${pixel(p.x * pitch.width) / density}px,${pixel(p.y * pitch.height) / density}px) translate(-50%, -50%) scale(${width}, ${height})`;
    }
    for (const [g, p] of paper.places) {
      const step = steps.get(g);
      if (step) place(step.node, p);
    }
    if (paper.lock) {
      // Unlike the bars at phone Fit, the lock must stay square.
      const size = tiny ? (scale * 32) / 12 : scale / density;
      place(closed, paper.lock, size, size);
    }
    nameSize = mode !== "distant" ? plane.className + density : "";
    reveal(c, nameSize);
    if (!still) settle = life.after(120, () => paint(true), "study map");
  }
  function apply(next: Camera, all = false, immediate = false): void {
    current = next;
    if (fitted !== all || all) {
      fitted = all;
      actions.fitted(fitted);
    }
    avoid = undefined;
    if (immediate) return paint(true);
    if (waiting) return;
    waiting = true;
    life.frame(() => {
      waiting = false;
      paint();
    });
  }
  function fit() {
    if (lens) apply(fitPaper(lens), true, true);
  }
  function move(from: Point, to: Point, factor: number, immediate = false) {
    if (!lens || !current) return;
    const next = current.zoom * factor;
    if (factor < 1 && next <= lens.fit) return fit();
    const moved = look(lens, next, paperAt(current, from), to);
    // Keep an inspected step whole when the pinch opens it into a card
    // beside the tier rail. Panning and pinches elsewhere still follow the hand.
    if (paper.vertical && factor > 1 && picked !== null) {
      const centre = paper.places.get(picked);
      if (centre) {
        const { x, y } = screenAt(current, centre);
        if (Math.abs(x - from.x) <= current.pitch.width / 2 && Math.abs(y - from.y) <= current.pitch.height / 2) {
          const margin = Math.min(readingWidth / 2 + 3, moved.pitch.width / 2, lens.window.width / 2);
          const aimed = screenAt(moved, centre).x;
          const placed = Math.max(margin, Math.min(lens.window.width - margin, aimed));
          return apply({ ...moved, x: moved.x + placed - aimed }, false, immediate);
        }
      }
    }
    apply(moved, false, immediate);
  }
  function zoom(factor: number) {
    if (!current || !lens) return;
    const p = picked !== null && paper.places.get(picked);
    const xy = p && screenAt(current, p);
    const at =
      xy && xy.x >= 0 && xy.x <= lens.window.width && xy.y >= 0 && xy.y <= lens.window.height
        ? xy
        : middleOf(lens.window);
    move(at, at, factor, true);
  }
  function focus(p: Point, event?: Event) {
    if (!lens) return;
    let at = middleOf(lens.window);
    // At 50 px per row the labelled tile is a full 44 px touch target.
    const reading = paper.vertical ? studyTile.height / lens.near.height : 2 / unit;
    if (!event && picked !== null && GOALS[picked]?.equipment)
      return apply(frameDrawing(lens, reading, p, paper.vertical), false, true);
    if (event instanceof MouseEvent && event.detail) {
      // A repeated tap still lands in the same tier heading.
      const rect = chart.getBoundingClientRect();
      at = paper.vertical ? { x: at.x, y: event.clientY - rect.top } : { x: event.clientX - rect.left, y: at.y };
    }
    apply(look(lens, reading, p, at), false, true);
  }
  function go(tier: number, event: Event) {
    const g = actions.preferred(tier);
    if (g === undefined) return;
    actions.choose(g);
    const p = paper.places.get(g);
    if (p) focus(p, event);
  }

  function select(g: Goal, moveTo: boolean): void {
    if (picked === g) {
      const p = paper.places.get(g);
      if (moveTo && p) focus(p);
      return;
    }
    picked = g;
    inView.disconnect();
    view.classList.remove("in-view");
    const chosen = steps.get(g)?.node;
    if (chosen && paper.vertical) inView.observe(chosen);
    const way = routeTo(tree, g);
    for (const [t, h] of titles) h.button.setAttribute("aria-pressed", String(GOALS[g]?.tier === t));
    for (const [other, { node }] of steps) {
      node.setAttribute("aria-pressed", String(g === other));
      node.classList.toggle("along", way.has(other));
    }
    paths.mark(g, way);
    const p = paper.places.get(g);
    if (moveTo && p) focus(p);
  }

  // A card can open Research before the book's first resize. Keep the
  // original press until we can put a gap between studies under it.
  function leaveClear(from: DOMRect) {
    if (!lens || !current) {
      avoid = from;
      return;
    }
    const x = from.left + from.width / 2;
    const y = from.top + from.height / 2;
    const step = document.elementFromPoint(x, y)?.closest(".study-step");
    if (step && chart.contains(step)) {
      const hit = step.getBoundingClientRect();
      const by = y - hit.top < hit.bottom - y ? y - hit.top + 4 : y - hit.bottom - 4;
      apply(look(lens, current.zoom, paperAt(current, { x: 0, y: 0 }), { x: 0, y: by }), false, true);
    }
    avoid = from;
  }

  function resize() {
    if (!chart.clientWidth || !chart.clientHeight || !stages.length) return;
    if (paper.vertical !== upright.matches) return draw(stages);
    const room = { width: chart.clientWidth, height: chart.clientHeight };
    // A pinch at the middle of the phone is just left of the middle of the
    // paper. Match the tier rail's width on the right so the whole study
    // fits around the fingers without changing its line breaks or anchor.
    readingWidth = paper.vertical ? Math.max(1, room.width - rail.clientWidth) : Infinity;
    const old = current && lens ? paperAt(current, middleOf(lens.window)) : null;
    unit = parseFloat(getComputedStyle(view).getPropertyValue("--u"));
    lens = lensFor(paper, room, unit, paper.vertical);
    painted = 0;
    nameSize = "";
    const from = avoid;
    const point = picked === null ? null : paper.places.get(picked);
    if (fitted) fit();
    else if (old && current) apply(look(lens, current.zoom, old, middleOf(room)), false, true);
    else if (point) focus(point);
    else current = fitPaper(lens);
    if (from) leaveClear(from);
  }
  function draw(layout: readonly Stage[]): void {
    const turn = upright.matches !== paper.vertical;
    if (layout === stages && !turn) {
      for (const step of steps.values()) step.refresh();
      for (const title of titles.values()) title.refresh();
      return;
    }
    stages = layout;
    tree = layout.flatMap((stage) => stage.steps);
    if (turn) {
      current = null;
      lens = null;
      avoid = undefined;
    }
    paper = paperFor(stages, stages.length < TIERS.length, upright.matches);
    view.classList.toggle("vertical", paper.vertical);
    paths = connections(paper, tree);
    steps.clear();
    const previous = picked;
    picked = null;
    titles.clear();
    for (const stage of stages) titles.set(stage.tier, heading(stage, paper.vertical, go));
    for (const step of tree) steps.set(step.goal, stamp(step.goal, actions.choose));
    rail.replaceChildren(...Array.from(titles.values(), (h) => h.button));
    plane.replaceChildren(paths.graph, ...Array.from(steps.values(), (s) => s.node));
    if (paper.lock) plane.append(closed);
    resize();
    if (turn && previous !== null) select(previous, true);
  }
  life.observe(chart, "size", resize);
  life.on(upright, "change", () => draw(stages));
  life.on(view, "focusin", (e) => {
    if (!current || !lens || !(e.target instanceof HTMLButtonElement) || !e.target.matches(":focus-visible")) return;
    for (const [goal, { node }] of steps) {
      if (node !== e.target) continue;
      const p = paper.places.get(goal);
      if (!p) break;
      const { x, y } = screenAt(current, p);
      const { width, height } = current.pitch;
      if (x < width / 2 || y < height / 2 || x > lens.window.width - width / 2 || y > lens.window.height - height / 2)
        focus(p);
      break;
    }
  });
  studyInput(view, chart, life, { move, zoom, fit, home: actions.home });
  return { draw, select, zoom, fit, leaveClear, upright };
}
