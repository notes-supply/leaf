/**
 * The plots a yard has lined up to clear, as the page says and changes them (the rules' `clearing.ts`):
 * the line in the order its owner made it (handed over by the queue and still to buy, being cleared,
 * lined up), what each wants delivered and costs as the land stands now, why one waits, and what the
 * whole line costs bought in that order. Every change sends the whole list (`clearQueue`). Worked out
 * from the yard alone; `plots.ts` sends, `ui/clearing.ts` and `ui/land.ts` draw.
 */
import {
  ALL_GOALS,
  ALL_ITEMS,
  clearingWant,
  type Goal,
  GOALS,
  goodsText,
  type Item,
  keepsQueue,
  lineUpRefusal,
  locked,
  type Plot,
  plotPrice,
  plotState,
  QUEUE_MOST,
  type Yard,
} from "@sequoia-leaf/factory";

/** A plot may touch more than one earlier clearing. Buying any one of them gives it an edge. */
export interface PlotWait {
  readonly text: string;
  readonly plots: readonly { readonly plot: Plot; readonly name: string }[];
}

/** A plot in the line. */
export interface Lined {
  readonly plot: Plot;
  readonly name: string;
  /** Handed over by the queue and still to buy; being cleared; or lined up to clear. */
  readonly is: "to buy" | "clearing" | "lined up";
  /** What its clearing wants, in words: "600 lanterns and 900 pipes". */
  readonly wants: string;
  readonly goods: readonly Item[];
  /** What it costs as the land stands now. */
  readonly price: number;
  /** For a lined-up plot that could not begin now: why, in the words its row says. */
  readonly waits: PlotWait | null;
}

export interface QueueView {
  readonly line: readonly Lined[];
  /** What the whole line costs, each plot bought after those before it: land that rises costs more by then. */
  readonly total: number;
}

/** Whether the yard may line clearings up: with the order clerk. */
export const mayQueue = (y: Yard): boolean => locked(y.open, { autohand: true }) === null;

/** The goal that makes the order clerk known, for a card to name it: null while none does. */
export const clerkGoal = (): Goal | null => ALL_GOALS.find((g) => GOALS[g]?.unlocks.autohand === true) ?? null;

/** Why a lined-up plot does not begin now, in its row's words: a plot before it in the line to buy first, or the rules' own reason. */
function waitsOn(y: Yard, p: Plot, before: readonly Plot[]): PlotWait | null {
  const { state, why } = plotState(y, p);
  if (state !== "not yet" || !why) return null;
  const plots = before.flatMap((plot) => {
    const name = y.land.plots[plot]?.name;
    return name && y.land.touch[p]?.includes(plot) ? [{ plot, name }] : [];
  });
  if (!plots.length || (y.land.plots[p]?.step ?? 0) > y.open.land) return { text: why, plots: [] };
  return { text: `Buy ${plots.map((q) => q.name).join(" or ")} first`, plots };
}

/** The line of a yard that keeps one; null for a yard with none. */
export function queueView(y: Yard): QueueView | null {
  if (!keepsQueue(y)) return null;
  const named = (p: Plot, is: Lined["is"], waits: PlotWait | null): Lined => {
    const want = clearingWant(y, p);
    return {
      plot: p,
      name: y.land.plots[p]?.name ?? "",
      is,
      wants: want ? goodsText(want) : "",
      goods: want ? ALL_ITEMS.filter((k) => (want[k] ?? 0) > 0) : [],
      price: plotPrice(y, p),
      waits,
    };
  };
  const before: Plot[] = [...y.queueCleared, ...(y.clearing ? [y.clearing.plot] : [])];
  const line: Lined[] = [
    ...y.queueCleared.map((p) => named(p, "to buy", null)),
    ...(y.clearing ? [named(y.clearing.plot, "clearing", null)] : []),
  ];
  for (const p of y.clearQueue) {
    line.push(named(p, "lined up", waitsOn(y, p, before)));
    before.push(p);
  }
  const owned = [...y.plots];
  let total = 0;
  for (const l of line) {
    total += plotPrice({ land: y.land, plots: owned, site: y.site }, l.plot);
    owned.push(l.plot);
  }
  return { line, total };
}

/** Where a plot stands among those lined up (1 for the next to begin), or 0 for one not lined up. */
export const placeOf = (y: Yard, p: Plot): number => y.clearQueue.indexOf(p) + 1;

/** Whether a plot may be lined up after those lined up now: the clerk known, room in the line, and the rules take it. */
export const mayLineUp = (y: Yard, p: Plot): boolean =>
  mayQueue(y) &&
  !y.clearQueue.includes(p) &&
  y.clearQueue.length < QUEUE_MOST &&
  lineUpRefusal(y, [...y.clearQueue, p]) === null;

/** The line with a plot lined up last. */
export const lineWith = (y: Yard, p: Plot): Plot[] => [...y.clearQueue, p];

/** The line with a plot taken out. */
export const lineWithout = (y: Yard, p: Plot): Plot[] => y.clearQueue.filter((q) => q !== p);

/** The line with a plot moved `by` places (-1 sooner, 1 later); as it is where there is nowhere to move it. */
export function lineMoved(y: Yard, p: Plot, by: number): Plot[] {
  const line = [...y.clearQueue];
  const [from, to] = [line.indexOf(p), line.indexOf(p) + by];
  if (from < 0 || to < 0 || to >= line.length) return line;
  line.splice(to, 0, ...line.splice(from, 1));
  return line;
}
