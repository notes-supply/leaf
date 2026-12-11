import { readLooks } from "./content/looks.ts";
import { type Era, isEra, LEGACY_ERA } from "./content/releases.ts";
import { readApart, readWeek } from "./depths.ts";
import type { Table } from "./game.ts";
import { readAlmanac, trailOpen } from "./outside.ts";
import { isRecord, isWhole } from "./party.ts";
import { storedRun } from "./record.ts";
import type { Run } from "./run.ts";
import { checkRun } from "./save.ts";
import { type Slot, slotOf } from "./way.ts";

const UINT = 0xffffffff;

const GAME = "little-raid-table";
// Every version once written is read for ever; a shape that gains, loses or re-means a field takes a new one, and the goldens pin each version's keys (`review/golden.ts`).
export const TABLE_VERSION = 13;
const READS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, TABLE_VERSION] as const;

export const encodeTable = (state: Table): string =>
  JSON.stringify({
    game: GAME,
    v: TABLE_VERSION,
    rng: state.rng,
    era: state.era,
    begun: state.begun,
    held: {
      main: state.held.main && storedRun(state.held.main),
      endless: state.held.endless && storedRun(state.held.endless),
    },
    almanac: state.almanac,
    trail: state.trail,
    looks: state.looks,
    week: state.week,
    apart: state.apart,
  });

function keptRun(v: unknown, version: number, begun: number, slot: Slot): Run | null {
  const read =
    v === null || v === undefined ? null : checkRun(v, version === 1, version < 5, version >= 9, version >= 10);
  if (!read?.ok || read.run.stage.phase === "over" || read.run.versus || begun <= 0) return null;
  return slotOf(read.run.way) === slot ? read.run : null;
}

const MOST_RUNS = 1_000_000_000;
// A table before version 8 kept the run in hand and its count (`run`, `runs`), and from version 3 the endless run beside it and its own (`endless`, `ventures`: none before).
function keptSlots(raw: Record<string, unknown>, version: number): Pick<Table, "begun" | "held"> | null {
  const old = version < 8;
  const kept = old ? { main: raw.run, endless: raw.endless } : isRecord(raw.held) ? raw.held : null;
  const counted = old ? { main: raw.runs, endless: raw.ventures ?? 0 } : isRecord(raw.begun) ? raw.begun : null;
  if (kept === null || counted === null) return null;
  const { main, endless } = counted;
  if (!isWhole(main, 0, MOST_RUNS)) return null;
  const begun = { main, endless: isWhole(endless, 0, MOST_RUNS) ? endless : 0 };
  if (!old && begun.endless !== endless) return null;
  return {
    begun,
    held: {
      main: keptRun(kept.main, version, begun.main, "main"),
      endless: keptRun(kept.endless, version, begun.endless, "endless"),
    },
  };
}

// A table's era as it kept it, or null for one that is none; a table kept before there were eras is of the era live then.
const keptEra = (v: unknown): Era | null => (v === undefined ? LEGACY_ERA : isEra(v) ? v : null);

export function decodeTable(text: string): Table | null {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  const version = isRecord(raw) && raw.game === GAME ? READS.find((v) => v === raw.v) : undefined;
  if (!isRecord(raw) || version === undefined) return null;
  const { rng, trail } = raw;
  if (!isWhole(rng, 0, UINT) || !isWhole(trail, 0, 999)) return null;
  const slots = keptSlots(raw, version);
  const almanac = readAlmanac(raw.almanac);
  const looks = readLooks(raw.looks);
  const era = keptEra(raw.era);
  if (!slots || !almanac || !looks || era === null) return null;
  return {
    rng,
    era,
    ...slots,
    almanac,
    trail: trailOpen(almanac, trail) ? trail : 0,
    looks,
    week: readWeek(raw.week),
    apart: readApart(raw.apart),
  };
}
