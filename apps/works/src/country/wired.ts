import { yardNeeds } from "@sequoia-leaf/country";
// The country's interface on the Works page, only while Leaf has the world open (hello's `world`) and the country is on
// (`?country`): one view from the yard out to the whole country, presses on it, Leaf's claims, the yard on its home
// site, the trap's ride and the marks. Shut, `openWorldUi` does nothing and every other function here is a no-op.
import { close as closeCards } from "@sequoia-leaf/kit/card.ts";
import { el } from "@sequoia-leaf/kit/dom.ts";
import { keepText, keptText } from "@sequoia-leaf/kit/keep.ts";
import { member, worldOpen } from "@sequoia-leaf/kit/live.ts";
import { ask, isRecord, outside, put } from "@sequoia-leaf/kit/net.ts";
import { aheadUntil } from "@sequoia-leaf/kit/pace.ts";
import type { Painter } from "@sequoia-leaf/kit/painter.ts";
import { reportNowhere } from "@sequoia-leaf/kit/report.ts";
import { scope } from "@sequoia-leaf/kit/scope.ts";
import type { Pt } from "@sequoia-leaf/kit/util.ts";
import { type Site, siteAt, SIZE, type World } from "@sequoia-leaf/world";
import { go, type Ride, seen } from "@sequoia-leaf/world/ride";

import { TILE } from "../art/belts.ts";
import { beingTaken, cameraHooks, holdView, restAt, takeTo, zoomSteps } from "../camera.ts";
import { countrySiteBytes, countrySites, joined } from "../country-behind.ts";
import { SKINS } from "../figure/skins.ts";
import { youAt } from "../figure/you.ts";
import { neighbourDrawn } from "../neighbours.ts";
import { S } from "../state.ts";
import { setTool } from "../tools.ts";
import { inWorld, place, signsAt, YARDS_FROM } from "../view/camera.ts";
import { lookAt, worldAt, worldCamera, zoomTo } from "../world-camera.ts";
import {
  type Claim,
  type Claims,
  homeFor,
  labelsOf,
  marksOf,
  movesOn,
  type Picked,
  type Refusal,
  refusalOf,
  secondsLeft,
  signOf,
  suggestHome,
  type Trap,
  type View,
} from "./card.ts";
import { countryUi, type Shown } from "./country.ts";
import { drawMarks, type SiteMark } from "./marks.ts";
import { drawRiders, heardRides, ridersShown } from "./riders.ts";
import { siteLands } from "./site-lands.ts";
import { artReads, drawTrap } from "./trap.ts";

const TRAP_KEY = "works.trap.v1";
/** How often the page asks Leaf where the other members are riding, while it is in view (ms): never a frame. */
const RIDES_EVERY = 3000;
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
  /** The zoom step while the view follows a ride: a zoom of the member's own lets the trap go. */
  followZoom: number;
  rebound: () => void;
  /** When this frame began (`performance.now`), for what is made ahead in it (`aheadUntil`). */
  began: number;
  /** The country put away for this open: the yard framed alone, as with no country (`main.ts`). */
  alone: () => void;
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
  followZoom: 0,
  began: 0,
  rebound: () => undefined,
  alone: () => undefined,
};

/** Screen pixels a tile from which your yard's building is to hand, while your land is in view. */
export const YARD_TOOLS_FROM = 8;
/**
 * Whether the view is on the country: anywhere but over your own land close enough to build (the middle of the page
 * on it, from `YARD_TOOLS_FROM` in). There the country's status line, key and marks show, a press picks a site or a
 * town, and the yard's own interface is put away; over your land the yard's comes back.
 */
/**
 * A new member with no yard yet (Leaf's `no_yard`, `main.ts`): the page opens on the country, the card suggesting the free
 * home nearest the capital, and their yard is made where they take one. The page's own yard meanwhile is a stand-in, kept
 * off the world and never sent.
 */
export const firstHome = { on: false };
/**
 * A built yard that stands on no site, with the world open (`main.ts`: it names no land of its own). The page opens on the
 * country too, the home that fits it nearest the capital suggested; the yard is kept off the world, so it never seems to
 * stand on a site it does not hold. Put off (`later`), it is played there alone; each open suggests a home again.
 */
export const homeless = { on: false, alone: false };

export function mapShown(): boolean {
  if (on.world === null || homeless.alone) return false;
  if (firstHome.on) return true;
  if (TILE * S.view.z < YARD_TOOLS_FROM) return true;
  const m = worldAt(innerWidth / 2, innerHeight / 2);
  const { land } = S.world;
  return m.x < place.x || m.y < place.y || m.x >= place.x + land.w || m.y >= place.y + land.h;
}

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
 * The member's ride told to Leaf, for other pages to draw (kept there in memory only), or that it is over (null): as
 * where it leaves from, where to and how long ago it left, so no two devices' clocks need agree.
 */
function tellRide(ride: Ride | null): void {
  const { edge = 0, s = 0, dir = 1, speed = 0, heading = 0 } = ride?.from ?? {};
  const told = ride === null ? null : { from: { edge, s, dir, speed, heading }, to: ride.to, ago: clock() - ride.left };
  void put("/v1/game/world/ride", { ride: told });
}

/**
 * The yard laid on the member's home site; with none, where the renderer put it. Close in the camera is the yard's own
 * (its pixels), so it stays on the same part of the yard; out on the country it stays over the same world point.
 */
function placeYard(w: World): void {
  if (homeless.on) return;
  const home = w.sites.find((s) => s.id === on.claims.mine);
  if (home === undefined || (place.x === home.x && place.y === home.y)) return;
  const was = worldCamera();
  const far = TILE * S.view.z < YARD_TOOLS_FROM;
  Object.assign(place, { x: home.x, y: home.y });
  if (far) lookAt(was.x, was.y, true);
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
    first: firstHome.on,
    homeless: homeless.on,
    need: need(),
  });
}

/** Asks Leaf who holds which site, and lays the yard on the member's home. */
async function refresh(): Promise<void> {
  const w = on.world;
  const got = readClaims((await ask("/v1/game/world")).body);
  if (w === null || got === null) return;
  [on.claims, on.read] = [got, true];
  placeYard(w);
  on.rebound();
  draw();
}

/** What Leaf said to a claim or a give-up, as the card says it: null for done. */
async function change(init: RequestInit): Promise<Refusal | null> {
  const answer = await ask("/v1/game/world/claim", init);
  const why = refusalOf(answer.status, answer.body);
  await refresh();
  return why;
}

/** The trap's place as a ride leaves from: the node it stands at, or the ride it is on. */
const from = (t: Trap): number | Ride => ("at" in t ? t.at : t.ride);
const trapAt = (w: World): Pt =>
  "at" in on.trap ? (w.nodes[on.trap.at] ?? { x: 0, y: 0 }) : seen(w, on.trap.ride, clock());

/** A world point as the yard's pixels, for the camera. */
const yardPx = (p: Pt): Pt => ({ x: (p.x - place.x) * TILE, y: (p.y - place.y) * TILE });

/** The view taken, eased, to the nearest step at which the trap is drawn as art (`artReads`, `trap.ts`), over it as it rides; then it follows. */
function toTrapArt(w: World): void {
  let n = Math.max(zoomSteps(), 0);
  while (n > -40 && artReads(restAt(n - 1).scale)) n--;
  while (n < restAt(0).closest && !artReads(restAt(n).scale)) n++;
  on.followZoom = n;
  takeTo(
    n,
    () => yardPx(trapAt(w)),
    () => {
      on.following = true;
    },
  );
}

/** The view steps out past the yard's own steps, or back in: the yard's building put away out there, nothing of it in hand. */
function stepped(to: View): void {
  on.view = to;
  document.body.classList.toggle("on-map", to === "map");
  if (to === "map") {
    setTool(null);
    closeCards();
  }
  draw();
}

/** Back to your yard, eased: the size that suits the screen over your figure, which the view takes hold of again. */
function toYard(): void {
  if (firstHome.on) return;
  const you = youAt(false);
  if (you === null) return;
  takeTo(
    0,
    () => youAt(false) ?? you,
    () => holdView(true),
  );
}

/** Space past the yard's own close steps brings you back to your yard (`toYard`); false close in, where it is the yard's. */
export function countryHome(): boolean {
  if (on.world !== null && firstHome.on) return true;
  if (homeless.alone) return false;
  if (on.world === null || S.view.z >= 1) return false;
  toYard();
  return true;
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

/**
 * A press picks the site or town under it, or nothing: out past the yard's own steps anywhere, and nearer off your
 * own land. False where it is the yard's (`input.ts`).
 */
export function countryPress(pageX: number, pageY: number): boolean {
  const w = on.world;
  if (w === null) return false;
  const at = worldAt(pageX, pageY);
  const { land } = S.world;
  const onLand = at.x >= place.x && at.y >= place.y && at.x < place.x + land.w && at.y < place.y + land.h;
  if (!mapShown() && (onLand || on.claims.mine === null)) return false;
  const site = siteUnder(w, at);
  const town = site === undefined ? townAt(w, at, pageX, pageY) : null;
  on.picked = site !== undefined ? { site: site.id } : town !== null ? { town } : null;
  draw();
  return true;
}

/** The site whose outline holds the world point `at` (sites.png), not its box: boxes of grown sites overlap. */
function siteUnder(w: World, at: Pt): Site | undefined {
  const tiles = countrySiteBytes();
  if (!tiles) return siteAt(w, at.x, at.y);
  const [x, y] = [Math.floor(at.x), Math.floor(at.y)];
  return x < 0 || y < 0 || x >= SIZE || y >= SIZE ? undefined : w.sites[(tiles[y * SIZE + x] ?? 0) - 1];
}

/** The member dragged the map: the camera stops following the trap until the next Go. */
export const countryDragged = (): void => {
  on.following = false;
};

/** Each frame: the camera follows a riding trap on the map, the ride's end is kept, and the countdown said each second. */
export function tickCountry(): void {
  on.began = performance.now();
  const w = on.world;
  const view: View = mapShown() ? "map" : "yard";
  if (view !== on.view) stepped(view);
  if (w === null || !("ride" in on.trap)) return;
  const ride = on.trap.ride;
  const left = secondsLeft(
    { world: w, claims: on.claims, me: "", trap: on.trap, picked: null, now: clock(), need: need() },
    ride,
  );
  if (on.following && !beingTaken() && zoomSteps() !== on.followZoom) on.following = false;
  if (on.following) {
    const s = seen(w, ride, clock());
    lookAt(s.x, s.y);
  }
  if (left === 0) {
    on.trap = { at: ride.to };
    on.following = false;
    keepTrap();
    tellRide(null);
  }
  if (left !== on.second) {
    on.second = left;
    draw();
  }
}

/** The box the member's yard needs on a site (`yardNeeds`), worked out again only when the yard is another. */
const needs = new WeakMap<object, ReturnType<typeof yardNeeds>>();
function need(): ReturnType<typeof yardNeeds> {
  const had = needs.get(S.home);
  if (had !== undefined) return had;
  const made = yardNeeds(S.home);
  needs.set(S.home, made);
  return made;
}

const GOLD = [1, 0.76, 0.28, 1] as const;
const LEAF = [0.66, 0.94, 0.49, 1] as const;
const CREAM = [1, 0.96, 0.89, 1] as const;
/** Somebody else's: the bark of a fence over a wash of it, never the free sites' green nor the home's gold. */
const BARK = [0.33, 0.2, 0.12, 1] as const;
const BARK_WASH = [0.2, 0.12, 0.07, 0.4] as const;
/** Free but too small for your yard (premultiplied): a grey edge over a dimming wash. */
const SMALL = [0.42, 0.42, 0.4, 0.75] as const;
const SMALL_WASH = [0, 0, 0, 0.35] as const;
const NO_WASH = [0, 0, 0, 0] as const;

/** The marks and the picked site, over the country. */
function over(p: Painter, corner: Pt): void {
  const w = on.world;
  if (w === null) return;
  const sites = countrySites();
  if (sites === undefined) return;
  const box = (id: number): (Site & { place: number }) | undefined => {
    const at = w.sites.findIndex((s) => s.id === id);
    const s = w.sites[at];
    return s && { ...s, place: at };
  };
  const all: SiteMark[] = [];
  // Until a neighbour's yard is drawn on its site (from `YARDS_FROM`, once it has come), a held site's mark says it is held.
  const yards = TILE * S.view.z >= YARDS_FROM;
  // The marks, which the key reads, out where the key shows; the site picked at every step.
  for (const m of mapShown() ? marksOf(w, on.claims, need()) : []) {
    const b = box(m.site);
    if (b === undefined) continue;
    if (m.is === "held") {
      if (!yards || !neighbourDrawn(m.site)) all.push({ ...b, wash: BARK_WASH, edge: BARK, px: 2 });
      continue;
    }
    // Free but too small for your yard: dimmed, a grey edge, neither the free sites' green nor a holder's bark.
    if (m.is === "small") {
      all.push({ ...b, wash: SMALL_WASH, edge: SMALL, px: 1 });
      continue;
    }
    if (m.is === "home") all.push({ ...b, wash: [0.25, 0.19, 0.07, 0.25], edge: GOLD, px: 3 });
    else all.push({ ...b, wash: NO_WASH, edge: LEAF, px: 2 });
  }
  const picked = on.picked !== null && "site" in on.picked ? box(on.picked.site) : undefined;
  if (picked !== undefined) all.push({ ...picked, wash: NO_WASH, edge: CREAM, px: 3 });
  inWorld(p, corner, (gl, cam, fw, fh) => drawMarks(gl, cam, fw, fh, sites, all));
}

/** The trap, over everything else of the frame (the yard's own picture, the towns' names): where its ride has it, or standing at its node facing the way a ride from there sets off; the member drives. */
function top(p: Painter, corner: Pt): void {
  const w = on.world;
  if (w === null) return;
  // Other members' traps first, yours over them.
  drawRiders(p, corner, clock(), aheadUntil(on.began));
  const t = "at" in on.trap ? seen(w, go(w, on.trap.at, on.trap.at, 0), 0) : seen(w, on.trap.ride, clock());
  const me = member();
  drawTrap(p, corner, t, clock(), me === null ? null : SKINS.of(me.id, me.name));
}

/** Joins the interface to the page once the country's world is open, if Leaf has it open; `rebound` sets the camera's bounds again. */
export async function openWorldUi(w: World, rebound: () => void, alone: () => void): Promise<void> {
  if (!worldOpen()) return;
  on.world = w;
  on.rebound = rebound;
  on.alone = alone;
  const capital = w.towns.find((t) => t.kind === "capital") ?? w.towns[0];
  // A yard played alone (`Later`) stands on no site: nothing of the country behind it, though a merge left it a site held.
  joined.behind = () => !homeless.alone && (mapShown() || on.claims.mine !== null);
  joined.over = over;
  joined.top = top;
  joined.labels = (world) => labelsOf(world, on.claims, on.picked, TILE * S.view.z, signsAt(S.view.z));
  joined.home = () => (on.read ? on.claims.mine !== null : null);
  // Homes held in each town, counted again only when the claims are read again.
  const held = { for: on.claims, by: new Map<number, number>() };
  joined.heldIn = (town) => {
    if (held.for !== on.claims) {
      held.for = on.claims;
      held.by.clear();
      for (const c of on.claims.claims) {
        const t = w.sites.find((s) => s.id === c.site)?.town;
        if (t !== undefined) held.by.set(t, (held.by.get(t) ?? 0) + 1);
      }
    }
    return held.by.get(town) ?? 0;
  };
  joined.sign = (s) => ({ text: signOf(s, on.claims), held: on.claims.claims.some((c) => c.site === s.id) });
  joined.clear = () => on.ui?.clear() ?? [];
  const root = el("div", "c-root");
  document.body.append(root);
  const life = scope();
  // Each site's land as a first yard would stand on it, made in a worker: the card says so till it comes.
  const land = siteLands(w, life, draw);
  // A first home refused, the next nearest free one is suggested, but none already refused.
  const refused = new Set<number>();
  const claim = async (site: number): Promise<Refusal | null> => {
    const why = await change({
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ site }),
    });
    if (!firstHome.on && !homeless.on) return why;
    // Taken, the yard is made or moved there: the page opens again on it.
    if (why === null) {
      outside.reload();
      return null;
    }
    // Refused for a moment (`slow_down`, no answer): the same site again. Refused for good: the next one that fits.
    if (why !== null && !movesOn(why)) return why;
    refused.add(site);
    const next = suggestHome(w, on.claims, need(), refused);
    on.picked = next === undefined ? (homeless.on ? nowhere() : null) : { site: next.id };
    if (next !== undefined) lookAt(next.x + next.w / 2, next.y + next.h / 2);
    draw();
    return why;
  };
  on.ui = countryUi(root, {
    select: (p) => {
      on.picked = p;
      draw();
    },
    go: (node) => {
      on.trap = { ride: go(w, from(on.trap), node, clock()) };
      keepTrap();
      tellRide(on.trap.ride);
      // The view eases to the trap at the nearest step where it is drawn as art (`artReads`), and follows it.
      on.following = false;
      toTrapArt(w);
      draw();
    },
    claim,
    giveUp: () => change({ method: "DELETE" }),
    again: () => void refresh(),
    yard: toYard,
    later: () => {
      on.picked = null;
      homeless.alone = true;
      on.alone();
      draw();
      toYard();
    },
    land,
  });
  // The world rests in what the status line and a card leave free (`camera.ts`): measured again as they come, go or grow.
  life.observe([...root.children], "size", () => cameraHooks.remeasure());
  // For a review page: where a world point is on the page, after looking at it (only while the world is open).
  Reflect.set(globalThis, "worksCountryAt", (x: number, y: number): { x: number; y: number; scale: number } => {
    lookAt(x, y, true);
    const cam = worldCamera();
    const at = { x: (x - cam.x) * cam.scale + innerWidth / 2, y: (y - cam.y) * cam.scale + innerHeight / 2 };
    return { ...at, scale: TILE * S.view.z };
  });
  // For a review page: how many members' rides are kept, and how many the last frame drew.
  Reflect.set(globalThis, "worksRiders", ridersShown);
  // With no yard yet, the stand-in is kept off the world: nothing of a yard is drawn till one is made. A built yard on no
  // site is kept off it too, drawn alone: never on a site it does not hold.
  if (firstHome.on || homeless.on) Object.assign(place, { x: -2 * SIZE, y: -2 * SIZE });
  rebound();
  await refresh();
  const home = w.sites.find((s) => s.id === on.claims.mine);
  on.trap = keptTrap(w) ?? { at: home?.node ?? capital?.node ?? 0 };
  // A ride kept from before goes on: told again, for pages opened since.
  if ("ride" in on.trap) tellRide(on.trap.ride);
  // Where the others ride, asked for every few seconds while the page is in view.
  const riding = async (): Promise<void> => {
    if (document.visibilityState !== "visible") return;
    const answer = await ask("/v1/game/world/rides");
    if (answer.status === 200) heardRides(w, answer.body, clock());
  };
  void riding();
  life.every(RIDES_EVERY, () => void riding());
  if (firstHome.on || homeless.on) suggestFirst(w);
  draw();
}

/** No free home fits the member's yard: said on its card, and told to Leaf once a page (`reportNowhere`), for opening day. */
const nowhere = (): { nowhere: true } => {
  reportNowhere();
  return { nowhere: true };
};

/**
 * The first open of a member with no yard, or a built yard on no site: the free home nearest the capital that fits it
 * picked (a site already held, where a merge left the yard unplaced), the view over it and the square.
 */
function suggestFirst(w: World): void {
  const site = homeless.on ? homeFor(w, on.claims, need()) : suggestHome(w, on.claims, need());
  const capital = w.towns.find((t) => t.kind === "capital") ?? w.towns[0];
  // A built yard no free home holds is told so, on a card whose one button plays it alone for now.
  on.picked = site !== undefined ? { site: site.id } : homeless.on ? nowhere() : null;
  if (site === undefined || capital === undefined) return;
  const q = capital.square;
  const [x0, y0] = [Math.min(q.x, site.x), Math.min(q.y, site.y)];
  const [x1, y1] = [Math.max(q.x + q.w, site.x + site.w), Math.max(q.y + q.h, site.y + site.h)];
  zoomTo({ x: x0 - 40, y: y0 - 40, w: x1 - x0 + 80, h: y1 - y0 + 80 }, true);
}
