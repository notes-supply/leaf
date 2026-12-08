import { mix } from "@sequoia-leaf/core";
import { rulesVersions } from "@sequoia-leaf/core/build/rules.ts";
import { CARELESS, fondOf, type Habit, planWith, ROLLER, SAVER, SENSIBLE } from "@sequoia-leaf/raid/bot.ts";
import { act } from "@sequoia-leaf/raid/command.ts";
import { GOOD_WITH } from "@sequoia-leaf/raid/content/advice.ts";
import { type BoonId, boonIn } from "@sequoia-leaf/raid/content/boons.ts";
import { available, catalogAt } from "@sequoia-leaf/raid/content/catalog.ts";
import { type FigureId, figureIn, isFigureId } from "@sequoia-leaf/raid/content/figures.ts";
import { FINISHED_IDS, type FinishedId, isFinishedId, itemName } from "@sequoia-leaf/raid/content/items.ts";
import { reachedByFigures } from "@sequoia-leaf/raid/content/reach.ts";
import { holdItem } from "@sequoia-leaf/raid/content/recipes.ts";
import { eraOf, LAST_ERA, RELEASES } from "@sequoia-leaf/raid/content/releases.ts";
import { ROOM_COUNT, ROOMS, TRAILS } from "@sequoia-leaf/raid/content/rooms.ts";
import { isToolId } from "@sequoia-leaf/raid/content/tools.ts";
import { isCalling, isKin, type TraitId, traitIn } from "@sequoia-leaf/raid/content/traits.ts";
import { resolveFight } from "@sequoia-leaf/raid/fight/engine.ts";
import type { FightSetup, FightSummary } from "@sequoia-leaf/raid/fight/types.ts";
import { fightRecord, margin } from "@sequoia-leaf/raid/fought.ts";
import { Tally } from "@sequoia-leaf/raid/rates.ts";
import {
  beginFight,
  endingOf,
  foughtOf,
  picksOf,
  type Run,
  startRun,
  takeTakings,
  traitsNow,
} from "@sequoia-leaf/raid/run.ts";
import { onTrail } from "@sequoia-leaf/raid/way.ts";

const args = process.argv.slice(2);
const asOf = RELEASES.find((r) => `era=${r.id}` === args.find((a) => a.startsWith("era=")));
const ERA = asOf ? eraOf(asOf.id) : LAST_ERA;
// The catalogue these sims play: what is open in that era, never a global list.
const NOW = catalogAt(ERA);
const runs = Number(args[0] ?? 200);
const trail = Number(args[1] ?? 0);
const only = args
  .find((a) => a.startsWith("only="))
  ?.slice(5)
  .split(",");
const rowsTo = args.find((a) => a.startsWith("rows="))?.slice(5);
const sections = new Set(args.slice(2).filter((a) => !a.includes("=")));
const shows = (name: string): boolean => sections.size === 0 || sections.has(name);

const pct = (n: number): string => `${Math.round(n * 100)}%`.padStart(4);
const tallies = <K extends string>(keys: readonly K[]): Map<K, Tally> => new Map(keys.map((k) => [k, new Tally()]));

const EVERY: readonly Habit[] = [
  SENSIBLE,
  SAVER,
  ROLLER,
  ...NOW.ids.traits
    .filter(isKin)
    .filter((t) => reachedByFigures(NOW, t))
    .map(fondOf),
  ...NOW.ids.traits
    .filter(isCalling)
    .filter((t) => reachedByFigures(NOW, t))
    .map(fondOf),
  CARELESS,
];
const HABITS = EVERY.filter((h) => only === undefined || only.includes(h.name));
const trying = (habit: Habit): boolean => !habit.careless;

const byRoom = Array.from({ length: ROOM_COUNT }, () => new Tally());
const byPlan = new Map<string, Tally>();
const byTrait = new Map<string, Tally>();
const EVERYONES = available(NOW, { for: "regular" });
const byFigure = tallies<FigureId>(EVERYONES);
const byFigureStars = new Map<string, Tally>();
const byItem = tallies<FinishedId>(FINISHED_IDS);
const bySuit = new Map<string, { sum: number; n: number }>();
const SUIT_EVERY = 24;
let suitTrials = 0;
function trySuits(setup: FightSetup, base: FightSummary): void {
  const [ours, theirs] = setup.sides;
  const was = margin(base);
  ours.figures.forEach((p, i) => {
    if (!isFigureId(p.kind)) return;
    for (const item of FINISHED_IDS) {
      const held = holdItem(NOW, p, item);
      if ("refused" in held) return;
      const figures = ours.figures.with(i, { ...p, items: held.held });
      const now = margin(resolveFight({ seed: setup.seed, era: setup.era, sides: [{ ...ours, figures }, theirs] }));
      const key = `${p.kind} ${item}`;
      const t = bySuit.get(key) ?? { sum: 0, n: 0 };
      t.sum += now - was;
      t.n++;
      bySuit.set(key, t);
      suitTrials++;
    }
  });
}
const byBoon = tallies<BoonId>(NOW.ids.boons);
const share = new Map<FigureId, { dealt: number; fights: number }>();
const all = new Tally();
let seconds = 0;
let fights = 0;
let dusks = 0;
let draws = 0;
const kept: string[] = [];
const rules = rulesVersions().raid;

interface Tools {
  offered: number;
  taken: number;
  tongs: number;
  whetstone: number;
}
const toolsOf = new Map<string, Tools>();
function planCounting(run: Run, habit: Habit, t: Tools): void {
  planWith(
    run,
    habit,
    (r, c) => {
      if (c.do === "choose") {
        const up = picksOf(r)[0];
        if (up?.kind === "component" && isToolId(up.options[c.option])) t.taken++;
      }
      const done = act(r, c);
      if (done.ok && (c.do === "tongs" || c.do === "whetstone")) t[c.do]++;
      return done;
    },
    { rng: mix(run.seed, 9000 + run.record.length) },
  );
}

interface Line {
  name: string;
  wing1: number;
  wing2: number;
  met: number;
  beat: number;
  rooms: number;
  level: number;
  ends: number[];
}
const lines: Line[] = [];
const started = performance.now();

for (const habit of HABITS) {
  const line: Line = { name: habit.name, wing1: 0, wing2: 0, met: 0, beat: 0, rooms: 0, level: 0, ends: [] };
  const tools: Tools = { offered: 0, taken: 0, tongs: 0, whetstone: 0 };
  toolsOf.set(habit.name, tools);
  for (let i = 0; i < ROOM_COUNT + 1; i++) line.ends.push(0);
  for (let n = 1; n <= runs; n++) {
    const run = startRun(n * 7919 + 13, { era: ERA, way: onTrail(trail) });
    for (let guard = 0; guard < 200 && run.stage.phase !== "over"; guard++) {
      planCounting(run, habit, tools);
      const room = run.room;
      const traits = traitsNow(run).filter((t) => t.step > 0);
      const board = run.board.flatMap((p) => (p ? [p] : []));
      const boons = run.boons.slice();
      const plan = `${String(room + 1).padStart(2)} ${run.foe.who === "The forest" ? run.foe.title : "sparring"}`;
      const begun = beginFight(run);
      if (!begun.ok) break;
      const decided = foughtOf(run);
      if (rowsTo !== undefined && decided && trying(habit)) {
        const at = Date.now();
        kept.push(JSON.stringify({ at, player: `bot:${habit.name}`, rules, ...fightRecord(n, run, decided) }));
      }
      const taken = takeTakings(run);
      if (!taken.ok) break;
      tools.offered += picksOf(run).filter((p) => p.kind === "component" && p.options.some(isToolId)).length;
      const win = taken.fight.result === "win";
      fights++;
      seconds += taken.fight.seconds;
      if (taken.fight.dusk) dusks++;
      if (taken.fight.result === "draw") draws++;
      if (!trying(habit)) continue;
      if (shows("suits") && all.tried % SUIT_EVERY === 0) trySuits(begun.setup, taken.fight);
      all.add(win, room);
      byRoom[room]?.add(win, room);
      const planTally = byPlan.get(plan) ?? new Tally();
      planTally.add(win, room);
      byPlan.set(plan, planTally);
      for (const t of traits) {
        const key = `${t.trait} ${t.step}`;
        const tally = byTrait.get(key) ?? new Tally();
        tally.add(win, room);
        byTrait.set(key, tally);
      }
      const total = taken.fight.units.reduce((sum, u) => sum + (u.side === 0 ? u.dealt : 0), 0);
      for (const p of board) {
        byFigure.get(p.kind)?.add(win, room);
        const key = `${p.kind} ${p.stars}`;
        const tally = byFigureStars.get(key) ?? new Tally();
        tally.add(win, room);
        byFigureStars.set(key, tally);
        for (const item of p.items) if (isFinishedId(item)) byItem.get(item)?.add(win, room);
      }
      for (const u of taken.fight.units) {
        if (u.side !== 0 || u.summoned || total <= 0) continue;
        const kind = EVERYONES.find((id) => id === u.kind);
        if (!kind) continue;
        const s = share.get(kind) ?? { dealt: 0, fights: 0 };
        s.dealt += u.dealt / total;
        s.fights++;
        share.set(kind, s);
      }
      for (const boon of boons) byBoon.get(boon)?.add(win, room);
    }
    const cleared = new Set(run.record.filter((r) => r.result === "win").map((r) => r.room)).size;
    const furthest = run.record.reduce((most, r) => Math.max(most, r.room), 0);
    if (furthest >= 5) line.wing1++;
    if (furthest >= 10) line.wing2++;
    if (furthest >= ROOM_COUNT - 1) line.met++;
    if (endingOf(run) === "won") line.beat++;
    line.rooms += cleared;
    line.level += run.level;
    const end = endingOf(run) === "won" ? ROOM_COUNT : furthest;
    line.ends[end] = (line.ends[end] ?? 0) + 1;
  }
  lines.push(line);
}

const took = (performance.now() - started) / 1000;
console.log(
  `${TRAILS[trail]?.name ?? "?"}: ${runs} runs for each of ${HABITS.length} habits, ${fights} fights in ${took.toFixed(1)}s ` +
    `(${Math.round(fights / took)} fights a second, shopping included).\n`,
);

if (shows("habits")) {
  console.log(
    "habit         left wing 1  left wing 2  met last boss  beat it  rooms won  level   where it ended (room 1..15, then won)",
  );
  for (const l of lines) {
    console.log(
      `${l.name.padEnd(13)} ${pct(l.wing1 / runs).padStart(10)} ${pct(l.wing2 / runs).padStart(12)} ${pct(l.met / runs).padStart(14)} ${pct(
        l.beat / runs,
      ).padStart(8)} ${(l.rooms / runs).toFixed(1).padStart(10)} ${(l.level / runs).toFixed(1).padStart(6)}   ${l.ends
        .map((n) => String(Math.round((n / runs) * 100)).padStart(3))
        .join("")}`,
    );
  }
  console.log("");
}
if (shows("rooms")) {
  console.log("Rooms won, by room, for every habit that is trying:");
  console.log(
    byRoom
      .map((t, i) => `${String(i + 1).padStart(2)} ${(ROOMS[i]?.kind ?? "").padEnd(7)} ${pct(t.rate)}  (${t.tried})`)
      .join("\n"),
  );
  console.log("\nAnd by what was waiting:");
  for (const [plan, t] of [...byPlan.entries()].toSorted((a, b) => a[0].localeCompare(b[0]))) {
    console.log(`${plan.padEnd(34)} ${pct(t.rate)}  (${t.tried})`);
  }
  console.log("");
}
if (shows("fights")) {
  console.log(
    `Fights: ${(seconds / Math.max(1, fights)).toFixed(1)}s long on average; dusk fell in ${pct(dusks / Math.max(1, fights))}; draws ${pct(
      draws / Math.max(1, fights),
    )}. Fights won by those trying: ${pct(all.rate)}.\n`,
  );
}
const roomRates = byRoom.map((t) => t.rate);
const lean = (t: Tally): number => t.rate - t.expected(roomRates);
const signed = (n: number): string => `${n >= 0 ? "+" : ""}${Math.round(n * 100)}`.padStart(4);
function table(title: string, rows: [string, Tally, string][]): void {
  console.log(
    `${title}: fights won with it, how that differs from the same rooms without regard to it, and how often seen.`,
  );
  for (const [, t, label] of rows.toSorted((a, b) => lean(b[1]) - lean(a[1]))) {
    if (t.tried === 0) {
      console.log(`  ${label.padEnd(32)}    -         never seen`);
      continue;
    }
    const by = lean(t);
    const mark = t.tried < 80 ? "  (few)" : by > 0.08 ? "  strong" : by < -0.08 ? "  weak" : "";
    console.log(`  ${label.padEnd(32)} ${pct(t.rate)} ${signed(by)}  ${String(t.tried).padStart(6)} fights${mark}`);
  }
  console.log("");
}
if (shows("traits")) {
  const rows: [string, Tally, string][] = [];
  for (const trait of NOW.ids.traits) {
    for (let step = 1; step <= traitIn(NOW, trait).steps.length; step++) {
      const key = `${trait} ${step}`;
      const id: TraitId = trait;
      rows.push([
        key,
        byTrait.get(key) ?? new Tally(),
        `${traitIn(NOW, id).name} ${traitIn(NOW, id).steps[step - 1] ?? ""}`,
      ]);
    }
  }
  table("Traits switched on", rows);
}
if (shows("figures")) {
  table(
    "Figures fielded",
    EVERYONES.map((id): [FigureId, Tally, string] => {
      const s = share.get(id);
      const dealt = s && s.fights > 0 ? ` deals ${pct(s.dealt / s.fights).trim()}` : "";
      return [id, byFigure.get(id) ?? new Tally(), `${figureIn(NOW, id).tier} ${figureIn(NOW, id).name}${dealt}`];
    }),
  );
  if (sections.has("stars")) {
    table(
      "Figures by stars",
      [...byFigureStars.entries()].map(([key, t]): [string, Tally, string] => [key, t, key]),
    );
  }
}
if (shows("items")) {
  table(
    "Finished items held",
    FINISHED_IDS.map((id): [FinishedId, Tally, string] => [id, byItem.get(id) ?? new Tally(), itemName(NOW, id)]),
  );
  table(
    "Boons held",
    NOW.ids.boons.map((id): [BoonId, Tally, string] => [id, byBoon.get(id) ?? new Tally(), boonIn(NOW, id).name]),
  );
}
const points = (n: number): string => (Number.isNaN(n) ? "?" : `${n >= 0 ? "+" : ""}${n.toFixed(1)}`);
if (shows("suits")) {
  console.log(
    `What one more finished item does for each figure, in ${suitTrials} fights played again (every ${SUIT_EVERY}th fight, ` +
      "each figure given each item): points of health left on the figure's side over the other, the same fight without it.",
  );
  console.log("The three a card recommends are named; * marks one among that figure's three worst.");
  const gain = (id: FigureId, item: FinishedId): number => {
    const t = bySuit.get(`${id} ${item}`);
    return t && t.n > 0 ? (t.sum / t.n) * 100 : Number.NaN;
  };
  let clashes = 0;
  for (const id of EVERYONES) {
    const ranked = FINISHED_IDS.filter((item) => !Number.isNaN(gain(id, item))).toSorted(
      (a, b) => gain(id, a) - gain(id, b),
    );
    const worst = ranked.slice(0, 3);
    const best = ranked.slice(-3).toReversed();
    const n = bySuit.get(`${id} ${FINISHED_IDS[0]}`)?.n ?? 0;
    const named = GOOD_WITH[id].map((item) => {
      const clash = worst.includes(item);
      if (clash) clashes++;
      return `${itemName(NOW, item)} ${points(gain(id, item))}${clash ? " *" : ""}`;
    });
    const list = (items: readonly FinishedId[]): string =>
      items.map((item) => `${itemName(NOW, item)} ${points(gain(id, item))}`).join(", ");
    console.log(`  ${figureIn(NOW, id).name} (${n} fights)`);
    console.log(`      good with: ${named.join(", ")}`);
    console.log(`      best: ${list(best)}; worst: ${list(worst)}`);
  }
  console.log(`\n${clashes} recommended item${clashes === 1 ? "" : "s"} among a figure's three worst.\n`);
}
if (shows("tools")) {
  console.log("Tools, a run on average: picks that offered one, taken, and used (Tongs, Whetstone).");
  for (const [name, t] of toolsOf) {
    const each = (n: number): string => (n / runs).toFixed(2).padStart(6);
    console.log(
      `  ${name.padEnd(13)} offered ${each(t.offered)}  taken ${each(t.taken)}  Tongs ${each(t.tongs)}  Whetstone ${each(t.whetstone)}`,
    );
  }
  console.log("");
}
if (rowsTo !== undefined) {
  await Bun.write(rowsTo, kept.map((row) => `${row}\n`).join(""));
  console.log(`${kept.length} fights written to ${rowsTo}.`);
}
