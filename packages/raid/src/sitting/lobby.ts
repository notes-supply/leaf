/**
 * An open sitting whose starter is away. Leaf knows who is there (a member's page hears it), the
 * sitting does not, so this is the one part of an open sitting that is not worked out from it alone:
 * Leaf says when each member sat at it was last there (`Away`), and minds the sitting by it
 * (`mindAway`) on its own timer, never in a page's read or command.
 *
 * - The starter away `CLOCK.away`: the next member there, in seat order after them, starts it now.
 *   The one away keeps their seat, and is an ordinary one when they come back.
 * - The starter away `CLOCK.alone` with nobody else sat: it closes.
 *
 * The countdown of a table with two or more is the open stage's own deadline (`commands.ts`, `clock.ts`).
 */
import { CLOCK, type Member, type Sitting, type Stage } from "./sitting.ts";

/** When a member was last there: null while they are; else the moment their page stopped hearing Leaf. */
export type Away = (member: string) => number | null;

/** Whether a member counts as there at a moment: their page hears Leaf, or stopped less than `CLOCK.away` ago. */
export const there = (away: Away, member: string, now: number): boolean => {
  const since = away(member);
  return since === null || now - since < CLOCK.away;
};

/**
 * An open sitting minded at a moment, by who is there: handed on, closed, or as it was (the same
 * sitting, not a copy). Any other stage is given back as it is.
 */
export function mindAway(t: Sitting, away: Away, now: number): Sitting {
  const { stage } = t;
  if (stage.at !== "open" || there(away, t.by, now)) return t;
  const at = stage.sat.findIndex((m) => m.id === t.by);
  const after = [...stage.sat.slice(at + 1), ...stage.sat.slice(0, Math.max(0, at))];
  const next = after.find((m) => there(away, m.id, now));
  if (next) return { ...t, by: next.id };
  const since = away(t.by) ?? now;
  if (stage.sat.length === 1 && now - since >= CLOCK.alone)
    return { ...t, stage: { at: "over", ended: since + CLOCK.alone } };
  return t;
}

/**
 * Whether an open table was handed on: someone after the first to sit starts it. Only a hand-over
 * does that, as a starter who leaves hands it to the first left.
 */
export const handedOn = (stage: { readonly sat: readonly Member[] }, by: string): boolean =>
  stage.sat.length > 0 && stage.sat[0]?.id !== by;

/** When an open table starts by itself: at its deadline, with two members or more sat; null for one alone, which only closes. */
export const startsAt = (stage: Stage): number | null =>
  stage.at === "open" && stage.sat.length >= 2 ? stage.until : null;
