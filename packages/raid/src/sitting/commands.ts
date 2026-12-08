import { mix } from "@sequoia-leaf/core";

import { act, isPlanning, type PlanningCommand, readRunCommand } from "../command.ts";
import { eraAt } from "../content/releases.ts";
import { MOST_ROOMS } from "../content/rooms.ts";
import { isRecord, isWhole } from "../party.ts";
import { abandon, type Note } from "../run.ts";
import { cannotTake, take } from "./carousel.ts";
import { advance, begin, gone, settle } from "./clock.ts";
import {
  CHAIRS,
  CLOCK,
  marked,
  type Member,
  notNow,
  notPlanning,
  type Refusal,
  refuse,
  type Seat,
  seatsIn,
  type Sitting,
} from "./sitting.ts";

export interface Call {
  readonly now: number;
  readonly seed: number;
  readonly player: Member;
}

export type SittingCommand =
  | { do: "sit" }
  | { do: "leave" }
  | { do: "start" }
  | { do: "pick"; offer: number }
  | { do: "ready"; on: boolean; room: number }
  | { do: "watched"; room: number }
  | PlanningCommand;

type Did = { ok: true; notes: Note[] } | Refusal;
export type Answer = { ok: true; sitting: Sitting; notes: Note[] } | (Refusal & { sitting: Sitting });

const did: Did = { ok: true, notes: [] };
const asMember = ({ id, name }: Member): Member => ({ id, name: name.slice(0, 80) });
const seatOf = (t: Sitting, id: string): Seat | undefined =>
  t.seats.find((seat) => seat.who.is === "member" && seat.who.id === id);

export function openSitting(call: Call): Sitting {
  return {
    rng: mix(call.seed >>> 0, 0x5171),
    era: eraAt(call.now),
    by: call.player.id,
    room: 0,
    stage: { at: "open", until: call.now + CLOCK.open, sat: [asMember(call.player)] },
    seats: [],
    pairs: [],
    odd: null,
    owed: [],
  };
}

function sit(t: Sitting, { player, now }: Call): Did {
  const { stage } = t;
  if (stage.at !== "open") return refuse(stage.at === "over" ? "table_over" : "not_open");
  if (stage.sat.some((m) => m.id === player.id)) return refuse("seated");
  stage.sat.push(asMember(player));
  if (stage.sat.length >= CHAIRS) begin(t, stage.sat, now);
  else if (stage.sat.length === 2) stage.until = now + CLOCK.countdown;
  return did;
}

function start(t: Sitting, { player, now }: Call): Did {
  const { stage } = t;
  if (stage.at !== "open") return refuse(stage.at === "over" ? "table_over" : "not_open");
  if (player.id !== t.by) return refuse("not_opener");
  begin(t, stage.sat, now);
  return did;
}

function leave(t: Sitting, { player, now }: Call): Did {
  const { stage } = t;
  if (stage.at === "over") return refuse("table_over");
  if (stage.at === "open") {
    const at = stage.sat.findIndex((m) => m.id === player.id);
    if (at < 0) return refuse("not_seated");
    stage.sat.splice(at, 1);
    const next = stage.sat[0];
    if (!next) t.stage = { at: "over", ended: now };
    else if (t.by === player.id) t.by = next.id;
    if (stage.sat.length === 1) stage.until = now + CLOCK.open;
    return did;
  }
  const seat = seatOf(t, player.id);
  if (!seat) return refuse("not_seated");
  if (seat.place !== null) return refuse("out");
  seat.place = seatsIn(t).length;
  abandon(seat.run);
  if (!gone(t, [seat], now)) settle(t, now);
  return did;
}

function seatIn(t: Sitting, id: string): number | Refusal {
  const at = t.seats.findIndex((s) => s.who.is === "member" && s.who.id === id);
  if (at < 0) return refuse("not_seated");
  return t.seats[at]?.place === null ? at : refuse("out");
}

function pickOffer(t: Sitting, offer: number, { player, now }: Call): Did {
  const { stage } = t;
  if (stage.at !== "carousel") return refuse(notNow(stage.at, "pick") ?? "no_carousel");
  const seat = seatIn(t, player.id);
  if (typeof seat !== "number") return seat;
  const cannot = cannotTake(stage, seat, offer);
  if (cannot) return refuse(cannot);
  const notes = take(t, stage, seat, offer);
  settle(t, now);
  return { ok: true, notes };
}

function ready(t: Sitting, on: boolean, room: number, { player, now }: Call): Did {
  const { stage } = t;
  if (stage.at !== "plan") return refuse(notNow(stage.at, "ready") ?? "carousel");
  if (room !== t.room) return refuse("moved_on");
  const seat = seatIn(t, player.id);
  if (typeof seat !== "number") return seat;
  stage.ready = marked(stage.ready, seat, on);
  settle(t, now);
  return did;
}

function watchedFight(t: Sitting, room: number, { player, now }: Call): Did {
  const { stage } = t;
  if (stage.at !== "fight") return refuse(notNow(stage.at, "watched") ?? "no_fight");
  if (room !== t.room) return refuse("moved_on");
  const seat = seatIn(t, player.id);
  if (typeof seat !== "number") return seat;
  stage.done = marked(stage.done, seat, true);
  settle(t, now);
  return did;
}

function plan(t: Sitting, c: PlanningCommand, { player, seed }: Call): Did {
  const stop = notPlanning(t.stage.at);
  if (stop) return refuse(stop);
  const seat = seatOf(t, player.id);
  if (!seat) return refuse("not_seated");
  seat.run.rng = mix(seat.run.rng, seed);
  seat.run.era = t.era;
  return act(seat.run, c);
}

interface SeatSpec<C extends SittingCommand> {
  readonly read: (v: Record<string, unknown>) => C | null;
  readonly run: (t: Sitting, c: C, call: Call) => Did;
}
type SeatDo = Exclude<SittingCommand, PlanningCommand>["do"];
type SeatCommandOf<D extends SeatDo> = Extract<SittingCommand, { do: D }>;

const SEAT: { readonly [D in SeatDo]: SeatSpec<SeatCommandOf<D>> } = {
  sit: { read: () => ({ do: "sit" }), run: (t, _, call) => sit(t, call) },
  leave: { read: () => ({ do: "leave" }), run: (t, _, call) => leave(t, call) },
  start: { read: () => ({ do: "start" }), run: (t, _, call) => start(t, call) },
  pick: {
    read: (v) => (isWhole(v.offer, 0, 63) ? { do: "pick", offer: v.offer } : null),
    run: (t, c, call) => pickOffer(t, c.offer, call),
  },
  ready: {
    read: (v) =>
      typeof v.on === "boolean" && isWhole(v.room, 0, MOST_ROOMS) ? { do: "ready", on: v.on, room: v.room } : null,
    run: (t, c, call) => ready(t, c.on, c.room, call),
  },
  watched: {
    read: (v) => (isWhole(v.room, 0, MOST_ROOMS) ? { do: "watched", room: v.room } : null),
    run: (t, c, call) => watchedFight(t, c.room, call),
  },
};
const seatSpec = <D extends SeatDo>(name: D): SeatSpec<SeatCommandOf<D>> => SEAT[name];
const isSeatDo = (name: unknown): name is SeatDo => typeof name === "string" && Object.hasOwn(SEAT, name);

export function readCommand(v: unknown): SittingCommand | null {
  if (!isRecord(v)) return null;
  if (isSeatDo(v.do)) return seatSpec(v.do).read(v);
  const c = readRunCommand(v);
  return c && isPlanning(c) ? c : null;
}

const carryOut = (t: Sitting, c: SittingCommand, call: Call): Did =>
  isPlanning(c) ? plan(t, c, call) : seatSpec(c.do).run(t, c, call);

export function command(t: Sitting, c: SittingCommand, call: Call): Answer {
  const brought = advance(t, call.now);
  const next = structuredClone(brought);
  next.rng = mix(next.rng, call.seed);
  const done = carryOut(next, c, call);
  return done.ok ? { ok: true, sitting: advance(next, call.now), notes: done.notes } : { ...done, sitting: brought };
}

export const paidOff = (t: Sitting, keys: readonly string[]): Sitting => ({
  ...t,
  owed: t.owed.filter((o) => !keys.includes(o.key)),
});
