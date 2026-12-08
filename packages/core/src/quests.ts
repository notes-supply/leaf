import { type Activity, type RaidKey } from "./activity.ts";
import { DAY_MS, utcDay, utcWeekStart, WEEK_MS } from "./days.ts";
import type { PlayerId } from "./player.ts";
import { whole } from "./say.ts";

export const QUEST_SLOTS = ["daily", "weekly", "timed", "repeatable"] as const;
export type QuestSlot = (typeof QUEST_SLOTS)[number];

export type QuestObjective =
  | { readonly type: "raids"; readonly raid?: RaidKey; readonly count: number }
  | { readonly type: "wars"; readonly count: number }
  | { readonly type: "season_rating"; readonly amount: number };

export interface QuestReward {
  readonly leaf: number;
  readonly xp: number;
}

// The id is stored with every quest made from it, so never reuse one.
export interface QuestTemplate {
  readonly id: string;
  readonly slot: QuestSlot;
  readonly objectives: readonly QuestObjective[];
  readonly reward: QuestReward;
}

export interface QuestGoal {
  readonly objective: QuestObjective;
  readonly progress: number;
}

export interface QuestRules {
  readonly templates: readonly QuestTemplate[];
  readonly dailyChargeCap: number;
  readonly timed?: TimedQuestRules;
  readonly reroll?: RerollRules;
}

export interface RerollRules {
  readonly slots: readonly QuestSlot[];
  readonly freePerDay: number;
  readonly leaf: number;
  readonly heldMs: number;
}

export interface TimedQuestRules {
  readonly everyMs: number;
  readonly openMs: number;
  readonly firstAt: number;
}

export interface TimedWindow {
  readonly index: number;
  readonly start: number;
  readonly end: number;
}

export function timedWindowAt(at: number, rules: TimedQuestRules): TimedWindow | undefined {
  const index = Math.floor(at / rules.everyMs);
  const start = index * rules.everyMs;
  return start >= rules.firstAt && at < start + rules.openMs ? { index, start, end: start + rules.openMs } : undefined;
}

export function nextTimedWindowAt(at: number, rules: TimedQuestRules): number {
  const first = Math.ceil(rules.firstAt / rules.everyMs) * rules.everyMs;
  return Math.max(first, (Math.floor(at / rules.everyMs) + 1) * rules.everyMs);
}

export function timedTemplateFor(rules: QuestRules, windowIndex: number): QuestTemplate | undefined {
  const timed = rules.templates
    .filter((template) => template.slot === "timed")
    .toSorted((a, b) => hash(a.id) - hash(b.id) || a.id.localeCompare(b.id));
  if (timed.length === 0) {
    return undefined;
  }
  return timed[((windowIndex % timed.length) + timed.length) % timed.length];
}

export interface Quest {
  readonly slot: QuestSlot;
  readonly sequence: number;
  readonly templateId: string;
  readonly goals: readonly QuestGoal[];
  readonly reward: QuestReward;
  readonly startedAt: number;
  readonly expiresAt: number | null;
  readonly completedAt: number | null;
}

export interface QuestBook {
  readonly dailyCharges: number;
  readonly dailyChargedDay: number;
  readonly latest: { readonly [slot in QuestSlot]?: Quest };
  readonly replaced?: readonly Quest[];
}

export function openQuestBook(at: number): QuestBook {
  return { dailyCharges: 1, dailyChargedDay: utcDay(at), latest: {} };
}

export function objectiveTarget(objective: QuestObjective): number {
  return objective.type === "season_rating" ? objective.amount : objective.count;
}

export function goalMet(goal: QuestGoal): boolean {
  return goal.progress >= objectiveTarget(goal.objective);
}

export function leadingGoal(quest: Quest): QuestGoal {
  const share = (goal: QuestGoal) => goal.progress / objectiveTarget(goal.objective);
  const [first, ...rest] = quest.goals;
  if (first === undefined) {
    throw new Error(`Quest ${quest.slot}:${quest.sequence} has no goal`);
  }
  return rest.reduce((leading, goal) => (share(goal) > share(leading) ? goal : leading), first);
}

export function progressFrom(objective: QuestObjective, activity: Activity): number {
  switch (objective.type) {
    case "raids":
      return activity.kind === "raid" && (objective.raid === undefined || objective.raid === activity.raid) ? 1 : 0;
    case "wars":
      return activity.kind === "war" ? 1 : 0;
    case "season_rating":
      return Number.isFinite(activity.seasonRating) ? Math.max(0, Math.floor(activity.seasonRating)) : 0;
  }
}

export function pickTemplate(
  rules: QuestRules,
  slot: QuestSlot,
  playerId: PlayerId,
  sequence: number,
  previousTemplateId: string | undefined,
): QuestTemplate | undefined {
  const inSlot = rules.templates.filter((template) => template.slot === slot);
  const fresh = inSlot.filter((template) => template.id !== previousTemplateId);
  const candidates = fresh.length > 0 ? fresh : inSlot;
  return candidates[hash(`${playerId}:${slot}:${sequence}`) % candidates.length];
}

function hash(text: string): number {
  let value = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    value ^= text.charCodeAt(index);
    value = Math.imul(value, 0x01000193);
  }
  return value >>> 0;
}

export interface QuestStep {
  readonly book: QuestBook;
  readonly written: readonly Quest[];
  readonly completed: readonly Quest[];
  readonly undone?: readonly { readonly slot: QuestSlot; readonly from: number }[];
}

export function refreshQuests(book: QuestBook, playerId: PlayerId, at: number, rules: QuestRules): QuestStep {
  const step = startStep(book, playerId, rules);
  refresh(step, at);
  return finishStep(step);
}

export function applyActivityToQuests(book: QuestBook, activity: Activity, rules: QuestRules): QuestStep {
  const step = startStep(book, activity.playerId, rules);
  const at = activity.occurredAt;
  refresh(step, at);
  // The quests are fixed before counting, so one handed out below never sees this activity.
  for (const latest of QUEST_SLOTS.map((slot) => step.latest[slot])) {
    if (latest === undefined || latest.completedAt !== null) {
      continue;
    }
    const replaced = at < latest.startedAt ? openAt(step.replaced, latest.slot, at) : undefined;
    const quest = replaced ?? latest;
    if (at < quest.startedAt || (quest.expiresAt !== null && at >= quest.expiresAt)) {
      continue;
    }
    const gains = quest.goals.map((goal) => progressFrom(goal.objective, activity));
    if (gains.every((gained) => gained === 0)) {
      continue;
    }
    const goals = quest.goals.map((goal, index) => ({
      objective: goal.objective,
      progress: Math.min(objectiveTarget(goal.objective), goal.progress + (gains[index] ?? 0)),
    }));
    if (!goals.some(goalMet)) {
      keep(step, { ...quest, goals });
      continue;
    }
    const done: Quest = { ...quest, goals, completedAt: at };
    keep(step, done);
    step.completed.push(done);
    if (replaced !== undefined) {
      undo(step, latest, done);
      continue;
    }
    if (quest.slot === "daily") {
      step.dailyCharges -= 1;
      if (step.dailyCharges > 0) {
        issue(step, "daily", at, null);
      }
    } else if (quest.slot === "repeatable") {
      issue(step, "repeatable", at, null);
    }
  }
  return finishStep(step);
}

interface Step {
  readonly playerId: PlayerId;
  readonly rules: QuestRules;
  dailyCharges: number;
  dailyChargedDay: number;
  readonly latest: { [slot in QuestSlot]?: Quest };
  replaced: readonly Quest[];
  readonly written: Map<string, Quest>;
  readonly completed: Quest[];
  readonly undone: { readonly slot: QuestSlot; readonly from: number }[];
}

function startStep(book: QuestBook, playerId: PlayerId, rules: QuestRules): Step {
  return {
    playerId,
    rules,
    dailyCharges: book.dailyCharges,
    dailyChargedDay: book.dailyChargedDay,
    latest: { ...book.latest },
    replaced: book.replaced ?? [],
    written: new Map(),
    completed: [],
    undone: [],
  };
}

function finishStep(step: Step): QuestStep {
  return {
    book: {
      dailyCharges: step.dailyCharges,
      dailyChargedDay: step.dailyChargedDay,
      latest: step.latest,
      replaced: step.replaced,
    },
    written: [...step.written.values()],
    completed: step.completed,
    undone: step.undone,
  };
}

function openAt(replaced: readonly Quest[], slot: QuestSlot, at: number): Quest | undefined {
  return replaced.find(
    (q) => q.slot === slot && q.completedAt === null && q.startedAt <= at && q.expiresAt !== null && at < q.expiresAt,
  );
}

function keep(step: Step, quest: Quest): void {
  if (step.latest[quest.slot]?.sequence === quest.sequence) {
    write(step, quest);
    return;
  }
  step.replaced = step.replaced.map((q) => (q.slot === quest.slot && q.sequence === quest.sequence ? quest : q));
  step.written.set(`${quest.slot}:${quest.sequence}`, quest);
}

function undo(step: Step, latest: Quest, done: Quest): void {
  step.undone.push({ slot: done.slot, from: done.sequence });
  if (done.slot === "daily") {
    step.dailyCharges = Math.max(0, step.dailyCharges - 1);
    if (step.dailyCharges > 0) return;
  }
  write(step, { ...latest, expiresAt: latest.startedAt });
}

function refresh(step: Step, at: number): void {
  for (const slot of QUEST_SLOTS) {
    const quest = step.latest[slot];
    if (
      quest?.completedAt === null &&
      holdsSlot(quest, quest.startedAt) &&
      !step.rules.templates.some((template) => template.slot === slot)
    ) {
      write(step, { ...quest, expiresAt: quest.startedAt });
    }
  }
  const day = utcDay(at);
  if (day > step.dailyChargedDay) {
    step.dailyCharges = Math.min(step.rules.dailyChargeCap, step.dailyCharges + (day - step.dailyChargedDay));
    step.dailyChargedDay = day;
  }
  if (step.dailyCharges > 0 && !holdsSlot(step.latest.daily, at)) {
    issue(step, "daily", day * DAY_MS, null);
  }
  const weekStart = utcWeekStart(at);
  const weekly = step.latest.weekly;
  if (!holdsSlot(weekly, at) && !(weekly !== undefined && withdrawn(weekly) && weekly.startedAt >= weekStart)) {
    issue(step, "weekly", weekStart, weekStart + WEEK_MS);
  }
  const window = step.rules.timed === undefined ? undefined : timedWindowAt(at, step.rules.timed);
  if (window !== undefined && !holdsSlot(step.latest.timed, at)) {
    issue(step, "timed", window.start, window.end, timedTemplateFor(step.rules, window.index));
  }
  if (!holdsSlot(step.latest.repeatable, at)) {
    issue(step, "repeatable", at, null);
  }
}

export function currentQuests(book: QuestBook, at: number): Quest[] {
  return QUEST_SLOTS.map((slot) => book.latest[slot]).filter(
    (quest): quest is Quest => quest !== undefined && holdsSlot(quest, at),
  );
}

export function rerollCost(quest: Quest, rerollsToday: number, rules: QuestRules): number | null {
  const reroll = rules.reroll;
  if (
    reroll === undefined ||
    !reroll.slots.includes(quest.slot) ||
    quest.completedAt !== null ||
    !rules.templates.some((template) => template.slot === quest.slot && template.id !== quest.templateId)
  ) {
    return null;
  }
  return rerollsToday < reroll.freePerDay ? 0 : reroll.leaf;
}

export type RerollStep =
  | (QuestStep & {
      readonly status: "rerolled";
      readonly replaced: Quest;
      readonly quest: Quest;
      readonly cost: number;
    })
  | {
      readonly status: "refused";
      readonly reason: "not_current" | "not_rerollable";
    };

export function rerollQuest(
  book: QuestBook,
  playerId: PlayerId,
  slot: QuestSlot,
  sequence: number,
  at: number,
  rerollsToday: number,
  rules: QuestRules,
): RerollStep {
  const step = startStep(book, playerId, rules);
  refresh(step, at);
  const current = step.latest[slot];
  if (current === undefined || current.sequence !== sequence || !holdsSlot(current, at)) {
    return { status: "refused", reason: "not_current" };
  }
  const cost = rerollCost(current, rerollsToday, rules);
  if (cost === null) {
    return { status: "refused", reason: "not_rerollable" };
  }
  const replaced: Quest = { ...current, expiresAt: at };
  write(step, replaced);
  issue(step, slot, at, current.expiresAt);
  const quest = step.latest[slot];
  if (quest === undefined || quest.sequence !== sequence + 1) {
    throw new Error(`Rerolling ${slot}:${sequence} handed out no quest`);
  }
  const daily = slot === "daily" ? step : book;
  return {
    status: "rerolled",
    book: {
      dailyCharges: daily.dailyCharges,
      dailyChargedDay: daily.dailyChargedDay,
      latest: { ...book.latest, [slot]: quest },
    },
    written: [...step.written.values()].filter((written) => written.slot === slot),
    completed: [],
    replaced,
    quest,
    cost,
  };
}

export function nextDailyChargeAt(book: QuestBook, rules: QuestRules): number | null {
  return book.dailyCharges >= rules.dailyChargeCap ? null : (book.dailyChargedDay + 1) * DAY_MS;
}

const withdrawn = (quest: Quest): boolean => quest.expiresAt !== null && quest.expiresAt <= quest.startedAt;

function holdsSlot(quest: Quest | undefined, at: number): boolean {
  if (
    quest === undefined ||
    (quest.expiresAt !== null && (at >= quest.expiresAt || quest.expiresAt <= quest.startedAt))
  ) {
    return false;
  }
  return quest.completedAt === null || quest.slot === "weekly" || quest.slot === "timed";
}

function issue(step: Step, slot: QuestSlot, startedAt: number, expiresAt: number | null, shared?: QuestTemplate): void {
  const previous = step.latest[slot];
  const sequence = (previous?.sequence ?? 0) + 1;
  const template = shared ?? pickTemplate(step.rules, slot, step.playerId, sequence, previous?.templateId);
  if (template === undefined) {
    return;
  }
  write(step, {
    slot,
    sequence,
    templateId: template.id,
    goals: template.objectives.map((objective) => ({ objective, progress: 0 })),
    reward: template.reward,
    startedAt,
    expiresAt,
    completedAt: null,
  });
}

function write(step: Step, quest: Quest): void {
  step.latest[quest.slot] = quest;
  step.written.set(`${quest.slot}:${quest.sequence}`, quest);
}

export function objectiveTitle(objective: QuestObjective): string {
  if (objective.type === "season_rating") {
    return `Earn ${amountOf(objective)}`;
  }
  return `${objective.type === "wars" ? "Take part in" : "Complete"} ${amountOf(objective)}`;
}

export function questTitle(objectives: readonly QuestObjective[]): string {
  const [first, ...rest] = objectives;
  if (first === undefined) {
    return "";
  }
  return [objectiveTitle(first), ...rest.map(amountOf)].join(" or ");
}

function amountOf(objective: QuestObjective): string {
  switch (objective.type) {
    case "season_rating":
      return `${whole(objective.amount)} season rating`;
    case "wars":
      return objective.count === 1 ? "1 war" : `${objective.count} wars`;
    case "raids": {
      const kind = objective.raid === undefined ? "" : `${objective.raid.toUpperCase()} `;
      return objective.count === 1 ? `1 ${kind}raid` : `${objective.count} ${kind}raids`;
    }
  }
}
