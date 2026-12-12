/**
 * The neighbours' yards on their sites, while the country is behind the yard (`country-behind.ts`):
 * which (the claimed home sites in or beside the view, not the member's own, from Leaf's claims, read
 * again every half minute), and what (each yard as Leaf kept it, its still, asked for nearest the view
 * first, two at a time, and asked again only when its claim's revision moved). How they are drawn is
 * `kept-yards.ts`: each made once into kept pictures, nothing of them worked out again each frame.
 */
import { FACTORY, type Yard } from "@sequoia-leaf/factory";
import { ask, isRecord } from "@sequoia-leaf/kit/net.ts";
import type { Site, World } from "@sequoia-leaf/world";

import { TILE } from "./art/belts.ts";
import { countryWorld, joined } from "./country-behind.ts";
import { siteGateOf, tellGate } from "./figure/gate.ts";
import type { Box } from "./ground-source.ts";
import { groundOf } from "./kept-yards.ts";
import { giveLands, lands, takeLands } from "./lands.ts";
import { layout } from "./layout.ts";
import { S } from "./state.ts";
import type { StillDrawn } from "./stills/drawn.ts";
import { artOf } from "./stills/land-art.ts";
import { place } from "./view/camera.ts";

/** A claim as Leaf lists it: the site, who holds it, and their yard's revision. */
interface Claim {
  readonly site: number;
  readonly player: string;
  readonly rev: number;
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
/** How often the claims are read again while a home site other than the member's own is in or beside the view, in milliseconds. */
const CLAIMS_MS = 30_000;
/** How far the view moves before the sites beside it are looked for again, in art pixels. */
const STEP = 512;

const on: {
  claims: readonly Claim[];
  mine: number | null;
  readAt: number;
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
  readAt: -CLAIMS_MS,
  held: new Map(),
  asking: 0,
  version: 0,
  near: { key: "", sites: new Map() },
  claimed: { claims: [], sites: new Map(), in: [], drawn: null },
};

/** Changes when a neighbour held changes: a still come, or more of one made ready, so whether it is drawn (`neighbourDrawn`). */
export const neighboursVersion = (): number => on.version;

/** The world's home sites, found once. */
const homes = new WeakMap<World, readonly Site[]>();

const readClaim = (v: unknown): Claim | null =>
  isRecord(v) && typeof v.site === "number" && typeof v.rev === "number" && typeof v.player === "string"
    ? { site: v.site, player: v.player, rev: v.rev }
    : null;

async function readClaims(): Promise<void> {
  const { status, body } = await ask("/v1/game/world");
  if (status !== 200 || !isRecord(body) || !Array.isArray(body.claims)) return;
  on.claims = body.claims.map(readClaim).filter((c): c is Claim => c !== null);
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
    const yard: Yard | null = taken.whole ? FACTORY.decode(text, lands) : null;
    // Let go meanwhile (another holder came): what it took is given back.
    if (yard === null || on.held.get(c.site) !== held) {
      giveLands(taken.ids);
      return;
    }
    giveLands(held.lands);
    held.lands = taken.ids;
    const rev = typeof body.rev === "number" ? body.rev : c.rev;
    held.still = { yard, at: { x: 0, y: 0 }, t: S.t, lead: 0, runs: false, art: null, tag: `${held.player}:${rev}` };
    held.laid = held.ground = false;
  } finally {
    held.asking = false;
    on.asking--;
    // A request ended, with a still or without: what is drawn, and who may be asked next, are worked out again.
    on.version++;
  }
}

/** The home sites, not the member's own, in or beside `view` (by half a view, so that a yard is there as it comes into view), where their land lies on the page; worked out again only as the view moves a step or the member's yard moves. */
function sitesNear(world: World, view: Box): ReadonlyMap<number, Box> {
  const key = [
    place.x,
    place.y,
    on.mine,
    S.visiting?.id,
    Math.floor(view.x / STEP),
    Math.floor(view.y / STEP),
    view.w,
    view.h,
  ].join();
  if (key === on.near.key) return on.near.sites;
  const all = homes.get(world) ?? world.sites.filter((s) => s.kind === "home");
  homes.set(world, all);
  const [gx, gy] = [view.w / 2 + STEP, view.h / 2 + STEP];
  const sites = new Map<number, Box>();
  for (const s of all) {
    // The running yard's site is its own to draw; your home too, but in a visit, where it is a neighbour's like any other.
    if ((S.visiting === null && s.id === on.mine) || (s.x === place.x && s.y === place.y)) continue;
    const box = { x: (s.x - place.x) * TILE, y: (s.y - place.y) * TILE, w: s.w * TILE, h: s.h * TILE };
    if (box.x > view.x + view.w + gx || box.y > view.y + view.h + gy || box.x + box.w < view.x - gx) continue;
    if (box.y + box.h < view.y - gy) continue;
    sites.set(s.id, box);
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
  if (performance.now() - on.readAt > CLAIMS_MS) {
    on.readAt = performance.now();
    void readClaims();
  }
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
  if (performance.now() >= until) return null;
  if (!held.laid) {
    layout(still.yard);
    held.laid = true;
    on.version++;
    return null;
  }
  if (!held.ground) {
    groundOf(still.yard.land);
    held.ground = true;
    on.version++;
    return null;
  }
  return still;
}
