/**
 * The neighbours' yards round you, held still and drawn (`docs/COUNTRY.md` 11). Each frame round your
 * own yard on its site: the claimed sites within reach of the view are wanted (`held.ts`), your own
 * never; each still that has come is given its land's own art (kept by the land), a few trees a frame
 * within `ART_MS`; and those with their art are laid over the country's ground (`art/sited.ts`), take
 * the country's trees and houses off their plots (`countryside.ts`), and are drawn by the scene
 * (`drawn.ts`): those in or near the view running on from where they stood (`run.ts`), the rest as
 * they stood. A yard alone, a visit, and a page out of the country hold none.
 */
import { decode, type Land, readView, type Yard } from "@sequoia-leaf/factory";
import { ask } from "@sequoia-leaf/kit/net.ts";

import { TILE } from "../art/belts.ts";
import { landArt } from "../art/index.ts";
import { countryside } from "../countryside.ts";
import { out } from "../figure/out.ts";
import type { Box } from "../ground-source.ts";
import { giveLands, lands, takeLands } from "../lands.ts";
import { layout } from "../layout.ts";
import { toCountry } from "../origin.ts";
import { S } from "../state.ts";
import { type LandArt, showStills, type StillDrawn, stillHooks, stillsShown } from "./drawn.ts";
import { homesOf, Stills, type StillsNet, wantedSites } from "./held.ts";
import { keepsRunning, runNeighbours, stopRunning } from "./run.ts";

/** The most milliseconds a frame spends making the stills' land art. */
const ART_MS = 2;

/** A land's own art on its way, kept by the land: a new still of a yard on it is drawn at once. */
interface Making {
  readonly steps: Generator<void, LandArt>;
  art: LandArt | null;
}
const making = new WeakMap<Land, Making>();
/** Each still as drawn, by its yard. */
const drawnOf = new WeakMap<Yard, StillDrawn>();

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
    stillHooks.gone(still.yard);
  },
  keeps: keepsRunning,
};
const held: { stills: Stills | null } = { stills: null };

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

/** The neighbours held still round the view (the page's pixels). */
function stepNeighbours(view: Box, now: number): void {
  const c = countryside();
  const o = out();
  if (c === null || o === null) return;
  const stills = (held.stills ??= new Stills(stillsNet));
  const claims = o.claims();
  const claimed = homesOf(claims);
  const mine = new Set(claims.flatMap((k) => (k.owner === o.who ? [k.site] : [])));
  const sitesIn = (x0: number, y0: number, x1: number, y1: number) => c.region.region.layout.sitesIn(x0, y0, x1, y1);
  stills.keep(claimed);
  stills.want(wantedSites(sitesIn, claimed, tilesOf(view), mine), now);
  const until = performance.now() + ART_MS;
  const shown: StillDrawn[] = [];
  for (const s of stills.all()) {
    const m = making.get(s.yard.land) ?? { steps: landArt(s.yard.land), art: null };
    making.set(s.yard.land, m);
    // A step a tree, while the frame has time: a step taken is never lost, and the art is given once it is whole.
    while (m.art === null && performance.now() < until) {
      const r = m.steps.next();
      if (r.done) m.art = r.value;
    }
    if (m.art === null) continue;
    const at = { x: s.site.x * TILE, y: s.site.y * TILE };
    const d = drawnOf.get(s.yard) ?? { yard: s.yard, at, art: m.art, tag: s.tag, t: S.t, lead: 0, runs: false };
    drawnOf.set(s.yard, d);
    shown.push(d);
  }
  // Those in or near the view run on (`run.ts`), every frame.
  runNeighbours(shown, view, now);
  const was = stillsShown();
  if (shown.length === was.length && shown.every((d, k) => d === was[k])) return;
  showStills(shown);
  c.ground.lay(
    shown.map((d) => ({
      land: d.yard.land,
      at: d.at,
      cleared: (n) => layout(d.yard).owned[n] === true,
      tag: d.tag,
    })),
  );
  c.lay(shown.map((d) => ({ land: d.yard.land, at: d.at })));
}
