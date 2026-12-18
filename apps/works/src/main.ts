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

import { ALL_ITEMS, deckAt, ITEM_INFO, power } from "@sequoia-leaf/factory";
import { callLine, openLeaf } from "@sequoia-leaf/kit/call.ts";
import { el, unit } from "@sequoia-leaf/kit/dom.ts";
import { discardFrameWindow, onFrameShortfall } from "@sequoia-leaf/kit/frame-report.ts";
import { keepLeaf, pageCard, serverCard, shutCard, troubleCard, worldOpen } from "@sequoia-leaf/kit/live.ts";
import { paced } from "@sequoia-leaf/kit/pace.ts";
import { askPerson } from "@sequoia-leaf/kit/person.ts";
import type { Trouble } from "@sequoia-leaf/kit/play.ts";
import { here } from "@sequoia-leaf/kit/presence.ts";
import { failedToOpen, report } from "@sequoia-leaf/kit/report.ts";
import { type Release, type Scope, scope, watchTasks } from "@sequoia-leaf/kit/scope.ts";
import { fromTown, tell } from "@sequoia-leaf/kit/shell.ts";
import { fontsReady } from "@sequoia-leaf/kit/text.ts";
import { must } from "@sequoia-leaf/kit/util.ts";

import { stepFlights, stepWalkers } from "./actors.ts";
import { noteArrivals } from "./arrivals.ts";
import { TILE } from "./art/belts.ts";
import { deckBounds } from "./art/deck.ts";
import { type Art, openArt } from "./art/index.ts";
import { millBounds } from "./art/mill.ts";
import { isBare } from "./bare.ts";
import {
  cameraHooks,
  cardScale,
  ease,
  fitFloor,
  inset,
  inView,
  look,
  lowerResolution,
  mapCentre,
  pan,
  resize,
  rest,
  restPicture,
  setCamera,
  yardZoomSteps,
  zooming,
} from "./camera.ts";
import { city } from "./city/capital.ts";
import { streetLink } from "./city/network.ts";
import { cityDoor } from "./city/visit.ts";
import { askCountry, countryFor, countryShown, fetchCountry, linkTerrain } from "./country-behind.ts";
import { enterHall } from "./country/town-hall.ts";
import { firstHome, homeless, openWorldUi, tickCountry } from "./country/wired.ts";
import { atTheGate, callers, handOver, onNews, parcelArrived, yardFirsts } from "./events.ts";
import { planBytes } from "./far.ts";
import { onTheWay } from "./figure/you.ts";
import { updateFx } from "./fx.ts";
import { groundCache } from "./ground-cache.ts";
import { initCat, placeCat } from "./guide/cat.ts";
import { initInput, inputHooks, pointInFrame, stepInput } from "./input.ts";
import { floorOn, tellFloor } from "./made-ground.ts";
import { opening } from "./opened.ts";
import { activeYard } from "./outposts/active.ts";
import { bindArt } from "./outposts/building.ts";
import { bindYardView } from "./outposts/view.ts";
import { openPicture, picture, stage } from "./picture.ts";
import { paintInDaylight } from "./plan.ts";
import { stepClearing } from "./plots.ts";
import { drawingFor } from "./resolution.ts";
import { drawYard, groundMemory, wipe } from "./scene.ts";
import { murmur, yardSfx } from "./sound.ts";
import { lap, OpeningGap, spent, TIMER_MS, WorksWindow } from "./spent.ts";
import { builds, eyeX, eyeY, S } from "./state.ts";
import { aTurn } from "./steps.ts";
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
import { measureAgain, measureRung, rungHooks } from "./ui/rungs.ts";
import { startSettings } from "./ui/settings.ts";
import { viewHooks } from "./ui/views.ts";
import { rememberView } from "./view-choice.ts";
import { worldBox } from "./view/camera.ts";
import { painterBytes, watchPictures } from "./view/memory.ts";
import { drawWords, forgetWords } from "./words.ts";
import {
  collect,
  drained,
  gate,
  keepScreen,
  keepZoom,
  leadAt,
  onRefused,
  openYard,
  runYard,
  screen,
  waitingForLeaf,
  zoomKept,
} from "./yard.ts";

/** What the page says where no Leaf answers: the yard is the guild's server's. */
const NEEDS_LEAF = "The Works needs the guild's server.";
/** What the page says in the yard's place where the browser cannot draw it. */
const NO_CANVAS = "This browser cannot draw the yard.";

function refreshAll(): void {
  refreshInterface();
}

/** Only a refresh from the running frame advances that frame's clock. */
function refreshInterface(mark?: typeof lap): void {
  // What is aimed is said over the dock: of the yard as it is.
  keepAim();
  mark?.("aim");
  refreshHud();
  mark?.("hud");
  refreshDock();
  mark?.("dock");
  refreshPanel();
  mark?.("panel");
  refreshCard();
  mark?.("card text");
}

/** The parts whose size `measure` reads: it reads them again whenever one of them changes size. */
const MEASURED = [
  "top",
  "purse",
  "power",
  "side",
  "books",
  "dock",
  "hand",
  "track",
  "visit",
  "study",
  "walk",
  "abroad",
] as const;

/**
 * How much of the screen the interface covers, so the camera can keep the yard clear of it. Each
 * part is read only once what places it has been written: the order in hand hangs from the top bar
 * (`--toph`), or folded on a phone is in it; the research hangs from the order (`--trackb`), the line
 * over the dock from the dock. A part that only moves changes no size, and no observer would measure
 * it again.
 */
function measure(): void {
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
  placeCat();
  // Keep an active Replace? confirmation slot in view when rotating between portrait and landscape strips.
  $("hand").querySelector(".place.asking")?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  coversMoved();
  // What stands where the page's properties say is read again after the next frame is drawn, the page laid out by then.
  if (changed) measureAgain();
  // The corner feed: near in clear of the tools, at the far rungs clear of what covers the map (`ui/feed-place.ts`).
  placeFeed();
}

/**
 * The least width, in units, the map's status line is given beside your Coins and power before it goes under them: it
 * stands in the top row, wrapping, wherever a few words fit there, as low on the map as can be (the map is framed below it).
 */
const LINE_BESIDE = 80;

/**
 * Where the side begins from the screen's left: the books and the corner (Map, Back to town, the gear), in their row or
 * down the side, as laid out (the books' slide out of the way on the map not counted). The map's status line keeps to the
 * left of it and below the top bar's panels, so that what the map's line offers to press never stands where the yard's
 * own buttons do: a press there, the map closed, never leaves another button under the mouse (13-12).
 */
function sideLeft(): number {
  const side = $("side").getBoundingClientRect();
  const books = $("books");
  const lefts = [
    ...(side.width > 0 ? [side.left] : []),
    ...[...$("corner").children].flatMap((e) => {
      const r = e.getBoundingClientRect();
      return r.width > 0 ? [r.left] : [];
    }),
    // A fixed column's own place, its slide (a `translate`, `index.html`) not counted; none where the books are no box of
    // their own (an upright phone's side column holds them: `display: contents`).
    ...(books.offsetWidth > 0 && getComputedStyle(books).position === "fixed" ? [books.offsetLeft] : []),
  ];
  return Math.min(window.innerWidth, ...lefts);
}

/** The page's properties as `measure` last wrote them: each written only when it changed. */
const measured = new Map<string, string>();

/** The order, or the name of the yard or room we are visiting. */
function trackStrip(): HTMLElement {
  const visit = $("visit");
  return visit.hidden ? $("track") : visit;
}

/** Power and the folded order sit at the bottom of their row. Give the
 * row enough height to fit whichever part reaches under Redo. */
function gaugeHeight(purse: DOMRect, plaque: DOMRect): number {
  if (window.innerWidth > 659 || window.innerHeight <= 500 || !plaque.width) return 0;
  const keys = document.getElementById("yard-history")?.getBoundingClientRect();
  if (!keys?.width) return 0;
  const u = unit();
  const overhang = keys.bottom - purse.bottom;
  if (plaque.right + 2 * u > keys.left) return Math.max(0, overhang + plaque.height);
  const tile = document.querySelector("#track > .pip:not([hidden])")?.getBoundingClientRect();
  const lip = 4 * u;
  return tile && tile.right + lip > keys.left ? Math.max(0, overhang + lip + tile.height) : 0;
}

/** The bars round the screen, read: the top bar, the side column, what stands down the sides, the key, the dock. */
function barsRead(): { top: DOMRect; dock: DOMRect; column: DOMRect; bars: Record<string, string> } {
  const top = $("top").getBoundingClientRect();
  // How far the side column reaches in from the screen's right edge, in one column or two: on an
  // upright phone the way out, the gear and the books (`#side`), on a phone on its side the books
  // alone, whichever stands fixed down the side. What stands beside it keeps clear of it.
  const column = (
    [$("side"), $("books")].find((e) => getComputedStyle(e).position === "fixed") ?? $("books")
  ).getBoundingClientRect();
  // Where what stands down the sides ends (the way out and the gear; the rung bar): a sheet at the foot,
  // the books stepped back, runs under them and stops there.
  const sides = [...$("corner").children, ...document.querySelectorAll("nav.rungs:not([hidden])")];
  const dock = $("dock").getBoundingClientRect();
  // The map's status line beside your Coins and power while a line of some length fits there, else under them,
  // never behind them (`country.css`: on an upright phone they give way to it).
  const purse = $("purse").getBoundingClientRect();
  const plaque = $("power").getBoundingClientRect();
  const panels = [purse, plaque];
  const panelsRight = Math.max(...panels.map((r) => r.right));
  const side = sideLeft();
  const beside = side - panelsRight >= LINE_BESIDE * unit();
  // Under them; and under what hangs under them (the order in hand, the research) where that runs across the screen (a
  // phone): elsewhere it is a card at the left, and the line's buttons, at its right end, stand clear of it.
  const hung = [trackStrip(), $("study")]
    .filter((e) => !e.hidden)
    .map((e) => e.getBoundingClientRect())
    .filter((r) => r.width > window.innerWidth * 0.6);
  const under = Math.max(...[...panels, ...hung].map((r) => r.bottom));
  return {
    top,
    dock,
    column,
    bars: {
      "--gauge-height": `${Math.ceil(gaugeHeight(purse, plaque))}px`,
      "--linel": `${beside ? Math.round(panelsRight) : 0}px`,
      "--linet": `${beside ? 0 : Math.round(under)}px`,
      "--liner": `${Math.round(window.innerWidth - side)}px`,
      "--toph": `${Math.round(top.bottom)}px`,
      "--sidew": `${Math.round(window.innerWidth - column.left)}px`,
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
function sheetsRead(): {
  props: Record<string, string>;
  inset: { top: number; bottom: number; left: number; right: number };
} {
  const { top, dock, column, bars } = barsRead();
  // Under the top bar: the order in hand, or in a visit whose yard it is.
  const track = trackStrip().getBoundingClientRect();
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
  const narrow = shown(trackStrip()) && track.width > window.innerWidth * 0.6;
  // Beside a small deck the power plaque may hang below the purse, clear of the grid.
  const stacked = (S.world.inside || deckAt(S.site)) && !narrow && track.right < window.innerWidth / 4;
  const roof = stacked ? Math.min(top.bottom, $("purse").getBoundingClientRect().bottom) : top.bottom;
  const bottom = shown(handEl)
    ? hand.top
    : shown(abroad)
      ? abroad.getBoundingClientRect().top
      : S.world.inside && dock.height
        ? dock.top
        : window.innerHeight;
  const besideFloor = (S.world.inside || !!city.walk) && column.bottom > roof && column.left > window.innerWidth * 0.6;
  // On the map, its status line across the top and a card picked on it (`country/country.ts`): docked across the foot
  // on a narrow screen, beside the map on a wide one. The world rests in what they leave free (`camera.ts`).
  const [status, picked] = [".c-status", ".c-dock"].map((q) => {
    const e = document.querySelector<HTMLElement>(`.c-root > ${q}`);
    return e !== null && shown(e) ? e.getBoundingClientRect() : undefined;
  });
  const onMap = document.body.classList.contains("on-map");
  return {
    props: {
      ...bars,
      "--trackb": `${Math.round(track.bottom)}px`,
      "--handh": `${Math.round(hand.height)}px`,
      "--handt": `${Math.round(hand.top)}px`,
      "--message-right": column.bottom > hand.top ? "var(--side)" : "var(--edge)",
      "--sheet-floor": `${Math.round(window.innerHeight - floor)}px`,
      // The country's bar, which the key to the outlines stands over on a phone (`ui/outline-key.ts`).
      "--abroadh": `${Math.round(abroad.getBoundingClientRect().height)}px`,
      // On the map the yard's bars are put away: a finger's card there (a title's accolade) hangs under the map's line.
      "--sheet-top": `${Math.round(onMap ? (across(status) ? (status?.bottom ?? 0) : 0) : Math.max(top.bottom, track.bottom, study.bottom, walk.bottom))}px`,
    },
    inset: {
      top: Math.max(
        narrow ? Math.max(top.bottom, track.bottom, study.bottom) : roof,
        // The map's line, wherever it stands: the world framed below it, so that nothing of the map (a town's sign least
        // of all) is behind it.
        status?.bottom ?? 0,
      ),
      // A visit has nothing along the bottom but the map's card, docked across it on a narrow screen.
      bottom: Math.max(
        0,
        S.visiting ? 0 : window.innerHeight - bottom,
        across(picked) ? window.innerHeight - (picked?.top ?? window.innerHeight) : 0,
      ),
      left: stacked ? track.right : 0,
      right: besideFloor
        ? window.innerWidth - column.left
        : picked !== undefined && !across(picked)
          ? Math.max(0, window.innerWidth - picked.left)
          : 0,
    },
  };
}

/** What the interface covers at each edge (`inset`), in whole CSS pixels, to say whether it changed. */
const covered = (): string => [inset.top, inset.bottom, inset.left, inset.right].map(Math.round).join();

/** Whether a part of the interface (its box, where it shows) spans the screen, as a sheet docked across it does. */
const across = (r: DOMRect | undefined): boolean => r !== undefined && r.width > window.innerWidth * 0.6;

/** Whether a part of the interface shows: not hidden, laid out, and not made invisible by its style or its parents'. */
const shown = (e: HTMLElement): boolean => shows(e, (x) => getComputedStyle(x).visibility);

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
  const hand = $("hand");
  // A grade can sit one row below Build. Keep the hint above the whole
  // strip, between Fika and the column of books, just like a tool hint.
  const overHand = (part === "tool" || part === "grades") && shown(hand);
  const cat = $("cat");
  const ask = cat.querySelector(".ask");
  const left =
    overHand && shown(cat)
      ? Math.max(cat.getBoundingClientRect().right, ask?.getBoundingClientRect().right ?? 0) + 6
      : 8;
  const side = $("side");
  const column = getComputedStyle(side).position === "fixed" ? side : $("books");
  const right =
    overHand && getComputedStyle(column).position === "fixed"
      ? column.getBoundingClientRect().left - 6
      : window.innerWidth - 8;
  box.style.setProperty("--room", `${right - left}px`);
  const b = box.getBoundingClientRect();
  // Under what is at the top of the page, over what is at the bottom; over a card's ways, whose buttons are under them.
  const below = !overHand && part !== "ways" && r.top < window.innerHeight / 2;
  const x = Math.round(Math.min(Math.max(left, r.left + r.width / 2 - b.width / 2), right - b.width));
  const above = overHand ? Math.min(r.top, hand.getBoundingClientRect().top) : r.top;
  const y = Math.round(below ? r.bottom + 10 : above - b.height - 10);
  box.classList.toggle("below", below);
  box.classList.toggle("on-card", part === "ways");
  box.style.transform = `translate(${x}px, ${y}px)`;
  box.style.setProperty("--tail", `${Math.round(Math.max(0, Math.min(b.width - 18, r.left + r.width / 2 - x - 6)))}px`);
}

/** Keeps how the member had the screen. */
const keepSettings = (): void => {
  // Choosing a home, the page stands on the country's map, not the yard: the yard taken there opens at the screen's own
  // size, close in, never at the map's far zoom (the plan, where nothing moves).
  const choosing = firstHome.on || (homeless.on && !homeless.alone);
  if (!deckAt(S.site) && !S.world.inside) keepZoom(screen, false, choosing ? 0 : yardZoomSteps());
  keepScreen();
};

/** Keeping how the member had the screen as the page goes, and telling the town where they are. */
function keepAsYouGo(held: Scope): void {
  fromTown((msg) => {
    if (msg.town !== "closing") return;
    // The town says where the member is from here: nothing more from the yard, in case it would come after.
    here(null);
    keepSettings();
  });
  window.addEventListener("pagehide", keepSettings);
  // A standalone Works page can come back from the browser’s history cache.
  held.on(window, "pageshow", () => activeYard.resume());
  if (!S.alone) {
    here("works");
    // In the town, the town says when the member's Leaf changes; opened on its own, the yard listens itself.
    keepLeaf(feed);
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
  // In a visit, the owner's name is asked of Leaf meanwhile.
  const [trouble, owner] = await Promise.all([
    openYard(me.id, card, {
      room: true,
      unconfirmed: (reload) =>
        pageCard(
          "The Works updated",
          "The server hasn't confirmed your last changes. Check what was saved before you try again.",
          "Check my yard",
          reload,
        ),
    }),
    S.visiting && askPerson(S.visiting.id),
  ]);
  // With the world open, a new member's yard is made only where they take their first home: the page opens on the country.
  if (trouble === "no_yard") {
    firstHome.on = true;
    callLine(scope(), () => "Choosing a home");
    return me;
  }
  if (trouble) {
    failedToOpen(trouble);
    card(trouble);
    return null;
  }
  if (S.visiting && owner) S.visiting.name = owner.name;
  // With the world open, your own yard on no land of its own stands on no site: the page opens on the country to move it.
  homeless.on = worldOpen() && S.visiting === null && S.home.land.id === undefined;
  callLine(scope(), () => "In the Works");
  return me;
}

/** Says in the yard's place that the browser cannot draw it: the page does not open, or (its graphics card back and refusing to draw) draws no more. */
function cannotDraw(): null {
  document.body.append(el("p", "k-plaque", { id: "nodraw", text: NO_CANVAS }));
  return null;
}

function paceDrawing(frame: (now: number, dt: number, hidden: boolean) => void): void {
  const sc = scope();
  const p = stage.on?.p;
  const detail = new WorksWindow(p?.webgl ? drawingFor(p.renderer) : { renderer: "2d", sprites: false, sheets: false });
  spent.window = detail;
  watchTasks(sc, (part, from, to) => detail.between(part, from, to));
  sc.hold(() => {
    if (spent.window === detail) spent.window = null;
  });
  // Use the painter's existing fence for both the report and the resolution decision.
  onFrameShortfall(sc, lowerResolution, () => stage.on?.p.behind ?? null, detail);
  // The first two seconds of frames, for the floor's report (`tellFloor`): the longest gap between two
  // frames' beginnings, and what it went on, the parts (`lap`) of the frame that began it.
  const first = new OpeningGap();
  const measuring = sc.child();
  // Share the opening timer with the frame report while drawing at full pace.
  let stopTimer: Release | undefined;
  const tick = (): void => {
    detail.timer(performance.now());
    if (!measuring.closed) first.timers++;
  };
  const pauseTimer = (): void => {
    stopTimer?.();
    stopTimer = undefined;
  };
  measuring.on(window, "blur", () => {
    first.blurred = true;
  });
  const counting = { was: spent.on, rows: [] as NonNullable<typeof spent.frames> };
  spent.on = true;
  spent.frames ??= counting.rows;
  const loop = paced(sc, (now, dt, resting, entered) => {
    detail.begin(now, entered);
    detail.reached("pace", performance.now());
    const hidden = document.hidden;
    if (resting || hidden) pauseTimer();
    else stopTimer ??= sc.every(TIMER_MS, tick, null);
    if (stage.on && stage.on.p.scale > 1) stage.on.p.recover();
    detail.reached("recover", performance.now());
    // A throttled frame in a hidden tab must not shrink the active picture.
    // Growing it back can block the first visible frame on a new WebGL buffer.
    if (!hidden) restPicture(resting);
    detail.reached("resize", performance.now());
    if (!measuring.closed) first.frame(now, counting.rows.at(-1), resting, hidden, document.hasFocus());
    counting.rows.length = 0;
    frame(now, dt, hidden);
    detail.view(S.view.z * TILE, eyeX(), eyeY(), zooming());
    if (!measuring.closed && now - first.at >= 2000 && stage.on) {
      measuring.close();
      tellFloor(stage.on.p, first.longest, first.parts);
      if (spent.frames === counting.rows) spent.frames = null;
      if (!counting.was) [spent.on, spent.ms] = [false, {}];
    }
    detail.reached("finish", performance.now());
  });
  sc.on(document, "visibilitychange", () => {
    if (document.hidden) {
      first.hidden = true;
      pauseTimer();
    } else {
      // The first frame can arrive before focus, especially inside Town.
      loop.wake();
    }
  });
  loop.wake();
}

function fallback(reason: string, renderer: string): void {
  if (spent.window) {
    discardFrameWindow();
    spent.window.useCanvas();
  }
  report("error", `painter 2d: ${reason}${renderer ? " · " + renderer : ""}`);
}

function plainFallback(program: string, renderer: string): void {
  report(
    "error",
    `Works painter plain: ${program} failed, using the general program${renderer ? " · " + renderer : ""}`,
  );
}

/**
 * The 2D interface and art also need a canvas when the yard itself uses WebGL. The art is painted a
 * few milliseconds at a time, and the picture opened in a task of its own (`steps.ts`).
 */
async function openDrawing(params: URLSearchParams, held: Scope) {
  const canvas = must(document.querySelector<HTMLCanvasElement>("#words"), "canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  held.hold(() => groundCache.clear());
  watchPictures(held, () => {
    const { z, w, h, dpr } = S.view;
    return {
      px: z * TILE,
      viewportWidth: window.innerWidth,
      viewportHeight: window.innerHeight,
      viewWidth: w,
      viewHeight: h,
      dpr,
      width: picture.canvas.width,
      height: picture.canvas.height,
      ...groundMemory(),
      groundBytes: groundCache.bytes,
      planBytes: planBytes(),
      ...(stage.on ? painterBytes(stage.on.p) : {}),
    };
  });
  let art: Art | null = null;

  // The yard's picture, shown small and enlarged by the page; over it, the words, which also take every press.
  rememberView(params.get("view"));
  const options = {
    force2d: params.get("painter") === "2d",
    fallback,
    plainFallback,
    indexBoxes: (renderer: string) => drawingFor(renderer).sprites,
  };
  // Asked again whenever the picture is opened again: the yard's ground, or with the country behind it (`country-behind.ts`) the
  // whole world round it. Known once the painter is: only one on the graphics card draws the country.
  const country = { on: false };
  // With the country, one view from your yard out to the whole of it; without, the yard's ground alone, as ever.
  const camera = (c: HTMLCanvasElement): void => {
    if (!art) return;
    const deck = deckAt(S.site);
    if (S.world.inside) return setCamera(c, millBounds(S.world.land));
    if (deck) return setCamera(c, deckBounds(deck));
    setCamera(c, country.on ? worldBox : art.ground.bounds, country.on);
  };
  if (!openPicture(scope(), options, camera, cannotDraw, wipe) || !stage.on) return null;
  country.on = countryFor({ open: worldOpen(), drawable: stage.on.p.webgl, choosing: firstHome.on || homeless.on });
  // Check the opening layer before sending the yard and country shaders. A choice of site
  // or a deck opens without a yard floor.
  const yard = !S.world.inside && !deckAt(S.site) && !firstHome.on && !homeless.on;
  floorOn(stage.on.p, yard ? S.world.land : undefined);
  const terrain = country.on ? fetchCountry(waitingForLeaf) : null;
  if (terrain) linkTerrain(stage.on.p);
  // A hidden page looks at nothing: the floor's link is not timed across it (`LinkTime`).
  held.on(document, "visibilitychange", () => {
    if (document.hidden && stage.on) floorOn(stage.on.p).hidden();
  });
  // Send the floor's programs before painting the art. The driver can link while the
  // interface and the pieces are being made, instead of holding up the first view.
  await aTurn(held);
  art = await openArt(S.world.land, held);
  bindArt(art);
  if (country.on) paintInDaylight();
  camera(picture.canvas);
  activeYard.use(() => camera(picture.canvas));

  // The country failing to open leaves the yard as it is without it, and says so.
  const arrival = cityDoor(
    held,
    country.on && stage.on.p.webgl && params.get("at") === "city" && !S.visiting && !deckAt(S.site) && !S.world.inside,
  );
  if (terrain)
    askCountry(
      stage.on.p,
      held,
      async (world) => {
        camera(picture.canvas);
        // Put off ("Later"), a built yard on no site is played alone this open, as with no country.
        await openWorldUi(world, enterHall, () => {
          country.on = false;
          camera(picture.canvas);
        });
        arrival.ready();
      },
      (e: unknown) => {
        arrival.cancel();
        if (e !== null) report("error", `Works country did not open: ${e instanceof Error ? e.message : "unknown"}`);
        country.on = false;
        camera(picture.canvas);
      },
      terrain,
    );
  // Not shown until its first picture: Firefox, showing a canvas, asks the card for its frame and waits for
  // whatever the card is doing, as the floor's link while the page opens (`YardFloor.open`).
  picture.canvas.style.visibility = "hidden";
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
  initHud(startSettings(scope(), refreshAll).gear(), art);
  const coarse = matchMedia("(pointer: coarse)");
  S.finger = coarse.matches;
  held.on(coarse, "change", () => {
    S.finger = coarse.matches;
    refreshHud();
    refreshDock();
  });
  initDock(art, held);
  initCat();
  refreshHud();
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
  const drawing = await openDrawing(params, held);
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
  viewHooks.fitFloor = fitFloor;
  viewHooks.look = (x, y): void => look(x, y, true);
  // The map's line or card changed size: the camera rests again only where what they cover changed, not as the line's
  // words rewrap on a ride (`rest`).
  let mapResized = false;
  cameraHooks.resized = (): void => {
    mapResized = true;
    measureAgain();
  };
  cameraHooks.remeasure = (): void => {
    mapResized = false;
    const was = covered();
    const at = mapCentre();
    measure();
    if (covered() !== was) rest(at);
  };
  rungHooks.changed = (): void => (mapResized || S.world.inside ? cameraHooks.remeasure() : measure());
  followCards(pan, cardScale);

  function fit(): void {
    measure();
    resize(true);
    const dpr = window.devicePixelRatio || 1;
    const cw = Math.max(1, Math.round(window.innerWidth * dpr));
    const ch = Math.max(1, Math.round(window.innerHeight * dpr));
    if (canvas.width !== cw) canvas.width = cw;
    if (canvas.height !== ch) canvas.height = ch;
    // The usual text size; on a sharp screen, the size the kit gives second lines.
    wordPx = Math.max(1, Math.round(unit() * dpr * (dpr >= 2 ? 0.75 : 1)));
  }

  bindYardView(me, art, () => (S.world.inside || deckAt(S.site) ? 0 : zoomKept(screen, false)), fit, measure);
  held.on(window, "resize", fit);
  await aTurn(held);
  // Unlocking a tool widens the dock. Writing --dockw also resizes the hand, watched here too.
  // Let the frame measure all three sets of bars together, outside ResizeObserver delivery.
  held.observe(MEASURED.map($), "size", measureAgain);

  // ---------- the clock ----------

  onRefused((said) => feed(said, "coral"));

  /** What the depot had taken in a moment ago, to hear each thing arrive. */
  let heard: Float64Array;
  let arriveAt = 0;
  function arrivals(): void {
    const w = S.world;
    let issued = false;
    for (const k of ALL_ITEMS) {
      const n = w.depot[k] ?? 0;
      if (n > 0 && !heard[k] && w === S.home && !S.visiting && !w.away) {
        const product = ITEM_INFO[k]?.equipment;
        if (product) {
          parcelArrived(product.id);
          issued = true;
        }
      }
      if (n > (heard[k] ?? 0) && S.t > arriveAt) {
        arriveAt = S.t + 0.11;
        yardSfx.arrive(ITEM_INFO[k]?.step ?? 0);
      }
      heard[k] = n;
    }
    // A first delivery needs a receipt now. Wait for the ordinary yard save
    // before asking Leaf which items the wearer has earned.
    if (issued && !S.alone && !("refused" in collect())) void drained().then(() => streetLink.refreshGear());
  }

  /** When the lessons were last moved on, and where they stand (`teach.ts`). */
  let nudgeAt = 0;
  let lessons = NO_LESSONS;

  function nudges(): void {
    if (S.t < nudgeAt) return;
    nudgeAt = S.t + 0.4;
    const step = stepLessons(lessons, S.world, new Set(screen.taught), {
      t: S.t,
      // A lesson can move Back under the tap that followed a link.
      // Wait until the member is back on the sheet they opened.
      hidden:
        letter.reading() ||
        S.panel !== null ||
        S.visiting !== null ||
        isBare() ||
        document.body.matches(".at-post, .on-map, :has(> .k-info.sheet .k-info-back)"),
      finger: S.finger,
      looking: { picked: S.picked, hand: builds(S.tool) ? S.tool : null, bench: S.benchHint },
    });
    lessons = step.lessons;
    screen.taught.push(...step.taken);
    const n = step.show;
    S.nudge = n;
    // The first lessons bring their place into view the first time each is said, never while you are on your
    // way anywhere: said once per step, walked away from, the tip waits where it is (`stepLessons`' `begun`).
    // Put the ring in its final place on the first frame that shows it.
    // Someone may already be aiming by the time the next frame arrives.
    const bring = n && step.fresh && n.lasting && !n.part && S.world.open.tier === 0 && !S.run && !onTheWay();
    if (bring && !inView(n.x * TILE + 8, n.y * TILE + 8)) look(n.x * TILE + 8, n.y * TILE - 8, true);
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
      lap("yard tick");
      // What reached the depot is counted from its books, a row each second of the yard's clock.
      noteArrivals(S.world);
      // Leaf worked the yard on while nobody watched: its letter says what it did, to its owner.
      if (S.world.away && !letter.reading() && !S.visiting && !city.waiting && !city.walk) {
        letter.show(S.world.away, refreshAll);
        lap("away");
      }
      // What a visited yard does is its owner's news: the visitor's purse and town are not told.
      if (news.length > 0 && !S.visiting) {
        onNews(news);
        lap("news");
        refreshInterface(lap);
      }
    }
    lap("page");
    stepWalkers(dt);
    stepFlights(dt);
    updateFx(dt);
    stepClearing();
    lap("effects");
    ease(dt);
    lap("camera");
    stepInput(dt);
    lap("figures");
    arrivals();
    lap("arrivals");
    if (!city.walk && !city.waiting) nudges();
    lap("lessons");
    tickNotes(dt);
    lap("purse");
    const p = power(S.world);
    lap("power");
    murmur(S.t, Math.min(1, p.demand / 45) * p.pace);
    lap("murmur");
    slow -= dt;
    if (slow > 0) return;
    slow = 0.25;
    if (city.waiting) return;
    if (city.walk) {
      refreshInterface(lap);
      return;
    }
    if (!S.visiting) yardFirsts();
    lap("notices");
    atTheGate(letter.reading());
    lap("gate");
    refreshInterface(lap);
  }

  /** False while the page's first picture waits for its floor (`drawYard`). */
  function draw(now: number): boolean {
    if (S.inInterior) return true;
    // A window carried to a screen with another pixel ratio is not always told it was resized.
    if ((window.devicePixelRatio || 1) !== S.view.dpr) {
      fit();
      lap("resize");
    }
    // What is aimed is drawn of the yard as it is: worked out again if the yard or the purse has changed under it.
    pointInFrame();
    lap("point");
    keepAim();
    lap("aim");
    keepCardBeside();
    lap("card place");
    // The frame's beginning: one start for all that is made ahead in it, the floor's and the far map's (`aheadUntil`).
    tickCountry();
    lap("map tick");
    if (!drawYard(art, { lead: S.held ? heldLead : leadAt(now), pace: power(S.world).pace })) return false;
    if (city.controls) {
      forgetWords();
      city.controls.draw(ctx, wordPx);
    } else drawWords(ctx, wordPx, inset.top * S.view.dpr);
    lap("words");
    return true;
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
  let approaching: number | undefined;
  /** A frame, as often as the kit paces them (`pace.ts`): each the screen shows while the member is at the page, a few a second while not. Behind the chooser, which covers it all (`home/chooser.ts`), nothing is drawn. */
  function frame(now: number, dt: number, hidden: boolean): void {
    count(now);
    lap();
    if (!S.held) advance(dt, now);
    lap("page");
    // Keep advancing the yard in browsers that send background frames. Town
    // still gets its first picture when the door was opened just before hiding.
    if (hidden && told) return;
    const pictured = document.body.classList.contains("choosing") || draw(now);
    // What a rung changed over the page, read after the frame is drawn, the page laid out by then (`tellRung`): the
    // feed placed again with it, so a note said on the map is not left behind the tools once the view steps back in.
    measureRung();
    lap("measure");
    if (told || !pictured) return;
    if (city.waiting || (city.walk && !countryShown())) {
      if (approaching === undefined) {
        approaching = now;
        tell({ town: "arriving" });
      }
      if (now - approaching < 7000) return;
      // The street never drew. Leave the playable yard in the doorway and
      // don't move the player out of it when a late reply finally arrives.
      city.waiting = false;
      city.end();
    }
    told = true;
    picture.canvas.style.visibility = "";
    opening.firstFrame = performance.now();
    tell({ town: "ready" });
  }

  keepAsYouGo(held);

  activeYard.use(() => {
    restaged(null);
    callers();
    // The first advance updates the whole interface from the latest tick.
    if (told || S.held) refreshAll();
  });
  paceDrawing(frame);
  /** A yard was put in place of the one the page had: the depot's sounds and the lessons begin again from it (with these taken). */
  function restaged(lessonsTaken: string[] | null): void {
    heard = Float64Array.from(S.world.depot);
    arriveAt = 0;
    if (lessonsTaken) screen.taught = lessonsTaken;
    lessons = NO_LESSONS;
    nudgeAt = 0;
  }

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
  draw(now: number): boolean;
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
