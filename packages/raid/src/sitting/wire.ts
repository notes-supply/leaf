import { BOON_IDS, isBoonId } from "../content/boons.ts";
import { isEra } from "../content/releases.ts";
import { ECONOMY, MOST_ROOMS } from "../content/rooms.ts";
import { SEATS } from "../hex.ts";
import { isParty } from "../party.ts";
import { fields, Nonsense, readRunView } from "../save.ts";
import { readStage, readWho } from "./keep.ts";
import { CHAIRS } from "./sitting.ts";
import type { SeatTable, SeatView, SittingView } from "./view.ts";

const { record, whole, list, one, setup, bad, piece, rack } = fields;

const isKind = (v: unknown): v is SittingView["kind"] => v === "trouble" || v === "spar" || v === "boss";
const chair = (v: unknown, what: string): number => whole(v, 0, CHAIRS - 1, what);
const text = (v: unknown, what: string): string =>
  typeof v === "string" && v.length > 0 && v.length <= 80 ? v : bad(what);

function readTable(v: unknown): SeatTable {
  const t = record(v, "a seat's table");
  return {
    board: list(t.board, SEATS, "a seat's board").map(piece),
    bench: list(t.bench, ECONOMY.bench, "a seat's bench").map(piece),
    rack: rack(t.rack),
    acorns: whole(t.acorns, 0, 1_000_000, "a seat's acorns"),
    level: whole(t.level, 1, 99, "a seat's level"),
    xp: whole(t.xp, 0, 1_000_000, "a seat's XP"),
    boons: list(t.boons, BOON_IDS.length, "a seat's boons").map((b) => one(b, isBoonId, "a seat's boons")),
  };
}

function readSeat(v: unknown): SeatView {
  const s = record(v, "a seat");
  return {
    who: readWho(s.who),
    name: text(s.name, "a seat's name"),
    resolve: whole(s.resolve, -1000, 1000, "a seat's health"),
    level: whole(s.level, 1, 99, "a seat's level"),
    streak: whole(s.streak, -MOST_ROOMS, MOST_ROOMS, "a seat's streak"),
    place: s.place === null ? null : whole(s.place, 1, CHAIRS, "a place"),
    faces: s.faces === null ? null : chair(s.faces, "whom a seat faces"),
    board: one(s.board, isParty, "a seat's board"),
    fight: s.fight === null ? null : setup(s.fight, "a seat's fight"),
    table: readTable(s.table),
  };
}

export function readSittingView(v: unknown): SittingView | null {
  try {
    const r = record(v, "the sitting");
    const seats = list(r.seats, CHAIRS, "the seats").map(readSeat);
    const you = r.you === null ? null : chair(r.you, "your seat");
    if (you !== null && you >= seats.length) bad("your seat");
    const run = r.run === null ? null : (readRunView(r.run) ?? bad("your run"));
    if ((you === null) !== (run === null)) bad("your run");
    return {
      era: one(r.era, isEra, "the era"),
      by: text(r.by, "who opened it"),
      stage: readStage(r.stage),
      room: whole(r.room, 0, MOST_ROOMS, "the room"),
      kind: one(r.kind, isKind, "the room's kind"),
      seats,
      you,
      run,
    };
  } catch (err) {
    if (err instanceof Nonsense) return null;
    throw err;
  }
}
