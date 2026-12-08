// One of a version above this Leaf's is a newer Leaf's (`sittingIsNewer`), refused too, and left as it is.
import { newerThan } from "@sequoia-leaf/core";

import { isFigureId } from "../content/figures.ts";
import { isEra, LEGACY_ERA } from "../content/releases.ts";
import { ECONOMY, MOST_ROOMS, VERSUS } from "../content/rooms.ts";
import { isTraitId, renamedTrait } from "../content/traits.ts";
import { isParty } from "../party.ts";
import { storedRun } from "../record.ts";
import { endingOf } from "../run.ts";
import { checkRun, fields, Nonsense, partyAsShare } from "../save.ts";
import {
  CHAIRS,
  isRingItem,
  type Member,
  type Offer,
  type Owed,
  type Seat,
  type Sitting,
  type Stage,
  type Who,
} from "./sitting.ts";

const GAME = "little-raid-sitting";
export const SITTING_VERSION = 9;
const READS: readonly number[] = [1, 2, 3, 4, 5, 6, 7, 8, SITTING_VERSION];

// Health kept on the raid's 20, as versus's 100: in the same share, rounded, and never 0 while it was more.
export const scaledUp = (resolve: number): number =>
  resolve <= 0 ? 0 : Math.max(1, Math.round((resolve * VERSUS.health) / ECONOMY.resolve));

export const encodeSitting = (t: Sitting): string =>
  JSON.stringify({
    game: GAME,
    v: SITTING_VERSION,
    rng: t.rng,
    era: t.era,
    by: t.by,
    room: t.room,
    stage: t.stage,
    seats: t.seats.map((seat) => ({ ...seat, run: storedRun(seat.run) })),
    pairs: t.pairs,
    odd: t.odd,
    owed: t.owed,
  });

const { record, whole, list, one, unique, bad } = fields;
const UINT = 0xffffffff;
const moment = (v: unknown, what: string): number => whole(v, 0, Number.MAX_SAFE_INTEGER, what);
const text = (v: unknown, most: number, what: string): string =>
  typeof v === "string" && v.length > 0 && v.length <= most ? v : bad(what);
const chair = (v: unknown, what: string): number => whole(v, 0, CHAIRS - 1, what);

function readMember(v: unknown): Member {
  const m = record(v, "a member");
  return { id: text(m.id, 64, "a member's id"), name: text(m.name, 80, "a member's name") };
}
export function readWho(v: unknown): Who {
  const w = record(v, "whose a seat is");
  if (w.is === "member") return { is: "member", ...readMember(w) };
  if (w.is !== "regular") return bad("whose a seat is");
  return {
    is: "regular",
    figure: one(w.figure, isFigureId, "a regular"),
    habit: one(renamedTrait(w.habit), isTraitId, "a regular"),
  };
}
function readSeat(v: unknown, meals: boolean, rows: boolean, tooled: boolean, versus: boolean): Seat {
  const s = record(v, "a seat");
  const run = checkRun(s.run, false, meals, rows, tooled);
  if (!run.ok) return bad("a seat's run");
  if (versus && !run.run.versus) bad("a seat's health");
  if (!versus) {
    run.run.versus = true;
    run.run.resolve = scaledUp(run.run.resolve);
  }
  const shown = one(s.shown, isParty, "a seat's board");
  return {
    who: readWho(s.who),
    run: run.run,
    shown: meals ? partyAsShare(shown) : shown,
    place: s.place === null ? null : whole(s.place, 1, CHAIRS, "a place"),
  };
}
function readOffer(v: unknown): Offer {
  const o = record(v, "the ring");
  return {
    kind: one(o.kind, isFigureId, "the ring"),
    item: one(o.item, isRingItem, "the ring"),
    by: o.by === null ? null : chair(o.by, "the ring"),
  };
}
// Seats listed once each, in seat order; none in a stage kept before version 6 had the list.
function seatList(v: unknown, kept: number, what: string): number[] {
  if (kept < 6) return [];
  const seats = unique(
    list(v, CHAIRS, what).map((x) => chair(x, what)),
    what,
  );
  return seats.join() === seats.toSorted((a, b) => a - b).join() ? seats : bad(what);
}
export function readStage(v: unknown, kept = SITTING_VERSION): Stage {
  const s = record(v, "the stage");
  if (s.at === "over") return { at: "over", ended: moment(s.ended, "the end") };
  const until = moment(s.until, "the deadline");
  if (s.at === "plan") return { at: "plan", until, ready: seatList(s.ready, kept, "who is ready") };
  if (s.at === "fight") return { at: "fight", until, done: seatList(s.done, kept, "who has watched") };
  if (s.at === "open") {
    const sat = list(s.sat, CHAIRS - 1, "who has sat").map(readMember);
    unique(
      sat.map((m) => m.id),
      "who has sat",
    );
    return { at: "open", until, sat };
  }
  if (s.at !== "carousel") return bad("the stage");
  const turns = unique(
    list(s.turns, CHAIRS, "the turns").map((x) => chair(x, "the turns")),
    "the turns",
  );
  const ring = list(s.ring, 32, "the ring").map(readOffer);
  unique(
    ring.flatMap((offer) => (offer.by === null ? [] : [offer.by])),
    "the ring",
  );
  const ends = kept < 6 ? until : moment(s.ends, "the turn's end");
  if (ends < until) bad("the turn's end");
  return { at: "carousel", until, ring, turns, open: whole(s.open, 0, turns.length, "the turns"), ends };
}
function readTwo(v: unknown, what: string): [number, number] {
  const [a, b] = list(v, 2, what).map((x) => chair(x, what));
  return a === undefined || b === undefined || a === b ? bad(what) : [a, b];
}
function readOwed(v: unknown): Owed {
  const o = record(v, "what is owed");
  return {
    key: text(o.key, 64, "what is owed"),
    member: text(o.member, 64, "what is owed"),
    coins: whole(o.coins, 1, 1_000_000, "what is owed"),
  };
}

function seatsAgree({ stage, seats }: Sitting): void {
  const phase = stage.at === "fight" ? "fight" : stage.at === "over" ? "over" : "plan";
  for (const { run, place } of seats) {
    if ((place === null) !== (endingOf(run) === null)) bad("who is out");
    if (place === null && run.stage.phase !== phase) bad("where a run stands");
  }
  if (stage.at === "over" && seats.length > 0 && !seats.some((seat) => seat.place === 1)) bad("the winner");
}

function agree(t: Sitting): void {
  const { stage, seats } = t;
  const started = stage.at !== "open" && (stage.at !== "over" || seats.length > 0);
  if (seats.length !== (started ? CHAIRS : 0)) bad("the seats");
  if (stage.at === "open" && !stage.sat.some((m) => m.id === t.by)) bad("who opened it");
  unique(
    seats.map((seat) => (seat.who.is === "member" ? `member:${seat.who.id}` : `regular:${seat.who.figure}`)),
    "the seats",
  );
  unique(
    seats.flatMap((seat) => (seat.place === null ? [] : [seat.place])),
    "the places",
  );
  seatsAgree(t);
}

function read(v: unknown): Sitting {
  const r = record(v, "the sitting");
  if (r.game !== GAME || !READS.some((version) => version === r.v)) bad("the version");
  const pairs = list(r.pairs, CHAIRS / 2, "the pairs").map((p) => readTwo(p, "the pairs"));
  unique(pairs.flat(), "the pairs");
  const t: Sitting = {
    rng: whole(r.rng, 0, UINT, "the random stream"),
    era: r.v === 1 || r.v === 2 ? LEGACY_ERA : one(r.era, isEra, "the era"),
    by: text(r.by, 64, "who opened it"),
    room: whole(r.room, 0, MOST_ROOMS, "the room"),
    stage: readStage(r.stage, typeof r.v === "number" ? r.v : SITTING_VERSION),
    seats: list(r.seats, CHAIRS, "the seats").map((seat) =>
      readSeat(
        seat,
        r.v === 1,
        typeof r.v === "number" && r.v >= 5,
        typeof r.v === "number" && r.v >= 7,
        typeof r.v === "number" && r.v >= 9,
      ),
    ),
    pairs,
    odd: r.odd === null ? null : readTwo(r.odd, "the odd one out"),
    owed: list(r.owed, CHAIRS, "what is owed").map(readOwed),
  };
  unique(
    t.owed.map((o) => o.key),
    "what is owed",
  );
  agree(t);
  return t;
}

export const sittingIsNewer = (stored: string): boolean => newerThan(stored, SITTING_VERSION);

export function decodeSitting(stored: string): Sitting | null {
  try {
    return read(JSON.parse(stored));
  } catch (err) {
    if (err instanceof Nonsense || err instanceof SyntaxError) return null;
    throw err;
  }
}
