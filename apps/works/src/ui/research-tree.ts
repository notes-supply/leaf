/** Choose a study without starting it. Only the Study button changes the line.
 * Moving around the tree never reconstructs the list of all the yard's studies. */
import { ALL_GOALS, type Goal, GOALS, isNode, LINE, ready, STUDY, studyRefusal, tierName } from "@sequoia-leaf/factory";
import { thing } from "@sequoia-leaf/kit/card.ts";
import { el, icon, when } from "@sequoia-leaf/kit/dom.ts";
import type { Scope } from "@sequoia-leaf/kit/scope.ts";
import { tip } from "@sequoia-leaf/kit/tip.ts";

import { S } from "../state.ts";
import { branches } from "./branches.ts";
import { goalPicture, goals, head, type Listed, needs, some, unlocks, wants, wantsIn, wantsWorth } from "./goal.ts";
import { button, iconButton } from "./parts.ts";
import { machineRef, tierRef } from "./refs.ts";
import { listedGoal } from "./relations.ts";
import { SMALL } from "./screens.ts";
import { given, gives, lockOf, needsOf, researchOf, researchWorth } from "./standing.ts";
import { studyMap, titleOf } from "./study-map.ts";
import { tracksPrint, tracksSection } from "./tracks.ts";

interface Actions {
  study(goal: Goal, into: boolean): void;
  pace(): string;
}

const tierOf = (g: Goal): number => GOALS[g]?.tier ?? 0;
const tierOfYard = (): number => S.world.open.tier;

function picker(name: string, cls: string): HTMLSelectElement {
  return el("select", "k-select " + cls, { "aria-label": name, onkeydown: (e) => e.stopPropagation() });
}

const box = (pick: HTMLSelectElement): HTMLElement => el("div", "k-select-box", {}, pick, icon("down"));

/** The book's one reversible action. A finished, waiting or unavailable study
 * keeps its place beside the name, without leaving a live button over it. */
function studyAction(g: Goal, actions: Actions): HTMLElement | null {
  const w = S.world;
  const done = w.open.done[g] === 1;
  if (done) return el("span", "k-chip k-leafy", {}, icon("check"), isNode(g) ? "Done" : "Known");
  if (isNode(g))
    return el("span", "k-chip", {
      text: w.hand === g ? "In hand" : GOALS[g]?.kind === "commission" ? "Commission" : "Project",
    });
  if (!ready(w.open, g)) return el("span", "k-chip", {}, icon("lock"), "Locked");
  const into = !w.line.includes(g);
  if (into && studyRefusal(w, g) !== null) return el("span", "k-chip", { text: "Line full" });
  const control = button(into ? "sm" : "wood sm", [into ? "Study" : "Take out"], () => actions.study(g, into));
  control.dataset.toggle = "study-" + g;
  return control;
}

/** All names here are links to the very same cards as the yard's. */
function detail(g: Goal, host: HTMLElement, actions: Actions): Listed[] {
  const { open } = S.world;
  const info = GOALS[g];
  if (!info) return [];
  const locked = lockOf(g) !== null;
  const done = open.done[g] === 1;
  const rewards = gives(g);
  const also = ALL_GOALS.filter((other) => listedGoal(open, other) && GOALS[other]?.needs.includes(g));
  const links = some(
    unlocks(g, rewards),
    needs(needsOf(g), { given }),
    !locked ? goals("Needs", info.needs) : null,
    goals("Leads to", also),
  );
  const cost = some(
    wants(wantsIn(info.want), () => (done ? info.want : (S.world.got[g] ?? null)), locked),
    isNode(g) || done ? null : wantsWorth(machineRef(STUDY), researchWorth(g).of, () => researchWorth(g).have, locked),
  );
  const reading = el("div", "study-reading k-scroll");
  const first = S.world.line[0] === g;
  const [only, more] = rewards;
  const facts = only && !more ? el("div", "k-read k-dim", { text: only.says }) : null;
  const price = el(
    "div",
    "study-price",
    {},
    el("div", "k-label", { text: isNode(g) ? "Delivery" : "Cost" }),
    ...cost.map((c) => c.node),
  );
  reading.append(...links.map((l) => l.node));
  if (cost.length) reading.append(price);
  if (facts) reading.append(facts);
  if (first) reading.append(el("div", "study-pace k-read k-dim"));
  host.dataset.research = info.id;
  host.replaceChildren(head(g, studyAction(g, actions)), reading);
  return [...cost, ...links];
}

export function researchTree(body: HTMLElement, life: Scope, actions: Actions) {
  const level = picker("Research tier", "study-tier");
  const available = picker("Find research ready to study", "study-ready");
  const find = el("input", "study-find", {
    type: "search",
    placeholder: "Study or unlock",
    "aria-label": "Find a study or unlock",
    autocomplete: "off",
  });
  const count = el("span", "study-count k-s", { "aria-live": "polite" });
  const next = iconButton("wood sm", icon("play"), "Next match", () => match(1));
  const book = el("div", "study-leaf");
  const queue = el("div", "study-line");
  const view = el("div", "study-view k-scroll", { "aria-label": "Research tree", role: "region", tabindex: 0 });
  const side = el("div", "study-detail goal", { role: "region", "aria-label": "Selected study" });
  const map = studyMap(view, life, (g) => select(g, false));
  const centre = iconButton("wood sm", icon("home"), "Centre on selection", map.centre);
  tip(centre, "Centre on selection");
  tip(next, "Next match");
  const narrow = window.matchMedia(SMALL);
  let compact = narrow.matches;
  const scale = button("wood sm study-scale", [compact ? "+" : "−"], (b) => {
    compact = !compact;
    b.textContent = compact ? "+" : "−";
    b.setAttribute("aria-label", compact ? "Zoom in" : "Zoom out");
    drawMap(true);
  });
  scale.dataset.toggle = "research-scale";
  scale.setAttribute("aria-label", compact ? "Zoom in" : "Zoom out");
  tip(scale, () => (compact ? "Zoom in" : "Zoom out"));
  life.on(narrow, "change", () => {
    compact = narrow.matches;
    scale.textContent = compact ? "+" : "−";
    scale.setAttribute("aria-label", compact ? "Zoom in" : "Zoom out");
    if (!row.hidden) drawMap(true);
  });
  const tools = el(
    "div",
    "study-tools",
    {},
    box(level),
    box(available),
    el("div", "study-search", {}, find, count, next),
    centre,
    scale,
  );
  const row = el("div", "study-work", {}, view, side);
  const tracks = el("div", "study-tracks k-scroll");
  body.previousElementSibling?.querySelector(".study-switch")?.before(tools);
  life.hold(() => tools.remove());
  body.replaceChildren(el("div", "study-ribbon", {}, book, queue), row, tracks);
  let tier = tierOfYard();
  let selected: Goal | null = null;
  let all: Goal[] = [];
  let live: Listed[] = [];
  let pace: HTMLElement | null = null;
  let fill: HTMLElement | null = null;
  let matches: Goal[] = [];
  let at = 0;

  function select(g: Goal, move: boolean): void {
    selected = g;
    map.select(g, move);
    live = detail(g, side, actions);
    pace = side.querySelector(".study-pace");
    update();
  }

  function drawMap(move: boolean): void {
    const tree = branches(tier, all);
    const here = all.filter((g) => tierOf(g) === tier);
    if (selected === null || !tree.some((b) => b.goal === selected)) {
      selected =
        S.world.line.find((g) => here.includes(g)) ??
        here.find((g) => ready(S.world.open, g)) ??
        here.find((g) => S.world.open.done[g] !== 1) ??
        here[0] ??
        null;
    }
    const known = here.filter((g) => S.world.open.done[g] === 1).length;
    book.replaceChildren(thing(tierRef(tier), { note: `${known} / ${here.length} known` }));
    book.hidden = false;
    centre.disabled = scale.disabled = false;
    level.value = String(tier);
    tracks.hidden = true;
    row.hidden = false;
    map.draw(tree, compact, tier);
    if (selected !== null) select(selected, move);
  }

  /** A direct entry from another card, the queue, a name or an unlock. */
  function show(g: Goal, from?: DOMRect): void {
    if (!all.includes(g)) return;
    if (tier !== tierOf(g) || row.hidden) {
      selected = g;
      tier = tierOf(g);
      drawMap(true);
    } else select(g, true);
    if (from) map.leaveClear(from);
  }

  function match(delta: number): void {
    const query = find.value.trim().toLowerCase();
    if (delta === 0) {
      matches = query
        ? all.filter((g) => [titleOf(g), ...gives(g).map((u) => u.name)].some((s) => s.toLowerCase().includes(query)))
        : [];
      at = 0;
    } else if (matches.length) at = (at + delta + matches.length) % matches.length;
    next.disabled = matches.length < 2;
    count.textContent = !query ? "" : matches.length ? `${at + 1} / ${matches.length}` : "No match";
    const g = matches[at];
    if (g !== undefined) show(g);
  }
  life.on(find, "input", () => match(0));
  life.on(find, "keydown", (e) => {
    e.stopPropagation();
    if (e.key === "Enter") {
      e.preventDefault();
      match(e.shiftKey ? -1 : 1);
    }
    if (e.key === "Escape" && !find.value) find.blur();
  });
  life.on(available, "change", () => {
    const g = all.find((goal) => GOALS[goal]?.id === available.value);
    if (g !== undefined) show(g);
    available.value = "";
  });
  life.on(level, "change", () => {
    if (level.value === "tracks") {
      row.hidden = true;
      book.hidden = true;
      centre.disabled = scale.disabled = true;
      tracks.hidden = false;
      tracks.replaceChildren(...tracksSection(tracksPrint()));
      live = [];
      pace = null;
      return;
    }
    tier = Number(level.value);
    selected = null;
    drawMap(true);
  });

  function lineUp(): void {
    const { line } = S.world;
    fill = null;
    queue.replaceChildren(el("span", "k-s k-dim", { text: line.length ? "In line" : "No research in line" }));
    if (!line.length) return;
    for (const [i, g] of line.entries()) {
      if (!i) fill = el("i");
      queue.append(
        el(
          "button",
          i === 0 ? "study-now" : "study-later",
          {
            type: "button",
            "data-line": GOALS[g]?.id,
            "aria-label": `${i + 1}. ${titleOf(g)}`,
            onclick: () => show(g),
          },
          i ? el("b", "k-s", { text: i + 1 }) : icon("play"),
          goalPicture(g, 14),
          el("span", "study-line-name", { text: titleOf(g) }),
          i === 0 ? el("div", "k-bar", {}, fill) : null,
        ),
      );
    }
    queue.append(el("span", "k-s k-dim study-line-count", { text: `${line.length} / ${LINE}` }));
  }

  function update(): void {
    for (const l of live) l.update();
    if (pace) {
      const now = actions.pace();
      if (pace.textContent !== now) pace.textContent = now;
    }
    const first = S.world.line[0];
    if (fill && first !== undefined) {
      const { have, of } = given(first);
      const width = `${of > 0 ? Math.min(have / of, 1) * 100 : 0}%`;
      if (fill.style.getPropertyValue("--v") !== width) fill.style.setProperty("--v", width);
    }
  }

  // Redraw the paper only when an opening, the line or a project changes. Each
  // delivery moves its own bar without jumping back to the selected study.
  const shape = when(
    () => {
      const w = S.world;
      return `${w.open.tier}|${w.done.length}|${w.hand}|${w.line.join(",")}|${row.hidden ? JSON.stringify(tracksPrint()) : ""}`;
    },
    () => {
      const first = all.length === 0;
      all = researchOf();
      const tiers = [...new Set(all.map(tierOf))].toSorted((a, b) => a - b);
      const choices = all
        .filter((g) => ready(S.world.open, g) && !S.world.line.includes(g))
        .toSorted((a, b) => titleOf(a).localeCompare(titleOf(b)));
      level.replaceChildren(...tiers.map((t) => el("option", "", { value: t, text: `Tier ${t}`, title: tierName(t) })));
      if (tracksPrint().shown) level.append(el("option", "", { value: "tracks", text: "Endless" }));
      available.replaceChildren(
        el("option", "", { value: "", text: `Ready (${choices.length})`, selected: true, disabled: true }),
        ...choices.map((g) => el("option", "", { value: GOALS[g]?.id, text: titleOf(g) })),
      );
      available.disabled = !choices.length;
      lineUp();
      if (!tracks.hidden && tracks.childElementCount > 0) {
        level.value = "tracks";
        tracks.replaceChildren(...tracksSection(tracksPrint()));
        return;
      }
      if (first && S.world.line[0] !== undefined) tier = tierOf(S.world.line[0]);
      drawMap(first);
    },
  );
  next.disabled = true;
  return {
    show,
    refresh: () => {
      shape();
      update();
    },
  };
}
