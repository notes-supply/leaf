// The country's interface on the Works page, only while Leaf has the world open (hello's `world`) and the country is on
// (`?country`): the Map/Yard switch, presses on the map, Leaf's claims, the yard on its home site, the trap's ride and
// the marks. Shut, `openWorldUi` does nothing and every other function here is a no-op.
import { GOALS } from "@sequoia-leaf/factory";
import { close as closeCards } from "@sequoia-leaf/kit/card.ts";
import { el } from "@sequoia-leaf/kit/dom.ts";
import { keepText, keptText } from "@sequoia-leaf/kit/keep.ts";
import { member, worldOpen } from "@sequoia-leaf/kit/live.ts";
import { type Answer, ask, isRecord } from "@sequoia-leaf/kit/net.ts";
import type { Painter } from "@sequoia-leaf/kit/painter.ts";
import { tip, tipBeside, tipOff } from "@sequoia-leaf/kit/tip.ts";
import type { Pt } from "@sequoia-leaf/kit/util.ts";
import { type Site, siteAt, type World } from "@sequoia-leaf/world";
import { go, type Ride, seen } from "@sequoia-leaf/world/ride";

import { TILE } from "../art/belts.ts";
import { resize, setZoom, zoomSteps } from "../camera.ts";
import { joined } from "../country-behind.ts";
import { SKINS } from "../figure/skins.ts";
import { neighbourDrawn } from "../neighbours.ts";
import { S } from "../state.ts";
import { setTool } from "../tools.ts";
import { button, yardIcon } from "../ui/parts.ts";
import { inWorld, place, signsAt, YARDS_FROM } from "../view/camera.ts";
import { lookAt, worldAt, worldCamera, zoomTo } from "../world-camera.ts";
import {
  type Claim,
  type Claims,
  labelsOf,
  mapHint,
  mapTip,
  marksOf,
  NO_HOME,
  type Picked,
  type Refusal,
  secondsLeft,
  signOf,
  type Trap,
  type View,
} from "./card.ts";
import { countryUi, type Shown } from "./country.ts";
import { drawOutlines, type Outline } from "./marks.ts";
import { artReads, drawTrap } from "./trap.ts";

const TRAP_KEY = "works.trap.v1";
/** Kept once the Map button's tip has said, once the lessons were done, where a home is chosen. */
const SAID_KEY = "works.map-said.v1";
const SAID_FOR = 8;
const NONE: Claims = { claims: [], mine: null, placed: false, settled: false };
const clock = (): number => Date.now() / 1000;

const on: {
  world: World | null;
  claims: Claims;
  trap: Trap;
  picked: Picked;
  view: View;
  following: boolean;
  ui: { draw(s: Shown): void; clear(): DOMRect[] } | null;
  second: number;
  /** Whether Leaf's claims have been read since the page opened. */
  read: boolean;
  /** Whether the Map button's tip has said where a home is chosen, on this device; and when it said it (null: not now). */
  said: boolean;
  saidAt: number | null;
  /** The Map's zoom step while it follows a ride: a zoom of the member's own lets the trap go. */
  followZoom: number;
  mapButton: HTMLButtonElement | null;
  yardZoom: number;
  /** The middle of what the member last saw of their yard, in the yard's pixels, kept while the map is up. */
  yardLook: Pt | null;
  rebound: () => void;
} = {
  world: null,
  claims: NONE,
  trap: { at: 0 },
  picked: null,
  view: "yard",
  following: false,
  ui: null,
  second: -1,
  read: false,
  said: false,
  saidAt: null,
  followZoom: 0,
  mapButton: null,
  yardZoom: 0,
  yardLook: null,
  rebound: () => undefined,
};

/** Whether the map is up: the camera free over the country, the card and marks live. */
export const mapShown = (): boolean => on.world !== null && on.view === "map";
/** Whether only the yard is shown, as today: the Yard view of an open world. */
export const yardOnly = (): boolean => on.world !== null && on.view === "yard";
/** The member's home site, once Leaf's claims say it; null without one. */
export const homeSite = (): Site | null => on.world?.sites.find((s) => s.id === on.claims.mine) ?? null;

const readClaim = (v: unknown): Claim | null =>
  isRecord(v) && typeof v.site === "number" && typeof v.player === "string"
    ? { site: v.site, player: v.player, name: typeof v.name === "string" ? v.name : null }
    : null;
function readClaims(v: unknown): Claims | null {
  if (!isRecord(v) || !Array.isArray(v.claims)) return null;
  const claims = v.claims.map(readClaim).filter((c): c is Claim => c !== null);
  return {
    claims,
    mine: typeof v.mine === "number" ? v.mine : null,
    placed: v.placed === true,
    settled: v.settled === true,
  };
}

const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
/** A ride as kept, if it still reads as one. */
function readRide(v: unknown): Ride | null {
  if (!isRecord(v) || !num(v.to) || !num(v.left) || !isRecord(v.from)) return null;
  const { edge, s, dir, speed, heading } = v.from;
  if (!num(edge) || !num(s) || (dir !== 1 && dir !== -1) || !num(speed) || !num(heading)) return null;
  return { from: { edge, s, dir, speed, heading }, to: v.to, left: v.left };
}

/** The trap as kept on this device, if it still reads; a ride kept is a value, so it goes on while the page is shut. */
function keptTrap(w: World): Trap | null {
  try {
    const t: unknown = JSON.parse(keptText(TRAP_KEY) ?? "null");
    if (isRecord(t) && num(t.at) && w.nodes[t.at]) return { at: t.at };
    const ride = isRecord(t) ? readRide(t.ride) : null;
    if (ride !== null && w.nodes[ride.to] && w.edges[ride.from.edge]) return { ride };
  } catch {}
  return null;
}
const keepTrap = (): boolean => keepText(TRAP_KEY, JSON.stringify(on.trap));

/**
 * The yard laid on the member's home site; with none, where the renderer put it. The Yard view's camera is the
 * yard's own (its pixels), so it stays on the same part of the yard; on the map it stays over the same world point.
 */
function placeYard(w: World): void {
  const home = w.sites.find((s) => s.id === on.claims.mine);
  if (home === undefined || (place.x === home.x && place.y === home.y)) return;
  const was = worldCamera();
  Object.assign(place, { x: home.x, y: home.y });
  if (on.view === "map") lookAt(was.x, was.y, true);
}

/** Whether every lesson of the yard is done. */
function lessonsDone(): boolean {
  const done = new Set<number>(S.world.done);
  return GOALS.every((g, k) => g.kind !== "lesson" || done.has(k));
}

function draw(): void {
  if (on.world === null || on.ui === null) return;
  on.ui.draw({
    world: on.world,
    claims: on.claims,
    me: member()?.id ?? "",
    trap: on.trap,
    picked: on.picked,
    now: clock(),
    view: on.view,
  });
}

/** Asks Leaf who holds which site, and lays the yard on the member's home. */
async function refresh(): Promise<void> {
  const w = on.world;
  const got = readClaims((await ask("/v1/game/world")).body);
  if (w === null || got === null) return;
  [on.claims, on.read] = [got, true];
  placeYard(w);
  // A home known or moved: the Yard view's bounds reach round it (`homeSite`).
  on.rebound();
  draw();
}

/** What Leaf said to a claim or a give-up, as the card says it: null for done. */
function refusal(a: Answer): Refusal | null {
  if (a.status === 200) return null;
  const code = isRecord(a.body) ? a.body.code : null;
  if (code === "taken" || code === "outpost" || code === "no_such_site" || code === "world_shut") return code;
  return "failed";
}
async function change(init: RequestInit): Promise<Refusal | null> {
  const why = refusal(await ask("/v1/game/world/claim", init));
  await refresh();
  return why;
}

/** The trap's place as a ride leaves from: the node it stands at, or the ride it is on. */
const from = (t: Trap): number | Ride => ("at" in t ? t.at : t.ride);
const trapAt = (w: World): Pt =>
  "at" in on.trap ? (w.nodes[on.trap.at] ?? { x: 0, y: 0 }) : seen(w, on.trap.ride, clock());

/** Steps in from where the Map is, one step at a time, until the trap is drawn as art (`artReads`, `trap.ts`), and eases to it. */
function toTrapArt(t: Pt): void {
  for (let n = zoomSteps(); !artReads(worldCamera().scale); n = zoomSteps()) {
    setZoom(n + 1);
    resize();
    if (zoomSteps() === n) break;
  }
  lookAt(t.x, t.y);
}

/** Switches between the yard, as today, and the map over the country. */
export function switchView(to: View = on.view === "map" ? "yard" : "map"): void {
  const w = on.world;
  if (w === null || to === on.view) return;
  if (to === "map") {
    on.yardZoom = zoomSteps();
    on.yardLook = { x: S.cam.x + S.view.w / 2, y: S.cam.y + S.view.h / 2 };
  }
  on.view = to;
  // On the map the yard's interface is put away (`country.css`), and nothing of the yard stays in hand.
  document.body.classList.toggle("on-map", to === "map");
  if (to === "map") {
    setTool(null);
    closeCards();
  }
  on.rebound();
  if (to === "map") {
    const t = trapAt(w);
    zoomTo({ x: t.x - 600, y: t.y - 400, w: 1200, h: 800 }, true);
  } else {
    setZoom(on.yardZoom);
    resize();
    const look = on.yardLook;
    if (look !== null) {
      [S.cam.x, S.cam.y] = [look.x - S.view.w / 2, look.y - S.view.h / 2];
      resize();
    }
  }
  draw();
}

/** A town pressed: on its square, or on its name over it. */
function townAt(w: World, at: Pt, pageX: number, pageY: number): number | null {
  const cam = worldCamera();
  for (const t of w.towns) {
    const q = t.square;
    if (at.x >= q.x && at.y >= q.y && at.x < q.x + q.w && at.y < q.y + q.h) return t.id;
    const x = (q.x + q.w / 2 - cam.x) * cam.scale + innerWidth / 2;
    const y = (q.y - cam.y) * cam.scale + innerHeight / 2 - 8;
    const half = (t.name.length * (t.kind === "capital" ? 20 : 16) * 0.3) | 0;
    if (Math.abs(pageX - x) <= half && pageY <= y + 4 && pageY >= y - 22) return t.id;
  }
  return null;
}

/** A press on the map picks the site or town under it, or nothing; false while the map is not up. */
export function countryPress(pageX: number, pageY: number): boolean {
  const w = on.world;
  if (w === null || on.view !== "map") return false;
  const at = worldAt(pageX, pageY);
  const site = siteAt(w, at.x, at.y);
  const town = site === undefined ? townAt(w, at, pageX, pageY) : null;
  on.picked = site !== undefined ? { site: site.id } : town !== null ? { town } : null;
  draw();
  return true;
}

/** The member dragged the map: the camera stops following the trap until the next Go. */
export const countryDragged = (): void => {
  on.following = false;
};

/** Each frame: the camera follows a riding trap on the map, the ride's end is kept, and the countdown said each second. */
export function tickCountry(): void {
  const w = on.world;
  // Said once, for a few seconds, while no lesson is said beside the bar (a tile's is over the yard, away from it).
  const map = on.mapButton;
  const hint = (): boolean =>
    mapHint({
      read: on.read,
      home: on.claims.mine,
      lessonsDone: lessonsDone(),
      barLesson: S.nudge?.part !== undefined,
      said: on.said,
    });
  if (w !== null && map && on.view === "yard" && hint()) {
    [on.said, on.saidAt] = [true, clock()];
    keepText(SAID_KEY, "said");
    tipBeside(map, "Map", NO_HOME);
  }
  if (map && on.saidAt !== null && clock() - on.saidAt > SAID_FOR) {
    on.saidAt = null;
    tipOff(map);
  }
  if (w === null || !("ride" in on.trap)) return;
  const ride = on.trap.ride;
  const left = secondsLeft({ world: w, claims: on.claims, me: "", trap: on.trap, picked: null, now: clock() }, ride);
  if (on.following && on.view === "map" && zoomSteps() !== on.followZoom) on.following = false;
  if (on.following && on.view === "map") {
    const s = seen(w, ride, clock());
    lookAt(s.x, s.y);
  }
  if (left === 0) {
    on.trap = { at: ride.to };
    on.following = false;
    keepTrap();
  }
  if (left !== on.second) {
    on.second = left;
    draw();
  }
}

const GOLD = [1, 0.76, 0.28, 1] as const;
const LEAF = [0.66, 0.94, 0.49, 1] as const;
const CREAM = [1, 0.96, 0.89, 1] as const;
/** Somebody else's: the bark of a fence over a wash of it, never the free sites' green nor the home's gold. */
const BARK = [0.33, 0.2, 0.12, 1] as const;
const BARK_WASH = [0.2, 0.12, 0.07, 0.4] as const;

/** The marks, the picked site and the trap, over the country on the map. */
function over(p: Painter, corner: Pt): void {
  const w = on.world;
  if (w === null || on.view !== "map") return;
  const box = (id: number): { x: number; y: number; w: number; h: number } | undefined =>
    w.sites.find((s) => s.id === id);
  const all: Outline[] = [];
  // Until a neighbour's yard is drawn on its site (from `YARDS_FROM`, once it has come), a held site's mark says it is held.
  const yards = TILE * S.view.z >= YARDS_FROM;
  for (const m of marksOf(w, on.claims)) {
    const b = box(m.site);
    if (b === undefined) continue;
    if (m.is === "held") {
      if (!yards || !neighbourDrawn(m.site)) all.push({ ...b, rgba: BARK_WASH, px: 0 }, { ...b, rgba: BARK, px: 2 });
      continue;
    }
    if (m.is === "home") all.push({ ...b, rgba: [0.25, 0.19, 0.07, 0.25], px: 0 });
    all.push({ ...b, rgba: m.is === "home" ? GOLD : LEAF, px: m.is === "home" ? 3 : 2 });
  }
  const picked = on.picked !== null && "site" in on.picked ? box(on.picked.site) : undefined;
  if (picked !== undefined) all.push({ ...picked, rgba: CREAM, px: 3 });
  inWorld(p, corner, (gl, cam, fw, fh) => drawOutlines(gl, cam, fw, fh, all));
}

/** The trap, over everything else of the frame (the yard's own picture, the towns' names): where its ride has it, or standing at its node facing the way a ride from there sets off; the member drives. */
function top(p: Painter, corner: Pt): void {
  const w = on.world;
  if (w === null || on.view !== "map") return;
  const t = "at" in on.trap ? seen(w, go(w, on.trap.at, on.trap.at, 0), 0) : seen(w, on.trap.ride, clock());
  const me = member();
  drawTrap(p, corner, t, clock(), me === null ? null : SKINS.of(me.id, me.name));
}

/** Joins the interface to the page once the country's world is open, if Leaf has it open; `rebound` sets the camera's bounds again. */
export async function openWorldUi(w: World, rebound: () => void): Promise<void> {
  if (!worldOpen()) return;
  on.world = w;
  on.rebound = rebound;
  const capital = w.towns.find((t) => t.kind === "capital") ?? w.towns[0];
  joined.behind = () => on.view === "map" || on.claims.mine !== null;
  joined.over = over;
  joined.top = top;
  joined.labels = (world) => labelsOf(world, on.claims, on.picked, TILE * S.view.z, signsAt(S.view.z));
  joined.home = () => (on.read ? on.claims.mine !== null : null);
  joined.sign = (s) => ({ text: signOf(s, on.claims), held: on.claims.claims.some((c) => c.site === s.id) });
  joined.clear = () => on.ui?.clear() ?? [];
  const root = el("div", "c-root");
  document.body.append(root);
  on.ui = countryUi(root, {
    select: (p) => {
      on.picked = p;
      draw();
    },
    go: (node) => {
      on.trap = { ride: go(w, from(on.trap), node, clock()) };
      keepTrap();
      // The Map eases to the trap at the nearest step where it is drawn as art (`artReads`), and follows it.
      toTrapArt(trapAt(w));
      on.followZoom = zoomSteps();
      on.following = true;
      draw();
    },
    claim: (site) =>
      change({ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ site }) }),
    giveUp: () => change({ method: "DELETE" }),
    again: () => void refresh(),
    view: switchView,
  });
  // The country's whole presence in the Yard view: a Map button in the top bar, beside Back to town.
  const map = button("wood c-map", [yardIcon("map"), el("span", "words", { text: "Map" })], () => switchView("map"));
  map.setAttribute("aria-label", "Map");
  tip(map, "Map", () => mapTip(on.read, on.claims.mine));
  const corner = document.getElementById("corner");
  corner?.insertBefore(map, corner.querySelector(".way-out"));
  on.mapButton = map;
  on.said = keptText(SAID_KEY) === "said";
  // For a review page: where a world point is on the page, after looking at it (only while the world is open).
  Reflect.set(globalThis, "worksCountryAt", (x: number, y: number): { x: number; y: number; scale: number } => {
    lookAt(x, y, true);
    const cam = worldCamera();
    const at = { x: (x - cam.x) * cam.scale + innerWidth / 2, y: (y - cam.y) * cam.scale + innerHeight / 2 };
    return { ...at, scale: TILE * S.view.z };
  });
  rebound();
  await refresh();
  const home = w.sites.find((s) => s.id === on.claims.mine);
  on.trap = keptTrap(w) ?? { at: home?.node ?? capital?.node ?? 0 };
  draw();
}
