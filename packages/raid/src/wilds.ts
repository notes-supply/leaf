import { type Met, shuffled } from "@sequoia-leaf/core";

import { ROOM_RULES } from "./content/rules.ts";
import { isRuleId, RULE_IDS, type RuleId, WILDS } from "./content/wilds.ts";
import { foeOf } from "./foe.ts";
import { closedNow, roomOf } from "./room.ts";
import type { Choice, Note, Run, Spot } from "./run.ts";
import { courseOf } from "./way.ts";
import { nearestOpen, seatOpen, wingOf } from "./wing.ts";

export const ruleOptions = (run: Run, played: RuleId | null): RuleId[] =>
  shuffled(
    run,
    RULE_IDS.filter((id) => id !== played),
  ).slice(0, WILDS.offers);

export function rulePicks(run: Run, fought: number): Choice[] {
  const course = courseOf(run.way);
  if (course.binds !== "wing" || fought < WILDS.first || course.rooms(fought)?.kind !== "boss") return [];
  const played = roomOf(run, fought).named[0] ?? null;
  return [{ kind: "rule", options: ruleOptions(run, played) }];
}

function drawFor(run: Run): void {
  const [rule] = roomOf(run).named;
  if (run.wing && rule) run.wing.stumps = ROOM_RULES[rule].draws(run);
}

function moveOff(run: Run): Note[] {
  const closed = closedNow(run);
  const notes: Note[] = [];
  run.board.forEach((piece, seat) => {
    if (!piece || !closed.has(seat)) return;
    const open = nearestOpen(seat, closed, (s) => run.board[s] === null);
    const slot = run.bench.indexOf(null);
    if (open < 0 && slot < 0) return;
    const to: Spot = open >= 0 ? { on: "board", at: open } : { on: "bench", at: slot };
    run.board[seat] = null;
    (to.on === "board" ? run.board : run.bench)[to.at] = piece;
    notes.push({ t: "shifted", piece: piece.id, from: seat, to });
  });
  return notes;
}

export function takeRule(run: Run, rule: RuleId): Note[] {
  run.wing = { rule, at: wingOf(run.room), stumps: [] };
  drawFor(run);
  run.foe = { ...run.foe, figures: seatOpen(run.foe.figures, closedNow(run)) };
  return moveOff(run);
}

export function enterRoom(run: Run, seed: number, met?: Met): Note[] {
  drawFor(run);
  run.foe = foeOf(run, seed, met);
  return moveOff(run);
}

// A run read back whose wing's rule these rules no longer have picks a rule again for the rest of that wing.
export function pickAgain(run: Run, kept: unknown): void {
  const lost =
    typeof kept === "object" &&
    kept !== null &&
    "rule" in kept &&
    !isRuleId(kept.rule) &&
    "at" in kept &&
    kept.at === wingOf(run.room);
  const { stage } = run;
  if (!lost || courseOf(run.way).binds !== "wing" || stage.phase !== "plan" || stage.picks[0]?.kind === "rule") return;
  stage.picks.unshift({ kind: "rule", options: ruleOptions(run, null) });
}
