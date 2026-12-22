import { type StreetInput, whole } from "@sequoia-leaf/core";
import { civic } from "@sequoia-leaf/core/places.ts";
import { backTo, ruleNeeds, yardNeeds, yardRule } from "@sequoia-leaf/country";
import { shopTrail } from "@sequoia-leaf/country/city/walk.ts";
import {
  deckAt,
  hearTownOrder,
  isItem,
  ITEM_INFO,
  itemName,
  itemNamed,
  KIND_INFO,
  LOADING,
  NONE as NOTHING,
  pieceOf,
  yardAt,
} from "@sequoia-leaf/factory";
import { close as closeCards } from "@sequoia-leaf/kit/card.ts";
import { el } from "@sequoia-leaf/kit/dom.ts";
import { keepText, keptText } from "@sequoia-leaf/kit/keep.ts";
import { member, worldOpen } from "@sequoia-leaf/kit/live.ts";
import { readPlayerName } from "@sequoia-leaf/kit/name.ts";
import { ask, isRecord, outside } from "@sequoia-leaf/kit/net.ts";
import { rgba } from "@sequoia-leaf/kit/painter-gl.ts";
import type { Painter } from "@sequoia-leaf/kit/painter.ts";
import { reportNowhere } from "@sequoia-leaf/kit/report.ts";
import { scope } from "@sequoia-leaf/kit/scope.ts";
import { onTitlesChanged } from "@sequoia-leaf/kit/settings.ts";
import { sfx } from "@sequoia-leaf/kit/sound.ts";
import { tip } from "@sequoia-leaf/kit/tip.ts";
import type { Pt } from "@sequoia-leaf/kit/util.ts";
import { type Site, siteAt, type Town, type World } from "@sequoia-leaf/world";
import { regionOfSite } from "@sequoia-leaf/world/regions";

import { TILE } from "../art/belts.ts";
import { gateSign } from "../art/gate-sign.ts";
import {
  cameraHooks,
  frameAt,
  furthestStep,
  holdView,
  inset,
  pan,
  restAt,
  restsShown,
  takeTo,
  zoom,
  zoomSteps,
} from "../camera.ts";
import { streetLink } from "../city/network.ts";
import { city } from "../city/state.ts";
import {
  countryBaked,
  countryMarksMoved,
  countrySiteAt,
  countrySiteIn,
  countrySites,
  countryWorld,
  entranceView,
  joined,
  named,
  placedUnder,
  signUnder,
} from "../country-behind.ts";
import { prepareGate } from "../figure/gate.ts";
import { visibleOthers } from "../figure/others.ts";
import { halt, insideGate, leavingGate, relative, releaseSteering, walkOut, youAt } from "../figure/you.ts";
import { WORKS_KEYS } from "../keymap.ts";
import { neighbourClaims, neighbourDrawn, neighboursVersion } from "../neighbours.ts";
import { activeYard } from "../outposts/active.ts";
import { buildOn } from "../outposts/building.ts";
import { gateHolder, heardWorld } from "../outposts/calls.ts";
import { findHooks, findOutpost, nextGate } from "../outposts/find.ts";
import { freightAt } from "../outposts/freight.ts";
import { openHooks, outpostsLive } from "../outposts/open.ts";
import { bindYardPlace, locateYard } from "../outposts/view.ts";
import { seamAt } from "../seams.ts";
import { townOrderHooks } from "../sends/docks.ts";
import { dockLinks, stillThere } from "../sends/ends.ts";
import { sendHooks } from "../sends/offering.ts";
import { spent } from "../spent.ts";
import { S, toPage } from "../state.ts";
import { inSteps } from "../steps.ts";
import { setTool } from "../tools.ts";
import { openDockCard } from "../ui/card.ts";
import { coverBoxes } from "../ui/covers.ts";
import { feed } from "../ui/notes.ts";
import { closePanel } from "../ui/panels.ts";
import { $, button, yardIcon } from "../ui/parts.ts";
import { helpBalance, helpNames, helpWorth } from "../ui/town-pay.ts";
import { framing, inWorld, OFF_WORLD, place, signsAt, worldBox, YARD_ART_FROM, YARDS_FROM } from "../view/camera.ts";
import { pastFence } from "../view/location.ts";
import { lookAt, worldAt, worldCamera, zoomTo } from "../world-camera.ts";
import { worldKnown } from "../world-known.ts";
import { doNow, yardReadCost, yardReads } from "../yard.ts";
import { townBuyers } from "./buyers.ts";
import {
  type Board,
  type Claim,
  type Claims,
  homeFor,
  keptList,
  type Label,
  labelsOf,
  type Lays,
  marksOf,
  movesOn,
  nextCard,
  orderProgress,
  type Picked,
  PLATES_FROM,
  type Refusal,
  refusalOf,
  type Room,
  saidOf,
  shareOf,
  signOf,
  suggestHome,
  type View,
} from "./card.ts";
import { cartsShown, heardAll, ownCarts, passingCarts } from "./carts.ts";
import { keepClaims, onClaims, refreshClaims as refresh } from "./claims.ts";
import { countryUi } from "./country.ts";
import { giftPicture } from "./gift.ts";
import { HOME_COLOURS, homeColourOf } from "./home-colours.ts";
import { doorUnder, landmarks, waypoint } from "./landmarks.ts";
import { traceTrip } from "./lines.ts";
import type { MarketAt } from "./market.ts";
import { drawMarks, type Hatching, marksMoved, sendMarks, type SiteMark } from "./marks.ts";
import {
  closePick,
  drawWay,
  openPick,
  pickAct,
  pickHooks,
  picking,
  pickInputs,
  pickKey,
  pickLabels,
  pickPress,
  pickSend,
  pickShown,
  sendAsk,
  unpick,
} from "./pick.ts";
import { hearSigns, shelf } from "./signs.ts";
import { siteLands } from "./site-lands.ts";
/** How often the page asks Leaf for everyone's carts on the roads to the towns (ms): their timetables run on without asking. */
const CARTS_EVERY = 30_000;
const NONE: Claims = {
  claims: [],
  mine: null,
  placed: false,
  settled: false,
  stood: [],
  housed: false,
  returned: [],
  gift: null,
  refund: null,
};

const on: {
  beforeMap: number;
  pin: Label | null;
  nextStep: StreetInput | null;
  world: World | null;
  claims: Claims;
  /** The towns' boards as Leaf last told them (`/v1/game/world/towns`). */
  boards: readonly Board[];
  helpEarned: number;
  market: MarketAt;
  picked: Picked;
  view: View;
  ui: ReturnType<typeof countryUi> | null;
  yard: number;
  /** Whether Leaf's claims have been read since the page opened. */
  read: boolean;
  /** The country put away for this open: the yard framed alone, as with no country (`main.ts`). */
  alone: () => void;
  /** Whether the member's yard lays on a site, laid in the site-land worker (`siteLands`); none till the country is up. */
  lays: ((site: number) => Lays) | null;
  /** Whether a free home has room for the member's yard as the move lays it, measured in the same worker; none till then. */
  room: Room | null;
} = {
  beforeMap: 0,
  pin: null,
  nextStep: null,
  world: null,
  claims: NONE,
  boards: [],
  helpEarned: 0,
  market: null,
  picked: null,
  view: "yard",
  ui: null,
  yard: -1,
  read: false,
  alone: () => undefined,
  lays: null,
  room: null,
};

/** Screen pixels a tile from which your yard's building is to hand, while your land is in view. */
export const YARD_TOOLS_FROM = 8;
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
  if (on.world === null || homeless.alone || S.world.inside || deckAt(S.site)) return false;
  return (!city.walk && (firstHome.on || homeless.on)) || TILE * S.view.z < YARD_TOOLS_FROM;
}

const readClaim = (v: unknown): Claim | null =>
  isRecord(v) && typeof v.site === "number" && typeof v.player === "string"
    ? { site: v.site, player: v.player, ...readPlayerName(v), founder: v.founder === true }
    : null;
function readClaims(v: unknown): Claims | null {
  if (!isRecord(v) || !Array.isArray(v.claims)) return null;
  const claims = v.claims.map(readClaim).filter((c): c is Claim => c !== null);
  return {
    claims,
    mine: typeof v.mine === "number" ? v.mine : null,
    placed: v.placed === true,
    settled: v.settled === true,
    stood: Array.isArray(v.stood)
      ? v.stood.flatMap((t: unknown) =>
          isRecord(t) && typeof t.site === "number" && typeof t.w === "number" && typeof t.h === "number"
            ? [{ site: t.site, w: t.w, h: t.h }]
            : [],
        )
      : [],
    housed: v.picked === true,
    returned: Array.isArray(v.returned)
      ? v.returned.flatMap((r: unknown) =>
          isRecord(r) && typeof r.piece === "string" && typeof r.count === "number"
            ? [{ piece: r.piece, count: r.count }]
            : [],
        )
      : [],
    gift: isRecord(v.gift) && typeof v.gift.coins === "number" ? { coins: v.gift.coins } : null,
    refund:
      isRecord(v.refund) && typeof v.refund.coins === "number"
        ? {
            coins: v.refund.coins,
            ...(v.refund.flat === true ? { flat: true } : {}),
            ...(v.refund.room === true ? { room: true } : {}),
            ...(v.refund.felled === true ? { felled: true } : {}),
            ...(v.refund.clerk === true ? { clerk: true } : {}),
            ...(v.refund.outposts === true ? { outposts: true } : {}),
            ...(isRecord(v.refund.sky) &&
            typeof v.refund.sky.coins === "number" &&
            typeof v.refund.sky.launches === "number"
              ? { sky: { coins: v.refund.sky.coins, launches: v.refund.sky.launches } }
              : {}),
          }
        : null,
  };
}

const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
/** The site the running yard stands on, by Leaf's claims: the member's home, or in a visit its owner's. */
function runningHome(w: World, claims = on.claims): Site | undefined {
  const who = S.visiting?.id;
  const site = who === undefined ? claims.mine : claims.claims.find((c) => c.player === who)?.site;
  return site === null || site === undefined ? undefined : w.sites.find((s) => s.id === site);
}

/**
 * The yard laid on its home site (in a visit, its owner's); with none, where the renderer put it. Close in the camera is
 * the yard's own (its pixels), so it stays on the same part of the yard; out on the country it stays over the same world point.
 */
function yardSite(w: World, claims = on.claims): Site | undefined {
  if (homeless.on) return;
  return S.site === null ? runningHome(w, claims) : w.sites.find((s) => s.id === S.site);
}

function setOut(site: number) {
  if (
    city.walk ||
    !city.streets ||
    S.visiting ||
    activeYard.leaving ||
    S.inInterior ||
    S.world.inside ||
    firstHome.on ||
    homeless.on
  )
    return;
  halt();
  setTool(null);
  closeCards();
  pickCard(null);
  city.start(site);
  draw();
}

/** One journey, including the stretch from wherever you stand to your own gate. */
function leaveByGate(next?: StreetInput) {
  const site = on.world && yardSite(on.world);
  if (!site || !city.streets || S.visiting || S.inInterior || activeYard.leaving || firstHome.on || homeless.on) return;
  setTool(null);
  closeCards();
  pickCard(null);
  draw();
  const here = youAt();
  if (!here) return;
  if (mapShown() || S.view.z < 1)
    takeTo(
      restAt(on.beforeMap).scale >= 16 ? on.beforeMap : 0,
      () => youAt() ?? here,
      () => holdView(true),
    );
  else holdView(false);
  const blocked = () => feed(`I can’t get to the gate at ${site.name}. Leave a path to the road.`);
  if (
    !walkOut((reached) => {
      if (!reached) return blocked();
      setOut(site.id);
      if (next && city.walk) {
        if (city.walk.connecting) on.nextStep = next;
        else city.walk.input(next);
      }
    })
  )
    blocked();
}

/** A gate belongs to the player only when Leaf included it in the current walk. */
export function crossGate(dx: number, dy: number): boolean {
  const walk = city.walk;
  if (!walk || walk.room || walk.car?.driving || !(dx || dy) || walk.conversation || !on.world) return false;
  const near = walk.gates.find((g) => Math.hypot(walk.body.x - g.x, walk.body.y - g.y) < 16);
  if (!near) return false;
  const site = on.world.sites[near.site];
  if (!site || !{ n: dy > 0, s: dy < 0, e: dx < 0, w: dx > 0 }[site.faces]) return false;
  void enterGate(near.site);
  return true;
}

export function throughGate(dx: number, dy: number) {
  if (!(dx || dy) || !on.world || !city.streets || S.visiting || S.world.inside || mapShown() || !leavingGate(dx, dy))
    return false;
  const site = yardSite(on.world);
  if (!site) return false;
  setOut(site.id);
  return !!city.walk;
}

/** Leaf offers only our own gates. Arriving on foot puts the camera and
 * the builder together at that sill, even when we came from the lobby. */
async function enterGate(gate: number) {
  const site = gate === on.claims.mine ? null : gate;
  if (S.visiting || deckAt(site) || !yardAt(S.home, site)) return;
  const body = city.walk?.body;
  const from = body && { x: body.drawX, y: body.drawY };
  city.end();
  if (S.site !== site) await buildOn(site);
  if (S.site !== site || activeYard.leaving || city.walk || S.world.inside) return;
  insideGate(from && relative(from));
  const at = youAt(false);
  if (at) {
    if (mapShown()) frameAt(0, at);
    holdView(true);
  }
}

function placeYard(w: World): void {
  const home = yardSite(w);
  if (home === undefined) return;
  const was = worldCamera();
  const far = TILE * S.view.z < YARD_TOOLS_FROM;
  const moved = locateYard(home);
  if (moved && far) lookAt(was.x, was.y, true);
}

function draw(): void {
  if (on.world === null || on.ui === null) return;
  on.yard = yardReads();
  on.ui.draw({
    world: on.world,
    claims: on.claims,
    me: member()?.id ?? "",
    picked: on.picked,
    view: on.view,
    first: firstHome.on,
    homeless: homeless.on,
    need,
    needAt: (site) => (backAt(site) ? backNeed() : undefined),
    ...(on.lays === null || firstHome.on ? {} : { lays: on.lays }),
    boards: on.boards,
    market: on.market,
    tier: S.home.open.tier,
    help: helpBalance(S.home, on.helpEarned),
    ...(!S.home.open.kinds[LOADING] &&
    !S.visiting &&
    S.site === null &&
    on.claims.mine !== null &&
    !firstHome.on &&
    !homeless.on
      ? { depot: { pickup: S.home.townPickup, ways: S.home.towns.ways } }
      : {}),
    many: manyOf,
    ...(city.streets && !firstHome.on && !homeless.on ? { visits: publicDoors } : {}),
    onFoot: !!city.dismiss,
    pick: pickShown(),
    outposts: {
      live: outpostsLive(),
      mine: yourOutposts(),
      building: S.site,
      holder: gateHolder,
      freight: (site) => freightAt(S.home, site),
    },
  });
}

const publicDoors = civic.map(({ name, id }) => ({ label: name, trail: shopTrail(id) }));

/** A new yard's homestead with its clearance (`yardNeeds`): what "See their yard" frames. */
const HOMESTEAD = yardNeeds(null);

function seeYard(id: number): void {
  const s = on.world?.sites.find((x) => x.id === id);
  if (s === undefined) return;
  if (city.walk && !mapShown()) on.beforeMap = zoomSteps();
  pickCard({ site: s.id });
  draw();
  cameraHooks.remeasure();
  const { w, h } = HOMESTEAD;
  const available = () => ({ w: innerWidth - inset.left - inset.right, h: innerHeight - inset.top - inset.bottom });
  const room = available();
  let n = restAt(0).closest;
  while (
    n > furthestStep() &&
    ((city.walk && restAt(n).scale * S.view.dpr >= YARD_TOOLS_FROM) ||
      w * restAt(n).scale > room.w ||
      h * restAt(n).scale > room.h)
  )
    n--;
  // After Take, frame the depot even on a wide screen. It can sit right at the
  // edge of a homestead. Above a phone's sheet keep it at least a tile across.
  const land = s.kind === "outpost" ? yardAt(S.home, id)?.land : undefined;
  if (land) {
    const [dx, dy] = land.depot;
    while (n < restAt(0).closest && restAt(n).scale < TILE) n++;
    frameAt(n, yardPx({ x: s.x + dx + 0.5, y: s.y + dy + 0.5 }));
    return;
  }
  const { text, founder } = joined.sign(s);
  const sign = gateSign(text, true, founder).c;
  frameAt(n, yardPx(entranceView(s, HOMESTEAD, sign, room, restAt(n).scale, S.view.dpr)));
}

/** A good's name as many of it, as the rules name it ("pipes"). */
const manyOf = (name: string): string => {
  const k = itemNamed(name);
  return k === null ? name : (ITEM_INFO[k]?.many ?? name);
};

/** Leaf's boards read: each town's, as far as it reads; none for anything else. */
function boardsOf(body: unknown): Board[] {
  const list: unknown = isRecord(body) ? body.towns : null;
  if (!Array.isArray(list)) return [];
  return list.filter(
    (b): b is Board => isRecord(b) && typeof b.town === "number" && typeof b.filled === "number" && "order" in b,
  );
}

/** Says in the feed, once a page, each town order you gave to that has filled and paid you since this browser last said it. */
function sayPaid(w: World, boards: readonly Board[]): void {
  for (const b of boards) {
    if (b.paid === null) continue;
    const key = `works.town-paid.${b.town}`;
    if (Number(keptText(key) ?? "0") >= b.paid.n) continue;
    keepText(key, String(b.paid.n));
    const name = w.towns[b.town]?.name ?? "A town";
    const help = b.paid.help ? ` and ${helpWorth(b.paid.help)} in town help` : "";
    feed(`${name} filled order ${whole(b.paid.n)}. You earned ${whole(b.paid.coins)} Coins${help}.`, "gold", helpNames);
  }
}

/** Your outposts' sites, in the order taken: none in a visit, where the state is its owner's. */
const yourOutposts = (): number[] =>
  S.visiting === null ? S.home.outposts.flatMap((o) => (o.site === null ? [] : [o.site])) : [];

/** Every read of the world updates the map, the open card and the neighbours together. */
function claimed(answer: unknown): void {
  const w = on.world;
  const got = readClaims(answer);
  neighbourClaims(answer);
  // The held outpost gates and whether new takes are open, as the same answer says (`outposts/calls.ts`).
  heardWorld(answer);
  if (w === null || got === null) return;
  [on.claims, on.read] = [got, true];
  worldKnown.mine = got.mine;
  placeYard(w);
  draw();
}

/** What Leaf said to a claim or a give-up, as the card says it: null for done. */
async function change(init: RequestInit): Promise<Refusal | null> {
  const answer = await ask("/v1/game/world/claim", init);
  const why = refusalOf(answer.status, answer.body);
  await refresh();
  return why;
}

/** A world point as the yard's pixels, for the camera. */
const yardPx = (p: Pt): Pt => ({ x: (p.x - place.x) * TILE, y: (p.y - place.y) * TILE });

function seeTown(town: Town, press?: Pt): void {
  if (city.walk && !mapShown()) on.beforeMap = zoomSteps();
  pickCard({ town: town.id });
  draw();
  if (press) on.ui?.clearSign(press.x, press.y);
  cameraHooks.remeasure();
  const q = town.square;
  const room = Math.min((innerWidth - inset.left - inset.right) / q.w, (innerHeight - inset.top - inset.bottom) / q.h);
  const index = restsShown().findLastIndex((scale) => scale <= room && scale * S.view.dpr < YARD_TOOLS_FROM);
  frameAt(furthestStep() + Math.max(0, index), yardPx({ x: q.x + q.w / 2, y: q.y + q.h / 2 }));
}

function leaveMarket(): void {
  if (on.market === null) return;
  pickCard(null);
  draw();
}

export function walkThere(input: StreetInput) {
  const walk = city.walk;
  if (!walk) return leaveByGate(input);
  pickCard(null);
  draw();
  if (walk.connecting) on.nextStep = input;
  else walk.input(input);
  backToMe();
}

/**
 * The corner's way between the yard and the map, once the country is open round a yard on its site; null till then. One
 * button in one place both ways: Map in the yard, Yard on the map, so a second press only takes you back.
 */
const mapName = () => (on.view === "map" ? (city.walk ? "Back" : "Yard") : "Map");

function backToMe() {
  if (!city.walk) return toYard();
  pickCard(null);
  draw();
  const here = youAt();
  if (!here) return;
  if (mapShown()) {
    const near = restAt(on.beforeMap).scale >= 16 ? on.beforeMap : 0;
    takeTo(
      near,
      () => youAt() ?? here,
      () => holdView(true),
    );
  } else holdView(true);
}
function toggleMap() {
  if (mapShown()) backToMe();
  else toMap();
}

const mapButton: { now: HTMLButtonElement | null; words: HTMLElement | null } = { now: null, words: null };

/**
 * Out to the whole country, eased a step at a time about its middle, your home marked on it (`marksOf`); Yard in the
 * corner, where Map was, brings you back (`toYard`). Nothing where the country is not the page's, or while a home is chosen on it.
 */
export function toMap(): void {
  const w = on.world;
  if (w === null || firstHome.on || homeless.on) return;
  if (S.world.inside || deckAt(S.site)) {
    void buildOn(null).then(() => (S.site === null ? toMap() : undefined));
    return;
  }
  leaveMarket();
  if (!mapShown()) on.beforeMap = zoomSteps();
  releaseSteering();
  closePanel();
  setTool(null);
  takeTo(furthestStep(), () => ({ x: worldBox.x + worldBox.w / 2, y: worldBox.y + worldBox.h / 2 }));
}

/** The view steps out past the yard's own steps, or back in: the yard's building put away out there, nothing of it in hand. */
export function drawCountryHud(): void {
  const away = pastFence();
  if (away !== framing.away) {
    document.body.classList.toggle("off-site", away);
    framing.away = away;
    cameraHooks.resized();
  }
  const to = mapShown() ? "map" : "yard";
  if (to === on.view && (!mapButton.words || mapButton.words.textContent === mapName())) return;
  on.view = to;
  // The corner's one button: Map in the yard, Yard on the map, in the same place.
  if (mapButton.now !== null && mapButton.words !== null) {
    mapButton.words.textContent = mapName();
    mapButton.now.setAttribute("aria-label", mapName());
  }
  document.body.classList.toggle("on-map", to === "map");
  if (to === "map") {
    setTool(null);
    closeCards();
  }
  draw();
  cameraHooks.resized();
}

/** Back to the yard, eased: the size that suits the screen over your figure, which the view takes hold of again; in a visit, where you have none, over the yard's depot. */
function toYard(): void {
  if (!city.walk && !mapShown() && !S.world.inside && S.site === null && youAt()) {
    holdView(true);
    return;
  }
  if (city.walk) {
    city.end();
    if (on.world && (firstHome.on || homeless.on)) {
      suggestFirst(on.world);
      draw();
      return;
    }
    pickCard(null);
    draw();
    const at = youAt(false);
    if (at) {
      frameAt(city.homeZoom, at);
      holdView(true);
      return;
    }
  }
  if (firstHome.on) return;
  leaveMarket();
  const [dx, dy] = S.world.land.depot;
  const there = youAt(false) ?? { x: dx * TILE + 8, y: dy * TILE + 8 };
  takeTo(
    0,
    () => youAt(false) ?? there,
    () => holdView(true),
  );
}

/** Space past the yard's own close steps brings you back to your yard (`toYard`); false close in, where it is the yard's. */
export function countryHome(): boolean {
  if (city.walk && mapShown()) {
    backToMe();
    return true;
  }
  if (city.walk) return false;
  if (on.world !== null && firstHome.on) return true;
  if (homeless.alone) return false;
  if (on.world === null || S.view.z >= 1) return false;
  toYard();
  return true;
}

/** A town pressed on its square (its sign is the sign's: `signUnder`). */
function townAt(w: World, at: Pt): number | null {
  return (
    w.towns.find((t) => {
      const q = t.square;
      return at.x >= q.x && at.y >= q.y && at.x < q.x + q.w && at.y < q.y + q.h;
    })?.id ?? null
  );
}

/**
 * A press picks the site or town under it, or nothing: out past the yard's own steps anywhere, and nearer off your
 * own land. False where it is the yard's (`input.ts`).
 */
export function countryPress(pageX: number, pageY: number): boolean {
  const w = on.world;
  if (w === null || S.world.inside || deckAt(S.site)) return false;
  const sign = signUnder(pageX, pageY);
  const route = placedUnder(pageX, pageY)?.walk;
  if (route && !picking() && (mapShown() ? !sign : !city.walk?.room)) {
    walkThere(route);
    return true;
  }
  if (city.walk && !mapShown()) return false;
  // A loading dock picking a town (`pick.ts`): every press on the map is the picker's.
  if (picking()) return pickPress(pageX, pageY);
  const at = worldAt(pageX, pageY);
  const { land } = S.world;
  const onLand = at.x >= place.x && at.y >= place.y && at.x < place.x + land.w && at.y < place.y + land.h;
  if (!mapShown() && !S.visiting && city.streets && S.tool === null && S.hand.is === "idle") {
    const yard = yardSite(w);
    if (yard && Math.hypot(at.x - yard.gate.x - 0.5, at.y - yard.gate.y - 0.5) < 2) {
      leaveByGate();
      return true;
    }
  }
  if (!mapShown() && (onLand || on.claims.mine === null)) return false;
  const site = sign ? ("site" in sign ? sign.site : undefined) : siteUnder(w, at)?.id;
  if (site !== undefined) {
    seeYard(site);
    return true;
  }
  const town = sign && "town" in sign ? sign.town : townAt(w, at);
  const square = w.towns.find((t) => t.id === town);
  if (square) {
    seeTown(square, { x: pageX, y: pageY });
    return true;
  }
  if (city.streets && !firstHome.on && !homeless.on && TILE * S.view.z >= YARD_ART_FROM) {
    const index = doorUnder(city.streets.shops, at);
    if (index !== undefined) {
      walkThere({ kind: "track", index });
      return true;
    }
  }
  if (!mapShown() && !S.visiting && city.streets && S.tool === null && S.hand.is === "idle") {
    leaveByGate({ kind: "tap", x: at.x * TILE, y: at.y * TILE });
    return true;
  }
  const mark = !on.picked && mapShown() && city.streets && !S.visiting && !firstHome.on && !homeless.on;
  pickCard(null);
  if (mark && city.streets && !on.picked) {
    on.pin = waypoint(city.streets, city.walk?.car ?? null, { x: at.x * TILE, y: at.y * TILE });
    if (on.pin) sfx.tap();
    else feed("Pick open ground for a path.");
  }
  draw();
  return true;
}

/** The site whose outline holds the world point `at` (its region's sites.png), not its box: boxes of grown sites overlap. */
function siteUnder(w: World, at: Pt): Site | undefined {
  const n = countrySiteAt(Math.floor(at.x), Math.floor(at.y));
  return n === undefined ? siteAt(w, at.x, at.y) : w.sites[n - 1];
}

export function tickCountry(): void {
  const w = on.world;
  const view: View = mapShown() ? "map" : "yard";
  const walk = city.walk;
  if (walk && on.nextStep && !walk.connecting && !walk.body.crossing) {
    walk.input(on.nextStep);
    on.nextStep = null;
  }
  if (!walk) on.nextStep = null;
  if (walk) walk.map = view === "map";
  if (view !== "map" || picking()) on.pin = null;
  if (w !== null) {
    if (on.picked !== null || picking()) keepClaims(performance.now());
    if (on.yard !== yardReads()) draw();
  }
}

/** The box the member's yard left home `site` with, where it stood there (`world_stood`). */
const stoodOn = (site: number) => on.claims.stood.find((t) => t.site === site) ?? null;
/** Whether the member's yard comes back to home `site` (`backTo`), worked out once a yard and site: never for one it never stood on. */
const backs = new WeakMap<object, Map<number, boolean>>();
function backAt(site: number): boolean {
  const stood = stoodOn(site);
  if (stood === null) return false;
  const had = backs.get(S.home) ?? new Map<number, boolean>();
  backs.set(S.home, had);
  const known = had.get(site);
  if (known !== undefined) return known;
  const is = backTo(S.home, stood);
  had.set(site, is);
  return is;
}
/** The box the member's yard needs back on a home it stood on (`SiteRule.home.back`), worked out once a yard. */
const backNeeds = new WeakMap<object, ReturnType<typeof yardNeeds>>();
function backNeed(): ReturnType<typeof yardNeeds> {
  const had = backNeeds.get(S.home);
  if (had !== undefined) return had;
  const made = ruleNeeds(yardRule(S.home, true));
  backNeeds.set(S.home, made);
  return made;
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
/** Somebody else's: hatched in their colour (`HOME_COLOURS`), an edge of it round it. */
const HELD = HOME_COLOURS.map(rgba);
/** Each held site's colour, by its holder (`homeColourOf`): worked out again only when the claims are read again. */
const heldBy = new WeakMap<Claims, ReadonlyMap<number, (typeof HELD)[number]>>();
function heldColour(claims: Claims, site: number): (typeof HELD)[number] | undefined {
  let by = heldBy.get(claims);
  if (by === undefined) {
    by = new Map(
      claims.claims.flatMap((c) => {
        const colour = HELD[homeColourOf(c.player)];
        return colour === undefined ? [] : [[c.site, colour] as const];
      }),
    );
    heldBy.set(claims, by);
  }
  return by.get(site);
}
/** A held home's hatching in CSS pixels (`Hatching`): a line of 2 and its shadow of 1 every 6, a band of 12 in from the edge. */
const hatching = (dpr: number): Hatching => ({
  period: Math.round(6 * dpr),
  line: Math.max(1, Math.round(2 * dpr)),
  shadow: Math.max(1, Math.round(dpr)),
  band: Math.round(12 * dpr),
});
/** Free but too small for your yard (premultiplied): a grey edge over a dimming wash. */
const SMALL = [0.42, 0.42, 0.4, 0.75] as const;
const SMALL_WASH = [0, 0, 0, 0.35] as const;
const NO_WASH = [0, 0, 0, 0] as const;

// One step before the site outlines are baked into the map, give the card their programs.
const marksSentTo = new WeakSet<Painter>();

/** The marks and the picked site, over the country. */
function over(p: Painter, corner: Pt): void {
  const w = on.world;
  if (w === null) return;
  const sites = countrySites();
  if (sites === undefined) return;
  // Where the country came from its kept tiles, the marks are painted into them: only the picked site's is drawn.
  const marks = marksNow(w);
  if (S.view.z < 1 && TILE * S.view.z >= YARD_ART_FROM && !marksSentTo.has(p) && p.custom(sendMarks))
    marksSentTo.add(p);
  const live = countryBaked() ? marks.picked : marks.all;
  if (live.length > 0)
    inWorld(p, corner, (gl, cam, fw, fh) => drawMarks(gl, cam, fw, fh, sites, live, hatching(S.view.dpr)));
}

/** The marks over the map: all of them, those painted into the country's kept tiles (all but the picked site's), and the picked site's. */
interface Marks {
  readonly all: readonly SiteMark[];
  readonly baked: readonly SiteMark[];
  readonly picked: readonly SiteMark[];
}

/** The marks painted into the country's kept tiles as last told (`marksMoved`). */
const bakedTold: { marks: readonly SiteMark[] } = { marks: [] };

/** Each world's sites' places in its list, by id. */
const placesOf = new WeakMap<World, ReadonlyMap<number, number>>();
/** The marks, worked out again only when what they say changes. */
const keptMarks = keptList<Marks>();
/** The map's labels (`joined.labels`), made again only when what they say changes. */
const keptLabels = keptList<readonly Label[]>();
/** The marks over the map now: the same list, and no work a home, until what they say changes. */
function marksNow(w: World): Marks {
  // From `YARDS_FROM` a neighbour's yard is drawn on its site, once it has come.
  const yards = TILE * S.view.z >= YARDS_FROM;
  const grown = countryWorld();
  // Key the size by the same yard as need(). Working out a move scans the entire land,
  // and a member who already has a home needs it only on a free home's card.
  const inputs = [w, grown, on.claims, S.home, mapShown(), yards, yards ? neighboursVersion() : -1, on.picked];
  return keptMarks(inputs, () => marksFor(w, grown, yards));
}

/** The marks over the map, worked out (`marksNow`). */
function marksFor(w: World, grown: ReturnType<typeof countryWorld>, yards: boolean): Marks {
  let places = placesOf.get(w);
  if (places === undefined) placesOf.set(w, (places = new Map(w.sites.map((s, k) => [s.id, k]))));
  // A site by its region and its place in that region's sites, as sites.png names it.
  const box = (id: number): (Site & { region: number; place: number; at: number }) | undefined => {
    const at = places.get(id) ?? -1;
    const s = w.sites[at];
    const r = grown === null ? undefined : regionOfSite(grown, at);
    return s && r && { ...s, region: r.region, place: at - r.from.sites, at };
  };
  const all: SiteMark[] = [];
  // The marks, which the key reads, out where the key shows; the site picked at every step.
  for (const m of mapShown() ? marksOf(w, on.claims, need, on.room ?? undefined) : []) {
    const b = box(m.site);
    if (b === undefined) continue;
    if (m.is === "held") {
      // In its holder's colour: hatched over until their yard is drawn on it, then a band of it round the yard.
      const edge = heldColour(on.claims, m.site);
      if (edge === undefined) continue;
      // An edge of 1 and its dark line: two rings round it, as the brown held mark had.
      all.push({ ...b, wash: NO_WASH, edge, px: 1, hatch: yards && neighbourDrawn(m.site) ? "band" : "over" });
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
  const pickedMarks: SiteMark[] = picked === undefined ? [] : [{ ...picked, wash: NO_WASH, edge: CREAM, px: 3 }];
  return { all: [...all, ...pickedMarks], baked: all, picked: pickedMarks };
}

/** Joins the interface to the page once the country's world is open, if Leaf has it open. */
export async function openWorldUi(w: World, alone: () => void): Promise<void> {
  if (!worldOpen()) return;
  on.world = w;
  city.enterGate = (site) => void enterGate(site);
  on.alone = alone;
  city.see = seeYard;
  const capital = w.towns.find((t) => t.kind === "capital") ?? w.towns[0];
  // A yard played alone (`Later`) stands on no site: nothing of the country behind it, though a merge left it a site held.
  joined.home = () => runningHome(w);
  city.route = walkThere;
  joined.behind = () =>
    !homeless.alone &&
    !S.world.inside &&
    !deckAt(S.site) &&
    (!!city.walk || mapShown() || runningHome(w) !== undefined);
  joined.over = over;
  joined.traffic = (win) => {
    const running = runningHome(w)?.id;
    const sites =
      running === undefined ? [] : [running, ...S.home.outposts.flatMap((o) => (o.site === null ? [] : [o.site]))];
    return passingCarts(win, Date.now(), running === undefined ? [] : ownCarts(S.home, running), sites);
  };
  // The labels made once for what they say (the world, the claims, what is picked, the zoom's plates and signs, a dock
  // picking a town) and the same list handed out till that changes: a still or panning frame makes none.
  joined.labels = (world) => {
    const scale = TILE * S.view.z;
    const signs = signsAt(S.view.z);
    const picks = picking() ? pickInputs() : [];
    const car = city.walk ? city.walk.car : streetLink.parked;
    const streets = city.streets;
    const outposts = yourOutposts();
    return keptLabels(
      [
        world,
        on.claims,
        on.picked,
        scale >= PLATES_FROM,
        signs,
        picking(),
        outposts.join(),
        on.pin,
        streets?.places,
        scale >= 0.6,
        scale >= 1.5,
        scale >= 10.24,
        car?.model,
        car?.driving,
        car?.driving ? 0 : car?.x,
        car?.driving ? 0 : car?.y,
        ...picks,
      ],
      () => {
        const all = labelsOf(world, on.claims, on.picked, scale, signs, outposts);
        if (!picking()) {
          if (streets && !S.visiting && !firstHome.on && !homeless.on) {
            const free = all.findIndex((l) => l.room);
            all.splice(free < 0 ? all.length : free, 0, ...landmarks(streets, car ?? null, scale));
            if (on.pin) all.push(on.pin);
          }
          return all;
        }
        // While a place is picked (a town for a dock, an outpost gate), each place offered is named by its mark, first (`pick.ts`).
        const marks = pickLabels();
        const marked = new Set(marks.map((m) => m.text));
        // On the ordinary map your own sites always get a sign. Here they mustn't cover a choice.
        for (const l of all) if (!marked.has(l.text)) marks.push(l.keep ? { ...l, keep: false } : l);
        return marks;
      },
    );
  };
  joined.under = (p, project, unit) => {
    if (picking()) drawWay(p, project, unit);
    else if (city.walk?.map && (city.walk.body.going || city.walk.drive.goal)) traceTrip(p, project, unit, city.walk);
  };
  // The marks painted into the country's kept tiles below 8 pixels a tile, the same as drawn over it, at the page's
  // pixels (the hatching's are the device's); before each frame, the tiles of any whose mark changed are made again.
  joined.bake = {
    key: () => String(S.view.dpr),
    draw: (gl, cam, fw, fh) => {
      const sites = countrySites();
      const world = on.world;
      if (sites === undefined || world === null) return;
      drawMarks(gl, cam, fw, fh, sites, marksNow(world).baked, hatching(S.view.dpr), "bake");
    },
  };
  joined.before = () => {
    const world = on.world;
    if (world === null) return;
    const { baked } = marksNow(world);
    if (baked === bakedTold.marks) return;
    countryMarksMoved(marksMoved(bakedTold.marks, baked));
    bakedTold.marks = baked;
  };
  sendHooks.pick = (offer) => openPick(sendAsk(w, offer));
  Object.assign(pickHooks, {
    world: () => on.world,
    home: () => (S.visiting ? undefined : w.sites.find((s) => s.id === on.claims.mine)),
    root: () => root,
    redraw: draw,
    built: (town: number) => on.boards.find((b) => b.town === town)?.built ?? null,
    pays: (town: number) => {
      const order = on.boards.find((b) => b.town === town)?.order;
      const count = (goods: Readonly<Record<string, number>>): number =>
        Object.values(goods).reduce((a, b) => a + b, 0);
      return order
        ? {
            all: order.pay,
            cartPay: order.cartPay,
            ...shareOf(order),
            gave: count(order.yours),
            may: order.target === undefined ? count(order.cap) : order.target - count(order.given) + count(order.yours),
          }
        : null;
    },
  });
  // A dock's route to a town says the same of its order as the map's card (`sends/docks.ts`).
  townOrderHooks.yours = (town) => pickHooks.pays(town);
  if (city.streets && !firstHome.on && !homeless.on && !S.visiting) {
    city.streets.counter = (id) => {
      const town = w.towns.find((t) => t.id === id);
      const walk = city.walk;
      if (
        !town ||
        !walk ||
        !walk.offers({ id: "orders", index: id }) ||
        city.dismiss ||
        activeYard.leaving ||
        S.inInterior
      )
        return;
      closeCards();
      closePanel();
      const hold = life.child();
      const close = () => hold.close();
      city.dismiss = close;
      root.classList.add("city-counter");
      hold.hold(() => {
        city.dismiss = null;
        root.classList.remove("city-counter");
        pickCard(null);
        draw();
        document.getElementById("words")?.focus({ preventScroll: true });
      });
      hold.on(root, "click", (e) => {
        if (e.target === root) close();
      });
      hold.on(
        window,
        "keydown",
        (e) => {
          if (e.key === "Escape") {
            e.preventDefault();
            e.stopImmediatePropagation();
            close();
          }
        },
        { capture: true },
      );
      pickCard({ town: town.id });
      draw();
      root.querySelector<HTMLElement>(".c-dock button")?.focus({ preventScroll: true });
    };
  }
  // A buyer link only shows the price. Riding and sending still take their own press.
  townBuyers.open = (place, item) => {
    const town = on.world?.towns[place];
    if (!town || activeYard.leaving) return;
    closeCards();
    closePanel();
    closePick("stay");
    seeTown(town);
    on.ui?.showBuyer(item);
  };
  // A route points to the exact building. Wait for the new yard's art before opening its card.
  dockLinks.open = async (end) => {
    if (S.visiting || S.alone || S.inInterior || activeYard.leaving || !stillThere(S.home, end)) return;
    closeCards();
    closePanel();
    closePick("stay");
    setTool(null);
    if (on.picked !== null) {
      pickCard(null);
      draw();
    }
    if (S.world.site !== end.site) await buildOn(end.site);
    if (S.world.site !== end.site || !stillThere(S.home, end) || activeYard.leaving) return;
    const x = end.tile % S.world.land.w;
    const y = Math.floor(end.tile / S.world.land.w);
    frameAt(restAt(0).closest - 2, { x: (x + 0.5) * TILE, y: (y + 0.5) * TILE });
    openDockCard(x, y, pan);
  };
  openHooks.find = findOutpost;
  Object.assign(findHooks, {
    world: () => on.world,
    home: () => (S.visiting ? undefined : w.sites.find((s) => s.id === on.claims.mine)),
    show: seeYard,
  });
  joined.sign = (s) => {
    const claim = on.claims.claims.find((c) => c.site === s.id);
    const text = signOf(s, on.claims, yourOutposts());
    return { text, held: claim !== undefined, founder: claim?.founder === true };
  };
  const root = el("div", "c-root");
  document.body.append(root);
  const life = scope();
  life.hold(onClaims(claimed));
  life.hold(onTitlesChanged(() => void refresh()));
  const choosing = firstHome.on || homeless.on;
  const title = choosing ? "Choose a yard" : "My yard";
  const switchYard = (site: number | null) => {
    if (city.walk) city.end();
    void buildOn(site);
  };
  const returnHome = button("wood way-home", [yardIcon("home"), el("span", "words", { text: title })], () => {
    if (S.site === null || choosing) return toYard();
    switchYard(null);
  });
  returnHome.setAttribute("aria-label", title);
  tip(returnHome, title, () =>
    choosing ? "Pick a place to live." : "Return to your home yard. At home, find your feet.",
  );
  returnHome.classList.toggle("choosing", choosing);
  $("corner").prepend(returnHome);
  // The way out to the whole country, beside Back to town: not while a home is chosen, which is on the map already.
  if (!firstHome.on && !homeless.on) {
    const words = el("span", "", { text: mapName() });
    const map = button("wood map-out", [words], toggleMap);
    map.setAttribute("aria-label", mapName());
    const key = WORKS_KEYS.name("map");
    tip(map, mapName, () =>
      on.view === "map"
        ? "Back to you, close in."
        : `The whole country, your home marked.${key ? ` Key ${key}.` : ""} Yard, here, brings you back.`,
    );
    $("corner").prepend(map);
    [mapButton.now, mapButton.words] = [map, words];
  }
  // #corner is display:contents in the phone column. Keep signs clear of the actual buttons.
  const rail = Array.from(document.querySelectorAll<HTMLElement>("#corner > *, #purse, #power"));
  joined.clear = () => {
    const panels = on.ui?.clear() ?? [];
    const map = mapShown();
    if (map)
      for (const e of rail) {
        const r = e.getBoundingClientRect();
        if (r.width) panels.push(r);
      }
    const rects = panels.map((r) => ({ x: r.left, y: r.top, w: r.width, h: r.height }));
    if (map) return rects;
    return rects.length ? [...coverBoxes(), ...rects] : coverBoxes();
  };
  // Each site's land as a first yard would stand on it, made in a worker: the card says so till it comes.
  const sited = siteLands(w, life, draw, countrySiteIn);
  // A home the yard stood on is asked with the box it left with (`world_stood`), as the move asks it.
  on.lays = (site) => sited.lays(site, S.home, stoodOn(site));
  // The map's free homes and the suggested one, by the room the move needs, not by their box alone.
  on.room = (site) => sited.room(site, backAt(site) ? backNeed() : need());
  // A first home refused, the next nearest free one is suggested, but none already refused.
  const refused = new Set<number>();
  const claim = async (site: number): Promise<Refusal | null> => {
    const why = await change({
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ site }),
    });
    // Taken or moved, the yard is made or moved there: the page opens again on it (13-12: a move left the page blank for
    // up to a minute, its place on the new site before its yard on the new land).
    if (why === null) {
      outside.reload();
      return null;
    }
    if (!firstHome.on && !homeless.on) return why;
    // Refused for a moment (`slow_down`, no answer): the same site again. Refused for good: the next one that fits.
    if (why !== null && !movesOn(why)) return why;
    refused.add(site);
    const next = suggestHome(w, on.claims, need(), refused, on.room ?? undefined);
    on.picked = next === undefined ? (homeless.on ? nowhere() : null) : { site: next.id };
    if (next !== undefined) lookAt(next.x + next.w / 2, next.y + next.h / 2);
    draw();
    return why;
  };
  /** A card said once's button (a founder's gift, a Works refund): the card closed as its close closes it (`pickCard`). */
  const told = (): void => {
    pickCard(null);
    draw();
  };
  on.ui = countryUi(root, life, {
    pickup: (town, n, send) => {
      const did = doNow({ do: "townPickup", town, n, send });
      if ("refused" in did) {
        feed(`${did.why}.`);
        void refresh();
      }
      draw();
    },
    select: (p) => {
      if (city.dismiss && p === null) return city.dismiss();
      // While a dock picks a town, the card's close puts that town's card away.
      if (picking()) return unpick();
      if (p && "site" in p) return seeYard(p.site);
      sited.drop();
      pickCard(p);
      draw();
    },
    market: (at) => {
      on.market = at;
      draw();
    },
    claim,
    giveUp: () => change({ method: "DELETE" }),
    again: () => void refresh(),
    yard: toYard,
    frame: (target) => {
      if (target === "far" || target === "near") {
        zoom(target === "far" ? -1 : 1, innerWidth / 2, innerHeight / 2);
        return;
      }
      if (target === "home") {
        const site = runningHome(w);
        if (site) seeYard(site.id);
      } else if (capital) seeTown(capital);
    },
    map: () => {
      const home = w.sites.find((s) => s.id === on.claims.mine);
      if (home !== undefined) overHome(w, home);
      draw();
    },
    told,
    gift: giftPicture,
    later: () => {
      pickCard(null);
      homeless.alone = true;
      on.alone();
      draw();
      toYard();
    },
    land: (site) => sited.land(site),
    visit: (index) => walkThere({ kind: "track", index }),
    send: pickSend,
    back: closePick,
    take: (site) => pickAct(site),
    nextGate: (site) => void nextGate(site),
    buildHere: switchYard,
    home: () => switchYard(null),
  });
  // The world rests in what the status line and a card leave free (`camera.ts`): measured again as they come, go or grow.
  life.observe([...root.children], "size", () => cameraHooks.resized());
  // For a review page: where a world point is on the page, after looking at it (only while the world is open).
  Reflect.set(globalThis, "worksCountryAt", (x: number, y: number): { x: number; y: number; scale: number } => {
    lookAt(x, y, true);
    const cam = worldCamera();
    const at = { x: (x - cam.x) * cam.scale + innerWidth / 2, y: (y - cam.y) * cam.scale + innerHeight / 2 };
    return { ...at, scale: TILE * S.view.z };
  });
  // For a review page: outposts found on the map (`outposts/find.ts`): the picker opened, a gate picked, and a site's
  // card up (the house's card: `guide/cat.ts`).
  Reflect.set(globalThis, "worksFindOutpost", () => findOutpost());
  Reflect.set(globalThis, "worksPickGate", (site: number) => pickKey(site));
  Reflect.set(globalThis, "worksSeeSite", (site: number) => seeYard(site));
  // For a review page: where a world point is on the page now, the view left where it is (a drag's aim, `drive.ts` `panTo`).
  Reflect.set(globalThis, "worksScreenAt", (x: number, y: number): { x: number; y: number } => {
    const cam = worldCamera();
    return { x: (x - cam.x) * cam.scale + innerWidth / 2, y: (y - cam.y) * cam.scale + innerHeight / 2 };
  });
  // For a review page: the box of the plots your yard has bought, in world tiles: where its cleared ground meets the world.
  Reflect.set(globalThis, "worksYardBox", (): { x: number; y: number; w: number; h: number } => {
    const owned = S.world.land.plots.filter((p) => S.world.plots.includes(p.plot));
    const x0 = Math.min(...owned.map((p) => p.x));
    const y0 = Math.min(...owned.map((p) => p.y));
    const x1 = Math.max(...owned.map((p) => p.x + p.w));
    const y1 = Math.max(...owned.map((p) => p.y + p.h));
    return { x: place.x + x0, y: place.y + y0, w: x1 - x0, h: y1 - y0 };
  });
  // With no yard yet, the stand-in is kept off the world: nothing of a yard is drawn till one is made. A built yard on no
  // site is kept off it too, drawn alone: never on a site it does not hold.
  if (firstHome.on || homeless.on) Object.assign(place, { x: OFF_WORLD, y: OFF_WORLD });
  // The first claims locate the yard on the map. At an outpost the home
  // gate also changes, just as the first orders can come for collection.
  await refresh((answer) => {
    const claims = readClaims(answer);
    if (!claims || homeless.on) return;
    const active = [S.world, yardSite(w, claims)] as const;
    const home = [S.home, S.site === null ? undefined : runningHome(w, claims)] as const;
    function* gates() {
      for (const [yard, site] of [active, home]) {
        const { land } = yard;
        if (!site || !land.id || land.w !== site.w || land.h !== site.h) continue;
        yield* prepareGate(yard, site.gate.x - site.x, site.gate.y - site.y);
      }
    }
    return inSteps(gates(), life, (from, to) => spent.window?.between("lane", from, to));
  });
  bindYardPlace(() => yardSite(w));
  activeYard.use((yard) => {
    yard.hold(closePick);
    yard.hold(() => sited.drop());
    // Keep the destination card reachable, including its Home button.
    if (on.picked !== null && "site" in on.picked) {
      const site = S.site ?? on.claims.mine;
      pickCard(site === null ? null : { site });
      draw();
    }
  });
  // Everyone's carts on the roads to the towns, asked for every half minute while the page is in view.
  const carting = async (): Promise<void> => {
    if (document.visibilityState !== "visible") return;
    const answer = await ask("/v1/game/world/carts");
    if (answer.status === 200) heardAll(w, answer.body);
  };
  void carting();
  life.every(CARTS_EVERY, () => void carting(), "carts");
  // The towns' boards, asked for as often as the carts: what a town's card shows, and what you were paid.
  async function boarding(): Promise<void> {
    if (document.visibilityState !== "visible") return;
    const beforeSigns = shelf.version;
    const answer = await ask("/v1/game/world/towns");
    if (answer.status !== 200) return;
    hearSigns(answer.body, w.towns, beforeSigns);
    on.boards = boardsOf(answer.body);
    if (city.streets && !city.walk?.send)
      for (const b of on.boards) if (w.towns[b.town]?.district) city.streets.filled(b.filled, city.walk?.body, b.town);
    const board = on.boards.find((b) => b.town === (capital ? w.towns.indexOf(capital) : -1));
    if (board && city.streets) {
      const o = board.order;
      const progress = o && orderProgress(o);
      city.streets.order =
        o && progress
          ? {
              filled: board.filled,
              goods: new Intl.ListFormat("en").format(Object.keys(o.want).map(manyOf)),
              left: progress.of - progress.done,
            }
          : { filled: board.filled };
    }
    if (isRecord(answer.body) && num(answer.body.helpEarned))
      on.helpEarned = Math.max(on.helpEarned, answer.body.helpEarned);
    if (!S.visiting)
      for (const { town, order } of on.boards)
        if (order?.last) hearTownOrder(S.home, town, { ...order, last: order.last });
    sayPaid(w, on.boards);
    draw();
  }
  void boarding();
  life.every(CARTS_EVERY, () => void boarding(), "boards");
  Reflect.set(globalThis, "worksCarts", cartsShown);
  // For a review page: a town's card up, by the town's place; and where a tile of your yard is on the page, after looking at it.
  Reflect.set(globalThis, "worksTownCard", (town: number): string => {
    const t = w.towns[town];
    pickCard(t === undefined ? null : { town: t.id });
    draw();
    return t?.name ?? "no such town";
  });
  Reflect.set(globalThis, "worksYardTileAt", (x: number, y: number): { x: number; y: number; scale: number } => {
    const at = { x: place.x + x + 0.5, y: place.y + y + 0.5 };
    lookAt(at.x, at.y, true);
    const cam = worldCamera();
    return {
      x: (at.x - cam.x) * cam.scale + innerWidth / 2,
      y: (at.y - cam.y) * cam.scale + innerHeight / 2,
      scale: TILE * S.view.z,
    };
  });
  // For a journey: where a tile of the yard you build in lies on the screen, the camera left as it is; and the own
  // tiles of the pieces of a kind standing in it, by the kind's name, so a script presses where the page drew them.
  Reflect.set(globalThis, "worksYardAt", (x: number, y: number): { x: number; y: number } => {
    const cam = worldCamera();
    return {
      x: (place.x + x + 0.5 - cam.x) * cam.scale + innerWidth / 2,
      y: (place.y + y + 0.5 - cam.y) * cam.scale + innerHeight / 2,
    };
  });
  // A journey through a writer change follows the yard's clock and its owner's last visible pose.
  Reflect.set(globalThis, "worksFrameParts", () => spent.window?.sample());
  Reflect.set(globalThis, "worksVisit", () => {
    const owner = visibleOthers().find((f) => f.member.player === S.visiting?.id);
    return {
      tick: S.home.tick,
      reads: yardReads(),
      readCost: yardReadCost(),
      neighbours: on.claims.claims.filter((c) => neighbourDrawn(c.site)).length,
      owner: owner && { x: owner.x, alpha: owner.alpha },
    };
  });
  Reflect.set(globalThis, "worksPieces", (name: string): { x: number; y: number }[] => {
    const y = S.world;
    const found: { x: number; y: number }[] = [];
    for (let i = 0; i < y.kind.length; i++)
      if (KIND_INFO[y.kind[i] ?? NOTHING]?.name === name && pieceOf(y, i) === i)
        found.push({ x: i % y.land.w, y: Math.floor(i / y.land.w) });
    return found;
  });
  // For a journey: the country's rests as the wheel steps through them now, so a script asks the page, not a sum of its own.
  Reflect.set(globalThis, "worksRests", restsShown);
  // For a review page: the signs over the map as the last frame drew them, each with what it names, its board's middle on
  // the page, and whether a site lies under that middle (a press there opens the sign's card, not the site's).
  Reflect.set(globalThis, "worksSigns", () =>
    city.walk && !city.walk.map
      ? named.roadside.map(({ site, box: [x, y, width, height] }) => ({
          text: site.name,
          of: { site: site.id },
          ...toPage(x + width / 2 - place.x * TILE, y + height / 3 - place.y * TILE),
        }))
      : named.placed.flatMap((l) => {
          if (l.of === undefined) return [];
          const [bx, by, bw, bh] = l.board;
          const [x, y] = [named.left + (bx + bw / 2) / named.kx, named.top + (by + bh / 2) / named.ky];
          return [
            {
              text: l.text,
              of: l.of,
              x,
              y,
              over: on.world !== null && siteUnder(on.world, worldAt(x, y)) !== undefined,
            },
          ];
        }),
  );
  // For a review page: `n` tiles of the yard you build in a piece could go on, nearest its depot and apart: on a plot it
  // owns, with nothing on, under or beside them (the eight round each clear too), so a script builds where a player could.
  // For a review page: for each thing lying in the land, up to `n` tiles of the yard you build in that hold it, free to
  // build on and on a plot it owns, nearest its depot: where a script puts a gatherer on each thing.
  Reflect.set(globalThis, "worksDeposits", (n: number): Record<string, { x: number; y: number }[]> => {
    const y = S.world;
    const { w, depot } = y.land;
    const found: Record<string, { x: number; y: number; d: number }[]> = {};
    for (let i = 0; i < y.kind.length; i++) {
      const thing = y.land.deposit[i] ?? NOTHING;
      const plot = y.land.plots[y.land.plot[i] ?? -1]?.plot;
      if (!isItem(thing) || y.kind[i] !== NOTHING || plot === undefined || !y.plots.includes(plot)) continue;
      const [x, z] = [i % w, Math.floor(i / w)];
      (found[itemName(thing)] ??= []).push({ x, y: z, d: Math.hypot(x - depot[0], z - depot[1]) });
    }
    return Object.fromEntries(
      Object.entries(found).map(([name, tiles]) => [
        name,
        tiles
          .toSorted((a, b) => a.d - b.d)
          .slice(0, n)
          .map(({ x, y: z }) => ({ x, y: z })),
      ]),
    );
  });
  Reflect.set(globalThis, "worksFreeTiles", (n: number): { x: number; y: number }[] => {
    const y = S.world;
    const { w, h, depot } = y.land;
    const clear = (x: number, z: number): boolean => {
      const i = z * w + x;
      const plot = y.land.plots[y.land.plot[i] ?? -1]?.plot;
      return (
        x >= 0 &&
        z >= 0 &&
        x < w &&
        z < h &&
        y.kind[i] === NOTHING &&
        y.land.deposit[i] === NOTHING &&
        y.land.water[i] === 0 &&
        plot !== undefined &&
        y.plots.includes(plot)
      );
    };
    const free: { x: number; y: number; d: number }[] = [];
    for (let z = 1; z < h - 1; z++)
      for (let x = 1; x < w - 1; x++)
        if ([-1, 0, 1].every((dz) => [-1, 0, 1].every((dx) => clear(x + dx, z + dz))))
          free.push({ x, y: z, d: Math.hypot(x - depot[0], z - depot[1]) });
    // Nearest first, each three tiles or more from those before it, so pieces of up to two tiles stand on them apart.
    const picked: { x: number; y: number }[] = [];
    for (const t of free.toSorted((a, b) => a.d - b.d)) {
      if (picked.length >= n) break;
      if (picked.every((p) => Math.max(Math.abs(p.x - t.x), Math.abs(p.y - t.y)) >= 3)) picked.push({ x: t.x, y: t.y });
    }
    return picked;
  });
  // For a review page: the view taken close over a tile of the yard you build in, a step out from the closest, as a player
  // would zoom in to build there.
  Reflect.set(globalThis, "worksCloseTo", (x: number, y: number): void =>
    takeTo(restAt(0).closest - 1, () => yardPx({ x: place.x + x + 0.5, y: place.y + y + 0.5 })),
  );
  // For a review page: on plots the yard you build in owns, with nothing on them, its seam tiles and the plain beds of the
  // same things, nearest its depot first (`seams.ts`): where a script aims a gatherer as a player would.
  // And a seam tile on a plot it does not own yet: where a plot for sale holds seams.
  Reflect.set(globalThis, "worksSeams", (n: number): { seams: Pt[]; beds: Pt[]; forSale: Pt[]; place: Pt } => {
    const y = S.world;
    const { w, depot } = y.land;
    const owns = (i: number): boolean => {
      const plot = y.land.plots[y.land.plot[i] ?? -1]?.plot;
      return plot !== undefined && y.plots.includes(plot);
    };
    const tiles = (on: boolean, owned: boolean): Pt[] =>
      Array.from(y.land.deposit.keys())
        .filter((i) => owns(i) === owned && y.kind[i] === NOTHING && seamAt(y.land, i)?.on === on)
        .map((i) => ({ x: i % w, y: Math.floor(i / w) }))
        .toSorted((a, b) => Math.hypot(a.x - depot[0], a.y - depot[1]) - Math.hypot(b.x - depot[0], b.y - depot[1]))
        .slice(0, n);
    return {
      seams: tiles(true, true),
      beds: tiles(false, true),
      forSale: tiles(true, false),
      place: { x: place.x, y: place.y },
    };
  });
  // A home Leaf picked for the yard, or pieces given back as it was laid there: its card shown once on this device (kept
  // as shown when it shows), the yard opening as it always does.
  const mine = on.claims.mine;
  const housed =
    (on.claims.housed || on.claims.returned.length > 0) && mine !== null && keptText(HOUSED_KEY) !== String(mine)
      ? mine
      : null;
  if (firstHome.on || homeless.on) suggestFirst(w);
  else if (housed !== null) on.picked = { site: housed };
  // Cards said once, once Leaf has paid what they say, each till it is left (`pickCard`): a founder's gift, then a Works
  // refund; a card due this open waits behind them.
  const { gift: given, refund } = on.claims;
  const once: Picked[] = [];
  if (given) once.push({ gift: given.coins });
  if (refund) {
    const { coins, ...details } = refund;
    once.push({ refund: coins, ...details });
  }
  const [first, ...rest] = once;
  if (first !== undefined && !firstHome.on && !homeless.on) {
    Object.assign(waiting, { queue: [...rest, on.picked], housed });
    on.picked = first;
  } else if (housed !== null && !firstHome.on && !homeless.on) keepText(HOUSED_KEY, String(housed));
  draw();
}

/**
 * What the cards said once hold back till each is left (`pickCard`): the next of them, then the card due this open; and
 * the home whose housed card that is.
 */
const waiting: { queue: Picked[]; housed: number | null } = { queue: [], housed: null };

export function showEquipmentRefund(coins: number): void {
  const card = { refund: coins, equipment: true };
  if (saidOf(on.picked)) waiting.queue.unshift(card);
  else {
    waiting.queue = [on.picked];
    on.picked = card;
    draw();
  }
}

/**
 * The card the page shows, picked: the one way it changes while a card said once is up, so that leaving it however it is
 * left tells Leaf once, and the card it held back shows when it is closed or waits for a later open (`nextCard`).
 */
function pickCard(p: Picked): void {
  on.pin = null;
  on.market = null;
  const [after = null, ...rest] = waiting.queue;
  const next = nextCard(on.picked, p, after);
  if (next.told !== null) {
    if (!on.picked || !("equipment" in on.picked && on.picked.equipment))
      void ask(`/v1/game/world/${next.told}`, { method: "POST" });
    // The next card said once shows, the rest still behind it; or the card held back, and nothing more is held.
    if (next.shown && saidOf(next.picked) !== null) waiting.queue = rest;
    else {
      if (next.shown && waiting.housed !== null) keepText(HOUSED_KEY, String(waiting.housed));
      Object.assign(waiting, { queue: [], housed: null });
    }
  }
  on.picked = next.picked;
}

/** Where this device keeps the home whose picked card it has shown (`PICKED`). */
const HOUSED_KEY = "works.home-picked-shown.v1";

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
  const room = on.room ?? undefined;
  const site = homeless.on ? homeFor(w, on.claims, need(), room) : suggestHome(w, on.claims, need(), new Set(), room);
  // A built yard no free home holds is told so, on a card whose one button plays it alone for now.
  on.picked = site !== undefined ? { site: site.id } : homeless.on ? nowhere() : null;
  if (site !== undefined) overHome(w, site);
}

/** The view out over a site and the capital's square, both in it. */
function overHome(w: World, site: Site): void {
  const capital = w.towns.find((t) => t.kind === "capital") ?? w.towns[0];
  if (capital === undefined) return;
  const q = capital.square;
  const [x0, y0] = [Math.min(q.x, site.x), Math.min(q.y, site.y)];
  const [x1, y1] = [Math.max(q.x + q.w, site.x + site.w), Math.max(q.y + q.h, site.y + site.h)];
  zoomTo({ x: x0 - 40, y: y0 - 40, w: x1 - x0 + 80, h: y1 - y0 + 80 }, true);
}
