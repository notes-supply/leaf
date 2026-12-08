import { wearPeople } from "@sequoia-leaf/figures/member.ts";
import { PEOPLE } from "@sequoia-leaf/figures/people.ts";
import type { Block } from "@sequoia-leaf/kit/card.ts";
import { type Choice, choices } from "@sequoia-leaf/kit/choices.ts";
import { el } from "@sequoia-leaf/kit/dom.ts";
import {
  available,
  catalogAt,
  catalogOf,
  type Era,
  type FigureId,
  isFigureId,
  levelBoost,
  levelOf,
  LEVELS,
  type RunView,
  shownInNormal,
  stallOdds,
  type TraitId,
  type UnitKind,
  wayOn,
  wayWords,
} from "@sequoia-leaf/raid";

import { ownWay } from "../logic.ts";
import { snd } from "../sounds.ts";
import { changed, onChange, S } from "../state.ts";

const wayName = (own: boolean): string => wayWords(wayOn({ id: "trail", trail: 0 }, own ? {} : null)).figures;
export const [ALL_FIGURES, YOUR_FIGURES] = [wayName(false), wayName(true)];
const NOT_COUNTED = "Not counted for the board or the almanac.";
const OWN_BOARDS = "Not counted for the almanac. Your deepest room goes on the boards for your figures.";
export const countedLine = (endless: boolean): string => (endless ? OWN_BOARDS : NOT_COUNTED);

const picked = { own: false };
const pulled = (): number => Object.keys(S.roster).length;
export const figuresHere = (era: Era = S.era): readonly FigureId[] => available(catalogAt(era), { for: "almanac" });
export const collectionHere = (era: Era = S.era): readonly FigureId[] =>
  available(catalogAt(era), { for: "collection", roster: S.roster });
export function figuresAt(
  run: (Pick<RunView, "era"> & Partial<Pick<RunView, "way" | "board" | "bench">>) | null,
  own = run?.way?.figures.pool === "own",
): readonly FigureId[] {
  const cat = catalogAt(run?.era ?? S.era);
  const held = new Set([...(run?.board ?? []), ...(run?.bench ?? [])].flatMap((p) => (p ? [p.kind] : [])));
  const more = own ? collectionHere(cat.era) : [];
  return cat.order.filter((id) => cat.figures[id]?.everyones === true || held.has(id) || more.includes(id));
}
export const traitsHere = (): readonly TraitId[] =>
  catalogOf(S).ids.traits.filter((t) => shownInNormal(catalogOf(S), t));
export const everyonesFigures = (): readonly FigureId[] => figuresHere();
export const meetMember = (): void => wearPeople(PEOPLE, changed);
export const choosesFigures = (): boolean => pulled() > 0;
export const setsOutOwn = (): boolean => picked.own && pulled() > 0;

const WAYS: readonly Choice<"all" | "own">[] = [
  { id: "all", name: wayName(false) },
  { id: "own", name: wayName(true) },
];

export const unshown = (shown: boolean): Record<string, string> => (shown ? {} : { "aria-hidden": "true", inert: "" });

export function waysOf(
  keep: boolean,
  redraw: () => void,
  endless = false,
): { choice: HTMLElement | null; said: HTMLElement | null } {
  const fair = (shown = true): HTMLElement =>
    el("p", "k-read fair", { text: "Everyone plays with the same figures here.", ...unshown(shown) });
  if (keep) return { choice: null, said: pulled() > 0 ? null : fair() };
  if (pulled() === 0) return { choice: null, said: fair() };
  const ways = choices(WAYS, {
    kind: "radio",
    name: "Figures",
    chosen: setsOutOwn() ? "own" : "all",
    choose: (id) => {
      picked.own = id === "own";
      snd.tap();
      redraw();
    },
  });
  const about = el(
    "div",
    "k-col tight k-read",
    unshown(setsOutOwn()),
    el("b", "", { text: `You have ${pulled()} of ${figuresHere().length + collectionHere().length} figures.` }),
    el("span", "", {
      text: `In these raids you are offered the 1-acorn figures every raid has, and other figures only if you have pulled them at the Grove. Each copy of a figure you have pulled after the first is 1 level: ${LEVELS.boost}% more health and attack, up to level ${LEVELS.most}.`,
    }),
    el("span", "", { text: countedLine(endless) }),
  );
  return { choice: ways.el, said: el("div", "stack", {}, fair(!setsOutOwn()), about) };
}

export const wayPrefix = (run: RunView): string => (ownWay(run) || pulled() > 0 ? `${wayName(ownWay(run))}. ` : "");

export const nothingNew = (run: RunView): HTMLElement[] => [
  el("div", "k-label", { text: ownWay(run) ? wayName(true) : "New in the almanac" }),
  el("span", "k-dim", { text: ownWay(run) ? countedLine(run.way.course.id !== "trail") : "Nothing this time." }),
];

export const pulledLine = (): string => (pulled() > 0 ? ` ${pulled()} pulled.` : "");

export function waySign(): HTMLElement {
  const sign = el("span", "k-plaque hung k-leafy", { id: "way", hidden: true });
  onChange(() => {
    const run = S.run;
    sign.hidden = !run || (!ownWay(run) && pulled() === 0);
    if (run) sign.textContent = wayName(ownWay(run));
  });
  return sign;
}

export const levelTag = (level: number | undefined, among = false): HTMLElement | null =>
  level !== undefined && (among || level > 0) ? el("span", "lv k-leafy", { text: `Lv ${level}` }) : null;
export const runTag = (run: RunView, kind: UnitKind): HTMLElement | null =>
  levelTag(isFigureId(kind) ? levelOf(run, kind) : 0);
export const pulledTag = (kind: UnitKind): HTMLElement | null =>
  levelTag(isFigureId(kind) ? S.roster[kind] : undefined, true);

interface Shown {
  readonly level?: number;
  readonly lore?: boolean;
  readonly run?: RunView | null;
}
export function levelOnCard(kind: UnitKind, shown: Shown): { level: number; tag: HTMLElement | null; blocks: Block[] } {
  const figure = isFigureId(kind) ? kind : null;
  const pulledTo = figure ? (S.roster[figure] ?? 0) : 0;
  const inRun = figure && shown.run ? levelOf(shown.run, figure) : 0;
  const level = shown.lore ? pulledTo : (shown.level ?? inRun);
  const where = shown.lore ? " in a raid with your figures" : "";
  return {
    level: shown.lore ? 0 : level,
    tag: levelTag(level),
    blocks: level > 0 ? [{ body: `Level ${level}: ${levelBoost(level)}% more health and attack${where}.` }] : [],
  };
}

function oddsShares(
  run: Pick<RunView, "way" | "level" | "era" | "board" | "bench">,
): { cost: number; share: string }[] {
  const odds = stallOdds(run);
  const total = Math.max(
    1,
    odds.reduce((a, b) => a + b, 0),
  );
  return odds.flatMap((w, i) => (w > 0 ? [{ cost: i + 1, share: `${Math.round((w * 100) / total)}%` }] : []));
}
export const oddsRow = (run: Pick<RunView, "way" | "level" | "era" | "board" | "bench">): HTMLElement =>
  el("span", "odds", {}, ...oddsShares(run).map(({ cost, share }) => el("span", `t${cost}`, { text: share })));
export const oddsStats = (run: RunView): { label: string; value: string }[] =>
  oddsShares(run).map(({ cost, share }) => ({ label: `${cost}-acorn figures`, value: share }));
