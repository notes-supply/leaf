import { el, icon } from "@sequoia-leaf/kit/dom.ts";
import { GOLD, LEAF } from "@sequoia-leaf/kit/palette.ts";
import { type Scope, scope } from "@sequoia-leaf/kit/scope.ts";
import { leave, tell } from "@sequoia-leaf/kit/shell.ts";
import {
  type AcornsWhy,
  catalogOf,
  endingOf,
  foughtOf,
  picksOf,
  type RaidNote,
  slotOf,
  specOf,
  startOf,
  type TraitId,
  traitIn,
  type Way,
} from "@sequoia-leaf/raid";

import { glyphPic } from "./art/icons.ts";
import { endFight, fightOn, setSpeed, skipFight, startFight } from "./fightview.ts";
import { clearFx, fly, forgetLater, later, say } from "./fx.ts";
import { BOARD_W } from "./geometry.ts";
import { planning, unpick } from "./hand.ts";
import type { Speed } from "./keep.ts";
import { streakName } from "./logic.ts";
import { cheer, clearPawns, pawns, syncPawns } from "./pawns.ts";
import { cachedSummary, precheckFight } from "./resolve-cache.ts";
import { arrive, arrived, watchersCheer } from "./scene.ts";
import { endedIn, type Playback, type Screen } from "./screen.ts";
import { signal } from "./signals.ts";
import { snd } from "./sounds.ts";
import { boardSpot } from "./stage.ts";
import {
  ask,
  catalogFor,
  changed,
  doNow,
  go,
  LIVE,
  onScreen,
  playSlot,
  prefsChanged,
  S,
  type Slot,
  tableNow,
} from "./state.ts";
import { acorns } from "./ui/cards.ts";
import { closeSheet, openSheet, sheetTaking, sheetUp, type Taking } from "./ui/fightsheet.ts";
import { forgetTable, wakeChip } from "./ui/table.ts";

const MIDDLE = { x: BOARD_W / 2, y: 64 };
const flowState: { life: Scope | null; seq: number } = { life: null, seq: 0 };
const flowLife = (): Scope => {
  flowState.life ??= scope();
  return flowState.life;
};

function cancelPrepared(): void {
  flowState.seq++;
}

export function enterRun(): void {
  cancelPrepared();
  go({ e: "sit", ...tableNow() });
}

interface EntryGuard {
  readonly seq: number;
  readonly slot: Slot;
  readonly runs: number;
  readonly screenAt: Screen["at"];
  readonly seat: typeof LIVE.seat;
}

const beginGuard = (): EntryGuard => ({
  seq: ++flowState.seq,
  slot: S.slot,
  runs: S.runs,
  screenAt: S.screen.at,
  seat: LIVE.seat,
});

const stillCurrent = (g: EntryGuard): boolean =>
  g.seq === flowState.seq &&
  S.slot === g.slot &&
  S.runs === g.runs &&
  S.screen.at === g.screenAt &&
  LIVE.seat === g.seat;

async function sitPrepared(): Promise<void> {
  const guard = beginGuard();
  const now = tableNow();
  const fought = now.run ? foughtOf(now.run) : null;
  if (fought && !cachedSummary(fought.setup)) {
    await precheckFight(fought.setup, flowLife());
    if (!stillCurrent(guard)) return;
    const latest = tableNow();
    if (!latest.run || foughtOf(latest.run)?.setup !== fought.setup) return;
  }
  enterRun();
}

export function sitDown(slot: Slot): void {
  playSlot(slot);
  void sitPrepared();
}

export async function startOn(way: Way): Promise<boolean> {
  const did = await ask(startOf(way), document.getElementById("start"));
  if (!did?.ok) return false;
  sitDown(slotOf(way));
  return true;
}

export function watchAgain(slot: Slot): void {
  cancelPrepared();
  playSlot(slot);
  const setup = tableNow().run?.last ?? null;
  if (!setup || cachedSummary(setup)) {
    go({ e: "watch", ...tableNow() });
    return;
  }
  const guard = beginGuard();
  void (async () => {
    await precheckFight(setup, flowLife());
    if (!stillCurrent(guard) || tableNow().run?.last !== setup) return;
    go({ e: "watch", ...tableNow() });
  })();
}

export function toFront(): void {
  cancelPrepared();
  go({ e: "front" });
}

export async function goHome(slot: Slot = S.slot): Promise<void> {
  cancelPrepared();
  playSlot(slot);
  if (!S.run || S.run.stage.phase === "over") return;
  unpick();
  const did = await ask({ do: "abandon" });
  const ended = did?.ok ? endedIn(did.notes) : null;
  if (ended) {
    cancelPrepared();
    go({ e: "ended", ended });
  }
}

export function leaveTable(): void {
  leave();
}

export async function doRustle(): Promise<void> {
  if (!planning()) return;
  unpick();
  if ((await ask({ do: "rustle" }, document.getElementById("rustle")))?.ok) snd.rustle();
}
export function doHold(): void {
  if (!planning() || !S.run) return;
  const done = doNow({ do: "hold", on: !S.run.held });
  const note = done?.ok ? done.notes[0] : undefined;
  if (note?.t === "held") snd.hold(note.on);
}
export function doLevelUp(): void {
  if (!planning()) return;
  const done = doNow({ do: "xp" });
  if (!done?.ok) return;
  if (done.notes.some((n) => n.t === "level")) {
    snd.level();
    const level = S.run?.level ?? 0;
    say(MIDDLE.x, MIDDLE.y + 30, `Level ${level}: field one more`, LEAF, { big: true, ttl: 1.4 });
  } else snd.xp();
}
export function doSpeed(s: Speed): void {
  S.prefs.speed = s;
  setSpeed(s);
  prefsChanged();
}

export function traitOn(trait: TraitId, step: number): void {
  const run = S.run;
  if (!run) return;
  snd.trait(step);
  cheer(run, trait);
  later(0, () => wakeChip(trait));
  say(
    MIDDLE.x,
    MIDDLE.y + 22,
    `${traitIn(catalogOf(run), trait).name} is on${step > 1 ? `, step ${step}` : ""}`,
    GOLD[2],
    { ttl: 1.3 },
  );
}

export async function setOut(): Promise<void> {
  if (!planning()) return;
  unpick();
  const guard = beginGuard();
  if ((await ask({ do: "fight" }, document.getElementById("setout")))?.ok) {
    if (!stillCurrent(guard)) return;
    await sitPrepared();
  }
}

export function doSkip(): void {
  if (S.screen.at === "fight" && fightOn()) skipFight();
}

export function carryOn(): void {
  if (S.screen.at !== "after" || !S.screen.takings.notes) return;
  snd.tap();
  go({ e: "carry", ...tableNow() });
}

export function lookBack(): void {
  const s = S.screen;
  if (s.at === "plan" && (s.looking || (S.run?.last && picksOf(S.run).length === 0))) go({ e: "look" });
}

function acted(before: Screen, now: Screen): void {
  const run = S.run;
  const away = before.at === "front" || before.at === "over";
  if (away && now.at !== "front" && now.at !== "over" && run) {
    forgetTable();
    clearPawns();
    clearFx();
    syncPawns(run, true);
  }
  if (before.at === "after" && now.at !== "after") forgetLater();
  if (now.at !== "fight" && now.at !== "after") endFight();
  if (now.at === "fight" && !(before.at === "fight" && before.play.key === now.play.key)) played(now.play);
  const sheet = now.at === "after" && now.takings.notes ? "after" : now.at === "plan" && now.looking ? "again" : null;
  if (sheetUp() !== sheet) {
    if (sheet === "again") openSheet("again");
    else if (sheet === null) closeSheet(before.at === "plan");
  }
  if (now.at === "plan" && before.at !== "plan" && run) {
    unpick();
    syncPawns(run, true);
    if (!arrived(run)) arrive(run);
  }
  if (now.at === "front" || now.at === "over") {
    unpick();
    clearFx();
  }
  changed();
  if (now.at === "after" && now.takings.notes && !(before.at === "after" && before.takings.notes))
    counting(now.takings.notes, now.play);
}
onScreen((before, now) => {
  if (before.at !== now.at) cancelPrepared();
  if (typeof document !== "undefined") acted(before, now);
});

// Plays a fight new to the screen, as Leaf decided it; one these rules would play otherwise is only ended.
function played(play: Playback): void {
  unpick();
  if (play.kept) startFight(play.fought.setup, S.prefs.speed, S.looks.bases, () => go({ e: "played", key: play.key }));
  else go({ e: "played", key: play.key });
}

const WHY: Readonly<Record<AcornsWhy, string>> = {
  room: "The room",
  win: "For winning",
  interest: "Savings",
  gnomes: "The gnomes found",
  streak: "Streak",
  windfall: "Windfall",
};
const whyName = (why: AcornsWhy): string => (why === "streak" && S.run ? streakName(S.run.streak) : WHY[why]);

function takingOf(note: RaidNote, levels: boolean): Taking | null {
  if (note.t === "resolve") {
    const change = `${note.change > 0 ? "+" : ""}${note.change}`;
    return ["Health", el("b", note.change > 0 ? "k-leafy" : "k-coral", {}, icon("heart"), change)];
  }
  if (note.t === "fed") return ["Greg has eaten something.", ""];
  if (note.t === "acorns") return [whyName(note.why), acorns(`+${note.amount}`)];
  if (note.t === "xp") return levels ? null : ["XP", el("b", "k-leafy", { text: `+${note.gained}` })];
  if (note.t === "level") return ["Level up", el("b", "k-leafy", { text: `Level ${note.level}` })];
  return null;
}

function counting(notes: readonly RaidNote[], play: Playback): void {
  signal("fought");
  const levels = notes.some((n) => n.t === "level");
  const lines = notes.map((note) => takingOf(note, levels));
  openSheet(
    "after",
    { setup: play.fought.setup, outcome: play.fought.outcome, kept: play.kept },
    lines.filter((line) => line !== null),
  );
  const result = notes.find((n) => n.t === "result");
  const won = result?.t === "result" && result.result === "win";
  const ended = endedIn(notes);
  if (ended && endingOf(ended.run) === "won")
    tell({ town: "news", text: "A little raid cleared: The Crab Nobody Counted has been counted.", tone: "gold" });
  else if (won && play.boss)
    tell({
      town: "news",
      text: `${specOf(catalogFor(S.run), play.boss).name} was seen off at the stump, room ${play.room + 1}.`,
      tone: "gold",
    });
  let t = 0.1;
  let line = 0;
  notes.forEach((note, i) => {
    later(t, () => go({ e: "count", upTo: i + 1 }));
    t = count(note, t, lines[i] ? line++ : -1);
  });
  later(t + 0.5, () => {
    go({ e: "counted" });
    signal("counted");
  });
}

const purse = (): { x: number; y: number } => boardSpot(document.getElementById("acorns")) ?? MIDDLE;

function count(note: RaidNote, at: number, line: number): number {
  if (note.t === "result") {
    {
      const text = note.result === "win" ? "Room won!" : note.result === "loss" ? "Room lost." : "A draw.";
      const col = note.result === "win" ? GOLD[2] : note.result === "loss" ? "#e67967" : "#cdb6d8";
      later(at, () => {
        say(MIDDLE.x, MIDDLE.y - 6, text, col, { big: true, ttl: 2 });
        if (note.result === "win") {
          snd.win();
          watchersCheer();
        } else if (note.result === "loss") snd.loss();
        else snd.draw();
      });
      return at + 0.6;
    }
  }
  if (note.t === "resolve") {
    {
      later(at, () => {
        sheetTaking(line);
        snd.resolve();
        const spot = boardSpot(document.getElementById("resolve"));
        if (spot)
          say(
            spot.x,
            spot.y + 16,
            `${note.change > 0 ? "+" : ""}${note.change} health`,
            note.change > 0 ? LEAF : "#e67967",
            { ttl: 1.4, rise: -6 },
          );
      });
      return at + 0.45;
    }
  }
  if (note.t === "fed") {
    {
      const p = pawns.get(note.piece);
      later(at, () => {
        sheetTaking(line);
        if (p) say(p.x, p.y - 22, "Greg has eaten something.", LEAF, { ttl: 1.4 });
      });
      return at + 0.3;
    }
  }
  if (note.t === "acorns") {
    {
      const slow = note.why === "interest";
      const each = slow ? 0.16 : 0.08;
      later(at, () => {
        sheetTaking(line);
        say(MIDDLE.x, MIDDLE.y + 12, `${whyName(note.why)} +${note.amount}`, GOLD[2], { ttl: 1.1 });
        const to = purse();
        const from = slow ? { x: to.x - 4, y: to.y - 30 } : MIDDLE;
        for (let i = 0; i < note.amount; i++) {
          fly(glyphPic("acorn"), { x: from.x + (slow ? i * 3 : (i % 3) * 6 - 6), y: from.y }, to, {
            delay: i * each,
            dur: slow ? 0.3 : 0.45,
            arc: slow ? 10 : 18,
            land: () => {
              snd.acorn(i);
              signal("acorn", 1);
              go({ e: "landed" });
            },
          });
        }
      });
      return at + 0.4 + note.amount * each;
    }
  }
  if (note.t === "xp") {
    {
      if (line < 0) return at;
      later(at, () => {
        sheetTaking(line);
        snd.xp();
      });
      return at + 0.25;
    }
  }
  if (note.t === "level") {
    {
      later(at, () => {
        sheetTaking(line);
        snd.level();
        say(MIDDLE.x, MIDDLE.y + 30, `Level ${note.level}: field one more`, LEAF, { big: true, ttl: 1.6 });
      });
      return at + 0.5;
    }
  }
  return note.t === "over" ? at + 0.9 : at;
}
