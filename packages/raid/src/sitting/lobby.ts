import { CLOCK, type Member, type Sitting, type Stage } from "./sitting.ts";

export type Away = (member: string) => number | null;

export const there = (away: Away, member: string, now: number): boolean => {
  const since = away(member);
  return since === null || now - since < CLOCK.away;
};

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

export const handedOn = (stage: { readonly sat: readonly Member[] }, by: string): boolean =>
  stage.sat.length > 0 && stage.sat[0]?.id !== by;

export const startsAt = (stage: Stage): number | null =>
  stage.at === "open" && stage.sat.length >= 2 ? stage.until : null;
