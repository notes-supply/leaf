import { nameOf } from "@sequoia-leaf/figures/sprites.ts";
import { openLeaf } from "@sequoia-leaf/kit/call.ts";
import { refresh, settle } from "@sequoia-leaf/kit/card.ts";
import { LAUNCH } from "@sequoia-leaf/kit/launch.ts";
import { keepLeaf, serverCard, shutCard, troubleCard } from "@sequoia-leaf/kit/live.ts";
import { readMirrors } from "@sequoia-leaf/kit/mirrors.ts";
import { here } from "@sequoia-leaf/kit/presence.ts";
import { failedToOpen } from "@sequoia-leaf/kit/report.ts";
import { type Scope, scope } from "@sequoia-leaf/kit/scope.ts";
import { fromTown, tell } from "@sequoia-leaf/kit/shell.ts";
import { fontsReady } from "@sequoia-leaf/kit/text.ts";
import { must } from "@sequoia-leaf/kit/util.ts";
import type { RaidNote, Way } from "@sequoia-leaf/raid";

import { openCallLine } from "./screen/call/line.ts";
import { onTraitWoke } from "./screen/fightshow.ts";
import { stepFightView } from "./screen/fightview.ts";
import {
  carryOn,
  doHold,
  doLevelUp,
  doRustle,
  doSkip,
  doSpeed,
  goHome,
  leaveTable,
  lookBack,
  setOut,
  sitDown,
  startOn,
  toFront,
  traitOn,
  watchAgain,
} from "./screen/flow.ts";
import { stepFx } from "./screen/fx.ts";
import { nextTick } from "./screen/gpu.ts";
import { openHand, unpick } from "./screen/hand.ts";
import { joinCall } from "./screen/live/listing.ts";
import { openLive } from "./screen/live/seat.ts";
import { openTables } from "./screen/live/tables.ts";
import { hearNotes, stepPawns, syncPawns } from "./screen/pawns.ts";
import { drawOver, drawScene, hasOver, stepScene, wordsScene } from "./screen/scene.ts";
import { startSettings } from "./screen/settings.ts";
import { snd } from "./screen/sounds.ts";
import * as stage from "./screen/stage.ts";
import { catalogFor, onChange, onHeld, onNotes, onRefused, openTable, S } from "./screen/state.ts";
import { registerCards } from "./screen/ui/cards.ts";
import { onCarry, placeSheet, registerFought } from "./screen/ui/fightsheet.ts";
import { openLight } from "./screen/ui/lit.ts";
import { renderNudge, stepNudge } from "./screen/ui/nudge.ts";
import { meetMember } from "./screen/ui/own.ts";
import { leavePages, openPages, pageOver, pagesClick, pageUp, renderPages, showPage } from "./screen/ui/pages.ts";
import { renderPicks } from "./screen/ui/picks.ts";
import { placeRack } from "./screen/ui/rackfold.ts";
import { placeRule, ruleSign, sayShifted } from "./screen/ui/rulecards.ts";
import { buildTable, placeFoe, renderTable, stepTable, toast, wakeChip } from "./screen/ui/table.ts";

const NEEDS_LEAF = "The table needs the guild's server.";

function openCall(tables: Scope): void {
  if (!LAUNCH) return;
  openCallLine(tables);
  void joinCall(LAUNCH.instance);
}

function closing(): void {
  here(null);
  unpick();
}

const frontUp = (): boolean => pageUp() === "front";
function redrawFront(): void {
  if (frontUp()) renderPages(true);
}

async function setOutOn(way: Way): Promise<void> {
  if (await startOn(way)) showPage(null);
}

function tellFirstThreeStars(notes: readonly RaidNote[]): void {
  for (const note of notes) {
    const first = S.almanac.threeStars.length === 0 && S.run?.seen.threeStars.length === 1;
    if (note.t === "merged" && note.stars === 3 && first)
      tell({
        town: "news",
        text: `A first three-star figure at the stump: ${nameOf(catalogFor(S.run), note.kind)}.`,
        tone: "gold",
      });
  }
}
const STAGE: stage.Hooks = {
  step(dt) {
    stepFx(dt);
    stepPawns();
    stepFightView(dt);
    stepScene(dt);
    stepTable();
    stepNudge();
  },
  draw: drawScene,
  words: wordsScene,
  over: drawOver,
  hasOver,
  resized() {
    placeFoe();
    placeRack(S.run);
    placeRule();
    placeSheet();
    settle();
    renderNudge();
  },
  looks: () => S.looks,
};

function wireTableEvents(): void {
  onNotes((notes) => {
    hearNotes(notes);
    tellFirstThreeStars(notes);
    sayShifted(notes);
  });
  onChange(() => {
    if (S.screen.at === "plan") syncPawns(S.run);
    renderTable();
    renderPicks();
    renderPages();
    renderNudge();
    refresh();
  });
  onRefused((why) => {
    snd.no();
    toast(why);
  });
  onHeld(() => snd.no());
  onTraitWoke((trait) => wakeChip(trait));
}

async function boot(): Promise<void> {
  readMirrors();
  await fontsReady();
  const where = await openLeaf("battler");
  if (where === null) return;
  if (where.mode === "shut") {
    shutCard(where.why);
    return;
  }
  if (where.mode !== "live") {
    serverCard(NEEDS_LEAF);
    return;
  }
  const trouble = await openTable(where.me.id, troubleCard);
  if (trouble) {
    failedToOpen(trouble);
    troubleCard(trouble);
    return;
  }
  const life = scope();
  const menu = startSettings(life, lookBack);
  registerCards();
  registerFought();
  meetMember();
  onCarry(carryOn, lookBack);
  buildTable({
    rustle: () => void doRustle(),
    hold: doHold,
    levelUp: doLevelUp,
    setOut: () => void setOut(),
    speed: doSpeed,
    skipFight: doSkip,
    help: () => showPage("howto"),
    gear: () => menu.gear(),
    frontPage: toFront,
    lastFight: lookBack,
    traitOn,
  });
  document.body.append(ruleSign());
  await nextTick(life);

  openPages({
    carryOn: (slot) => {
      leavePages();
      sitDown(slot);
      if (S.screen.at === "front") renderPages(true);
    },
    watch: (slot) => {
      leavePages();
      watchAgain(slot);
      if (S.screen.at === "front") renderPages(true);
    },
    setOut: (way) => void setOutOn(way),
    goHome: (slot) => void goHome(slot),
    leave: leaveTable,
    gear: () => menu.gear(),
  });
  document.getElementById("modal")?.addEventListener("click", pagesClick);
  openLive(life, { closePages: () => pageOver() && showPage(null), redrawFront, frontUp });
  openTables(life, { id: where.me.id, name: where.me.name }, redrawFront);
  openCall(life);
  wireTableEvents();

  stage.open(STAGE, true);
  openHand(must(document.querySelector<HTMLCanvasElement>("#view"), "the table's canvas"));
  openLight();
  await nextTick(life);

  renderTable();
  renderPicks();
  await nextTick(life);

  renderPages();
  await nextTick(life);

  await stage.warmLayoutSliced(life);
  await nextTick(life);
  stage.begin();

  fromTown((msg) => {
    if (msg.town === "closing") closing();
  });
  here("table");
  keepLeaf();
  tell({ town: "ready" });
}

export const booted: Promise<void> = boot();
