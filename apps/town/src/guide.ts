/**
 * The town's guide on the page: Sootpaw, the town's cat, off its stall to walk a newcomer round.
 * `tour.ts` decides what happens; this walks the cat, says its lines in its speech bubble and draws
 * the replies the player can tap. It is this page's own: nobody else sees the walk, and Leaf hears
 * nothing of it. Between walks the cat is back on the town's clock and this costs nothing a frame.
 */

import { dialogOpen } from "@sequoia-leaf/kit/dialog.ts";
import { el } from "@sequoia-leaf/kit/dom.ts";
import { keepText, keptText } from "@sequoia-leaf/kit/keep.ts";
import { sfx } from "@sequoia-leaf/kit/sound.ts";
import { dist, type Pt } from "@sequoia-leaf/kit/util.ts";
import { PACE } from "@sequoia-leaf/town/folk.ts";
import { KEEPERS, PLACES } from "@sequoia-leaf/town/map/map.ts";
import type { PlaceId } from "@sequoia-leaf/town/map/rows.ts";

import { face, feet, hop, offClock, onScreen, placeFolk, say, stop as halt, walkTo } from "./actors.ts";
import { type Actor, G, hooks, show, toPage } from "./game.ts";
import { covered, dirtyCovered, faceOf, nameOf, slot } from "./hud.ts";
import {
  type Event,
  FRESH,
  GUIDE,
  type Guide,
  type Kept,
  offerOnArrival,
  type Phase,
  readFor,
  readKept,
  REPLIES,
  SAYS,
  STOPS,
  touring,
  turn,
} from "./tour.ts";
import { props } from "./town.ts";

/** The old pop-up tour's record: whoever has one already saw a tour of the town. */
const OLD_KEY = "town.guide.v1.";
const KEY = "town.guide.v2.";

/** How fast the guide trots on a walk, in the town's pixels a second: a little under the player's stroll, so following is easy. */
const TROT = 56;
/** How often, in seconds, the guide coming over looks again for where the player has got to. */
const REAIM = 0.5;

interface Out {
  g: Guide;
  playerId: string;
  cat: Actor | null;
  /** The guide's walk has ended. */
  arrived: boolean;
  /** Where the guide walking over to the player last aimed, and when. */
  aim: Pt | null;
  aimed: number;
  /** What the state machine was last time the page acted on it: the page acts only when that changes. */
  was: string;
  /** Whether the guide has told this page how to walk yet, and offered it the tour yet. */
  taught: boolean;
  met: boolean;
  /** What the guide asked as it offered the tour, kept up until it is answered. */
  offer: string;
  /** Leaving town is under way (a door, a camp link): no offers until it is done. */
  away: number;
  /** The tour was asked for from the menu outside town: it starts on the way back in. */
  wanted: boolean;
  canAct: () => boolean;
}

const out: Out = {
  g: { phase: { at: "idle" }, kept: FRESH },
  playerId: "",
  cat: null,
  arrived: false,
  aim: null,
  aimed: 0,
  was: "idle",
  taught: false,
  met: false,
  offer: SAYS.hello,
  away: 0,
  wanted: false,
  canAct: () => true,
};

const stateOf = (p: Phase): string =>
  touring(p)
    ? `${p.at}:${p.stop}:${p.one}:${p.at === "telling" ? p.line : ""}`
    : p.at === "coming"
      ? `coming:${p.after}`
      : p.at;

const placeOf = (id: PlaceId): (typeof PLACES)[number] | null => PLACES.find((p) => p.id === id) ?? null;

/** Where the guide stands at a stop: beside the spot the player stands at, never on it. */
const spotAt = (stand: Pt): Pt => ({ x: stand.x + 14, y: stand.y + 2 });

/** Where the guide goes back to: its stall, if it keeps one. */
function postOf(cat: Actor): Pt | null {
  const job = cat.folk?.t.job;
  return typeof job === "object" ? (KEEPERS.stalls[job.stall]?.keeper ?? null) : null;
}

const playerAt = (): Pt | null => (G.player ? feet(G.player) : null);

/** Where the guide stops beside the player: on the side it came from, so its bubble does not cover them. */
const besideOf = (cat: Actor, me: Pt): Pt => ({ x: me.x + (cat.x < me.x ? -16 : 16), y: me.y + 2 });

/**
 * Whether the guide's feet at a point of the town are well inside what the player sees: with room
 * above for its name and bubble, clear of the replies and the screen's edges (page pixels).
 */
function seen(p: Pt): boolean {
  const at = toPage(p.x, p.y);
  const box = covered();
  const bottom = box?.under ? box.top : innerHeight;
  return at.x > 48 && at.x < innerWidth - 48 && at.y > 150 && at.y < bottom - 16;
}

// ---------- kept on this device ----------

function load(playerId: string): Kept | null {
  return playerId === "" ? null : readKept(keptText(`${KEY}${playerId}`));
}

function save(): void {
  if (out.playerId !== "") keepText(`${KEY}${out.playerId}`, JSON.stringify(out.g.kept));
}

const sawOldTour = (playerId: string): boolean => keptText(`${OLD_KEY}${playerId}`) !== null;

// ---------- the cat ----------

/** Takes the cat off the town's clock for a walk. */
function hold(cat: Actor): void {
  if (offClock.has(cat)) return;
  offClock.add(cat);
  halt(cat);
  if (cat.lift > 0) hop(cat);
  cat.lift = 0;
  cat.doing = "walk";
  cat.speed = TROT;
}

/** Puts the cat back where the town's clock has it: on its stall, asleep, mostly. */
function release(cat: Actor): void {
  if (!offClock.delete(cat)) return;
  cat.speed = cat.folk ? PACE[cat.folk.t.kind] : cat.speed;
  cat.say = "";
  placeFolk(cat);
  if (onScreen(cat.x, cat.y)) hop(cat);
}

function walk(cat: Actor, to: Pt): void {
  out.arrived = false;
  walkTo(cat, to, () => {
    out.arrived = true;
  });
}

/** Coming over from somewhere off screen, the guide starts just out of sight on the way, not across town. */
function comeFrom(cat: Actor, me: Pt): void {
  if (onScreen(cat.x, cat.y)) return;
  const dx = cat.x - me.x;
  const dy = cat.y - me.y;
  const far = Math.hypot(dx, dy);
  for (let d = 40; d < far; d += 8) {
    const x = me.x + (dx * d) / far;
    const y = me.y + (dy * d) / far;
    if (onScreen(x, y, 8)) continue;
    cat.x = Math.round(x);
    cat.y = Math.round(y);
    return;
  }
}

function lookAt(cat: Actor, me: Pt): void {
  halt(cat);
  out.arrived = true;
  face(cat, me.x, me.y);
}

function speak(cat: Actor, text: string, secs = readFor(text)): void {
  say(cat, text, secs);
}

/** What the guide asks as it offers: hello the first time, and where the tour left off after that. */
function offerLine(): string {
  const k = out.g.kept;
  if (!out.met && k.next === 0 && k.offers <= 1) return SAYS.hello;
  return SAYS.again(k.done ? null : (STOPS[k.next] ?? null));
}

/** The line the guide keeps up while it waits on an answer or tells about a stop. */
function lineOf(p: Phase): string | null {
  if (p.at === "offered") return out.offer;
  if (p.at === "asking") return SAYS.ask;
  if (p.at === "telling") return STOPS[p.stop]?.lines[p.line] ?? null;
  return null;
}

// ---------- acting on the state machine ----------

function highlight(p: Phase): void {
  const stop = touring(p) ? STOPS[p.stop] : undefined;
  const box = stop && props.find((q) => q.place === stop.place && q.hit !== null)?.hit;
  show.guide = stop && box ? { box, place: stop.place, telling: p.at === "telling" } : null;
}

/** What the page does as the guide starts something new. */
function enter(from: Phase, to: Phase): void {
  const cat = out.cat;
  const me = playerAt();
  if (to.at === "offered") out.offer = offerLine();
  highlight(to);
  render();
  if (!cat || !me) return;
  switch (to.at) {
    case "idle":
      release(cat);
      return;
    case "coming":
      hold(cat);
      comeFrom(cat, me);
      out.aim = me;
      out.aimed = G.t;
      walk(cat, besideOf(cat, me));
      return;
    case "offered":
      lookAt(cat, me);
      hop(cat);
      out.met = true;
      speak(cat, out.offer);
      return;
    case "asking":
      lookAt(cat, me);
      hop(cat);
      speak(cat, SAYS.ask);
      return;
    case "walking": {
      const stop = STOPS[to.stop];
      const there = stop && placeOf(stop.place);
      if (!stop || !there) {
        dispatch({ kind: "skip" });
        return;
      }
      hold(cat);
      walk(cat, spotAt(there.stand));
      if (from.at !== "waiting") speak(cat, from.at === "telling" ? SAYS.next(stop) : SAYS.follow, 2.4);
      return;
    }
    case "waiting":
      if (!out.arrived) halt(cat);
      face(cat, me.x, me.y);
      hop(cat);
      speak(cat, out.taught ? (SAYS.waits[to.stop % SAYS.waits.length] ?? SAYS.waits[0]) : SAYS.howTo(show.touch));
      out.taught = true;
      return;
    case "telling": {
      face(cat, me.x, me.y);
      const line = lineOf(to);
      if (line) speak(cat, line, to.left + 0.3);
      if (to.line === 0) hop(cat);
      return;
    }
    case "bye":
      speak(cat, SAYS[to.bye], to.left + 0.5);
      return;
    case "going": {
      const post = postOf(cat);
      if (!post || !onScreen(cat.x, cat.y)) out.arrived = true;
      else {
        cat.speed = cat.folk ? PACE[cat.folk.t.kind] : cat.speed;
        walk(cat, post);
      }
      return;
    }
    case "paused":
      halt(cat);
      return;
  }
}

function dispatch(e: Event): void {
  const was = out.g;
  out.g = turn(was, e);
  const k = out.g.kept;
  if (k.next !== was.kept.next || k.offers !== was.kept.offers || k.done !== was.kept.done) save();
  const now = stateOf(out.g.phase);
  if (now === out.was) return;
  out.was = now;
  enter(was.phase, out.g.phase);
}

const press =
  (e: Event): (() => void) =>
  () => {
    sfx.tap();
    dispatch(e);
  };

// ---------- the replies ----------

function reply(text: string, e: Event, main = false): HTMLElement {
  return el("button", main ? "k-btn sm" : "k-btn wood sm", {
    type: "button",
    text,
    "data-guide": e.kind,
    onclick: press(e),
  });
}

function repliesOf(p: Phase): HTMLElement[] | null {
  const k = out.g.kept;
  const going = k.next > 0 && !k.done ? REPLIES.resume : REPLIES.start;
  switch (p.at) {
    case "offered":
      return [reply(going, { kind: "yes" }, true), reply(REPLIES.later, { kind: "later" })];
    case "asking":
      return [reply(going, { kind: "yes" }, true), reply(REPLIES.never, { kind: "never" })];
    case "telling":
      return [reply(REPLIES.next, { kind: "next" }, true), reply(REPLIES.enough, { kind: "enough" })];
    case "walking":
    case "waiting":
      return [reply(REPLIES.enough, { kind: "enough" })];
    case "idle":
    case "coming":
    case "bye":
    case "going":
    case "paused":
      return null;
  }
}

/** The line being said, for screen readers: the bubble is only drawn. */
const said = typeof document === "undefined" ? null : el("p", "guide-said", { "aria-live": "polite" });

function render(): void {
  const root = document.getElementById("guide");
  if (!root) return;
  const p = out.g.phase;
  const replies = repliesOf(p);
  const cat = out.cat;
  if (!replies || !cat?.folk) {
    root.hidden = true;
    root.replaceChildren();
    dirtyCovered();
    return;
  }
  const count = touring(p) && !p.one ? el("span", "k-s k-dim", { text: `${p.stop + 1} of ${STOPS.length}` }) : null;
  const asks =
    p.at === "asking"
      ? el(
          "div",
          "guide-asks",
          {},
          el("span", "k-d guide-ask-title", { text: SAYS.askTitle }),
          ...STOPS.flatMap((s, i) => (placeOf(s.place) ? [reply(s.ask, { kind: "pick", stop: i })] : [])),
        )
      : null;
  root.replaceChildren(
    el("div", "k-row guide-head", {}, slot(faceOf(cat, 4), 22), el("b", "k-grow guide-name", {}, nameOf(cat)), count),
    ...(asks ? [asks] : []),
    el("div", "k-row guide-foot", {}, ...replies),
  );
  if (said) {
    said.textContent = lineOf(p) ?? "";
    root.prepend(said);
  }
  root.setAttribute("aria-label", cat.who.name);
  root.classList.toggle("asking", p.at === "asking");
  root.hidden = false;
  dirtyCovered();
}

// ---------- what the town calls ----------

/** Finds the guide among the town's own. Without it (its row gone), there is no tour and nothing else changes. */
export function initGuide(canAct: () => boolean = () => true): void {
  out.canAct = canAct;
  out.cat = G.folk.find((a) => a.folk?.t.id === GUIDE) ?? null;
  out.away = 0;
}

const campLink = (): boolean =>
  typeof location !== "undefined" && new URLSearchParams(location.search).get("camp") !== null;

/** As the player arrives in town: the guide comes over to a newcomer, and to whoever left a tour half walked. */
export function guideArrives(first: boolean, playerId: string): boolean {
  out.playerId = playerId;
  const kept = load(playerId);
  out.g = { phase: out.g.phase, kept: kept ?? FRESH };
  if (playerId === "" || out.away > 0 || campLink() || !out.canAct()) return false;
  if (!offerOnArrival(kept, first, sawOldTour(playerId))) return false;
  dispatch({ kind: "arrive" });
  return out.g.phase.at === "coming";
}

/** Each frame. Nothing to do while the guide is on the town's clock or waiting for the player to come back. */
export function stepGuide(dt: number): void {
  const p = out.g.phase;
  if (p.at === "idle" || p.at === "paused") return;
  const cat = out.cat;
  const me = playerAt();
  if (!cat || !me) return;
  if (p.at === "coming" && G.t - out.aimed > REAIM && out.aim && dist(out.aim.x, out.aim.y, me.x, me.y) > 12) {
    out.aim = me;
    out.aimed = G.t;
    walk(cat, besideOf(cat, me));
  }
  if (p.at === "going" && !onScreen(cat.x, cat.y)) out.arrived = true;
  const stop = touring(p) ? STOPS[p.stop] : undefined;
  const stand = (stop && placeOf(stop.place)?.stand) ?? me;
  dispatch({
    kind: "tick",
    sense: {
      dt,
      gap: dist(cat.x, cat.y, me.x, me.y),
      arrived: out.arrived,
      toStop: dist(me.x, me.y, stand.x, stand.y),
      guideToStop: dist(cat.x, cat.y, stand.x, stand.y),
      busy: G.panel !== null || dialogOpen(),
      seen: seen(cat),
    },
  });
  const line = lineOf(out.g.phase);
  if (line && cat.say === line) cat.sayFor = Math.max(cat.sayFor, 0.5);
  else if (line && cat.sayFor <= 0) speak(cat, line);
}

/** The player tapped somebody: if it is the guide, it asks where to, and nothing else answers. */
export function tapGuide(a: Actor): boolean {
  if (a !== out.cat) return false;
  if (out.playerId !== "") dispatch({ kind: "tap" });
  else hop(a);
  return true;
}

/** "Show me round", from the menu: the guide comes over and starts, or carries on. */
export function callGuide(): void {
  if (G.where === "town") dispatch({ kind: "call" });
  else {
    out.wanted = true;
    hooks.go({ to: "town" });
  }
}

/** The player left town: mid-tour, the guide waits where it is for them to come back. */
export function guideAway(): void {
  dispatch({ kind: "away" });
}

/** The player is back in town. */
export function guideBack(): void {
  if (out.wanted) {
    out.wanted = false;
    dispatch({ kind: "call" });
  } else dispatch({ kind: "back" });
}

/** Leaving town is under way (a door, a camp link): the guide pauses, and offers nothing until it is done. */
export function setHeadingAway(away: boolean): void {
  out.away = Math.max(0, out.away + (away ? 1 : -1));
  if (out.away > 0) guideAway();
}

/** How far the camera leans from the player towards the guide walking them round, so both stay in view; nothing otherwise. */
export function guideLean(): Pt | null {
  const cat = out.cat;
  const me = G.player;
  if (!cat || !me || !touring(out.g.phase)) return null;
  const most = 40;
  return {
    x: Math.max(-most, Math.min(most, (cat.x - me.x) / 2)),
    y: Math.max(-most, Math.min(most, (cat.y - me.y) / 2)),
  };
}

/** What the guide is doing, where it is and what it is saying, for the review handles. */
export function guideNow(): Guide & { x: number; y: number; lift: number; say: string } {
  const cat = out.cat;
  return { ...out.g, x: cat?.x ?? 0, y: cat?.y ?? 0, lift: cat?.lift ?? 0, say: cat?.say ?? "" };
}
