import { type RaidKey, RAIDS } from "@sequoia-leaf/core";
import { isRecord } from "@sequoia-leaf/kit/net.ts";

import type { Goal, Quest } from "./guild.ts";

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

function unitOf(objective: unknown): string {
  if (!isRecord(objective)) return "";
  if (objective.type === "raids")
    return typeof objective.raid === "string" ? `${objective.raid.toUpperCase()} raids` : "raids";
  if (objective.type === "wars") return "wars";
  if (objective.type === "season_rating") return "rating";
  return "";
}

function readGoal(g: unknown, done: boolean): Goal | null {
  if (!isRecord(g)) return null;
  const have = num(g.progress);
  const need = num(g.target);
  if (have === null || need === null || need <= 0) return null;
  return { have: done ? need : Math.min(have, need), need, unit: unitOf(g) };
}

const isRaid = (v: unknown): v is RaidKey => typeof v === "string" && Object.hasOwn(RAIDS, v);

function raidsOf(q: Record<string, unknown>): RaidKey[] {
  const named = [...list(q.goals), q.objective].map((g) => (isRecord(g) ? g.raid : null));
  return [...new Set(named.filter(isRaid))];
}

function goalsOf(q: Record<string, unknown>, done: boolean, nearest: Goal): Goal[] {
  if (done) return [nearest];
  const each = list(q.goals).map((g) => readGoal(g, false));
  return each.length > 1 && each.every((g) => g !== null) ? each.filter((g) => g !== null) : [nearest];
}

export function readQuest(q: unknown): Quest | null {
  if (!isRecord(q) || typeof q.id !== "string" || typeof q.title !== "string" || typeof q.slot !== "string")
    return null;
  const done = typeof q.completed_at === "string";
  const nearest = readGoal(
    isRecord(q.objective) ? { ...q.objective, progress: q.progress, target: q.target } : null,
    done,
  );
  if (nearest === null) return null;
  const ends = !done && typeof q.expires_at === "string" ? Date.parse(q.expires_at) : NaN;
  return {
    id: q.id,
    slot: q.slot,
    title: q.title,
    raids: raidsOf(q),
    goals: goalsOf(q, done, nearest),
    reward: isRecord(q.reward) ? (num(q.reward.leaf) ?? 0) : 0,
    ends: Number.isFinite(ends) ? ends : null,
    reroll: done ? null : num(q.reroll_leaf),
  };
}

export function readQuests(body: unknown): Quest[] {
  if (!isRecord(body)) return [];
  const out: Quest[] = [];
  for (const v of [...list(body.quests), ...list(body.recently_completed)]) {
    const q = readQuest(v);
    if (q && !out.some((o) => o.id === q.id)) out.push(q);
  }
  return out;
}
