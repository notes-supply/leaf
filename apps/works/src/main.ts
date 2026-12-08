/**
 * The Works: the yard behind the guild's workshop, where gatherers, belts and machines turn what
 * lies on the forest floor into what the guild has asked for.
 *
 * This file is the stage: it opens the yard, owns the canvas and the loop, and joins the parts
 * together. The rules are `@sequoia-leaf/factory`, the picture in `scene.ts` and `art/`, what the
 * member does in `tools.ts` and `input.ts`, and everything that sits over the yard in `ui/`.
 *
 * Opened with `?of=<player>`, it is a visit to that player's yard (`S.visiting`): the same yard,
 * with nothing to act with, no lessons or letters, and nothing told to the town. Opened by a review
 * page with a yard of its own (`S.alone`, `review/bench.ts`), it opens nothing from Leaf.
 *
 * A review page works it from outside through its `Page` (`review/handles.ts` puts `window.works`
 * on it); nothing here reaches `review/`.
 */

import { ALL_ITEMS, ITEM_INFO, power } from "@sequoia-leaf/factory";
import { callLine, openLeaf } from "@sequoia-leaf/kit/call.ts";
import { el, unit } from "@sequoia-leaf/kit/dom.ts";
import { onFrameShortfall } from "@sequoia-leaf/kit/frame-report.ts";
import { keepLeaf, pageCard, serverCard, shutCard, troubleCard } from "@sequoia-leaf/kit/live.ts";
import { outside as onLeaf } from "@sequoia-leaf/kit/net.ts";
import { paced } from "@sequoia-leaf/kit/pace.ts";
import { askPerson } from "@sequoia-leaf/kit/person.ts";
import type { Trouble } from "@sequoia-leaf/kit/play.ts";
import { here } from "@sequoia-leaf/kit/presence.ts";
import { failedToOpen, report } from "@sequoia-leaf/kit/report.ts";
import { type Scope, scope } from "@sequoia-leaf/kit/scope.ts";
import { fromTown, leaveByGate, tell } from "@sequoia-leaf/kit/shell.ts";
import { fontsReady } from "@sequoia-leaf/kit/text.ts";
import { must, type Pt } from "@sequoia-leaf/kit/util.ts";

import { stepFlights, stepWalkers } from "./actors.ts";
import { noteArrivals } from "./arrivals.ts";
import { TILE } from "./art/belts.ts";
import { type Art, openArt } from "./art/index.ts";
import { isBare } from "./bare.ts";
import { cameToBuild } from "./came.ts";
import { ease, inset, inView, look, lowerResolution, pan, resize, restPicture, setZoom, zoomSteps } from "./camera.ts";
import { cameraOver, openPlace } from "./come-out.ts";
import { stepComing, waiting } from "./coming.ts";
import { countryside } from "./countryside.ts";
import { atTheGate, callers, handOver, onNews, yardFirsts } from "./events.ts";
import { goOut, outHooks, outside, restingAt } from "./figure/out.ts";
import { arrive, onTheWay } from "./figure/you.ts";
import { farAheadUntil } from "./floor-help.ts";
import { floorShown } from "./floor.ts";
import { updateFx } from "./fx.ts";
import { homeAsked, offerHome } from "./home/offer.ts";
import { initInput, inputHooks, pointInFrame, stepInput } from "./input.ts";
import { stepMapCard } from "./map-press.ts";
import { countryFar } from "./map/country.ts";
import { opening } from "./opened.ts";
import { firstGround } from "./opening.ts";
import { openPicture, picture, stage } from "./picture.ts";
import { stepClearing } from "./plots.ts";
import { drawYard, wipe } from "./scene.ts";
import { offerWhereYouStand, settling } from "./settle.ts";
import { murmur, yardSfx } from "./sound.ts";
import { lap, spent } from "./spent.ts";
import { builds, S } from "./state.ts";
import { aTurn, inSteps } from "./steps.ts";
import { stepRound } from "./stills/neighbours.ts";
import { NO_LESSONS, type Nudge, stepLessons } from "./teach.ts";
import { cancel, keepAim } from "./tools.ts";
import { initBoard } from "./ui/board.ts";
import { followCards, initCard, keepCardBeside, refreshCard } from "./ui/card.ts";
import { coversMoved, shows } from "./ui/covers.ts";
import { initDock, refreshDock } from "./ui/dock.ts";
import { placeFeed } from "./ui/feed-place.ts";
import { initHud, myYard, refreshHud, sheetFloor } from "./ui/hud.ts";
import { letters } from "./ui/letter.ts";
import { feed, initNotes, tickNotes } from "./ui/notes.ts";
import { initPanels, panelHooks, refreshPanel } from "./ui/panels.ts";
import { $ } from "./ui/parts.ts";
import { placeTick } from "./ui/place-card.ts";
import { measureAgain, measureRung, rungHooks } from "./ui/rungs.ts";
import { startSettings } from "./ui/settings.ts";
import { viewHooks } from "./ui/views.ts";
import { rungAhead } from "./under.ts";
import { rememberView } from "./view-choice.ts";
import { selfDriving } from "./view-ground.ts";
import { openWandering, wander } from "./wander.ts";
import { drawWords } from "./words.ts";
import {
  gate,
  keepScreen,
  keepZoom,
  leadAt,
  leaveRoom,
  onRefused,
  openYard,
  runYard,
  screen,
  zoomKept,
} from "./yard.ts";
import { stepYours, yoursHooks } from "./yours.ts";

/** What the page says where no Leaf answers: the yard is the guild's server's. */
const NEEDS_LEAF = "The Works needs the guild's server.";
/** What the page says where Leaf gave no word on the home of somebody come out by Guild Town's gate. */
const NO_WORD = "The guild's server did not answer";
/** What the page says in the yard's place where the browser cannot draw it. */
const NO_CANVAS = "This browser cannot draw the yard.";

function refreshAll(): void {
  // What is aimed is said over the dock: of the yard as it is.
  keepAim();
  refreshHud();
  refreshDock();
  refreshPanel();
  refreshCard();
  // A place's card on the map says how far it is again (`ui/place-card.ts`).
  placeTick();
}

/** The parts whose size `measure` reads: it reads them again whenever one of them changes size. */
const MEASURED = ["top", "side", "books", "dock", "hand", "track", "visit", "study", "walk", "abroad"] as const;

/**
 * How much of the screen the interface covers, so the camera can keep the yard clear of it. Each
 * part is read only once what places it has been written: the order in hand hangs from the top bar
 * (`--toph`), or folded on a phone is in it; the research hangs from the order (`--trackb`), the line
 * over the dock from the dock. A part that only moves changes no size, and no observer would measure
 * it again.
 */
function measure(): void {
  // What stands over the map is read again when next asked (`ui/covers.ts`).
  coversMoved();
  // Every box read first, then what changed written: a read after a write would lay the page out again.
  const read = sheetsRead();
  const root = document.documentElement.style;
  let changed = false;
  for (const [name, value] of Object.entries(read.props)) {
    if (measured.get(name) === value) continue;
    measured.set(name, value);
    root.setProperty(name, value);
    changed = true;
  }
  Object.assign(inset, read.inset);
  // Keep an active Replace? confirmation slot in view when rotating between portrait and landscape strips.
  $("hand").querySelector(".place.asking")?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  // What stands where the page's properties say is read again after the next frame is drawn, the page laid out by then.
  if (changed) measureAgain();
  // The corner feed, at the far rungs clear of what covers the map (`ui/feed-place.ts`).
  placeFeed();
}

/** The page's properties as `measure` last wrote them: each written only when it changed. */
const measured = new Map<string, string>();

/** The bars round the screen, read: the top bar, the side column, what stands down the sides, the key, the dock. */
function barsRead(): { top: DOMRect; dock: DOMRect; bars: Record<string, string> } {
  const top = $("top").getBoundingClientRect();
  // How far the side column reaches in from the screen's right edge, in one column or two: on an
  // upright phone the way out, the gear and the books (`#side`), on a phone on its side the books
  // alone, whichever stands fixed down the side. What stands beside it keeps clear of it.
  const column = [$("side"), $("books")].find((e) => getComputedStyle(e).position === "fixed") ?? $("books");
  // Where what stands down the sides ends (the way out and the gear; the rung bar): a sheet at the foot,
  // the books stepped back, runs under them and stops there.
  const sides = [...$("corner").children, ...document.querySelectorAll("nav.rungs:not([hidden])")];
  const dock = $("dock").getBoundingClientRect();
  return {
    top,
    dock,
    bars: {
      "--toph": `${Math.round(top.bottom)}px`,
      "--sidew": `${Math.round(window.innerWidth - column.getBoundingClientRect().left)}px`,
      "--sideb": `${Math.round(Math.max(0, ...sides.map((e) => e.getBoundingClientRect().bottom)))}px`,
      // The key to the outlines over the country's bar at the Town rung: a sheet at the foot stands over it (`index.html`).
      "--keyh": `${Math.round(document.querySelector(".outline-key")?.getBoundingClientRect().height ?? 0)}px`,
      "--dockh": `${Math.round(dock.height)}px`,
      // The line over the dock is as wide as it: unrounded, so that their edges meet.
      "--dockw": `${dock.width}px`,
    },
  };
}

/** What hangs under the top bar and along the bottom, read, with the bars (`barsRead`): the page's properties and what the interface leaves clear (`inset`). */
function sheetsRead(): { props: Record<string, string>; inset: { top: number; bottom: number } } {
  const { top, dock, bars } = barsRead();
  // Under the top bar: the order in hand, or in a visit whose yard it is.
  const track = $(S.visiting ? "visit" : "track").getBoundingClientRect();
  // The research being studied hangs under the order in hand, when it is there.
  const study = $("study").hidden ? track : $("study").getBoundingClientRect();
  const handEl = $("hand");
  const hand = handEl.getBoundingClientRect();
  // A finger's card stops above the line over the dock (or the dock, in a visit; out of the gate, the
  // country's bar: `sheetFloor`), and on a phone below what hangs under the top bar: the order in hand,
  // the research, a walk's bar (`index.html`).
  const floor = sheetFloor(hand, dock);
  const abroad = $("abroad");
  const walk = $("walk").getBoundingClientRect();
  // On a narrow screen the order in hand runs the width of it, and the yard is clear only below. What
  // is not shown covers nothing: beyond the yard's rungs, and with no yard here, the building steps
  // back (`body.far`, `body.yardless`), along the bottom the country's bar alone, so Back to you puts
  // you in the middle of what you see.
  const narrow = shown($(S.visiting ? "visit" : "track")) && track.width > window.innerWidth * 0.6;
  const bottom = shown(handEl) ? hand.top : shown(abroad) ? abroad.getBoundingClientRect().top : window.innerHeight;
  return {
    props: {
      ...bars,
      "--trackb": `${Math.round(track.bottom)}px`,
      "--handh": `${Math.round(hand.height)}px`,
      "--handt": `${Math.round(hand.top)}px`,
      "--sheet-floor": `${Math.round(window.innerHeight - floor)}px`,
      // The country's bar, which the key to the outlines stands over on a phone (`ui/outline-key.ts`).
      "--abroadh": `${Math.round(abroad.getBoundingClientRect().height)}px`,
      "--sheet-top": `${Math.round(Math.max(top.bottom, track.bottom, study.bottom, walk.bottom))}px`,
    },
    inset: {
      top: narrow ? Math.max(top.bottom, track.bottom, study.bottom) : top.bottom,
      // A visit has nothing along the bottom.
      bottom: S.visiting ? 0 : Math.max(0, window.innerHeight - bottom),
    },
  };
}

/** Whether a part of the interface shows: not hidden, laid out, and not made invisible by its style or its parents'. */
const shown = (e: HTMLElement): boolean => shows(e, (x) => getComputedStyle(x).visibility);

// The building stepping back beyond the yard's rungs, or forward again, changes what covers the screen.
rungHooks.changed = measure;

/**
 * Says a nudge beside the part of the interface it is about (a book's button, the grades over the
 * toolbar, a tool's slot), its tail on that part; or puts it away, where the nudge is about a tile
 * of the yard or the part is not on the page just now.
 */
function coach(n: Nudge | null): void {
  const box = $("coach");
  const part = n?.part;
  const at =
    part === "tier" || part === "research"
      ? document.querySelector(`#books [data-book="${part}"]`)
      : part === "grades"
        ? document.querySelector("#hand .grades")
        : part === "tool" && n && typeof n.tool === "number"
          ? document.querySelector(`#dock [data-tool="${n.tool}"]`)
          : part === "ways"
            ? document.querySelector(".k-info .ways")
            : null;
  if (!n || !(at instanceof HTMLElement) || at.hidden || S.panel !== null) {
    box.hidden = true;
    return;
  }
  if (box.textContent !== n.text) box.textContent = n.text;
  box.hidden = false;
  const r = at.getBoundingClientRect();
  const b = box.getBoundingClientRect();
  // Under what is at the top of the page, over what is at the bottom; over a card's ways, whose buttons are under them.
  const below = part !== "ways" && r.top < window.innerHeight / 2;
  const x = Math.round(Math.min(Math.max(8, r.left + r.width / 2 - b.width / 2), window.innerWidth - b.width - 8));
  const y = Math.round(below ? r.bottom + 10 : r.top - b.height - 10);
  box.classList.toggle("below", below);
  box.classList.toggle("on-card", part === "ways");
  box.style.transform = `translate(${x}px, ${y}px)`;
  box.style.setProperty("--tail", `${Math.round(r.left + r.width / 2 - x - 6)}px`);
}

/** The middle of the depot, in the yard's pixels: where the camera starts. */
const home = (): Pt => ({ x: S.world.land.depot[0] * TILE + 8, y: S.world.land.depot[1] * TILE + 8 });

/** Keeps how the member had the screen. */
const keepSettings = (): void => {
  keepZoom(screen, wander.square, zoomSteps());
  keepScreen();
};

/** Walking on into Guild Town's doorway on the square (`figure/out.ts`): back to the town, in by its gate. */
outHooks.toTown = (): void => {
  keepSettings();
  leaveByGate();
};

/** Keeping how the member had the screen as the page goes, and telling the town where they are. */
function keepAsYouGo(): void {
  fromTown((msg) => {
    if (msg.town !== "closing") return;
    // The town says where the member is from here: nothing more from the yard, in case it would come after.
    here(null);
    keepSettings();
  });
  window.addEventListener("pagehide", keepSettings);
  if (!S.alone) {
    here("works");
    // In the town, the town says when the member's Leaf changes; opened on its own, the yard listens itself.
    keepLeaf();
  }
  // A phone may take back what the graphics card keeps while the page is put away: the picture says
  // so itself (`scene.ts`), and only then is the ground painted again.
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") keepSettings();
  });
}

/** The card for why the yard cannot go on; for nothing to visit, with the way to the member's own yard. */
function card(why: Trouble): void {
  if (why === "nothing") pageCard("No yard to visit", "They have not started one yet.", "My yard", myYard);
  else troubleCard(why);
}

/**
 * Who the member is (their id and name), once the yard is open from Leaf; or nothing, with the card
 * that says why it is not. In a Discord call, the page's line says where the member is.
 */
async function opened(params: URLSearchParams): Promise<{ id: string; name: string } | null> {
  const where = await openLeaf("works");
  if (where === null) return null;
  if (where.mode === "shut") {
    shutCard(where.why);
    return null;
  }
  if (where.mode !== "live") {
    serverCard(NEEDS_LEAF);
    return null;
  }
  const { me } = where;
  const of = params.get("of");
  if (of !== null && of !== me.id) S.visiting = { id: of, name: "Someone" };
  document.body.classList.toggle("visiting", S.visiting !== null);
  // By Guild Town's gate with no home, no yard of yours opens (`wander.ts`): opening it would start one;
  // with no word from Leaf on the home, nothing opens, and the page says so.
  const way = S.visiting === null ? await openWandering(params.get("at")) : "yard";
  if (way === "unknown") {
    pageCard(NO_WORD, "Nothing was opened. Try again in a moment.", "Try again", () => onLeaf.reload());
    return null;
  }
  if (way === "country") {
    callLine(scope(), () => "In the country");
    return me;
  }
  // In a visit, the owner's name is asked of Leaf meanwhile.
  const [trouble, owner] = await Promise.all([openYard(me.id, card), S.visiting && askPerson(S.visiting.id)]);
  if (trouble) {
    failedToOpen(trouble);
    card(trouble);
    return null;
  }
  if (S.visiting && owner) S.visiting.name = owner.name;
  callLine(scope(), () => "In the Works");
  return me;
}

/** Says in the yard's place that the browser cannot draw it: the page does not open, or (its graphics card back and refusing to draw) draws no more. */
function cannotDraw(): null {
  document.body.append(el("p", "k-plaque", { id: "nodraw", text: NO_CANVAS }));
  return null;
}

function paceDrawing(frame: (now: number, dt: number) => void, art: Art): void {
  const sc = scope();
  // Lowered only when the card is what frames waited on (`frame-report.ts`).
  onFrameShortfall(sc, lowerResolution, () => stage.on?.p.behind ?? null);
  const loop = paced(sc, (now, dt, resting) => {
    // While the page becomes a yard on its site (`settle.ts`), the last frame holds.
    if (settling.on) return;
    if (stage.on && stage.on.p.scale > 1) stage.on.p.recover();
    restPicture(resting);
    frame(now, dt);
    opening.firstFrame ??= performance.now();
    // The yard you build in is the one of yours you come to rest on (`yours.ts`).
    stepYours(art, restingAt());
    // Round a yard on its site, near: the land in view asked for, and the neighbours held still (far, the map asks, `map/country.ts`).
    if (S.view.z >= 1) stepRound(now);
    // What a frame does after it is drawn is its own work too, counted by part (`spent.ts`): your yards and the yard's round, then the far map's made ahead.
    // A yard on its site waiting for its country: the gate's word, and you out into the country once its land outside is in.
    stepComing();
    // A place's card on the map: what it says now, beside its place as the map moves (`map-press.ts`).
    stepMapCard();
    // What a rung changed over the map, read after the frame is drawn, the page laid out by then (`tellRung`).
    measureRung();
    lap("round");
    // What the far map makes once (its pictures, the capital's names), and with the trap called the first far picture, made ahead in one share of the frame's time: never in the frame that first shows them.
    // One budget with the floor's painting ahead, never less than its own least; none while the way back in waits (`farAheadUntil`).
    const until = farAheadUntil(now);
    // The far maps are asked for once what a player needs first has come: the near view's land and its ground.
    // Nothing of what you see outstanding: the view's land in, and none of it left unpainted (the window round it may still be painting ahead).
    const nearIn = countryside()?.nearIn === true && floorShown();
    if (nearIn) opening.nearIn ??= performance.now();
    if (until !== null) countryFar.now?.ahead(until, nearIn);
    if (until !== null && stage.on) rungAhead(stage.on.p, until);
    lap("ahead");
  });
  // A drive of yours you watch is you at the page (`pace.ts`): no rest under it while the window is yours.
  loop.watch(selfDriving);
  loop.wake();
}

// Coming to build in another yard of yours lets go of what was held of the one left (`came.ts`).
yoursHooks.crossed = cameToBuild;

function fallback(reason: string, renderer: string): void {
  report("error", `painter 2d: ${reason}${renderer ? " · " + renderer : ""}`);
}

/**
 * The 2D interface and art also need a canvas when the yard itself uses WebGL. The art is painted a
 * few milliseconds at a time, and the picture opened in a task of its own (`steps.ts`).
 */
async function openDrawing(params: URLSearchParams, held: Scope, me: { readonly id: string; readonly name: string }) {
  const canvas = must(document.querySelector<HTMLCanvasElement>("#words"), "canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const art = await openArt(S.world.land, held);
  // The yard on its site drawn first, or the country waited for (`come-out.ts`, `openPlace`).
  const { alone, sited, country } = await openPlace(art, me, held);
  const ground = country?.ground ?? sited?.ground ?? null;
  if (ground) art.ground = ground;
  // With no yard here the page is in the country's room from the first (`figure/out.ts`); a yard on its site goes into it as you come out.
  if (country && !S.visiting && !S.alone) leaveRoom();
  await aTurn(held);

  // The yard's picture, shown small and enlarged by the page; over it, the words, which also take every press.
  rememberView(params.get("view"));
  const options = { force2d: params.get("painter") === "2d", fallback };
  // A yard alone's ground; in the country the camera works out the country's bounds itself, as the page's places move.
  // Asked again whenever the picture is opened again: in the country once it is the page's (as you come out of a yard drawn first, or at once).
  const camera = (c: HTMLCanvasElement): void => cameraOver(c, art.ground.bounds, countryside() !== null, alone);
  if (!openPicture(scope(), options, camera, cannotDraw, wipe)) return null;
  document.body.prepend(picture.canvas);
  return { art, canvas, ctx };
}

/** Everything over the yard, put up in three tasks, the browser given a turn between (`steps.ts`). */
async function openInterface(art: Art, me: string, canvas: HTMLCanvasElement, held: Scope): Promise<void> {
  // While Leaf's yard is being what is under way is put away and no press or key goes on.
  gate(cancel);
  initNotes();
  initPanels(art);
  initBoard(me);
  initCard(art);
  await aTurn(held);
  initHud(startSettings(scope(), refreshAll).gear());
  // While the country is open, a yard on the guild land is offered a home (`home/offer.ts`); with no yard here, where you stand (`settle.ts`).
  offerHome();
  initDock(art);
  await aTurn(held);
  initInput(canvas);
}

async function boot(): Promise<Page | null> {
  await fontsReady();
  const params = new URLSearchParams(location.search);
  // Who the member is, and then the yard as Leaf has it. Without Leaf there is no yard, unless a
  // review page handed one in.
  const me = S.alone ? { id: "", name: "" } : await opened(params);
  if (!me) return null;
  const held = scope();
  const drawing = await openDrawing(params, held, me);
  if (!drawing) return cannotDraw();
  const { art, canvas, ctx } = drawing;
  canvas.addEventListener("contextrestored", wipe);
  let wordPx = 2;

  await openInterface(art, me.id, canvas, held);
  panelHooks.handOver = (order): void => {
    handOver(order);
    refreshAll();
  };
  panelHooks.changed = refreshAll;
  inputHooks.caller = (order): void => {
    handOver(order);
    refreshAll();
  };
  const letter = letters(scope());
  Object.assign(inputHooks, { letter: () => letter.putAway(), reading: () => letter.reading() });
  // The yard's sheet goes to a place at once, so that a card can sit beside the piece there.
  viewHooks.look = (x, y): void => look(x, y, true);
  followCards(pan);

  function fit(): void {
    measure();
    resize();
    const dpr = window.devicePixelRatio || 1;
    const cw = Math.max(1, Math.round(window.innerWidth * dpr));
    const ch = Math.max(1, Math.round(window.innerHeight * dpr));
    if (canvas.width !== cw) canvas.width = cw;
    if (canvas.height !== ch) canvas.height = ch;
    // The usual text size; on a sharp screen, the size the kit gives second lines.
    wordPx = Math.max(1, Math.round(unit() * dpr * (dpr >= 2 ? 0.75 : 1)));
  }

  // By Guild Town's gate the country's zoom, else the yard's: each as kept, and neither the other's.
  setZoom(zoomKept(screen, wander.square));
  fit();
  // The dock's height is only known once it has been laid out with its tools in it.
  measure();
  if (!(!waiting() && goOut(me, art.ground, wander)) && !arrive(me, art.ground)) look(home().x, home().y, true);
  held.on(window, "resize", fit);
  // The dock grows a row when the story opens more tools than fit: everything over it moves up. All
  // that one layout resized is measured once.
  held.observe(MEASURED.map($), "size", measure);

  // ---------- the clock ----------

  onRefused((said) => feed(said, "coral"));

  /** What the depot had taken in a moment ago, to hear each thing arrive. */
  let heard = Float64Array.from(S.world.depot);
  let arriveAt = 0;
  function arrivals(): void {
    const w = S.world;
    for (const k of ALL_ITEMS) {
      const n = w.depot[k] ?? 0;
      if (n > (heard[k] ?? 0) && S.t > arriveAt) {
        arriveAt = S.t + 0.11;
        yardSfx.arrive(ITEM_INFO[k]?.step ?? 0);
      }
      heard[k] = n;
    }
  }

  /** When the lessons were last moved on, and where they stand (`teach.ts`). */
  let nudgeAt = 0;
  let lessons = NO_LESSONS;
  function nudges(): void {
    if (S.t < nudgeAt) return;
    nudgeAt = S.t + 0.4;
    const step = stepLessons(lessons, S.world, new Set(screen.taught), {
      t: S.t,
      // One thing at a time: while a home is asked of a new member, the lesson waits.
      hidden: letter.reading() || S.visiting !== null || isBare() || outside() || homeAsked(),
      finger: S.finger,
      looking: { picked: S.picked, hand: builds(S.tool) ? S.tool : null },
    });
    lessons = step.lessons;
    screen.taught.push(...step.taken);
    const n = step.show;
    S.nudge = n;
    // The first lessons bring their place into view the first time each is said, never while you are on your
    // way anywhere: said once per step, walked away from, the tip waits where it is (`stepLessons`' `begun`).
    const bring = n && step.fresh && n.lasting && S.world.done.length === 0 && !onTheWay();
    if (bring && !inView(n.x * TILE + 8, n.y * TILE + 8)) look(n.x * TILE + 8, n.y * TILE - 8);
    // About a part of the interface, it is said beside that part; about a tile, over the tile.
    coach(n?.part === undefined ? null : n);
  }

  let slow = 0;
  /** How far into its next tick a yard held still is shown. */
  let heldLead = 0;
  /** A moment of the screen: `now`, the page's clock, runs the yard on to Leaf's tick; without it only the screen moves. */
  function advance(dt: number, now: number | null): void {
    S.t += dt;
    if (now !== null) {
      const news = runYard(now);
      // What reached the depot is counted from its books, a row each second of the yard's clock.
      noteArrivals(S.world);
      // Leaf worked the yard on while nobody watched: its letter says what it did, to its owner.
      if (S.world.away && !letter.reading() && !S.visiting) letter.show(S.world.away, refreshAll);
      // What a visited yard does is its owner's news: the visitor's purse and town are not told.
      if (news.length > 0 && !S.visiting) {
        onNews(news);
        refreshAll();
      }
    }
    stepWalkers(dt);
    stepFlights(dt);
    updateFx(dt);
    stepClearing();
    ease(dt);
    stepInput(dt);
    arrivals();
    nudges();
    tickNotes(dt);
    const p = power(S.world);
    murmur(S.t, Math.min(1, p.demand / 45) * p.pace);
    slow -= dt;
    if (slow > 0) return;
    slow = 0.25;
    if (!S.visiting) yardFirsts();
    atTheGate(letter.reading());
    refreshAll();
  }

  function draw(now: number): void {
    // A window carried to a screen with another pixel ratio is not always told it was resized.
    if ((window.devicePixelRatio || 1) !== S.view.dpr) fit();
    // What is aimed is drawn of the yard as it is: worked out again if the yard or the purse has changed under it.
    pointInFrame();
    keepAim();
    keepCardBeside();
    // The frame's beginning: one start for all that is made ahead in it, the floor's and the far map's (`aheadUntil`).
    drawYard(art, { lead: S.held ? heldLead : leadAt(now), pace: power(S.world).pace }, now);
    drawWords(ctx, wordPx, inset.top * S.view.dpr);
    lap("words");
  }

  // With `?meter` in the address, a corner says how the screen is keeping up: the frames a second
  // it reaches, the longest of the last second, and the milliseconds of a frame's work by part
  // (`until free` is how long after the frame's work the page next gets a turn: the browser's own
  // work on the frame, and anything else it had waiting).
  const meter = params.has("meter") ? document.body.appendChild(document.createElement("pre")) : null;
  const after = meter ? new MessageChannel() : null;
  if (meter && after) {
    meter.id = "meter";
    meter.className = "k-plaque k-s";
    spent.on = true;
    after.port1.addEventListener("message", () => lap("until free"));
    after.port1.start();
  }
  let metered = { at: performance.now(), frames: 0, longest: 0, last: performance.now() };
  function count(now: number): void {
    if (!meter || !after) return;
    after.port2.postMessage(0);
    metered.frames++;
    metered.longest = Math.max(metered.longest, now - metered.last);
    metered.last = now;
    if (now - metered.at < 1000) return;
    const { frames } = metered;
    meter.textContent = [
      `${Math.round((frames * 1000) / (now - metered.at))} frames a second`,
      `longest ${metered.longest.toFixed(1)} ms`,
      ...Object.entries(spent.ms).map(([part, ms]) => `${part} ${(ms / frames).toFixed(2)}`),
    ].join("\n");
    metered = { at: now, frames: 0, longest: 0, last: now };
    spent.ms = {};
  }

  let told = false;
  /** A frame, as often as the kit paces them (`pace.ts`): each the screen shows while the member is at the page, a few a second while not. Behind the chooser, which covers it all (`home/chooser.ts`), nothing is drawn. */
  function frame(now: number, dt: number): void {
    count(now);
    lap();
    if (!S.held) advance(dt, now);
    lap("page");
    if (!document.body.classList.contains("choosing")) draw(now);
    if (told) return;
    told = true;
    tell({ town: "ready" });
  }

  keepAsYouGo();

  // The ground the first frame shows is painted first, a step at a time.
  await aTurn(held);
  await inSteps(firstGround(art), held);
  callers();
  refreshAll();
  paceDrawing(frame, art);
  /** A yard was put in place of the one the page had: the depot's sounds and the lessons begin again from it (with these taken). */
  function restaged(lessonsTaken: string[] | null): void {
    heard = Float64Array.from(S.world.depot);
    if (lessonsTaken) screen.taught = lessonsTaken;
    lessons = NO_LESSONS;
    nudgeAt = 0;
  }
  // With no yard here, a free home site may be taken where you stand, and the page becomes a yard on it.
  offerWhereYouStand({ me: me.id, art, held, trouble: card, done: () => restaged(null) });

  return {
    advance,
    draw,
    refresh: refreshAll,
    hold(on, lead = 0, at) {
      S.held = on;
      heldLead = lead;
      if (at !== undefined) S.t = at;
    },
    get lead() {
      return heldLead;
    },
    restaged,
    nudged: () => lessons.said?.id ?? null,
  };
}

/**
 * The page, once it is open: what a review page (`review/`) works it with from outside. Nothing in
 * this folder reaches any review page.
 */
export interface Page {
  /** A moment of the screen: with `now`, the page's clock, the yard is run on to Leaf's tick too. */
  advance(dt: number, now: number | null): void;
  draw(now: number): void;
  /** Everything over the yard brought up to date. */
  refresh(): void;
  /** Stops the screen running the yard on, showing it `lead` of the way into its next tick, the screen's clock at `at`. */
  hold(on: boolean, lead?: number, at?: number): void;
  /** How far into its next tick a yard held still is shown. */
  readonly lead: number;
  /** A yard was put in place of the copy from outside: the depot's sounds and the lessons begin again from it (with these taken). */
  restaged(lessonsTaken: string[] | null): void;
  /** The nudge being said, by its id. */
  nudged(): string | null;
}

/** The page as it opens: its `Page`, or nothing when it did not open (no Leaf, signed out, a visit to nobody). */
export const page: Promise<Page | null> = boot();
