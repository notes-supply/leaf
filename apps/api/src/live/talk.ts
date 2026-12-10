import {
  barredIn,
  barredSet,
  fold,
  hasLink,
  type Held,
  type Line,
  type PlayerId,
  type Rate,
  TALK_FROM,
  type TalkData,
  tidy,
  type ToClient,
} from "@sequoia-leaf/core";
import { Cause, Effect, Metric, Queue } from "effect";

import { Allowance } from "../allowance.ts";
import { isGuest } from "../api/api.ts";
import { AppConfig } from "../config.ts";
import { seriesOf } from "../metrics.ts";
import { Moderator } from "../talk/moderator.ts";
import { type Outcome, Talk } from "../talk/talk.ts";
import { Tuning } from "../tuning/tuning.ts";
import type { Player } from "./player.ts";
import type { Hall, Occupant } from "./room.ts";

/** Lines waiting for the moderator at most; a line past it is `slow_down`. */
export const QUEUED = 64;
/** Lines judged at once. */
export const JUDGES = 8;
const SWEEP_EVERY = 60_000;

const linesTold = seriesOf(
  Metric.counter("leaf_talk_lines_total", {
    description: "Lines said in the live rooms, by what became of them: said, left, or why they were held",
    incremental: true,
  }),
);

const say = (m: ToClient): string => JSON.stringify(m);

interface Waiting {
  readonly p: Player;
  readonly occupant: Occupant;
  readonly room: Hall;
  readonly c: number;
  readonly text: string;
  readonly at: number;
  /** Held already, by link or barred word: only kept, for staff. */
  readonly held?: "link" | "barred";
}

/** A rate as an allowance, made again when staff change it. */
class Paced {
  private spec: Rate;
  private allowance: Allowance;
  constructor(spec: Rate, now: number) {
    this.spec = spec;
    this.allowance = new Allowance(spec, now);
  }
  take(spec: Rate, now: number): boolean {
    if (spec !== this.spec) {
      this.spec = spec;
      this.allowance = new Allowance(spec, now);
    }
    return this.allowance.take(now);
  }
  full(now: number): boolean {
    return this.allowance.full(now);
  }
}

interface Speaker {
  readonly pace: Paced;
  /** The lines they said lately, by skeleton, and when. */
  readonly said: Map<string, number>;
}

/** The lines a joiner is told: the last `history.lines` within `history.minutes`. */
const recentOf = (lines: readonly Line[], data: TalkData, now: number): readonly Line[] => {
  const since = now - data.history.minutes * 60_000;
  // `slice(-0)` is the whole list, and staff may set no history at all.
  return data.history.lines <= 0 ? [] : lines.filter((l) => l.at >= since).slice(-data.history.lines);
};

export interface Talking {
  /** A `say` frame: the cheap gates here and now, then onto the queue for the moderator. */
  readonly say: (p: Player, c: number, text: string, now: number, bad: () => void) => void;
  /** The room's last lines a joiner who speaks `version` is told, oldest first. */
  readonly recent: (room: string, now: number, version: number) => readonly Line[];
}

/**
 * Talk in the live rooms. A line passes the gates cheapest first, here in the socket's turn: the
 * `talk` data open and the Worker set, who, a mute, its shape (`tidy`), the pace (per player, the
 * same line again, per room), links and barred words. Then it waits on a bounded queue that a few
 * fibers drain: each asks the moderator, keeps the line (`talk_lines`), and says it to the room, or
 * tells the sender why it was held. Nothing reaches anyone else unless the moderator passed it.
 */
export const talking = Effect.gen(function* () {
  const tuning = yield* Tuning;
  const talk = yield* Talk;
  const moderator = yield* Moderator;
  const { moderator: worker } = yield* AppConfig;
  const metrics = yield* Effect.context();
  const queue = yield* Queue.bounded<Waiting>(QUEUED);
  const speakers = new Map<PlayerId, Speaker>();
  const rooms = new Map<string, Paced>();
  const history = new Map<string, readonly Line[]>();
  const barred = { from: tuning.talk().barred, set: barredSet(tuning.talk().barred) };
  const swept = { at: Number.NEGATIVE_INFINITY };

  const counted = (outcome: Outcome): void => linesTold({ outcome }).updateUnsafe(1, metrics);

  const barredNow = (data: TalkData): ReadonlySet<string> => {
    if (data.barred !== barred.from) {
      barred.from = data.barred;
      barred.set = barredSet(data.barred);
    }
    return barred.set;
  };

  const sweep = (data: TalkData, now: number): void => {
    if (now - swept.at < SWEEP_EVERY) return;
    swept.at = now;
    const same = data.same.seconds * 1000;
    for (const [id, s] of speakers) {
      for (const [key, at] of s.said) if (now - at >= same) s.said.delete(key);
      if (s.said.size === 0 && s.pace.full(now)) speakers.delete(id);
    }
    for (const [name, pace] of rooms) if (pace.full(now)) rooms.delete(name);
    for (const [name, lines] of history) if (recentOf(lines, data, now).length === 0) history.delete(name);
  };

  const told = (p: Player, c: number, why: Held, until: number | null): void => {
    counted(why);
    p.send(say(until === null ? { t: "held", c, why } : { t: "held", c, why, until }));
  };

  const sayLine = (p: Player, c: number, text: string, now: number, bad: () => void): void => {
    const data = tuning.talk();
    const player = p.identity.playerId;
    const place = p.place;
    if (p.speaks < TALK_FROM) return bad();
    if (place.at !== "room") return void p.send(say({ t: "error", code: "not_in_room" }));
    if (!data.open || worker === undefined) return told(p, c, "closed", null);
    if (data.who === "members" && isGuest(p.identity)) return told(p, c, "members_only", null);
    const until = talk.mutedUntil(player, now);
    if (until !== null) return told(p, c, "muted", until);
    const tidied = tidy(text, data.most);
    if (!tidied.ok) return tidied.why === "empty" ? bad() : told(p, c, "too_long", null);
    sweep(data, now);
    // A line with no letters (an emoji, a "?") is its own key: otherwise all of them would be one line.
    const skeleton = fold(tidied.text);
    const key = skeleton === "" ? tidied.text : skeleton;
    const speaker = speakers.get(player) ?? { pace: new Paced(data.pace, now), said: new Map() };
    speakers.set(player, speaker);
    const last = speaker.said.get(key);
    if (last !== undefined && now - last < data.same.seconds * 1000) return told(p, c, "slow_down", null);
    if (!speaker.pace.take(data.pace, now)) return told(p, c, "slow_down", null);
    const room = rooms.get(place.room.name) ?? new Paced(data.room, now);
    rooms.set(place.room.name, room);
    if (!room.take(data.room, now)) return told(p, c, "slow_down", null);
    speaker.said.set(key, now);
    const waiting = { p, occupant: place.occupant, room: place.room, c, text: tidied.text, at: now };
    if (hasLink(tidied.text)) {
      Queue.offerUnsafe(queue, { ...waiting, held: "link" });
      return told(p, c, "link", null);
    }
    if (barredIn(tidied.text, barredNow(data))) {
      Queue.offerUnsafe(queue, { ...waiting, held: "barred" });
      return told(p, c, "barred", talk.strike(player, "barred", now));
    }
    if (!Queue.offerUnsafe(queue, waiting)) return told(p, c, "slow_down", null);
  };

  const stillThere = (w: Waiting): boolean => w.p.place.at === "room" && w.p.place.occupant === w.occupant;

  const remember = (room: string, line: Line, data: TalkData, now: number): void => {
    history.set(room, recentOf([...(history.get(room) ?? []), line], data, now));
  };

  const settle = (w: Waiting) =>
    Effect.gen(function* () {
      const player = w.p.identity.playerId;
      const kept = { at: w.at, player, room: w.room.name, text: w.text };
      if (w.held !== undefined) {
        yield* talk.keep({ ...kept, outcome: w.held, unsafe: null, label: null });
        return;
      }
      const verdict = yield* moderator.judge(player, w.text);
      const data = tuning.talk();
      const judged = verdict.how === "resting" ? null : verdict;
      const outcome: Outcome =
        judged === null ? "resting" : judged.unsafe >= data.hold_at ? "unkind" : stillThere(w) ? "said" : "left";
      const until = outcome === "unkind" ? talk.strike(player, "unkind", w.at) : null;
      const n = yield* talk.keep({ ...kept, outcome, unsafe: judged?.unsafe ?? null, label: judged?.label ?? null });
      // A sender who left the room before the verdict is told nothing, and nor is anyone else.
      if (outcome === "left" || !stillThere(w)) return counted(outcome === "said" ? "left" : outcome);
      if (outcome !== "said") return told(w.p, w.c, outcome, until);
      counted("said");
      const line: Line = { n, player, name: w.p.identity.username, text: w.text, at: w.at };
      remember(w.room.name, line, data, w.at);
      w.room.said(w.occupant.member.id, line, w.c);
    });

  for (let i = 0; i < JUDGES; i++)
    yield* Effect.forkScoped(
      Effect.forever(
        Effect.flatMap(Queue.take(queue), (w) =>
          settle(w).pipe(
            Effect.catchCause((cause) =>
              Cause.hasInterruptsOnly(cause) ? Effect.interrupt : Effect.logWarning("talk_settle", cause),
            ),
          ),
        ),
      ),
    );

  return {
    say: sayLine,
    recent: (room, now, version) => {
      const lines = history.get(room);
      return version < TALK_FROM || lines === undefined ? [] : recentOf(lines, tuning.talk(), now);
    },
  } satisfies Talking;
});
