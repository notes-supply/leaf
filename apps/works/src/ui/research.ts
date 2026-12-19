/**
 * Research, as a map and a list in the same book, and as a slim bar in the corner. An index of every study ready now,
 * the line with its pace, the available cards, then the tree of those waiting on something else;
 * endless research, at the last tier (`tracks.ts`); and what is known. Every piece of research on it is laid out by `goal.ts`, as a goal is anywhere.
 *
 * Each is kept by what it prints (`researchPrint`, `stripPrint`; `shows`). The screen's bars and the
 * line that says the Studies' pace are asked of the yard at every refresh, so a folio studied moves
 * a bar and builds nothing again.
 */
import {
  condition,
  type Counts,
  type Goal,
  GOALS,
  holderOf,
  ITEM_INFO,
  LINE,
  litOf,
  machineRate,
  NONE,
  STATES,
  status,
  STUDIES,
  STUDY,
  studyRefusal,
  TROUBLE,
} from "@sequoia-leaf/factory";
import { describe } from "@sequoia-leaf/kit/card.ts";
import { el } from "@sequoia-leaf/kit/dom.ts";
import { perMinute } from "@sequoia-leaf/kit/say.ts";
import type { Scope } from "@sequoia-leaf/kit/scope.ts";

import { yardSfx } from "../sound.ts";
import { S } from "../state.ts";
import { inFrames, placeOf } from "../steps.ts";
import { doNow } from "../yard.ts";
import { foldedHead, foldedList } from "./folds.ts";
import {
  goalIndex,
  head,
  type Listed,
  lockChip,
  type Need,
  needs,
  some,
  unlocks,
  type Wants,
  wants,
  wantsIn,
  wantsWorth,
} from "./goal.ts";
import { $, button, fitted, shows } from "./parts.ts";
import { itemRef, machineRef } from "./refs.ts";
import { researchTree } from "./research-tree.ts";
import { given, gives, lockOf, needsOf, researchOf, researchWorth, studyStands } from "./standing.ts";
import { type TracksPrint, tracksPrint, tracksSection } from "./tracks.ts";
import type { FindMaker } from "./views.ts";

/** What the screen asks of the rest of the page: everything over the yard brought up to date. */
export const researchHooks: {
  changed: () => void;
  orbit: () => void;
  show?: (goal: Goal | undefined, from?: DOMRect) => void;
} = {
  changed: () => {},
  orbit: () => {},
};

const WORKING = STATES.indexOf("working");

/** One Study, or several, in words. */
const many = (count: number): string => (count === 1 ? "Study" : "Studies");

/** A list in words: "a, b and c". */
const listed = (parts: readonly string[]): string =>
  parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts.at(-1) ?? ""}` : (parts[0] ?? "");

/**
 * How the Studies stand toward the research being studied: how many folios a minute those at work on folios take in,
 * and from how many, or with none at work why not; then how many take any goods at once, each at its worth, or where
 * that is turned on (a Study's card: Takes goods).
 */
export function studying(): { pace: number; working: number; says: string } {
  const w = S.world;
  const studying = w.line[0];
  const info = studying !== undefined ? GOALS[studying] : null;
  if (info?.equipment && info.tier < 3 && !studyStands())
    return { pace: 0, working: 0, says: "Spare deliveries to the depot count after orders." };
  const lit = litOf(w);
  let standing = 0;
  let dark = 0;
  let working = 0;
  let goods = 0;
  let pace = 0;
  const missing = new Set<number>();
  for (let i = 0; i < w.kind.length; i++) {
    if (STUDIES[w.kind[i] ?? NONE] !== 1) continue;
    standing++;
    if (lit[i] !== 1) dark++;
    else if (w.holders.goods[holderOf(w, i)] === 1) goods++;
    else if (condition(w, i) % TROUBLE === WORKING) {
      working++;
      pace += machineRate(w, i).effective;
    } else for (const f of status(w, i)?.missing ?? []) missing.add(f);
  }
  const folios =
    standing === 0
      ? "No Study stands."
      : working > 0
        ? `${perMinute(pace, "folios")} from ${working} ${many(working)}.`
        : dark === standing
          ? `No power reaches the ${many(standing)}.`
          : missing.size > 0
            ? `No ${listed([...missing].map((f) => ITEM_INFO[f]?.many ?? ""))} reach the ${many(standing)}.`
            : "";
  const anyGoods =
    standing === 0
      ? ""
      : goods > 0
        ? `${goods} ${many(goods)} ${goods === 1 ? "takes" : "take"} any goods toward it at once, each at its worth.`
        : "Press Takes goods on a Study's card and any goods count, each at its worth.";
  return { pace, working, says: [folios, anyGoods].filter((t) => t !== "").join(" ") };
}

/** Puts a piece of research in the line, or takes it out. */
function setStudied(g: Goal, into: boolean): void {
  const did = doNow({ do: into ? "study" : "unstudy", research: g });
  if ("refused" in did) yardSfx.no();
  else yardSfx.plan();
  researchHooks.changed();
}

/** The button that takes a piece of research out of the line. */
const out = (g: Goal): HTMLElement => button("wood sm", ["Take out"], () => setStudied(g, false));

/** What a piece of research has been given, asked of the yard at every refresh. */
const got = (g: Goal) => (): Counts | null => S.world.got[g] ?? null;

/** What a piece of research wants, as printed. */
const wanted = (g: Goal): Wants => wantsIn(GOALS[g]?.want ?? new Float64Array(0));

/** The piece of research being studied and what it wants, as printed: by the research screen and the tier's alike. */
export interface Studied {
  readonly goal: Goal;
  readonly wants: Wants;
}

/** The piece of research being studied, the first in the line, as printed; null while the line is empty. */
export function studiedNow(): Studied | null {
  const g = S.world.line[0];
  return g === undefined ? null : { goal: g, wants: wanted(g) };
}

/** The other way to pay a piece of research: goods worth its ask (`wantsWorth`). */
const worthOf = (g: Goal, locked = false): Listed | null =>
  wantsWorth(machineRef(STUDY), researchWorth(g).of, () => researchWorth(g).have, locked);

/** Each folio the piece being studied wants, with a bar kept up to date: on the research screen and the tier's alike. */
export const studiedWants = (s: Studied): Listed | null => wants(s.wants, got(s.goal));
/** Or goods worth what it asks, with a bar of all it has been given: on the research screen and the tier's alike. */
export const studiedWorth = (s: Studied): Listed | null => worthOf(s.goal);

/** A piece of research that may be studied, or waits on another, as printed. */
interface Open {
  readonly goal: Goal;
  /** Whether the rules would put it in the line now. */
  readonly may: boolean;
  /** While it waits on research not yet known, what is left before it opens: "1 research left". */
  readonly lock: string | null;
  readonly wants: Wants;
  readonly needs: readonly Need[];
}

/**
 * What the research screen prints: what is being studied and what it wants; the rest of the line;
 * whether the line is full; what is neither known nor in the line; what is known; and whether
 * anything is left to know.
 */
export function researchPrint(): {
  readonly first: Studied | null;
  readonly next: readonly Goal[];
  readonly full: boolean;
  readonly todo: readonly Open[];
  readonly known: readonly Goal[];
  readonly left: boolean;
  /** Endless research, at the last tier (`tracks.ts`). */
  readonly tracks: TracksPrint;
} {
  const w = S.world;
  const all = researchOf();
  return {
    first: studiedNow(),
    next: w.line.slice(1),
    full: w.line.length >= LINE,
    tracks: tracksPrint(),
    todo: all
      .filter((g) => w.open.done[g] !== 1 && !w.line.includes(g))
      .map((g) => ({
        goal: g,
        may: studyRefusal(w, g) === null,
        lock: lockOf(g),
        wants: wanted(g),
        needs: needsOf(g),
      })),
    known: all.filter((g) => w.open.done[g] === 1),
    left: all.some((g) => w.open.done[g] !== 1),
  };
}

/** How far the panel is scrolled, read before anything of its tree is moved: an empty panel has no offset to read (#337). */
const scrolled = (body: HTMLElement): number => (body.firstChild ? body.scrollTop : 0);

/**
 * How tall each card on show is, and the Known list, read once with the scroll offset before
 * anything is moved: a card made again holds its place at that height until it is made (`placeOf`).
 */
function heightsOf(body: HTMLElement, kept: ReadonlyMap<Goal, Kept>): { cards: Map<Goal, number>; known: number } {
  const cards = new Map<Goal, number>();
  for (const [g, k] of kept) if (k.node.isConnected) cards.set(g, k.node.offsetHeight);
  return { cards, known: body.querySelector<HTMLElement>(".goals-done")?.offsetHeight ?? 0 };
}

/** The height a card with none measured is held at: the cards' own, on average. */
const usual = (cards: ReadonlyMap<Goal, number>): number =>
  cards.size === 0 ? 0 : [...cards.values()].reduce((a, b) => a + b, 0) / cards.size;

/** A card of research that may be studied, and what it was made for (`Open`, as one string): kept while that is the same. */
interface Kept {
  readonly key: string;
  readonly node: HTMLElement;
  readonly lists: readonly Listed[];
}

/** A card of research that may be studied: its head, with Study or its lock, and what it wants, needs and unlocks. */
function studyCard(o: Open): Kept {
  const g = o.goal;
  const study = button(o.may ? "sm" : "sm off", ["Study"], (b) => {
    if (studyRefusal(S.world, g) === null) setStudied(g, true);
    else b.blur();
  });
  const lists = some(
    wants(o.wants, got(g), o.lock !== null),
    worthOf(g, o.lock !== null),
    needs(o.needs, { given }),
    unlocks(g, gives(g)),
  );
  const parts = lists.map((l) => l.node);
  const node = el(
    "div",
    `k-card goal plan${o.lock === null ? "" : " locked"}`,
    { "data-research": GOALS[g]?.id ?? "" },
    foldedHead(g, o.lock === null ? study : lockChip(o.lock), parts),
    ...parts,
  );
  return { key: JSON.stringify(o), node, lists };
}

/**
 * The research screen, built into a panel's body. Gives the way to bring it up to date. Drawn again,
 * a card whose research stands as it did is kept; the others are made over frames, the first at
 * once (`inFrames`), each in its place in the tree.
 */
function researchList(body: HTMLElement, life: Scope): () => void {
  const drawings = life.turns();
  const kept = new Map<Goal, Kept>();
  let live: Listed[] = [];
  /** The line that says the Studies' pace, and what it says now. */
  let pace: HTMLElement | null = null;
  let said = "";
  const draw = (p: ReturnType<typeof researchPrint>): void => {
    // Read before the cards kept are moved into the new tree: without them it is shorter, and the browser would cut the offset down.
    const [top, tall] = [scrolled(body), heightsOf(body, kept)];
    live = [];
    pace = null;
    said = "";
    const kids: HTMLElement[] = [];
    const lists = (...made: readonly (Listed | null)[]): HTMLElement[] => {
      const shown = some(...made);
      live.push(...shown);
      return shown.map((l) => l.node);
    };
    const ready = p.todo.filter((o) => o.may);
    const later = p.todo.filter((o) => !o.may);
    // 1. What is being studied.
    const first = p.first;
    if (first) {
      kids.push(el("div", "k-label", { text: "Being studied" }));
      const [only, more] = gives(first.goal);
      pace = el("div", "k-read k-dim");
      kids.push(
        el(
          "div",
          "k-card lit goal",
          { "data-research": GOALS[first.goal]?.id ?? "" },
          head(first.goal, out(first.goal)),
          // What it is, in the sentence of the one thing it unlocks; several are shown as things below.
          only && !more ? el("div", "k-read k-dim", { text: only.says }) : null,
          ...lists(studiedWants(first), studiedWorth(first), unlocks(first.goal, gives(first.goal))),
          pace,
        ),
      );
    }
    // 2. The rest of the line.
    if (p.next.length > 0) kids.push(el("div", "k-label", { text: "Next" }));
    for (const g of p.next)
      kids.push(el("div", "k-card goal", { "data-research": GOALS[g]?.id ?? "" }, head(g, out(g))));
    // 3. The available cards come before any locked branch.
    const todo = new Set(later.map((o) => o.goal));
    /** The piece of research in the list that another hangs off: the first it needs that is in the list. */
    const parent = (g: Goal): Goal | undefined => (GOALS[g]?.needs ?? []).find((m) => todo.has(m));
    const sc = drawings(p);
    const making: (() => void)[] = [];
    /** A card in its place: the one kept, or a place it is put in once made. */
    const card = (o: Open): HTMLElement => {
      const had = kept.get(o.goal);
      if (had?.key === JSON.stringify(o)) {
        live.push(...had.lists);
        return had.node;
      }
      const place = placeOf(tall.cards.get(o.goal) ?? usual(tall.cards), "k-card goal plan");
      making.push(() => {
        const made = studyCard(o);
        kept.set(o.goal, made);
        live.push(...made.lists);
        place.replaceWith(made.node);
      });
      return place;
    };
    if (ready.length > 1 || (first && ready.length)) {
      // Keep every choice in reach above even a nearly full line. Move its slot so a
      // choice made while the cards are still being drawn works just the same.
      const slots = new Map(ready.map((o) => [o.goal, el("div", "study-slot", {}, card(o))]));
      const rest = el("div", "study-slot", {}, ...slots.values());
      kids.unshift(goalIndex(body, "research", slots));
      kids.push(rest);
    } else if (ready[0]) kids.push(el("div", "k-label", { text: "Ready to study" }), card(ready[0]));
    else if (!p.left) kids.push(el("div", "k-card", { text: "Everything here is known." }));
    if (later.length) kids.push(el("div", "k-label", { text: p.full ? `The line holds ${LINE}` : "Still locked" }));
    const branch = (o: Open): HTMLElement[] => {
      const hung: HTMLElement[] = [];
      for (const c of later) if (parent(c.goal) === o.goal) hung.push(el("i", "twig"), ...branch(c));
      return hung.length === 0 ? [card(o)] : [el("div", "branch", {}, card(o), ...hung)];
    };
    for (const o of later) if (parent(o.goal) === undefined) kids.push(...branch(o));
    // 4. Endless research, at the last tier.
    kids.push(...tracksSection(p.tracks));
    // 5. What is known.
    if (p.known.length > 0)
      kids.push(...foldedList("known", "Known", el("div", "goals-done"), { goals: p.known, sc, height: tall.known }));
    body.replaceChildren(...kids);
    inFrames(sc, making);
    body.scrollTop = top;
  };
  const shape = shows(researchPrint, draw);
  return () => {
    shape();
    const says = pace ? studying().says : "";
    if (pace && says !== said) {
      pace.textContent = says;
      said = says;
    }
    for (const l of live) l.update();
  };
}

/** The chooser and the tree share a book. Only the visible view has live bars or listeners. */
export function researchScreen(body: HTMLElement, life: Scope, findMaker: FindMaker, initial?: Goal): () => void {
  const views = life.turns();
  let map: ReturnType<typeof researchTree> | null = null;
  let refresh: () => void;
  const toggle = button("wood sm study-switch", ["List"], () => switchTo(!map));
  toggle.dataset.toggle = "research-view";
  body.previousElementSibling?.lastElementChild?.before(toggle);
  function switchTo(tree: boolean, goal?: Goal): void {
    body.replaceChildren();
    body.classList.toggle("study-page", tree);
    toggle.textContent = tree ? "List" : "Tree";
    map = tree
      ? researchTree(
          body,
          views(true),
          {
            findMaker,
            study: setStudied,
            pace: () => studying().says,
            orbit: researchHooks.orbit,
          },
          goal,
        )
      : null;
    refresh = map?.refresh ?? researchList(body, views(false));
    refresh();
  }
  switchTo(true, initial);
  researchHooks.show = (g, from) => {
    // Measure the place the card occupied with the book at rest.
    if (from) body.parentElement?.classList.remove("slide");
    if (!map) {
      switchTo(true, g);
      g = undefined;
    }
    map?.show(g, from);
  };
  life.hold(() => {
    delete researchHooks.show;
  });
  return () => refresh();
}

/**
 * What the slim bar prints: whether it is there (once a Study stands and something is in the line,
 * or could be, and not in a visit); the research being studied, and how far it has come of how far.
 */
export function stripPrint(): {
  readonly hidden: boolean;
  readonly goal: Goal | null;
  readonly have: number;
  readonly of: number;
} {
  const w = S.world;
  const g = w.line[0] ?? null;
  const idle = g === null && studyStands() && researchOf().some((r) => w.open.done[r] !== 1);
  // How far in worth, so goods a Study took count as folios do (`ASK`, `givenWorth`).
  const far = g === null ? { have: 0, of: 0 } : researchWorth(g);
  return { hidden: S.visiting !== null || (g === null && !idle), goal: g, have: far.have, of: far.of };
}

/**
 * The slim bar under the node in hand: the research being studied, its folio, its name and how far
 * it has come. Pressed, it opens the screen.
 */
export function studyStrip(open: () => void): () => void {
  const host = $("study");
  host.addEventListener("click", open);
  const fill = el("i");
  const bar = el("div", "k-bar", {}, fill);
  const pic = el("span", "pic");
  const name = el("span", "k-grow name");
  host.append(pic, name, bar);
  /** The research whose folio and name are drawn: only the bar moves while it is the same. */
  let drawn: Goal | null | undefined;
  return shows(stripPrint, (p) => {
    host.hidden = p.hidden;
    if (p.hidden) return;
    const g = p.goal;
    if (g !== drawn) {
      drawn = g;
      // The folio it is studied in: the first it wants.
      const folio = g === null ? undefined : wanted(g)[0]?.[0];
      const art = folio === undefined ? null : describe(itemRef(folio))?.icon;
      pic.replaceChildren(...(art instanceof HTMLCanvasElement ? [fitted(art, 12, 12)] : []));
      name.textContent = g === null ? "Nothing is being studied" : (GOALS[g]?.title ?? "");
      bar.hidden = g === null;
    }
    fill.style.setProperty("--v", `${p.of > 0 ? (p.have / p.of) * 100 : 0}%`);
  });
}
