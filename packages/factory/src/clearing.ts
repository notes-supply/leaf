/**
 * Clearing a plot: every plot past the first ring is cleared before it is bought, with goods the
 * yard delivers to the depot (`Plotted.clearing`), or at an outpost to its house, carted from home
 * (`kinds/house.ts`). A yard clears one plot at a time (`Yard.clearing`), taken on from a plot for sale
 * that touches its land; the depot gives to it after the node in hand and before the side orders
 * (`orders.ts`), the house to its own and to nothing else. Handed over once it has all it wants,
 * the plot is cleared for good (`Yard.cleared`), and only then is it bought, with Coins, at its price
 * then (`plotRefusal`). Stopped, what was delivered to it is not given back.
 *
 * With the order clerk (`autohand`) a yard may line up plots to clear after the one being cleared
 * (`clearQueue`, `lineUp`): one begun by the queue, or with plots lined up after it, is handed over by the
 * rules once it has all it wants, as the member's own press would hand it over, and the next lined up
 * that can begin begins (`queueOn`), in the same tick, so a queue runs while its owner is away. Handing
 * over costs nothing; the plots it handed over are bought by the page, with the member's own `buyPlot`,
 * when they are next on it (`queueCleared`), so one that can begin only once a plot before it is owned
 * waits until then.
 *
 * Both copies of a yard clear alike, from the tables and the commands: nothing is drawn from the seed.
 */
import { plotClearing, plotState } from "./build.ts";
import { goodsIn } from "./kinds/say.ts";
import { isFilled } from "./orders.ts";
import { ALL_ITEMS, locked, type Plot } from "./tables.ts";
import { KIT } from "./wire.ts";
import { changed, counts, type Yard } from "./yard.ts";

/** Where a plot's clearing stands: none is needed, it is still to clear, it is being cleared, or it is cleared. */
export type ClearingState = "none" | "to clear" | "clearing" | "cleared";

export function clearingState(y: Yard, p: Plot): ClearingState {
  if (!clearingOf(y, p)) return "none";
  if (y.cleared.includes(p)) return "cleared";
  return y.clearing?.plot === p ? "clearing" : "to clear";
}

/** What a plot asks to have delivered before it is bought (`plotClearing`): null for one Coins alone buy. */
const clearingOf = (y: Yard, p: Plot): Float64Array | null => plotClearing(y.land, p);

/** A plot's name on the yard's land. */
const nameOf = (y: Yard, p: Plot): string => y.land.plots[p]?.name ?? "That plot";

/** Goods by how many, in words: "600 lanterns and 900 pipes". */
export const goodsText = (want: Float64Array): string => goodsIn(KIT, want);

/** Why a plot's clearing cannot be taken on just now, or nothing if it can. */
export function clearRefusal(y: Yard, p: Plot): string | null {
  const { state, why } = plotState(y, p);
  if (state === "owned") return "You already own that plot";
  if (state === "not yet") return why;
  const now = clearingState(y, p);
  if (now === "none") return `${nameOf(y, p)} needs no clearing`;
  if (now === "cleared") return `${nameOf(y, p)} is cleared already`;
  return y.clearing ? `You are clearing ${nameOf(y, y.clearing.plot)} already` : null;
}

/** Whether a value is a clearing's name as a command carries it: a command's id, or a start's own (`#` and a count). */
export const isStart = (v: unknown): v is string => typeof v === "string" && /^#?[\w.:-]{1,64}$/.test(v);

/**
 * Takes on a plot's clearing, with nothing delivered to it yet, asking for what the table asks for
 * now, for as long as it runs. It is named by the id of the command that took it on (`id`), which the
 * page gives the command before either copy of the yard does it, so the page and Leaf name it alike
 * and no other start, on any page, has its name; a start with no id is named by the count of starts
 * (`Yard.begun`). Says whether it could.
 */
export function takeClearing(y: Yard, p: Plot, id: string): boolean {
  const want = clearingOf(y, p);
  if (!want || clearRefusal(y, p) !== null) return false;
  y.begun += 1;
  const start = id === "" ? `#${y.begun}` : id;
  y.clearing = { plot: p, start, want: Float64Array.from(want), filled: counts() };
  return true;
}

/** What a plot's clearing asks for: the clearing being done's own, kept from when it began; else the table's now. */
export const clearingWant = (y: Yard, p: Plot): Float64Array | null =>
  y.clearing?.plot === p ? y.clearing.want : clearingOf(y, p);

/**
 * Why a command for the clearing on plot `p` named `start` cannot be done to the clearing being done
 * now, or nothing if it is that one: as the player saw it, not another taken on since, here or on
 * another page.
 */
export function sameRefusal(y: Yard, p: Plot, start: string): string | null {
  const c = y.clearing;
  if (!c) return "You are clearing no plot";
  return c.plot === p && c.start === start ? null : "That clearing has changed since";
}

/**
 * Stops the clearing being done, if it is the one named and still wants something, giving back
 * nothing delivered to it: one that has all it wants is handed over, never thrown away. Says why it
 * could not, or nothing once it has.
 */
export function stopClearing(y: Yard, p: Plot, start: string): string | null {
  const same = sameRefusal(y, p, start);
  const c = y.clearing;
  if (same !== null || !c) return same ?? "You are clearing no plot";
  if (isFilled(c.want, c.filled)) return "That clearing is complete: hand it over";
  y.clearing = null;
  return null;
}

/** Why the clearing named cannot be handed over just now, or nothing if it can: it is the one being done, and has all it wants. */
export function handRefusal(y: Yard, p: Plot, start: string): string | null {
  const same = sameRefusal(y, p, start);
  const c = y.clearing;
  if (same !== null || !c) return same ?? "You are clearing no plot";
  const want = c.want;
  if (isFilled(want, c.filled)) return null;
  const left = counts();
  for (const k of ALL_ITEMS) left[k] = Math.max(0, (want[k] ?? 0) - (c.filled[k] ?? 0));
  return `${nameOf(y, c.plot)} still wants ${goodsText(left)}`;
}

/** Hands the clearing named over, if it is the one being done and has all it wants: its plot is cleared for good, and can be bought. Says why it could not, or nothing once it has. */
export function handClearing(y: Yard, p: Plot, start: string): string | null {
  const why = handRefusal(y, p, start);
  const c = y.clearing;
  if (why !== null || !c) return why ?? "You are clearing no plot";
  y.cleared.push(c.plot);
  y.clearing = null;
  return null;
}

/** Whether the clearing being done has all it wants, and waits to be handed over. */
export const clearingReady = (y: Yard): boolean =>
  y.clearing !== null && handRefusal(y, y.clearing.plot, y.clearing.start) === null;

/** Whether a plot can be bought now: for sale, and cleared where it needs clearing. */
export const readyToBuy = (y: Yard, p: Plot): boolean => {
  const now = clearingState(y, p);
  return plotState(y, p).state === "for sale" && (now === "none" || now === "cleared");
};

/** The most plots a yard may line up to clear after the one being cleared. */
export const QUEUE_MOST = 8;

/**
 * Why a yard may not line up these plots to clear after the one being cleared, or nothing if it may:
 * each a plot of its land that still needs clearing and is not owned, not the one being cleared, none
 * twice, at most `QUEUE_MOST`. None at all empties the queue.
 */
export function lineUpRefusal(y: Yard, plots: readonly Plot[]): string | null {
  if (plots.length > QUEUE_MOST) return `You may line up ${QUEUE_MOST} clearings at most`;
  if (new Set(plots).size !== plots.length) return "A plot is lined up twice";
  for (const p of plots) {
    const now = clearingState(y, p);
    if (now === "none") return `${nameOf(y, p)} needs no clearing`;
    if (now === "cleared") return `${nameOf(y, p)} is cleared already`;
    if (now === "clearing") return `You are clearing ${nameOf(y, p)} already`;
    if (plotState(y, p).state === "owned") return "You already own that plot";
  }
  return null;
}

/** Lines up plots to clear, in order (`lineUpRefusal` first), and begins the first of them that can begin, if none is being cleared. */
export function lineUp(y: Yard, plots: readonly Plot[]): void {
  y.clearQueue = [...plots];
  if (!y.clearing) beginNext(y);
}

/** What the queue needs unlocked: the order clerk. */
const CLERK = { autohand: true } as const;

/**
 * The queue goes on, for a yard with the order clerk, each tick: the clearing being done, begun by the
 * queue or with plots lined up after it, once it has all it wants is handed over (`queueHandsOver`).
 * Asks without making anything, as everything a tick calls does: the clerk by the yard's own unlock.
 */
export function queueOn(y: Yard): void {
  const c = y.clearing;
  if (!c || !y.open.autohand || (c.queued !== true && y.clearQueue.length === 0) || !isFilled(c.want, c.filled)) return;
  queueHandsOver(y);
}

/**
 * The clearing being done is handed over as `handClearing` hands it over, its plot kept for the page to
 * buy (`queueCleared`), and the next lined up that can begin begins: what an outpost's house takes changes
 * with it, so what waited to hand into it is woken (`changed`), as a command's change wakes it.
 */
function queueHandsOver(y: Yard): void {
  const c = y.clearing;
  if (!c) return;
  y.cleared.push(c.plot);
  y.queueCleared.push(c.plot);
  y.clearing = null;
  beginNext(y);
  changed(y);
}

/** After a command that may let a plot lined up begin (a plot bought, a clearing stopped): with none being cleared, the next lined up that can begin now begins. */
export function queueResumes(y: Yard): void {
  if (y.clearing === null && y.clearQueue.length > 0 && locked(y.open, CLERK) === null) beginNext(y);
}

/**
 * Begins the first plot lined up that can begin now (`clearRefusal`), named by the count of starts as one
 * taken on with no command is: one cleared, owned or needing no clearing since is let go; one that cannot
 * begin yet (a plot before it not owned) waits in its place.
 */
function beginNext(y: Yard): void {
  y.clearQueue = y.clearQueue.filter((p) => clearingState(y, p) === "to clear" && plotState(y, p).state !== "owned");
  for (const p of y.clearQueue) {
    if (clearRefusal(y, p) !== null || !takeClearing(y, p, "")) continue;
    const c = y.clearing;
    if (c) y.clearing = { ...c, queued: true };
    y.clearQueue = y.clearQueue.filter((q) => q !== p);
    return;
  }
}

/** Whether a yard keeps a clearing queue: plots lined up, one begun by the queue, or plots it handed over unbought. */
export const keepsQueue = (y: Yard): boolean =>
  y.clearQueue.length > 0 || y.queueCleared.length > 0 || y.clearing?.queued === true;

/**
 * A yard's plots as its owner lined them up to clear, for its hand (`hand.ts`): those the queue handed over
 * and not bought, the one being cleared, and those waiting, in that order, which a tick of the queue moves
 * between and never reorders; null for a yard with no queue.
 */
export const linedUp = (y: Yard): Plot[] | null =>
  keepsQueue(y) ? [...y.queueCleared, ...(y.clearing ? [y.clearing.plot] : []), ...y.clearQueue] : null;
