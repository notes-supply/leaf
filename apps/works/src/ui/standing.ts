/**
 * How the yard's goals stand, read from the yard as plain values: which screens there are yet, the
 * goals of the tiers open, what a goal has been given, and how each goal another waits on stands.
 * The prints of the cards (`prints.ts`) and of the screens (the tier's, research, Orders, the top
 * bar) are made of these, so each says the same of a goal.
 */
import {
  ALL_GOALS,
  ALL_ITEMS,
  ASK,
  deckAt,
  givenWorth,
  type Goal,
  GOALS,
  isNode,
  locked,
  nextStage,
  PROJECTS,
  ready,
  type Standing,
  STUDYING,
  studyRefusal,
  takeRefusal,
  unlockedBy,
} from "@sequoia-leaf/factory";

import { researchListed } from "../figure/reach.ts";
import { layout } from "../layout.ts";
import { S } from "../state.ts";
import { type Begin, type Count, type Given, givenIn, type Need, nodeKind, type Stands } from "./goal.ts";

/** The original gear order's words are part of the saved yard and its checksum. */
export const orderLine = ({ from, line }: Standing): string =>
  from === "Pipwick" ? line.replace(/\btick(s?)\b/g, "rattle$1") : line;

/** Use this land's prices. The Study can already have opened more room than a project gives. */
export function gives(g: Goal) {
  const { open, land } = S.world;
  return unlockedBy(g, land).filter(
    (u) => u.is !== "blueprints" || u.count >= open.blueprints || u.pieces > open.pieces,
  );
}

/** Whether the tier has a screen of its own: from tier 1 on, and not in somebody else's yard. */
export const tierOpen = (): boolean => S.world.open.tier >= 1 && S.visiting === null;
/** The first equipment studies use spare deliveries at the depot. */
export const researchOpen = () =>
  S.visiting === null &&
  (S.world.open.tier > 0 ||
    ALL_GOALS.some((g) => GOALS[g]?.equipment && ready(S.world.open, g)) ||
    locked(S.world.open, { build: STUDYING }) === null);

/** A plan chest can be studied before the optional project that gives the Select tool. */
export function savingPlans(): string {
  if (locked(S.world.open, { use: "select" }) !== null) {
    const goal = ALL_GOALS.find((g) => unlockedBy(g, S.world.land).some((u) => u.is === "tool" && u.tool === "select"));
    const project = goal === undefined ? undefined : GOALS[goal];
    if (project) return `To save a blueprint, unlock Select with ${project.title} in Tier ${project.tier}.`;
  }
  return "Choose Select, drag over the pieces and press Save.";
}

/** The projects and commissions of the tiers open, in their order. */
export const nodesOpen = (): Goal[] =>
  ALL_GOALS.filter((g) => {
    const info = GOALS[g];
    return isNode(g) && info !== undefined && info.kind !== "lesson" && info.tier <= S.world.open.tier;
  });

/** The projects and the commission that may be taken in hand now, but for the one in hand. */
export const takeable = (): Goal[] => nodesOpen().filter((g) => g !== S.world.hand && ready(S.world.open, g));

/**
 * What a goal waits on before anything counts toward it, as a count of what it needs first: "9
 * research left", "1 project left"; nothing for a goal that is open or done.
 */
export function lockOf(g: Goal): string | null {
  const w = S.world;
  if (w.open.done[g] === 1 || ready(w.open, g)) return null;
  const stage = w.open.gates?.get(GOALS[g]?.id ?? "");
  if (stage) return `Build the ${stage}`;
  const left = needsOf(g).filter((n) => n.stands !== "done" && n.stands !== "known");
  if (left.length === 0) return "Not open yet";
  const nodes = left.filter((n) => isNode(n.goal)).length;
  const noun = nodes === 0 ? " research" : nodes < left.length ? "" : left.length === 1 ? " project" : " projects";
  return `${left.length}${noun} left`;
}

/**
 * What comes next with nothing in hand: projects to take, and how many; else the goal the tiers open
 * wait on (the tier's commission first), with what opens it; else nothing, every project being done.
 */
type OrbitStep = { readonly is: "orbit"; readonly name: string; readonly line: string };

export function nextBuild(): OrbitStep | null {
  const w = S.world;
  if (!w.projects) return null;
  for (const p of PROJECTS) {
    if (w.open.tier < p.tier) continue;
    const s = nextStage(w, p);
    if (!s) continue;
    const counts = w.projects.stages[s.key];
    let have = 0;
    let total = 0;
    for (const f of s.flights) {
      have += counts?.[f.rocket] ?? 0;
      total += f.count;
    }
    return { is: "orbit", name: p.name, line: `${s.name} · ${have} of ${total} flights` };
  }
  return null;
}

export type Next =
  | OrbitStep
  | { readonly is: "take"; readonly count: number }
  | { readonly is: "locked"; readonly goal: Goal; readonly lock: string }
  | { readonly is: "done"; readonly source?: string };

export function nextUp(): Next {
  const w = S.world;
  const count = takeable().length;
  if (count > 0) return { is: "take", count };
  const open = nodesOpen().filter((g) => w.open.done[g] !== 1);
  const goal = open.find((g) => GOALS[g]?.kind === "commission") ?? open[0];
  const lock = goal === undefined ? null : lockOf(goal);
  if (goal !== undefined && lock !== null) return { is: "locked", goal, lock };
  const deck = deckAt(w.site);
  return deck ? { is: "done", source: deck.source } : (nextBuild() ?? { is: "done" });
}

/**
 * What comes next, in the words every screen says it in: a small line over a title, the title, and a
 * line under it. With every project done and endless research unlocked (tier 10), the line points to it.
 */
export function nextWords(n: Next): { readonly label: string; readonly title: string; readonly line: string } {
  if (n.is === "orbit") return { label: "Space project", title: n.name, line: n.line };
  if (n.is === "take") return { label: `Tier ${S.world.open.tier}`, title: "Take a project", line: `${n.count} ready` };
  if (n.is === "locked") return { label: `Next: ${nodeKind(n.goal)}`, title: GOALS[n.goal]?.title ?? "", line: n.lock };
  if (n.source)
    return { label: "", title: n.source, line: "Set a Gatherer on a rock. Send the load home from a Loading dock." };
  const line = S.world.open.tracks ? "Endless research goes on. Find it in Research." : "More tiers are coming.";
  return { label: "", title: "Every project is done", line };
}

/** The research of the tiers open, in the table's order, but what is not listed (`researchListed`). */
export const researchOf = (): Goal[] =>
  ALL_GOALS.filter((g) => !isNode(g) && (GOALS[g]?.tier ?? 0) <= S.world.open.tier && researchListed(g));

/** Whether a Study stands in the yard. */
export const studyStands = (): boolean => layout(S.world).hasStudy;

/** What a goal wants, each thing with how many have come of how many: all of them, once it is done. */
export function givenTo(g: Goal): Given {
  const want = GOALS[g]?.want;
  if (!want) return [];
  return givenIn(want, S.world.open.done[g] === 1 ? want : (S.world.got[g] ?? null));
}

/** Folios and other goods both pay towards the same worth, held in tenths. */
export const researchWorth = (g: Goal): Count => ({
  have: Math.floor(givenWorth(S.world.got[g]) / 10),
  of: Math.floor((ASK[g] ?? 0) / 10),
});

/** How much of what a goal wants it has been given, of how much, over everything it wants. */
export function given(g: Goal): Count {
  const want = GOALS[g]?.want;
  const got = S.world.got[g];
  let have = 0;
  let of = 0;
  for (const k of ALL_ITEMS) {
    // Folios alone have a useful count. Once a Study gives something else
    // (including surplus folios), only worth counts the whole contribution.
    if ((got?.[k] ?? 0) > (want?.[k] ?? 0) && !isNode(g)) return { ...researchWorth(g), worth: true };
    of += want?.[k] ?? 0;
    have += Math.min(got?.[k] ?? 0, want?.[k] ?? 0);
  }
  return { have, of };
}

/** How a goal that another needs stands. */
function standsOf(g: Goal): Stands {
  const w = S.world;
  if (w.open.done[g] === 1) return isNode(g) ? "done" : "known";
  if (isNode(g)) return w.hand === g ? "in hand" : "not begun";
  return w.line[0] === g ? "being studied" : w.line.includes(g) ? "in the line" : "not begun";
}

/**
 * What begins a goal another waits on, or nothing where it cannot be begun yet: a node is taken in
 * hand; research is put in the line, or with no Study standing, a Study is built, since nothing is
 * studied without one.
 */
function beginOf(g: Goal): Begin | null {
  const w = S.world;
  if (isNode(g)) return takeRefusal(w, g) === null ? "take" : null;
  if (!ready(w.open, g)) return null;
  if (!GOALS[g]?.equipment && !studyStands()) return locked(w.open, { build: STUDYING }) === null ? "build" : null;
  return studyRefusal(w, g) === null ? "study" : null;
}

/** The research that may be put in the line now: none while the line is full. */
export const studiable = (): Goal[] => researchOf().filter((g) => studyRefusal(S.world, g) === null);

/**
 * The first piece of research, in the table's order, that is neither known nor in the line and can
 * be begun now, and what begins it: where the tier's screen leads on while nothing is being studied.
 */
export function firstToStudy(): { readonly goal: Goal; readonly begin: Begin } | null {
  const w = S.world;
  for (const g of researchOf()) {
    const begin = w.open.done[g] === 1 || w.line.includes(g) ? null : beginOf(g);
    if (begin !== null) return { goal: g, begin };
  }
  return null;
}

/**
 * What a goal still waits on: everything it needs done or known first, each with how it stands, or
 * nothing once all of it is. With `lead`, the first of them that is not begun and can be begun now
 * is printed with what begins it, so that the screen leads on.
 */
export function needsOf(g: Goal, lead = false): Need[] {
  const direct = GOALS[g]?.needs ?? [];
  if (direct.every((n) => S.world.open.done[n] === 1)) return [];
  // The Spark folio itself waits on Winding and The bulb. Put missing steps
  // before what needs them, once even when several recipes share a step.
  const all = new Set<Goal>();
  function add(n: Goal): void {
    if (all.has(n)) return;
    if (S.world.open.done[n] !== 1) {
      for (const before of GOALS[n]?.needs ?? []) add(before);
    } else if (!direct.includes(n)) return;
    all.add(n);
  }
  for (const n of direct) add(n);
  const needs = Array.from(all, (n): Need => ({ goal: n, stands: standsOf(n) }));
  if (!lead) return needs;
  for (const [k, n] of needs.entries()) {
    const begin = n.stands === "not begun" ? beginOf(n.goal) : null;
    if (begin !== null) return needs.map((m, j) => (j === k ? { ...m, begin } : m));
  }
  return needs;
}
