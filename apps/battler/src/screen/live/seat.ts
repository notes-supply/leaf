import { el, icon } from "@sequoia-leaf/kit/dom.ts";
import { GOLD, LEAF } from "@sequoia-leaf/kit/palette.ts";
import { balance } from "@sequoia-leaf/kit/purse.ts";
import type { Scope } from "@sequoia-leaf/kit/scope.ts";
import { foughtOf } from "@sequoia-leaf/raid";
import type { SittingView } from "@sequoia-leaf/raid/sitting/view.ts";

import { glyph } from "../art/icons.ts";
import { say } from "../fx.ts";
import { BOARD_W } from "../geometry.ts";
import { unpick } from "../hand.ts";
import { RAID_KEYS } from "../keymap.ts";
import { clearPawns, syncPawns } from "../pawns.ts";
import { cachedSummary, precheckFight } from "../resolve-cache.ts";
import { arrive, arrived } from "../scene.ts";
import { playbackKey, type Screen } from "../screen.ts";
import { ownFirst } from "../sides.ts";
import { snd } from "../sounds.ts";
import { changed, go, onScreen, refuse, S } from "../state.ts";
import { pic } from "../ui/cards.ts";
import { forgetScout, toast } from "../ui/table.ts";
import {
  bannerUp,
  buildHud,
  hideBanner,
  markTable,
  renderPlayers,
  renderSay,
  renderTracker,
  showBanner,
} from "./hud.ts";
import { buildPanels, hidePaper, paperUp, showEnd, showOut } from "./panels.ts";
import { playerRows, scoutable, turnOf } from "./reads.ts";
import { buildRing, hideRing, ringHeard, ringMiddle } from "./ring.ts";
import { stageBegan } from "./rounds.ts";
import {
  atLiveTable,
  doneWithTable,
  FIGHT_FIRST,
  fightBegins,
  liveLine,
  liveView,
  mineOf,
  onDone,
  onLineGone,
  onSeatView,
  paidFor,
  readyUp,
  scoutAt,
  scouting,
  shownRun,
  sitAt,
  stepBack,
  takeFromRing,
  watchedFight,
} from "./seated.ts";

export interface LiveAsks {
  closePages: () => void;
  redrawFront: () => void;
  frontUp: () => boolean;
}

const L: {
  asks: LiveAsks | null;
  scope: Scope | null;
  told: Set<"out" | "end">;
  coinsAt: number | null;
  choosing: boolean;
  ready: HTMLButtonElement | null;
  readAt: number;
  scouted: boolean;
  pendingFight: string;
  pendingSeq: number;
} = {
  asks: null,
  scope: null,
  told: new Set(),
  coinsAt: null,
  choosing: false,
  ready: null,
  readAt: 0,
  scouted: false,
  pendingFight: "",
  pendingSeq: 0,
};

function cancelPendingFight(): void {
  L.pendingFight = "";
  L.pendingSeq++;
}

function take(offer: number): void {
  if (takeFromRing(offer)?.ok) snd.tap();
}

function buildReady(): void {
  const button = el(
    "button",
    "k-btn",
    {
      id: "live-ready",
      type: "button",
      "aria-pressed": "false",
      onclick: () => {
        if (readyUp(button.getAttribute("aria-pressed") !== "true")?.ok) snd.tap();
      },
    },
    pic(glyph("swords")),
    "Ready",
  );
  document.getElementById("plan")?.append(button);
  L.ready = button;
}
function renderReady(view: SittingView): void {
  const button = L.ready;
  if (!button) return;
  const you = view.you;
  const on = view.stage.at === "plan" && you !== null && view.stage.ready.includes(you);
  if (button.getAttribute("aria-pressed") === String(on)) return;
  button.setAttribute("aria-pressed", String(on));
  button.classList.toggle("down", on);
  button.replaceChildren(on ? icon("check") : pic(glyph("swords")), "Ready");
}

function sayTurn(view: SittingView, now: number): void {
  if (bannerUp()) return;
  const choosing = turnOf(view, now).at === "choosing";
  if (choosing && !L.choosing) {
    const at = ringMiddle();
    say(at.x, at.y, "Your turn", GOLD[2], { big: true, ttl: 1.6 });
    snd.choose();
  }
  L.choosing = choosing;
}

const MIDDLE = { x: BOARD_W / 2, y: 84 };

function sayPaid(view: SittingView): void {
  const paid = paidFor(view);
  if (!paid) return;
  const { result } = paid;
  const [head, ...rest] = paid.lines;
  if (head) say(MIDDLE.x, MIDDLE.y - 6, head, result === "win" ? GOLD[2] : "#e67967", { big: true, ttl: 2 });
  rest.forEach((line, i) => say(MIDDLE.x, MIDDLE.y + 14 + i * 12, line, LEAF, { ttl: 2.2 }));
  if (result === "win") snd.win();
  else if (result === "loss") snd.loss();
  else if (result === "draw") snd.draw();
}

function layAfresh(view: SittingView): void {
  const run = shownRun(view);
  if (!run) return;
  unpick();
  forgetScout();
  if (S.screen.at === "after" && scouting() !== null) go({ e: "sit", run, runs: S.runs });
  S.run = run;
  clearPawns();
  syncPawns(run, true);
  L.scouted = scouting() !== null;
  document.body.toggleAttribute("data-scouting", L.scouted);
  renderPlayers(view);
  changed();
}

function scoutTo(seat: number | null): void {
  const view = liveView();
  if (!view || !atLiveTable()) return;
  if (seat !== null && seat !== view.you && view.stage.at === "fight" && !scoutable(view)) return refuse(FIGHT_FIRST);
  if (!scoutAt(seat === scouting() ? null : seat)) return;
  if (scouting() === null) snd.close();
  else snd.tap();
  layAfresh(view);
}

const overTable = (e: KeyboardEvent): boolean =>
  document.getElementById("modal")?.hidden === false ||
  (e.target instanceof Element && e.target.closest("[role=dialog]") !== null);

function scoutKey(e: KeyboardEvent): void {
  const view = liveView();
  const pressed = RAID_KEYS.of(e);
  if (!view || !pressed || pressed.again || !atLiveTable() || overTable(e)) return;
  if (pressed.id === "scout") {
    const row = playerRows(view)[pressed.nth];
    if (!row) return;
    e.preventDefault();
    scoutTo(row.seat);
  } else if ((pressed.id === "home" || pressed.id === "back") && scouting() !== null) {
    e.preventDefault();
    scoutTo(null);
  }
}

const playingNow = (screen: Screen, key: string): boolean =>
  (screen.at === "fight" || screen.at === "after") && screen.play.key === key;

function readyLiveFight(key: string): { cur: SittingView; run: NonNullable<ReturnType<typeof shownRun>> } | null {
  const cur = liveView();
  const run = cur ? shownRun(cur) : null;
  const fought = cur?.stage.at === "fight" && mineOf(cur)?.place === null && cur.run ? foughtOf(cur.run) : null;
  if (!cur || !run || !cur.run || !fought) return null;
  return playbackKey(cur.run, fought, S.runs) === key && !playingNow(S.screen, key) ? { cur, run } : null;
}

function startLiveFight(
  view: SittingView,
  run: NonNullable<ReturnType<typeof shownRun>>,
  key: string,
  setup: NonNullable<ReturnType<typeof foughtOf>>["setup"],
): void {
  if (cachedSummary(setup) || !L.scope) {
    cancelPendingFight();
    fightBegins(view);
    go({ e: "sit", run, runs: S.runs });
    return;
  }
  if (L.pendingFight === key) return;
  const life = L.scope;
  const seq = ++L.pendingSeq;
  L.pendingFight = key;
  void (async () => {
    await precheckFight(setup, life);
    if (L.pendingSeq !== seq || L.pendingFight !== key || !atLiveTable()) return;
    L.pendingFight = "";
    const ready = readyLiveFight(key);
    if (!ready) return;
    fightBegins(ready.cur);
    go({ e: "sit", run: ready.run, runs: S.runs });
  })();
}

function stageTable(view: SittingView, was: SittingView): void {
  const mine = mineOf(view);
  const run = shownRun(view);
  if (!mine || !run) return;
  const fought = view.stage.at === "fight" && mine.place === null ? foughtOf(run) : null;
  if (fought) {
    const key = playbackKey(run, fought, S.runs);
    if (playingNow(S.screen, key)) return;
    startLiveFight(view, run, key, fought.setup);
    return;
  }
  cancelPendingFight();
  if (view.stage.at !== "fight") sayPaid(view);
  if (S.screen.at === "fight" || S.screen.at === "after") return go({ e: "sit", run, runs: S.runs });
  S.run = run;
  if (view.stage.at === "plan" && (was.stage.at !== "plan" || was.room !== view.room) && !arrived(run)) arrive(run);
  changed();
}

function papers(view: SittingView): void {
  const mine = mineOf(view);
  if (!mine) return;
  const gained = L.coinsAt === null ? null : balance().coins - L.coinsAt;
  if (mine.place !== null && mine.place !== 1 && !L.told.has("out")) {
    L.told.add("out");
    showOut(view, gained);
  } else if (view.stage.at === "over" && !L.told.has("end") && paperUp() !== "out") {
    L.told.add("end");
    showEnd(view, gained);
  }
}

function renderLive(view: SittingView, was: SittingView | null): void {
  const now = liveLine()?.now() ?? 0;
  renderTracker(view, now);
  renderSay(view, now);
  renderPlayers(view);
  ringHeard(view, was);
  renderReady(view);
  sayTurn(view, now);
  const mine = mineOf(view);
  markTable(
    view.stage.at === "over" ? "over" : mine?.place != null ? "out" : view.stage.at === "open" ? "plan" : view.stage.at,
  );
}

function heard(view: SittingView, was: SittingView): void {
  if (atLiveTable()) {
    if (!mineOf(view)) return stepBack();
    if (L.scouted !== (scouting() !== null)) layAfresh(view);
    stageTable(view, was);
    if (stageBegan(view, was)) showBanner(view);
    renderLive(view, was);
    papers(view);
  } else if (was.stage.at === "open" && view.stage.at !== "open" && mineOf(view)) {
    if (L.asks?.frontUp()) enterTable(true);
    else toast("Your live table has started. Carry on from the front page.", "gold");
  } else L.asks?.redrawFront();
}

export function enterTable(started = false): void {
  const line = liveLine();
  if (!line || !sitAt()) return;
  L.coinsAt ??= balance().coins;
  L.asks?.closePages();
  const run = shownRun(line.view);
  const fought = line.view.stage.at === "fight" && line.view.run ? foughtOf(line.view.run) : null;
  if (run && line.view.run && fought && !cachedSummary(fought.setup) && L.scope) {
    startLiveFight(line.view, run, playbackKey(line.view.run, fought, S.runs), fought.setup);
  } else {
    go({ e: "sit", run, runs: S.runs });
  }
  if (started) showBanner(line.view);
  renderLive(line.view, null);
  papers(line.view);
}

function steppedAway(): void {
  cancelPendingFight();
  ownFirst();
  markTable(null);
  hidePaper();
  hideBanner();
  scoutAt(null);
  L.scouted = false;
  document.body.removeAttribute("data-scouting");
  hideRing();
  L.choosing = false;
}

export function openLive(scope: Scope, asks: LiveAsks): void {
  L.asks = asks;
  L.scope = scope;
  buildHud(scope, { view: liveView, scouting, scout: scoutTo });
  buildReady();
  buildRing({
    take,
    view: liveView,
    now: () => liveLine()?.now() ?? 0,
    up: atLiveTable,
  });
  buildPanels({
    watch: () => {
      hidePaper();
      snd.close();
      const view = liveView();
      if (view) papers(view);
    },
    done: () => doneWithTable(),
  });
  const live = (): boolean => !scope.closed && L.scope === scope;
  onSeatView((view, was) => {
    if (live()) heard(view, was);
  });
  onLineGone((why) => {
    if (live()) toast(why === "signedout" ? "You are signed out." : "That table is gone.");
  });
  onDone(() => {
    if (!live()) return;
    cancelPendingFight();
    L.told = new Set();
    L.coinsAt = null;
  });
  onScreen((before, now) => {
    if (!live()) return;
    if (now.at === "front" && (before.at !== "front" || L.pendingFight !== "")) steppedAway();
    if (atLiveTable() && before.at === "fight" && now.at === "after") watchedFight();
  });
  scope.on(window, "keydown", scoutKey, { capture: true });
  scope.every(250, () => {
    const view = liveView();
    const line = liveLine();
    const now = line?.now() ?? 0;
    if (!view || !line || !atLiveTable()) return;
    renderTracker(view, now);
    renderSay(view, now);
    sayTurn(view, now);
    const scouted = scouting();
    if (scouted !== null && view.seats[scouted]?.who.is === "member" && now - L.readAt >= 1000) {
      L.readAt = now;
      line.read();
    }
  });
}
