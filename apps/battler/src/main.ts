/**
 * The Little Raid: the guild's board-and-shop auto battler, played with carved figures on a hex
 * board cut into a great stump at the edge of Guild Town.
 *
 * This file only puts the parts together: the rules are `@sequoia-leaf/raid`, the table and
 * everything on it is in `screen/`. The table is Leaf's: the page opens it from the guild's server
 * and sends every move there as a command. Inside the town it says when it is ready, and sends news
 * worth a line in the town's feed. In a Discord call it sits the player at the call's table at once,
 * and says the table's state in one line when Discord shows the call small (`screen/call/`).
 */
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

/** What the page says where no Leaf answers: the table is the guild's server's. */
const NEEDS_LEAF = "The table needs the guild's server.";

/** In a call: the call's table, sat at (or opened) at once, and its line for Discord's small picture. */
function openCall(tables: Scope): void {
  if (!LAUNCH) return;
  openCallLine(tables);
  void joinCall(LAUNCH.instance);
}

/**
 * The town is closing the table: it says where the member is from here, so the table says nothing
 * more of it (in case it would come after); and a pick in hand is put down.
 */
function closing(): void {
  here(null);
  unpick();
}

/** Whether the front page is up, and drawing it again if it is: for the live tables. */
const frontUp = (): boolean => pageUp() === "front";
function redrawFront(): void {
  if (frontUp()) renderPages(true);
}

/** Sets out from the front page, which goes once Leaf has laid the run out: on a trail, or on an endless run. */
async function setOutOn(way: Way): Promise<void> {
  if (await startOn(way)) showPage(null);
}

/** The member's first three-star figure ever is worth a line in the town. */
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
/** What the stage asks of the table each frame: its moving parts, its words, and the looks it is dressed in. */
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
    // The stall growing or shrinking lays the page out again too: a card stays beside its thing.
    settle();
    renderNudge();
  },
  looks: () => S.looks,
};

/** Wires table note, change, refusal, hold, and trait callbacks once during boot. */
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
    // The card that is up says again what its thing is now (and goes, if the thing has gone).
    refresh();
  });
  onRefused((why) => {
    snd.no();
    toast(why);
  });
  // A tap or a drag while Leaf answers a rustle, a pick, setting out or the takings does nothing, and says so.
  onHeld(() => snd.no());
  onTraitWoke((trait) => wakeChip(trait));
}

async function boot(): Promise<void> {
  readMirrors();
  await fontsReady();
  // Who the member is, and then the table as Leaf has it. Without Leaf there is no table.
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
  // Who each banner's people are: their figures are nobody yet until Leaf has said, and as each banner opens.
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
  // The Wilds' rule, while it holds: one line over the table.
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
  // The live tables: the member's own, if they sit at one, and the Versus card's.
  openLive(life, { closePages: () => pageOver() && showPage(null), redrawFront, frontUp });
  openTables(life, { id: where.me.id, name: where.me.name }, redrawFront);
  openCall(life);
  wireTableEvents();

  stage.open(STAGE, true);
  openHand(must(document.querySelector<HTMLCanvasElement>("#view"), "the table's canvas"));
  openLight();
  await nextTick(life);

  // A run in progress is offered again on the front page; nothing starts by itself.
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
  // In the town, the town says when the member's Leaf changes; opened on its own, the table listens itself.
  keepLeaf();
  tell({ town: "ready" });
}

/** The table, opened and ready: what the tours' page (`review/index.html`) waits for before it opens its handle. */
export const booted: Promise<void> = boot();
