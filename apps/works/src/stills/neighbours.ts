/**
 * The neighbours' yards round you, held still and drawn (`docs/COUNTRY.md` 11). Each frame round your
 * own yard on its site: the claimed sites within reach of the view are wanted (`held.ts`), your own
 * never; each still that has come is given its land's own art (kept by the land), a few trees a frame
 * within `ART_MS`; and those with their art are laid over the country's ground (`art/sited.ts`), take
 * the country's trees and houses off their plots (`countryside.ts`), and are drawn by the scene
 * (`drawn.ts`): those in or near the view running on from where they stood (`run.ts`), the rest as
 * they stood. Every free home or outpost site within reach is laid the same way with its natural land
 * (`free.ts`, drawn by `bare.ts`), so what shows of any site is its own land, never the country's plan
 * under it. A yard alone, a visit, and a page out of the country hold none.
 */
import {
  clockOf,
  decode,
  encode,
  type Land,
  NONE,
  type Place,
  readView,
  stillAt,
  type Yard,
} from "@sequoia-leaf/factory";
import { ask } from "@sequoia-leaf/kit/net.ts";
import { scope } from "@sequoia-leaf/kit/scope.ts";
import type { Region } from "@sequoia-leaf/land";

import { TILE } from "../art/belts.ts";
import { countryside } from "../countryside.ts";
import type { Claim } from "../figure/claims.ts";
import { out } from "../figure/out.ts";
import type { Box } from "../ground-source.ts";
import { giveLands, lands, takeLand, takeLands } from "../lands.ts";
import { layout } from "../layout.ts";
import { fromCountry, toCountry } from "../origin.ts";
import { S } from "../state.ts";
import { leadAt, waitingForLeaf } from "../yard.ts";
import { yoursBeside, yoursLaid, yoursWhose } from "../yours.ts";
import { awaitedOf, showAwaited } from "./awaited.ts";
import { clearedOf } from "./bare.ts";
import { awayBySite, Catching } from "./catching.ts";
import {
  type FreeDrawn,
  freesShown,
  letShownGo,
  showStills,
  type StillDrawn,
  stillHooks,
  stillsShown,
} from "./drawn.ts";
import { FreeLands, type FreeNet, freeSites, fromLeaf } from "./free.ts";
import { homesOf, STILL_REACH, Stills, type StillsNet, wantedSites } from "./held.ts";
import { artOf } from "./land-art.ts";
import { BRING_MS, Bringing, pageNow } from "./now.ts";
import { byTheRules, farFrom, keepsRunning, runNeighbours, type RunSource, stopRunning } from "./run.ts";
import { type Fetched, moveWatch, walkedIn, type WatchNet } from "./watched.ts";

/** The most milliseconds a frame spends making the stills' land art. */
const ART_MS = 2;

/** Each still as drawn, by its yard; each free site's land, by its land; and each held yard's site. */
const drawnOf = new WeakMap<Yard, StillDrawn>();
const siteOf = new WeakMap<Yard, number>();
const freeOf = new WeakMap<Land, FreeDrawn>();

/** Leaf, for the store: a still's state read on the land records it names, taken for it, and given back as it is let go. */
export const stillsNet: StillsNet = {
  ask,
  read: async (state) => {
    const v = readView(state);
    if (v === null) return null;
    const { ids, whole } = await takeLands(v.yard);
    const yard = whole ? decode(v.yard, lands) : null;
    // A read that fails part way (a record that did not come, a yard that does not read) keeps nothing.
    if (yard === null) giveLands(ids);
    return yard === null ? null : { yard, lands: ids };
  },
  drop: (still) => {
    giveLands(still.lands);
    stopRunning(still.yard);
    // Out of the list shown now, near or far (the list is published again only near): nothing draws it again.
    letShownGo(still.yard);
    stillHooks.gone(still.yard);
    // Let go part way to now: its job is dropped, and what would have come of it is let go.
    held.catching?.forget(still.yard);
    held.bringing?.forget(still.yard);
  },
  // The yard you walked into is followed live: the watch is its truth, and only its still fetched fresh replaces it.
  keeps: (held, next) => watching(held) || keepsRunning(held, next),
};

/** Whether a yard is the one you walked into, followed live by the watch. */
const watching = (y: Yard): boolean => walkedIn.now?.heard === true && siteOf.get(y) === walkedIn.now.site;

/** Each running yard's source of ticks: Leaf's word for the yard you walked into, the rules' for the rest. */
const sourceOf = (d: StillDrawn): RunSource => (watching(d.yard) ? (walkedIn.now?.source ?? byTheRules) : byTheRules);

/** The page's clock, which a frame's time for running yards is read on (`runNeighbours`). */
const pageClock = (): number => performance.now();

/** The site of the neighbour's yard you stand inside (on a plot it owns), if any: page pixels `at`. */
function insideOf(at: Place, stills: Stills): number | null {
  for (const s of stills.all()) {
    const corner = fromCountry(s.site.x * TILE, s.site.y * TILE);
    const { land } = s.yard;
    const [tx, ty] = [Math.floor((at.x - corner.x) / TILE), Math.floor((at.y - corner.y) / TILE)];
    if (tx < 0 || ty < 0 || tx >= land.w || ty >= land.h) continue;
    const plot = land.plot[ty * land.w + tx] ?? NONE;
    if (plot !== NONE && layout(s.yard).owned[plot] === true) return s.site.n;
  }
  return null;
}

/**
 * Leaf's watch goes to the neighbour's yard you step inside, and back to your own as you step out
 * (`moveWatch`); a fetch of its still due again is made (`Watched.step`).
 */
function stepWatch(
  o: NonNullable<ReturnType<typeof out>>,
  stills: Stills,
  claims: readonly Claim[],
  now: number,
): void {
  const room = o.crowd.room;
  if (!room) return;
  const site = insideOf(o.place, stills);
  const owner = claims.find((k) => k.site === site)?.owner;
  const to = site === null || owner === undefined ? null : { site, owner };
  moveWatch(to, room, o.who, waitingForLeaf, (n) => watchNet(stills, n), now);
  walkedIn.now?.step(now);
}

/** What a watch of a site asks of the page: its still fetched fresh, put in the store as the site's yard, or let go. */
export function watchNet(stills: Stills, site: number): WatchNet {
  /** The still of this watch's being brought on to now, if any: dropped as the watch is let go. */
  const working: { yard: Yard | null } = { yard: null };
  return {
    // The watch's number checked before anything of its answer is handed on: a still for a watch no
    // longer in hand is not brought on (as first, it would drop the newer watch's), only handed back.
    fetch: (mine) => fetchFresh(site)().then((got) => (mine() ? bringFetched(got, stills, working) : got)),
    put: (still) => stills.put(site, still, performance.now()),
    drop: (still) => stillsNet.drop(still),
    letGo: () => {
      if (working.yard !== null) held.bringing?.forget(working.yard);
      working.yard = null;
    },
  };
}

/**
 * A site's still fetched fresh (`Cache-Control: no-cache`: the yard as Leaf keeps it now, never one
 * made in the last seconds, and kept by no browser), read on its land records, with the revision it is
 * at; null where none came. Asked only once Leaf watches the site's room, and put in the store only if
 * the watch that asked is still the newest (`watched.ts`).
 */
export const fetchFresh =
  (site: number): (() => Promise<Fetched | null>) =>
  async () => {
    const answer = await ask(`/v1/game/country/stills/${site}`, {
      cache: "no-store",
      headers: { "cache-control": "no-cache" },
    });
    const body = answer.status === 200 && typeof answer.body === "object" ? answer.body : null;
    const rev = body !== null && "rev" in body ? body.rev : null;
    const tag = body !== null && "tag" in body ? body.tag : null;
    if (typeof rev !== "number" || typeof tag !== "string" || body === null || !("state" in body)) return null;
    const read = await stillsNet.read(body.state);
    return read === null ? null : { still: { tag, ...read }, rev };
  };

/** What a still's ground is laid by: Leaf's tag for it, and what its yard owns and has cleared, so that a plot bought by a yard followed live is laid again. */
export const groundTagOf = (d: Pick<StillDrawn, "tag" | "yard">): string =>
  `${d.tag}|${d.yard.plots.join(".")}|${d.yard.cleared.join(".")}`;
/** The grounds laid last, by their tags. */
const laid = { key: "" };

/** Leaf, for the free sites' lands: its lists, and a record taken and read as a still's, and given back. */
export const freeNet: FreeNet = { ask, take: takeLand, give: giveLands };
const held: {
  stills: Stills | null;
  frees: FreeLands | null;
  bringing: Bringing | null;
  catching: Catching | null;
} = {
  stills: null,
  frees: null,
  bringing: null,
  catching: null,
};

const bringingOf = (): Bringing => (held.bringing ??= new Bringing(pageNow(scope(), lands)));
/** Which yards are brought on to now and when they swap in (`catching.ts`), over the stills held. */
const catchingOf = (stills: Stills): Catching =>
  (held.catching ??= new Catching(bringingOf(), (from, to) => swapIn(stills, from, to)));

/** What the page has brought on to now so far, for a review page; null before any still. */
export const bringingCounts = (): Bringing["counts"] | null => held.bringing?.counts ?? null;

/**
 * For a review page: a copy of the still held for a site, as if its owner had left it `hours` ago,
 * brought on to now by the page's own queue (what a phone does while it runs): the ticks it ran and
 * the milliseconds it took; null where no still is held there.
 */
export async function bringAsIfAway(site: number, hours: number): Promise<{ ticks: number; ms: number } | null> {
  const s = held.stills?.all().find((h) => h.site.n === site);
  const bringing = held.bringing;
  if (!s || !bringing) return null;
  const copy = decode(encode(s.yard), lands);
  if (!copy) return null;
  copy.seen = { ...copy.seen, tick: copy.tick };
  copy.at = bringing.leafNow() - hours * 3_600_000;
  const began = performance.now();
  const to = await bringing.bring(copy, false, () => 0);
  return to && { ticks: to.tick - copy.tick, ms: performance.now() - began };
}

/**
 * The yard you walked into, fetched fresh: brought on to now before the watch takes it (first of all
 * that wait), so its copy follows from now, never from the still's past; null where it is let go first.
 */
async function bringFetched(
  got: Fetched | null,
  stills: Stills,
  working: { yard: Yard | null },
): Promise<Fetched | null> {
  if (got === null) return null;
  working.yard = got.still.yard;
  const to = await bringingOf().bring(got.still.yard, true, () => Number.NEGATIVE_INFINITY);
  if (working.yard === got.still.yard) working.yard = null;
  if (to === null) {
    stillsNet.drop(got.still);
    return null;
  }
  catchingOf(stills).brought(to);
  // Leaf's clock as it is now for this yard, ahead of the tick it was brought to by Leaf's lead.
  return { still: { ...got.still, yard: to }, rev: got.rev, lead: clockOf(to, bringingOf().leafNow()) - to.tick };
}

/** A yard brought on to now takes the running one's place, if its site holds that still yet; gives whether it did. */
function swapIn(stills: Stills, from: Yard, to: Yard): boolean {
  const site = siteOf.get(from);
  if (site === undefined || !stills.swap(site, from, to)) return false;
  siteOf.set(to, site);
  stopRunning(from);
  stillHooks.gone(from);
  return true;
}

/**
 * The stills shown, as `catching.ts` sees them (in the view or not, how far): asked for, dropped and
 * swapped in; and each site whose yard, brought on to now, stands at its away limit (`awayBySite`).
 */
function bringShown(shown: readonly StillDrawn[], stills: Stills, view: Box, now: number): void {
  const catching = catchingOf(stills);
  catching.frame(
    shown.map((d) => ({ yard: d.yard, inView: farFrom(d, view) === 0, far: farFrom(d, view) })),
    now,
    performance.now() + BRING_MS,
  );
  for (const d of shown) {
    const site = siteOf.get(d.yard);
    if (site === undefined) continue;
    if (catching.isBrought(d.yard) && d.yard.tick >= stillAt(d.yard)) awayBySite.set(site, d.yard.open.away);
    else awayBySite.delete(site);
  }
}

/** A box of the page as tiles of the country, whole tiles round it. */
function tilesOf(view: Box): Box {
  const at = toCountry(view.x, view.y);
  const [x, y] = [Math.floor(at.x / TILE), Math.floor(at.y / TILE)];
  return { x, y, w: Math.ceil((at.x + view.w) / TILE) - x, h: Math.ceil((at.y + view.h) / TILE) - y };
}

/** A frame at `now` (the page's clock, milliseconds), round a yard on its site: the country's land in view (`countryside.ts`), and the neighbours held still round it. */
export function stepRound(now: number): void {
  const view = { x: S.cam.x, y: S.cam.y, w: S.view.w, h: S.view.h };
  countryside()?.step(view);
  stepNeighbours(view, now);
}

/** Whether two lists hold the same things in the same order. */
const same = <T>(a: readonly T[], b: readonly T[]): boolean => a.length === b.length && a.every((d, k) => d === b[k]);

/** The neighbours held still, each drawn once its land's art has come. */
function stillsDrawn(stills: Stills, until: number): StillDrawn[] {
  const shown: StillDrawn[] = [];
  for (const s of stills.all()) {
    const art = artOf(s.yard.land, until);
    if (art === null) continue;
    const at = { x: s.site.x * TILE, y: s.site.y * TILE };
    const d = drawnOf.get(s.yard) ?? { yard: s.yard, at, art, tag: s.tag, t: S.t, lead: 0, runs: false };
    drawnOf.set(s.yard, d);
    siteOf.set(s.yard, s.site.n);
    shown.push(d);
  }
  return shown;
}

/** The free sites' lands held, each drawn once its art has come. */
function freesDrawn(frees: FreeLands, until: number): FreeDrawn[] {
  const shown: FreeDrawn[] = [];
  for (const f of frees.all()) {
    const art = artOf(f.land, until);
    if (art === null) continue;
    const d = freeOf.get(f.land) ?? {
      land: f.land,
      at: { x: f.site.x * TILE, y: f.site.y * TILE },
      art,
      tag: `free-${f.site.n}`,
    };
    freeOf.set(f.land, d);
    shown.push(d);
  }
  return shown;
}

/**
 * The held sites within reach whose yards are not drawn (`awaited.ts`): fenced and signed for what the
 * page knows of them, the yard coming or none, on the plan's parcel and the claim's gate.
 */
function awaitRound(
  plan: Region["layout"],
  claims: readonly Claim[],
  me: string,
  shown: readonly StillDrawn[],
  stills: Stills,
  tiles: Box,
): void {
  const drawn = new Set(shown.flatMap((d) => siteOf.get(d.yard) ?? []));
  const reach = {
    x: tiles.x - STILL_REACH,
    y: tiles.y - STILL_REACH,
    w: tiles.w + 2 * STILL_REACH,
    h: tiles.h + 2 * STILL_REACH,
  };
  const near = (n: number): boolean => {
    const p = plan.siteKnown(n);
    return (
      p !== undefined &&
      p.x < reach.x + reach.w &&
      p.y < reach.y + reach.h &&
      p.x + p.w > reach.x &&
      p.y + p.h > reach.y
    );
  };
  const list = awaitedOf(claims, { me, drawn, noYard: (n) => stills.noYard(n), near });
  const parcel = (n: number) => {
    const p = plan.siteKnown(n);
    return p === undefined ? undefined : { p, outline: plan.outline(p) };
  };
  const gate = (n: number): Place | null => {
    const g = claims.find((k) => k.site === n)?.gate;
    const at = g === undefined ? null : toCountry(g.x, g.y);
    return at === null ? null : { x: Math.floor(at.x / TILE), y: Math.floor(at.y / TILE) };
  };
  showAwaited(list, parcel, gate);
}

/**
 * The neighbours held still round the view (the page's pixels), and the land of every free site round
 * it (`free.ts`): what shows of a site is its own land, taken or not, never the country's plan under it.
 */
function stepNeighbours(view: Box, now: number): void {
  const c = countryside();
  const o = out();
  if (c === null || o === null) return;
  const stills = (held.stills ??= new Stills(stillsNet));
  const frees = (held.frees ??= new FreeLands(fromLeaf(freeNet, () => performance.now())));
  const claims = o.claims();
  const claimed = homesOf(claims);
  const anybody = new Set(claims.map((k) => k.site));
  const mine = new Set(claims.flatMap((k) => (k.owner === o.who ? [k.site] : [])));
  const sitesIn = (x0: number, y0: number, x1: number, y1: number) => c.region.region.layout.sitesIn(x0, y0, x1, y1);
  const tiles = tilesOf(view);
  stills.keep(claimed);
  stills.want(wantedSites(sitesIn, claimed, tiles, mine), now);
  frees.keep(anybody);
  frees.want(freeSites(c.region.region, anybody, tiles, STILL_REACH), now);
  const until = performance.now() + ART_MS;
  const shown = stillsDrawn(stills, until);
  const free = freesDrawn(frees, until);
  awaitRound(c.region.region.layout, claims, o.who, shown, stills, tiles);
  // Your other yards near the view, drawn beside as the state runs them: never stills (`yours.ts`).
  const yours = yoursBeside(tiles, STILL_REACH, until, leadAt(now));
  // Those in or near the view run on (`run.ts`), every frame, the one you walked into by Leaf's word;
  // a free site's land has nothing to run.
  stepWatch(o, stills, claims, now);
  bringShown(shown, stills, view, now);
  runNeighbours(shown, view, now, pageClock, sourceOf, (d) => watching(d.yard));
  const [was, wasFree, all] = [stillsShown(), freesShown(), [...shown, ...yours]];
  const key = [...shown.map(groundTagOf), ...yours.map(yoursWhose), ...free.map((d) => d.tag)].join(",");
  if (same(all, was) && same(free, wasFree) && key === laid.key) return;
  laid.key = key;
  showStills(all, free);
  // Laid over the ground, and kept to be laid again over a new ground (a home taken where you stand).
  c.lay([
    ...shown.map((d) => ({
      land: d.yard.land,
      at: d.at,
      cleared: (n: number) => layout(d.yard).owned[n] === true,
      tag: groundTagOf(d),
    })),
    ...yours.map(yoursLaid),
    ...free.map((d) => ({ land: d.land, at: d.at, cleared: clearedOf(d.land), tag: d.tag })),
  ]);
}
