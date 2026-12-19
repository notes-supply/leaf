import { teacherName } from "@sequoia-leaf/core/places.ts";
import {
  ALL_GOALS,
  type Goal,
  GOALS,
  isNode,
  item,
  ITEM_INFO,
  LINE,
  makerCredit,
  ready,
  RECIPE,
  STUDY,
  studyRefusal,
  tierName,
} from "@sequoia-leaf/factory";
/** Choose a study without starting it. Only the Study button changes the line.
 * Moving around the tree never reconstructs the list of all the yard's studies. */
import { gearName, learnedFrom, makers, patterns, specimens } from "@sequoia-leaf/factory/field.ts";
import { markScroll, scrollCue, thing } from "@sequoia-leaf/kit/card.ts";
import { el, icon, when } from "@sequoia-leaf/kit/dom.ts";
import type { Scope } from "@sequoia-leaf/kit/scope.ts";
import { tip } from "@sequoia-leaf/kit/tip.ts";

import { S } from "../state.ts";
import { roadTo, type Stage } from "./branches.ts";
import {
  goalPicture,
  goals,
  head,
  type Listed,
  lockChip,
  needs,
  some,
  unlocks,
  wants,
  wantsIn,
  wantsWorth,
} from "./goal.ts";
import { inOrbit, projectLabel } from "./orbit.ts";
import { button, iconButton, partsWords } from "./parts.ts";
import { itemRef, machineRef, tierRef } from "./refs.ts";
import { listedGoal } from "./relations.ts";
import { given, gives, lockOf, needsOf, researchOf, researchWorth } from "./standing.ts";
import { studyMap, titleOf } from "./study-map.ts";
import { tracksPrint, tracksSection } from "./tracks.ts";
import type { FindMaker } from "./views.ts";

interface Actions {
  study(goal: Goal, into: boolean): void;
  pace(): string;
  orbit: () => void;
  findMaker: FindMaker;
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
function detail(g: Goal, host: HTMLElement, actions: Actions, reading: HTMLElement): Listed[] {
  const { open } = S.world;
  const info = GOALS[g];
  if (!info) return [];
  const reason = lockOf(g);
  const locked = reason !== null;
  const waiting = needsOf(g);
  const done = open.done[g] === 1;
  const rewards = gives(g);
  const also = ALL_GOALS.filter((other) => listedGoal(open, other) && GOALS[other]?.needs.includes(g));
  const links = some(
    info.equipment && rewards.length === 1 ? null : unlocks(g, rewards),
    needs(waiting, { given }),
    !waiting.length && !info.equipment ? goals("Needs", info.needs) : null,
    goals("Leads to", also),
  );
  const materials = wantsIn(info.want);
  const cost = some(
    wants(materials, () => (done ? info.want : (S.world.got[g] ?? null)), locked),
    isNode(g) || done ? null : wantsWorth(machineRef(STUDY), researchWorth(g).of, () => researchWorth(g).have, locked),
  );
  reading.replaceChildren();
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
  if (reason && open.gates?.has(info.id)) {
    const plan = inOrbit() && projectLabel(S.home);
    reading.append(
      el(
        "div",
        "k-row k-wrap",
        {},
        lockChip(reason),
        plan ? button("wood sm", [plan, icon("play")], actions.orbit) : null,
      ),
    );
  }
  if (!info.equipment) reading.append(...links.map((l) => l.node));
  if (done && info.equipment) {
    const n = item(gearName(info.equipment));
    const r = RECIPE[n];
    if (r) {
      const issued = (S.home.depot[n] ?? 0) > 0;
      reading.append(
        el("div", "k-row k-wrap", {}, thing(machineRef(r.by)), actions.findMaker(n)),
        el("div", "k-read", {
          text: issued ? "Delivered to your depot." : "Use " + partsWords(n) + ". Send one to your depot.",
        }),
      );
    }
  } else if (cost.length) reading.append(price);
  if (info.equipment) {
    const { detail, bench, sample, tier } = patterns[info.equipment];
    const benefit = learnedFrom(S.home.makerNotes, info.equipment);
    const credit = makerCredit(S.home, g);
    const part = materials[0] && ITEM_INFO[materials[0][0]];
    const count = part && (credit === 1 ? part.name.toLowerCase() : part.many);
    const about = el("div", "k-col k-tight");
    if (!done && benefit && credit && count)
      about.append(
        el("div", "k-read k-leafy", {
          text: teacherName(benefit) + "’s sketch covers " + credit + " " + count + ".",
        }),
      );
    if (tier < 3 && !done)
      about.append(el("div", "k-read", { text: "Your depot counts spare deliveries after orders." }));
    about.append(el("div", "k-read", { text: detail }));
    if (!done && !benefit)
      about.append(
        el("div", "k-read k-dim", {
          text: "Show a " + specimens[sample].sample.toLowerCase() + " to " + makers[bench] + " for a head start.",
        }),
      );
    reading.append(about, ...links.map((l) => l.node));
  } else if (facts) reading.append(facts);
  if (first) reading.append(el("div", "study-pace k-read k-dim"));
  host.dataset.research = info.id;
  const product = info.equipment && itemRef(item(gearName(info.equipment)));
  host.replaceChildren(head(g, studyAction(g, actions), null, product), reading);
  return [...cost, ...links];
}

const control = (name: string, text: string, run: () => void) => {
  const b = button("wood sm study-scale", [text], run);
  b.setAttribute("aria-label", name);
  tip(b, name);
  return b;
};

export function researchTree(body: HTMLElement, life: Scope, actions: Actions, initial?: Goal) {
  const level = picker("Research tier", "study-tier");
  const available = picker("Find research ready to study", "study-ready");
  const find = el("input", "study-find", {
    type: "search",
    placeholder: "Search",
    "aria-label": "Find a study or unlock",
    autocomplete: "off",
  });
  const count = el("span", "study-count k-s", { "aria-live": "polite" });
  const next = iconButton("wood sm", icon("play"), "Next match", () => match(1));
  const book = el("div", "study-leaf");
  const queue = el("div", "study-line");
  const view = el("div", "study-view", { "aria-label": "Research tree", role: "region", tabindex: 0 });
  const side = el("div", "study-detail goal", { role: "region", "aria-label": "Selected study" });
  const reading = el("div", "study-reading k-scroll");
  const cue = scrollCue();
  function edges() {
    if (side.classList.contains("expanded")) markScroll(reading);
  }
  life.observe(reading, "size", edges);
  life.on(reading, "scroll", edges);
  function home(): void {
    menu(false);
    const g = S.world.line[0] ?? preferred(tierOfYard());
    if (g !== undefined) select(g, true);
  }
  const map = studyMap(view, life, {
    choose: (g) => {
      menu(false);
      select(g, false);
    },
    preferred,
    home,
    fitted: (all) => {
      level.value = all ? "all" : String(tier);
    },
  });
  const centre = iconButton("wood sm", icon("home"), "Find my place", home);
  const smaller = control("Zoom out", "−", () => map.zoom(1 / 1.5));
  const larger = control("Zoom in", "+", () => map.zoom(1.5));
  const fit = control("Fit the whole tree", "Fit", () => {
    menu(false);
    map.fit();
  });
  tip(centre, "Find my place");
  tip(next, "Next match");
  const tools = el(
    "div",
    "study-tools",
    {},
    box(level),
    box(available),
    el("div", "study-search", {}, find, count, next),
    centre,
    smaller,
    larger,
  );
  const row = el("div", "study-work", {}, view, side);
  const tracks = el("div", "study-tracks k-scroll");
  // The phone keeps one row above the paper. Opening either edge leaves
  // the camera, its anchor and the button under the finger where they were.
  const ribbon = el("div", "study-ribbon", {}, book, queue, fit);
  const switcher = body.previousElementSibling?.querySelector(".study-switch");
  const drawer = el("div", "study-drawer", { id: "study-drawer", hidden: true });
  const search = button("wood sm study-menu", ["Find"], () => menu(!!drawer.hidden));
  search.setAttribute("aria-controls", drawer.id);
  search.dataset.toggle = "study-menu";
  const nav = el("div", "study-nav", {}, search, drawer);
  const selectedName = el("span", "study-selected");
  const more = button(
    "slate sm study-more",
    [selectedName, el("span", "study-caption", { text: "Details" }), icon("up")],
    () => expand(!side.classList.contains("expanded")),
  );
  more.setAttribute("aria-label", "Study details");
  more.dataset.toggle = "study-details";

  function menu(open: boolean) {
    drawer.hidden = !open;
    search.setAttribute("aria-expanded", String(open));
    search.classList.toggle("slate", open);
    search.classList.toggle("wood", !open);
    if (open) expand(false);
  }
  function expand(open: boolean) {
    side.classList.toggle("expanded", open);
    more.setAttribute("aria-expanded", String(open));
    if (open) {
      menu(false);
      edges();
    }
  }
  function arrange() {
    menu(false);
    expand(false);
    reading.classList.toggle("k-info-mid", map.upright.matches);
    if (map.upright.matches) {
      switcher?.before(nav);
      drawer.before(centre, fit);
      drawer.replaceChildren(tools, ribbon);
    } else {
      nav.remove();
      smaller.before(centre);
      ribbon.append(fit);
      switcher?.before(tools);
      row.before(ribbon);
    }
  }
  body.replaceChildren(row, tracks);
  arrange();
  life.on(map.upright, "change", arrange);
  life.hold(() => {
    nav.remove();
    tools.remove();
  });
  let tier = tierOfYard();
  let selected: Goal | null = initial ?? null;
  let all: Goal[] = [];
  let stages: Stage[] = [];
  let findable: Goal[] = [];
  let live: Listed[] = [];
  let pace: HTMLElement | null = null;
  let fill: HTMLElement | null = null;
  let matches: Goal[] = [];
  let at = 0;

  function preferred(t: number): Goal | undefined {
    const here = all.filter((g) => tierOf(g) === t);
    // The lessons have their own tier stop. An optional drawing can never
    // displace the lesson the player came back to see.
    const lesson = ALL_GOALS.findLast((g) => tierOf(g) === t && GOALS[g]?.kind === "lesson");
    return (
      S.world.line.find((g) => here.includes(g)) ??
      lesson ??
      here.find((g) => ready(S.world.open, g)) ??
      here.find((g) => S.world.open.done[g] !== 1) ??
      here[0] ??
      ALL_GOALS.findLast((g) => tierOf(g) === t && ["lesson", "commission"].includes(GOALS[g]?.kind ?? ""))
    );
  }

  function progress(t: number): void {
    const studies = all.filter((g) => tierOf(g) === t);
    const here = studies.length ? studies : findable.filter((g) => tierOf(g) === t);
    const known = here.filter((g) => S.world.open.done[g] === 1).length;
    book.replaceChildren(thing(tierRef(t), { note: `${known} / ${here.length} ${studies.length ? "known" : "done"}` }));
  }

  function select(g: Goal, move: boolean): void {
    if (selected !== g) reading.scrollTop = 0;
    selected = g;
    tier = tierOf(g);
    level.value = String(tier);
    progress(tier);
    map.select(g, move);
    selectedName.textContent = titleOf(g);
    live = detail(g, side, actions, reading);
    side.append(cue, more);
    pace = side.querySelector(".study-pace");
    update();
    edges();
  }

  function drawMap(move: boolean): void {
    book.hidden = false;
    centre.disabled = smaller.disabled = larger.disabled = fit.disabled = false;
    tracks.hidden = true;
    row.hidden = false;
    findable = stages.flatMap((stage) => stage.steps.map((step) => step.goal));
    if (selected === null || !findable.includes(selected)) selected = preferred(tier) ?? null;
    map.draw(stages);
    if (selected !== null) select(selected, move);
  }

  /** A direct entry from another card, the queue, a name or an unlock. */
  function show(g: Goal | undefined, from?: DOMRect): void {
    // A card can open the book at its current study too.
    if (g !== undefined) {
      if (!findable.includes(g)) return;
      if (row.hidden) drawMap(false);
      select(g, true);
    }
    if (from) map.leaveClear(from);
  }

  function match(delta: number): void {
    const query = find.value.trim().toLowerCase();
    if (delta === 0) {
      matches = query
        ? findable.filter((g) =>
            [titleOf(g), ...gives(g).map((u) => u.name)].some((s) => s.toLowerCase().includes(query)),
          )
        : [];
      // A study with that exact name comes before a different study
      // unlocking a tool with the same name.
      const exact = matches.findIndex((g) => titleOf(g).toLowerCase() === query);
      if (exact > 0) matches.unshift(...matches.splice(exact, 1));
      at = 0;
    } else if (matches.length) at = (at + delta + matches.length) % matches.length;
    next.disabled = matches.length < 2;
    count.textContent =
      !query || matches.length === 1 ? "" : matches.length ? `${at + 1} / ${matches.length}` : "No match";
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
      centre.disabled = smaller.disabled = larger.disabled = fit.disabled = true;
      tracks.hidden = false;
      tracks.replaceChildren(...tracksSection(tracksPrint()));
      live = [];
      pace = null;
      return;
    }
    const choice = level.value;
    if (row.hidden) drawMap(false);
    if (choice === "all") return map.fit();
    const g = preferred(Number(choice));
    if (g !== undefined) select(g, true);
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
      return `${w.open.tier}|${w.open.gates?.size ?? 0}|${w.done.length}|${w.hand}|${w.line.join(",")}|${row.hidden ? JSON.stringify(tracksPrint()) : ""}`;
    },
    () => {
      const first = findable.length === 0;
      const listed = researchOf();
      if (stages.length !== tierOfYard() + 1 || listed.length !== all.length || listed.some((g, i) => all[i] !== g)) {
        all = listed;
        stages = roadTo(tierOfYard(), all);
      }
      const tiers = Array.from({ length: tierOfYard() + 1 }, (_, t) => t);
      const choices = all
        .filter((g) => ready(S.world.open, g) && !S.world.line.includes(g))
        .toSorted((a, b) => titleOf(a).localeCompare(titleOf(b)));
      level.replaceChildren(
        el("option", "", { value: "all", text: "All tiers" }),
        ...tiers.map((t) => el("option", "", { value: t, text: `Tier ${t}`, title: tierName(t) })),
      );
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
