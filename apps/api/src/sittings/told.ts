// Told after the write is kept, never before, so that a page reading at once finds it; and in the sitting's lane, so that the words for one sitting go in the order of its `rev`.
import { type Nudge, SITTINGS_ROOM } from "@sequoia-leaf/core";
import type { Sitting } from "@sequoia-leaf/raid/sitting/sitting.ts";
import { sittingView } from "@sequoia-leaf/raid/sitting/view.ts";
import { Effect } from "effect";

import { LivePlayers } from "../live/players.ts";
import { Watchers } from "../live/watchers.ts";

export function membersAt(t: Sitting): string[] {
  if (t.stage.at === "open") return t.stage.sat.map((m) => m.id);
  return t.seats.flatMap((seat) => (seat.who.is === "member" ? [seat.who.id] : []));
}

export function sharedText(view: unknown): string {
  const plain = typeof view === "object" && view !== null ? { ...view, you: null, run: null } : null;
  return JSON.stringify(plain, (key: string, value: unknown) => (key === "table" ? undefined : value));
}
const sharedView = (t: Sitting): string => sharedText(sittingView(t, null));

function runsAt(t: Sitting): Map<string, string> {
  const runs = new Map<string, string>();
  for (const seat of t.seats) if (seat.who.is === "member") runs.set(seat.who.id, JSON.stringify(seat.run));
  return runs;
}

export function toldOf(before: Sitting | null, after: Sitting): Set<string> {
  if (before === null || sharedView(before) !== sharedView(after))
    return new Set([...(before === null ? [] : membersAt(before)), ...membersAt(after)]);
  const was = runsAt(before);
  return new Set([...runsAt(after)].flatMap(([id, run]) => (was.get(id) === run ? [] : [id])));
}

export const listMoved = (before: Sitting | null, after: Sitting): boolean =>
  before?.stage.at === "open" || after.stage.at === "open";

const said = (nudge: Nudge): string => JSON.stringify(nudge);

export type TellSitting = (id: string, rev: number, before: Sitting | null, after: Sitting) => void;

export const sittingsTold: Effect.Effect<TellSitting, never, LivePlayers | Watchers> = Effect.gen(function* () {
  const players = yield* LivePlayers;
  const watchers = yield* Watchers;
  return (id, rev, before, after) => {
    players.tell(toldOf(before, after), said({ t: "sitting", id, rev }));
    if (listMoved(before, after)) watchers.tell(SITTINGS_ROOM, said({ t: "sittings" }));
  };
});
