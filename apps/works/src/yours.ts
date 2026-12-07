/**
 * Whichever of your yards you stand in is the one you build in (`docs/COUNTRY.md` 10 and 11). A player
 * past tier 4 holds a home and up to three outposts (`Yard.outposts`), each a whole yard on its own
 * site. The page holds them as one state (`S.home`), which runs, is sent and is held to Leaf's check
 * as a whole, and builds in one of them: the yard you build in (`S.world`, named by its site, `S.site`).
 *
 * Come to stand on the land of another of your yards (on foot and at rest: a walk or a drive across it
 * goes on as it was) and it becomes the one you build in (`stepYours`): the page's places become its
 * pixels (`Countryside.run`, `origin.ts`), the camera, you, the people and the floor's chunks going
 * with them, so nothing on the screen moves and no ground is painted again; its
 * land's art, made while it was drawn beside, comes in; and what the page held of the yard it left
 * (what is in hand, a pinned card, a plot being cleared) is let go (`yoursHooks.crossed`). From then
 * each command names its site (`doNow`). Nothing loads: through its gate, the yard is read from Leaf
 * as at any gate of yours.
 *
 * Every other yard of yours near the view is drawn beside it (`yoursBeside`) live: a yard of the one
 * state, running with it, never a still and never fetched. One far out of view runs with your state
 * just the same (the rules tick every yard of it each tick), and nothing of it is drawn: no frame, and
 * no art made for it. Its land record is held as the home's is, by the same count as any still's
 * (`lands.ts`), for as long as your state names it.
 *
 * Which yards are yours and where is the places' one answer (`places.ts`), asked of Leaf again only
 * when the yards of the state change (an outpost taken or given up).
 */
import { townNames } from "@sequoia-leaf/country";
import { type Land, stillAt, type Yard, yardAt, yardsOf } from "@sequoia-leaf/factory";
import type { Pt } from "@sequoia-leaf/kit/util.ts";

import { TILE } from "./art/belts.ts";
import type { Art } from "./art/index.ts";
import { type Laid, yoursTag } from "./art/sited.ts";
import { type Countryside, countryside } from "./countryside.ts";
import type { Box } from "./ground-source.ts";
import { layout } from "./layout.ts";
import { fromCountry, toCountry } from "./origin.ts";
import { type AskSite, placeName, type YourPlace, yourPlaceAt, yourPlaces } from "./places.ts";
import { S } from "./state.ts";
import type { StillDrawn } from "./stills/drawn.ts";
import { artOf, keepLandArt } from "./stills/land-art.ts";

/** How long a frame may spend making the land art of the yard you are stepping onto, in milliseconds. */
const ART_MS = 2;
/** How long after Leaf left a yard of yours unplaced it is asked again, in milliseconds. */
const ASK_AGAIN_MS = 10_000;

/** Your places as Leaf last said where they stand; the yards of the state they were asked for, and when. */
const known: { places: readonly YourPlace[]; asked: string; at: number } = { places: [], asked: "", at: 0 };

/** The yards of a state, as one line: each one's site and land record. */
const yardsKey = (home: Yard): string =>
  yardsOf(home)
    .map((y) => `${y.site ?? "home"}:${y.land.id ?? ""}`)
    .join(",");

/**
 * Your places: asked of Leaf the first time, again whenever the yards of the state change, and again
 * a while after Leaf left one unplaced. Meanwhile, those Leaf last said (each yard read from the state
 * as it is now: `liveYard`).
 */
export function placesNow(home: Yard = S.home, ask?: AskSite, now = performance.now()): readonly YourPlace[] {
  const key = yardsKey(home);
  const short = known.places.length < yardsOf(home).length && now - known.at >= ASK_AGAIN_MS;
  if (key !== known.asked || short) {
    Object.assign(known, { asked: key, at: now });
    void yourPlaces(home, ask).then((places) => (known.places = known.asked === key ? places : known.places));
  }
  return known.places;
}

/** A place's corner in the country, in art pixels. */
const cornerOf = (p: YourPlace): Pt => ({ x: p.where.box.x * TILE, y: p.where.box.y * TILE });

/** The yard of a place as the state has it now (a place may have been said of a state read before): none where it is gone. */
const liveYard = (p: YourPlace): Yard | null => yardAt(S.home, p.site);

/** Where your home's land's corner lies on the page now, in its pixels: 0, 0 while you build in it. */
export function homeAt(): Pt {
  const home = known.places.find((p) => p.site === null);
  if (S.world === S.home || home === undefined) return { x: 0, y: 0 };
  const c = cornerOf(home);
  return fromCountry(c.x, c.y);
}

/** The towns' names, worked out once. */
const towns: { names: ReadonlyMap<number, string> | null } = { names: null };

/**
 * What the yard you build in is called, while you hold more than one: "Home", or by its town ("Outpost
 * in Stonehill", `placeName`), as the list of your places calls it. None with one yard, in a visit, or
 * before Leaf has said where they stand.
 */
export function standingIn(): string | null {
  const c = countryside();
  if (c === null || S.visiting !== null || yardsOf(S.home).length < 2) return null;
  const places = placesNow();
  const p = places.find((q) => q.site === S.world.site);
  if (p === undefined) return null;
  towns.names ??= townNames(c.region.region.layout.towns);
  return placeName(p, places, towns.names);
}

/** What a yard of yours is called before Leaf has said where it stands. */
const ANOTHER = "Another of your yards";

/**
 * What a yard of yours is called: "Home", or by its town ("Outpost in Stonehill", "Second outpost in
 * Stonehill", `placeName`); before Leaf has said where it stands, "Another of your yards".
 */
export function nameWords(site: number | null): string {
  if (site === null) return "Home";
  const c = countryside();
  const places = placesNow();
  const p = places.find((q) => q.site === site);
  if (c === null || p === undefined) return ANOTHER;
  towns.names ??= townNames(c.region.region.layout.towns);
  return placeName(p, places, towns.names);
}

/** Where a yard of yours is, as a sentence ends: "at home", or "at the outpost in Stonehill" (`nameWords`); before Leaf has said where it stands, "at another of your yards". */
export function whereWords(site: number | null): string {
  if (site === null) return "at home";
  const name = nameWords(site);
  return name === ANOTHER ? "at another of your yards" : `at the ${name.charAt(0).toLowerCase()}${name.slice(1)}`;
}

/** What the rest of the page does as you come to build in another yard of yours: lets go of what it held of the one left, and shows the one come to. */
export const yoursHooks: { crossed: () => void } = { crossed: () => {} };

/** The yard of yours whose land a place of the page is on (one of its plots), as the state has it now; none for none. */
function placeAt(places: readonly YourPlace[], at: Pt): YourPlace | null {
  const c = toCountry(at.x, at.y);
  const p = yourPlaceAt(places, Math.floor(c.x / TILE), Math.floor(c.y / TILE));
  return p !== null && liveYard(p) !== null ? p : null;
}

/**
 * After a frame, your feet at `feet` (the page's pixels) while you stand at rest on foot, else none:
 * the yard you build in becomes the yard of yours whose land they are on, if that is another; and where
 * the one you build in has gone from the state (an outpost given up, Leaf's yard read without it), the
 * home. The page crosses once that land's art is made: a frame or a few after you first see it.
 */
export function stepYours(art: Art, feet: Pt | null): void {
  const c = countryside();
  held.art = art;
  if (c === null || S.visiting !== null || S.alone) return;
  const places = placesNow();
  const under = feet === null ? null : placeAt(places, feet);
  // Off every land of yours, the yard you build in stays the one (or, gone, the home).
  const want = under ?? places.find((p) => p.site === S.world.site) ?? null;
  const yard = want === null ? null : liveYard(want);
  if (want === null || yard === null || yard.land === c.ground.land) return;
  cross(c, art, want, yard);
}

/** What a crossing changes of the page: the country round it (the land that runs, `Countryside.run`), and the art of the yard drawn at the origin. */
type Crossing = Pick<Countryside, "run"> & { readonly ground: { readonly land: Land } };
type RunningArt = Pick<Art, "trunks" | "under">;

/** The art of the yard that runs, as the page's frames last gave it (`stepYours`). */
const held: { art: RunningArt | null } = { art: null };

/** The page comes to build in `yard`, of place `p`, once its land's art is made (`artOf`); gives whether it did. */
function cross(c: Crossing, art: RunningArt, p: YourPlace, yard: Yard): boolean {
  const made = artOf(yard.land, performance.now() + ART_MS);
  if (made === null) return false;
  // The art of the yard left is kept for it, drawn beside from now on.
  keepLandArt(c.ground.land, { trunks: art.trunks, under: art.under });
  S.site = yard.site;
  c.run(yard.land, cornerOf(p));
  Object.assign(art, made);
  yoursHooks.crossed();
  return true;
}

/**
 * A press (`press`, the page's pixels) that builds, takes away or opens a card on the land of another
 * yard of yours whose land your feet are on too (`feet`, on foot; none up in the trap), the page not yet
 * crossed to it (you have not come to rest): the page crosses first, as coming to rest does, so the
 * press acts on that yard, at the tile it is on now. Gives whether it crossed: not for a press on the
 * yard you build in, off your lands or on another than your feet's.
 */
export function crossFirst(
  feet: Pt | null,
  press: Pt,
  c: Crossing | null = countryside(),
  art: RunningArt | null = held.art,
  places: readonly YourPlace[] = placesNow(),
): boolean {
  if (feet === null || c === null || art === null || S.visiting !== null || S.alone) return false;
  const [mine, there] = [placeAt(places, feet), placeAt(places, press)];
  const yard = there === null ? null : liveYard(there);
  if (mine === null || there?.site !== mine.site || yard === null || yard.land === c.ground.land) return false;
  return cross(c, art, there, yard);
}

/** Each yard of yours drawn beside, by the yard. */
const drawnOf = new WeakMap<Yard, StillDrawn>();

/** Whether a site's box (the country's tiles) lies within `reach` tiles of a box of them. */
const near = (b: Box, tiles: Box, reach: number): boolean =>
  b.x < tiles.x + tiles.w + reach &&
  b.y < tiles.y + tiles.h + reach &&
  b.x + b.w > tiles.x - reach &&
  b.y + b.h > tiles.y - reach;

/**
 * Every yard of yours but the one you build in whose site lies within `reach` tiles of `tiles` (the
 * view, in the country's tiles), as the scene draws it once its land's art is made (`until`): live,
 * the state's own yard, at the page's moment and `lead` into its next tick.
 */
export function yoursBeside(tiles: Box, reach: number, until: number, lead: number): StillDrawn[] {
  if (S.visiting !== null || S.alone) return [];
  return placesNow().flatMap((p) => {
    const yard = liveYard(p);
    if (yard === null || yard === S.world || !near(p.where.box, tiles, reach)) return [];
    const art = artOf(yard.land, until);
    if (art === null) return [];
    const d = drawnOf.get(yard) ?? { yard, at: cornerOf(p), art, tag: yoursTag(yard.land), t: S.t, lead, runs: true };
    drawnOf.set(yard, d);
    Object.assign(d, { t: S.t, lead, runs: yard.tick < stillAt(yard) });
    return [d];
  });
}

/** What of a yard of yours drawn beside its ground is laid again for: which plots it owns and has cleared. */
export const yoursWhose = (d: Pick<StillDrawn, "yard">): string =>
  `${d.yard.plots.join(".")}|${d.yard.cleared.join(".")}`;

/** A yard of yours drawn beside, laid over the country's ground keyed as it is while it runs (`yoursTag`). */
export const yoursLaid = (d: StillDrawn): Laid => ({
  land: d.yard.land,
  at: d.at,
  cleared: (n) => layout(d.yard).owned[n] === true,
  tag: d.tag,
  whose: yoursWhose(d),
});

/** Forgets Leaf's words on your places (a test's own page). */
export const forgetYours = (): void => void Object.assign(known, { places: [], asked: "", at: 0 });
