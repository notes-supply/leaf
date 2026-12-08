/**
 * The neighbours' yards on their sites, while the country is behind the yard (`country-behind.ts`):
 * which (the claimed home sites in or beside the view, not the member's own, from Leaf's claims, read
 * again every half minute), and what (each yard as Leaf kept it, its still, asked for nearest the view
 * first, two at a time, and asked again only when its claim's revision moved). How they are drawn is
 * `kept-yards.ts`: each made once into kept pictures, nothing of them worked out again each frame.
 */
import { FACTORY, type Yard } from "@sequoia-leaf/factory";
import { ask, isRecord } from "@sequoia-leaf/kit/net.ts";
import { scope } from "@sequoia-leaf/kit/scope.ts";

import { TILE } from "./art/belts.ts";
import { countryWorld, joined } from "./country-behind.ts";
import type { Box } from "./ground-source.ts";
import { S } from "./state.ts";
import type { StillDrawn } from "./stills/drawn.ts";
import { artOf } from "./stills/land-art.ts";
import { place } from "./view/camera.ts";

/** A claim as Leaf lists it: the site, and its holder's yard's revision. */
interface Claim {
  readonly site: number;
  readonly rev: number;
}

/** A neighbour's yard in hand: the revision asked for, the still once it came, and whether it is being asked for. */
interface Held {
  rev: number;
  still: StillDrawn | null;
  asking: boolean;
}

/** How many stills may be asked for at once. */
const ASKING = 2;
/** How long a frame may spend making a land's trees and undergrowth (`artOf`), in milliseconds. */
const ART_MS = 2;

const on: { claims: readonly Claim[]; mine: number | null; started: boolean; held: Map<number, Held> } = {
  claims: [],
  mine: null,
  started: false,
  held: new Map(),
};

const readClaim = (v: unknown): Claim | null =>
  isRecord(v) && typeof v.site === "number" && typeof v.rev === "number" ? { site: v.site, rev: v.rev } : null;

async function readClaims(): Promise<void> {
  const { status, body } = await ask("/v1/game/world");
  if (status !== 200 || !isRecord(body) || !Array.isArray(body.claims)) return;
  on.claims = body.claims.map(readClaim).filter((c): c is Claim => c !== null);
  on.mine = typeof body.mine === "number" ? body.mine : null;
}

/** A neighbour's yard asked of Leaf at its revision `rev`, decoded and kept with where its land lies (`at`, the page's pixels). */
async function askStill(site: number, rev: number, at: Box, held: Held): Promise<void> {
  held.asking = true;
  // Asked once a revision: one that fails is asked again when the claim's revision moves, not each frame.
  held.rev = rev;
  try {
    const { status, body } = await ask(`/v1/game/world/yard/${site}`);
    if (status !== 200 || !isRecord(body) || !isRecord(body.still) || typeof body.still.yard !== "string") return;
    const yard: Yard | null = FACTORY.decode(body.still.yard, new Map());
    if (yard === null) return;
    held.rev = typeof body.rev === "number" ? body.rev : rev;
    held.still = { yard, at, t: S.t, lead: 0, runs: false, art: null, tag: `${site}:${held.rev}` };
  } finally {
    held.asking = false;
  }
}

/**
 * The neighbours' yards round `view` (the page's pixels), nearest its middle first, those whose land's
 * art is made: a frame makes a little more of the art of those still waiting for it. Empty while the
 * country is not behind the yard.
 */
export function neighboursIn(view: Box): readonly StillDrawn[] {
  const world = countryWorld();
  if (world === null || !joined.behind()) return [];
  if (!on.started) {
    on.started = true;
    void readClaims();
    scope().every(30_000, () => void readClaims());
  }
  const [mx, my] = [view.x + view.w / 2, view.y + view.h / 2];
  const near: { site: number; rev: number; box: Box; away: number }[] = [];
  for (const c of on.claims) {
    const s = world.sites.find((w) => w.id === c.site);
    if (!s || c.site === on.mine || (s.x === place.x && s.y === place.y)) continue;
    const box = { x: (s.x - place.x) * TILE, y: (s.y - place.y) * TILE, w: s.w * TILE, h: s.h * TILE };
    // In view, or beside it by half a view, so that a yard is there as it comes into view.
    const [gx, gy] = [view.w / 2, view.h / 2];
    if (box.x > view.x + view.w + gx || box.y > view.y + view.h + gy || box.x + box.w < view.x - gx) continue;
    if (box.y + box.h < view.y - gy) continue;
    near.push({ ...c, box, away: Math.hypot(box.x + box.w / 2 - mx, box.y + box.h / 2 - my) });
  }
  near.sort((a, b) => a.away - b.away);
  let asking = [...on.held.values()].filter((h) => h.asking).length;
  const until = performance.now() + ART_MS;
  const out: StillDrawn[] = [];
  for (const c of near) {
    const held = on.held.get(c.site) ?? { rev: -1, still: null, asking: false };
    on.held.set(c.site, held);
    if (!held.asking && held.rev !== c.rev && asking < ASKING) {
      asking++;
      void askStill(c.site, c.rev, c.box, held);
    }
    let still = held.still;
    if (still === null) continue;
    if (still.art === null) {
      const art = performance.now() < until ? artOf(still.yard.land, until) : null;
      if (art === null) continue;
      held.still = still = { ...still, art };
    }
    out.push(still);
  }
  return out;
}
