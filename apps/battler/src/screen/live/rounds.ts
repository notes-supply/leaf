import type { UnitKind } from "@sequoia-leaf/raid";
import { type Plan, type RoomKind, ROOMS } from "@sequoia-leaf/raid/content/rooms.ts";
import { CAROUSELS, CLOCK, planMs } from "@sequoia-leaf/raid/sitting/sitting.ts";
import type { SittingView } from "@sequoia-leaf/raid/sitting/view.ts";

import { clockOf, seatName } from "./reads.ts";

export interface Round {
  kind: "carousel" | RoomKind;
  at: string;
  room: number | null;
  name: string;
  lead: UnitKind | null;
  against: number | null;
}

export interface Rounds {
  where: string;
  rounds: Round[];
  now: number;
}

export const AHEAD = 7;

const wingOf = (room: number): number | null => ROOMS[room]?.wing ?? null;
const roomsOfWing = (wing: number): number[] => ROOMS.flatMap((r, i) => (r.wing === wing ? [i] : []));

function sparRound(view: SittingView, room: number, at: string, playing: boolean): Round {
  const you = view.you === null ? null : view.seats[view.you];
  const faces = playing ? (you?.faces ?? null) : null;
  const them = faces === null ? null : view.seats[faces];
  const name = them ? `Fight: ${them.faces === view.you ? "" : "copy of "}${seatName(them)}` : "Fight";
  return { kind: "spar", at, room, name, lead: null, against: them ? faces : null };
}

function fromPlans(plans: readonly Plan[]): { title: string; lead: UnitKind | null } {
  const leads = new Set(plans.map((p) => p.party[0]?.[0] ?? null));
  const [only] = plans;
  const [lead = null] = leads.size === 1 ? leads : [];
  return { title: plans.length === 1 && only ? only.name : "", lead };
}

function roomRound(view: SittingView, room: number, at: string, playing: boolean): Round {
  const spec = ROOMS[room];
  if (!spec || spec.kind === "spar") return sparRound(view, room, at, playing);
  const foe = playing && view.run?.room === room ? view.run.foe : null;
  const known = foe ? { title: foe.title, lead: foe.figures[0]?.kind ?? null } : fromPlans(spec.plans);
  const word = spec.kind === "boss" ? "Boss" : "Forest";
  const name = known.title ? `${word}: ${known.title}` : word;
  return { kind: spec.kind, at, room, name, lead: known.lead, against: null };
}

export function roundsOf(view: SittingView): Rounds {
  const { room } = view;
  const carousel = view.stage.at === "carousel";
  const wing = wingOf(room);
  if (wing === null) {
    const first = room + CAROUSELS.length + 1;
    const rounds = Array.from({ length: AHEAD }, (_, k) => roomRound(view, room + k, `Round ${first + k}`, k === 0));
    return { where: `Round ${first}`, rounds, now: 0 };
  }
  const rooms = roomsOfWing(wing);
  const opening: Round = { kind: "carousel", at: `${wing}-1`, room: null, name: "Carousel", lead: null, against: null };
  const rounds = [opening, ...rooms.map((r, i) => roomRound(view, r, `${wing}-${i + 2}`, !carousel && r === room))];
  const now = carousel ? 0 : rooms.indexOf(room) + 1;
  return { where: `${wing}-${now + 1}`, rounds, now };
}

export function bannerOf(view: SittingView): [string, string] {
  const { where, rounds, now } = roundsOf(view);
  return [where.startsWith("Round") ? where : `Round ${where}`, rounds[now]?.name ?? ""];
}

export interface StageClock {
  label: string;
  seconds: number | null;
  end: number;
  most: number | null;
}

export function stageClock(view: SittingView, now: number): StageClock | null {
  const { stage } = view;
  if (stage.at === "open" || stage.at === "over") return null;
  const { label, seconds } = clockOf(view, now);
  if (stage.at === "plan") return { label, seconds, end: stage.until, most: planMs(view.room) };
  if (stage.at === "fight") return { label, seconds, end: stage.until, most: null };
  const last = stage.open >= stage.turns.length;
  const most = view.room === 0 && !last ? CLOCK.together : last ? CLOCK.last : CLOCK.pair;
  return { label, seconds, end: stage.ends, most };
}

export const stageBegan = (view: SittingView, was: SittingView): boolean =>
  view.stage.at !== "open" && view.stage.at !== "over" && (view.stage.at !== was.stage.at || view.room !== was.room);

export const roundTitle = (round: Round): { name: string; member?: true; tag: string } => ({
  name: round.name,
  ...(round.kind === "spar" ? { member: true } : {}),
  tag: round.at.startsWith("Round") ? round.at : `Round ${round.at}`,
});
