/**
 * The neighbours' yards on their sites, while the country is behind the yard (`country-behind.ts`):
 * which (the claimed home sites and held outpost gates in or beside the view, not the member's own, from
 * Leaf's claims, read again every half minute), and what (each yard as Leaf kept it, its still, asked for
 * nearest the view first, two at a time, and asked again only when its claim's revision moved: an outpost
 * is its holder's whole state, drawn at the outpost's yard, and runs as that state does). How they are
 * drawn is `kept-yards.ts`: each made once into kept pictures, nothing of them worked out again each frame.
 * And your own other yards beside the one you build in (`yoursIn`): your state's own, live, never asked for.
 */
import { sameSign, type ShopSign } from "@sequoia-leaf/core/keepers.ts";
import { FACTORY, stillAt, type Yard, yardAt, yardsOf } from "@sequoia-leaf/factory";
import { ask, isRecord } from "@sequoia-leaf/kit/net.ts";
import type { Site, World } from "@sequoia-leaf/world";

import { TILE } from "./art/belts.ts";
import { signTag } from "./art/signs.ts";
import { yoursTag } from "./art/sited.ts";
import { countryWorld, joined } from "./country-behind.ts";
import { keepClaims } from "./country/claims.ts";
import { isSign, shelf } from "./country/signs.ts";
import { siteGateOf, tellGate } from "./figure/gate.ts";
import type { Box } from "./ground-source.ts";
import { groundOf } from "./kept-yards.ts";
import { giveLands, lands, takeLands } from "./lands.ts";
import { layoutSteps } from "./layout.ts";
import { S } from "./state.ts";
import type { StillDrawn } from "./stills/drawn.ts";
import { artOf } from "./stills/land-art.ts";
import { place } from "./view/camera.ts";
import { yourSite } from "./world-known.ts";

/** A claim as Leaf lists it: the site (a home's, or an outpost gate's), who holds it, and their yard's revision. */
interface Claim {
  readonly site: number;
  readonly player: string;
  readonly rev: number;
  readonly sign: ShopSign | null;
}

/**
 * A neighbour's yard in hand, for one holder of one site: the revision of the claim it was asked for
 * at (Leaf may hand back a later one: the still says its own), the still once it came and the land
 * records it is read with (`takeLands`), whether it is being asked for, and what of it is made ahead of
 * its first piece (its layout, its land's ground).
 */
interface Held {
  readonly player: string;
  asked: number;
  still: StillDrawn | null;
  lands: readonly string[];
  asking: boolean;
  laid: boolean;
  ground: boolean;
}

/** How many stills may be asked for at once. */
const ASKING = 2;
/** How long a frame may spend making ready a neighbour that has come (its land's art, its layout, its ground), in milliseconds: one of those at least. */
const READY_MS = 2;
/** How far the view moves before the sites beside it are looked for again, in art pixels. */
const STEP = 512;

const on: {
  claims: readonly Claim[];
  mine: number | null;
  held: Map<number, Held>;
  /** How many stills are being asked for now. */
  asking: number;
  /** Counts each change to a neighbour held: a still come, or more of one made ready (`neighboursVersion`). */
  version: number;
  near: { key: string; sites: ReadonlyMap<number, Box> };
  /**
   * The claims on the sites in or beside the view, nearest its middle first, found again only when the claims or those
   * sites change (the view crosses a `STEP`); and once every one of them is drawn, the list drawn, at the version it was.
   */
  claimed: {
    claims: readonly Claim[];
    sites: ReadonlyMap<number, Box>;
    in: readonly { c: Claim; box: Box }[];
    drawn: { list: readonly StillDrawn[]; version: number } | null;
  };
} = {
  claims: [],
  mine: null,
  held: new Map(),
  asking: 0,
  version: 0,
  near: { key: "", sites: new Map() },
  claimed: { claims: [], sites: new Map(), in: [], drawn: null },
};

/** Changes when a neighbour held changes: a still come, or more of one made ready, so whether it is drawn (`neighbourDrawn`). */
export const neighboursVersion = (): number => on.version;

/** The world's sites a member may hold (homes and outpost gates), found once. */
const homes = new WeakMap<World, readonly Site[]>();

const readClaim = (v: unknown): Claim | null =>
  isRecord(v) && typeof v.site === "number" && typeof v.rev === "number" && typeof v.player === "string"
    ? { site: v.site, player: v.player, rev: v.rev, sign: isSign(v.sign) ? v.sign : null }
    : null;

const signs = new Map<string, ShopSign>();
export const visitingSign = (id: string) => signs.get(id) ?? null;

export function neighbourClaims(body: unknown): void {
  if (!isRecord(body) || !Array.isArray(body.claims)) return;
  // The held outpost gates beside the homes: one site, one holder, as for a home.
  const outposts = Array.isArray(body.outposts) ? body.outposts : [];
  on.claims = [...body.claims, ...outposts].map(readClaim).filter((c): c is Claim => c !== null);
  signs.clear();
  for (const claim of on.claims) if (claim.sign) signs.set(claim.player, claim.sign);
  on.mine = typeof body.mine === "number" ? body.mine : null;
}

/** A neighbour's yard asked of Leaf for the claim `c`, decoded and kept by its holder and the revision Leaf handed back. */
async function askStill(c: Claim, held: Held): Promise<void> {
  held.asking = true;
  on.asking++;
  // Asked once a claim's revision: one that fails, or comes back later than asked, is not asked again till the claim moves.
  held.asked = c.rev;
  try {
    const { status, body } = await ask(`/v1/game/world/yard/${c.site}`);
    if (status !== 200 || !isRecord(body) || !isRecord(body.still) || typeof body.still.yard !== "string") return;
    if (typeof body.player === "string" && body.player !== held.player) return;
    // A yard on its site's land names that land's record: fetched and held while the still is, as the member's own is.
    const text = body.still.yard;
    const taken = await takeLands(text);
    const state: Yard | null = taken.whole ? FACTORY.decode(text, lands) : null;
    // An outpost's still is its holder's whole state: its yard is the outpost's (`yardAt`), the home's for a home.
    const outpost = state?.outposts.some((o) => o.site === c.site) === true;
    const yard = state !== null && outpost ? yardAt(state, c.site) : state;
    // Let go meanwhile (another holder came): what it took is given back.
    if (yard === null || on.held.get(c.site) !== held) {
      giveLands(taken.ids);
      return;
    }
    giveLands(held.lands);
    held.lands = taken.ids;
    const rev = typeof body.rev === "number" ? body.rev : c.rev;
    // A holder's home and outpost are kept apart by their tags: each its own pictures.
    const tag = outpost ? `${held.player}:${rev}@${c.site}` : `${held.player}:${rev}#${signTag(c.sign)}`;
    held.still = { yard, sign: c.sign, at: { x: 0, y: 0 }, t: S.t, lead: 0, runs: false, art: null, tag };
    held.laid = held.ground = false;
  } finally {
    held.asking = false;
    on.asking--;
    // A request ended, with a still or without: what is drawn, and who may be asked next, are worked out again.
    on.version++;
  }
}

/** Where a site's land lies on the page, in its pixels: from the running yard's site corner (`place`). */
const boxOf = (s: Site): Box => ({
  x: (s.x - place.x) * TILE,
  y: (s.y - place.y) * TILE,
  w: s.w * TILE,
  h: s.h * TILE,
});

/** Whether a land's box on the page lies in or beside `view`: within half a view and a step of it. */
function beside(box: Box, view: Box): boolean {
  const [gx, gy] = [view.w / 2 + STEP, view.h / 2 + STEP];
  if (box.x > view.x + view.w + gx || box.y > view.y + view.h + gy || box.x + box.w < view.x - gx) return false;
  return box.y + box.h >= view.y - gy;
}

/** The sites a member may hold, not the member's own, in or beside `view` (by half a view, so that a yard is there as it comes into view), where their land lies on the page; worked out again only as the view moves a step or the member's yard moves. */
function sitesNear(world: World, view: Box): ReadonlyMap<number, Box> {
  const key = [
    place.x,
    place.y,
    on.mine,
    S.visiting?.id,
    S.home.outposts.length,
    Math.floor(view.x / STEP),
    Math.floor(view.y / STEP),
    view.w,
    view.h,
  ].join();
  if (key === on.near.key) return on.near.sites;
  const all = homes.get(world) ?? world.sites.filter((s) => s.kind === "home" || s.kind === "outpost");
  homes.set(world, all);
  const sites = new Map<number, Box>();
  for (const s of all) {
    // The running yard's site is its own to draw; your home and outposts too (`yoursIn`), but in a visit, where they are a
    // neighbour's like any other.
    if (S.visiting === null && (s.id === on.mine || yardAt(S.home, s.id) !== null)) continue;
    if (s.x === place.x && s.y === place.y) continue;
    const box = boxOf(s);
    if (beside(box, view)) sites.set(s.id, box);
  }
  on.near = { key, sites };
  return sites;
}

/**
 * The neighbours' yards round `view` (the page's pixels), nearest its middle first, those made ready:
 * a frame makes ready a little more of those that have come (their land's art a few trees at a time,
 * then their layout, then their land's ground, one at least). Empty while the country is not behind
 * the yard. The claims are read only while a home site not the member's own is in or beside the view,
 * at most every half minute: a page with nothing of a neighbour on screen asks Leaf nothing.
 */
export function neighboursIn(view: Box): readonly StillDrawn[] {
  const world = countryWorld();
  if (world === null || !joined.behind()) return [];
  const near = sitesNear(world, view);
  if (near.size === 0) return [];
  keepClaims(performance.now());
  // The claims round the view, nearest its middle first, worked out as the view crosses a step or the claims change; and
  // once all of them are drawn, the same list till then or till a neighbour changes: a frame does no work a home.
  if (on.claimed.claims !== on.claims || on.claimed.sites !== near) {
    const [mx, my] = [view.x + view.w / 2, view.y + view.h / 2];
    const away = (b: Box): number => Math.hypot(b.x + b.w / 2 - mx, b.y + b.h / 2 - my);
    const claims = on.claims;
    const round = claims.flatMap((claim) => {
      const site = near.get(claim.site);
      return site ? [{ c: claim, box: site }] : [];
    });
    on.claimed = { claims, sites: near, in: round.toSorted((a, b) => away(a.box) - away(b.box)), drawn: null };
  }
  const kept = on.claimed.drawn;
  if (kept !== null && kept.version === on.version) return kept.list;
  let asking = on.asking;
  const until = performance.now() + READY_MS;
  const out: StillDrawn[] = [];
  for (const { c, box } of on.claimed.in) {
    // Who holds a site is part of what is kept for it: a new holder's yard is asked for afresh.
    let held = on.held.get(c.site);
    if (held?.player !== c.player) {
      if (held !== undefined) giveLands(held.lands);
      held = { player: c.player, asked: -1, still: null, lands: [], asking: false, laid: false, ground: false };
      on.held.set(c.site, held);
    }
    // A changed sign needs a new picture, never a new yard read.
    if (held.still && !sameSign(held.still.sign ?? null, c.sign)) {
      held.still = { ...held.still, sign: c.sign, tag: held.still.tag.split("#")[0] + "#" + signTag(c.sign) };
      on.version++;
    }
    if (!held.asking && held.asked !== c.rev && asking < ASKING) {
      asking++;
      void askStill(c, held);
    }
    // Its site's gate told before its layout is worked out: its lane runs from it.
    if (held.still !== null && siteGateOf(held.still.yard.land) === null) {
      const s = (homes.get(world) ?? []).find((h) => h.id === c.site);
      if (s) tellGate(held.still.yard.land, s.gate.x - s.x, s.gate.y - s.y);
    }
    const still = ready(held, box, until);
    if (still) out.push(still);
  }
  if (out.length === on.claimed.in.length) on.claimed.drawn = { list: out, version: on.version };
  return out;
}

/** Whether a neighbour's yard on `site` has come and is made ready, so that it is drawn (`ready`). */
export function neighbourDrawn(site: number): boolean {
  const h = on.held.get(site);
  return h !== undefined && h.still !== null && h.still.art !== null && h.laid && h.ground;
}

// A live outpost can change while its layout is being prepared. Resume only
// the same revision and site gate. The weak key goes with the copy being drawn.
const preparing = new WeakMap<
  Yard,
  {
    rev: number;
    site: ReturnType<typeof siteGateOf>;
    steps: ReturnType<typeof layoutSteps>;
  }
>();

function laid(y: Yard, until: number): boolean {
  const site = siteGateOf(y.land);
  let job = preparing.get(y);
  if (!job || job.rev !== y.rev || job.site !== site) {
    job = { rev: y.rev, site, steps: layoutSteps(y) };
    preparing.set(y, job);
  }
  while (performance.now() < until) {
    if (!job.steps.next().done) continue;
    preparing.delete(y);
    return true;
  }
  return false;
}

/**
 * A neighbour that has come, once ready to be drawn, its land laid at `at`: its land's art (`artOf`, a
 * few trees at a time), then its layout, then its land's ground, each a frame's work at most, while the
 * frame's time lasts. Rules code works a whole yard out for its layout: done when the still comes,
 * never as it is first shown.
 */
function ready(held: Held, at: Box, until: number): StillDrawn | null {
  let still = held.still;
  if (still === null) return null;
  if (still.at.x !== at.x || still.at.y !== at.y) held.still = still = { ...still, at: { x: at.x, y: at.y } };
  if (still.art === null) {
    const art = performance.now() < until ? artOf(still.yard.land, until) : null;
    if (art === null) return null;
    held.still = { ...still, art };
    on.version++;
    return null;
  }
  // A new arrival can spend this frame's budget. Already visible homes
  // should still be drawn while its paths are being made.
  if (held.laid && held.ground) return still;
  if (performance.now() >= until) return null;
  if (!held.laid) {
    if (!laid(still.yard, until)) return null;
    held.laid = true;
    on.version++;
    return null;
  }
  groundOf(still.yard.land);
  held.ground = true;
  on.version++;
  return null;
}

/** Your other yards beside the one you build in, by the yard: each made ready as a neighbour's is (`ready`). */
const yoursHeld = new WeakMap<Yard, Held>();
/** Counts the times a yard of yours is laid somewhere new: its tag, so its pictures are made again as it now is. */
const yoursLaid = { n: 0 };

/**
 * Every yard of yours but the one you build in, in or beside `view` (the page's pixels), made ready as a neighbour's is
 * (its land's art, kept as the page had it for the yard you left, `building.ts`; its layout; its ground): your state's
 * own yard, live, at the page's moment and `lead` into its next tick. Never run here (your state runs whole, every yard
 * of it each tick) and never asked of Leaf. Laid afresh each time it lies somewhere new on the page (you built in it,
 * and come away), so its pictures are of it as it is. None in a visit, alone, or before Leaf has said where your home is.
 */
export function yoursIn(view: Box, lead: number): readonly StillDrawn[] {
  if (S.home.outposts.length === 0 || S.visiting !== null || S.alone) return [];
  if (countryWorld() === null || !joined.behind()) return [];
  const until = performance.now() + READY_MS;
  const out: StillDrawn[] = [];
  for (const yard of yardsOf(S.home)) {
    const s = yard === S.world ? undefined : yourSite(yard.site);
    if (s === undefined) continue;
    const box = boxOf(s);
    if (!beside(box, view)) continue;
    if (siteGateOf(yard.land) === null) tellGate(yard.land, s.gate.x - s.x, s.gate.y - s.y);
    let held = yoursHeld.get(yard);
    const at = held?.still?.at;
    const sign = yard === S.home ? (shelf.signs?.hung ?? null) : null;
    if (
      held === undefined ||
      at === undefined ||
      at.x !== box.x ||
      at.y !== box.y ||
      !sameSign(held.still?.sign ?? null, sign)
    ) {
      const tag = `${yoursTag(yard.land)}:${++yoursLaid.n}`;
      const still: StillDrawn = { yard, sign, at: { x: box.x, y: box.y }, t: S.t, lead, runs: true, art: null, tag };
      held = { player: "", asked: 0, still, lands: [], asking: false, laid: false, ground: false };
      yoursHeld.set(yard, held);
    }
    const still = ready(held, box, until);
    if (still === null) continue;
    Object.assign(still, { t: S.t, lead, runs: yard.tick < stillAt(yard) });
    out.push(still);
  }
  return out;
}
