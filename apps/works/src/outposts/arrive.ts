/**
 * Arriving in an outpost town (the owner's call of 12-08): a member who may take an outpost (`open.ts`'s
 * `outpostsOffered`) and has none in this town, on foot on its square or just down from the trap there,
 * is pointed at its nearest free outpost site in a lesson's own tip, as the capital's signpost points a
 * member with no home (`square-press.ts`): over you, which way and how far ("An outpost site is free 40
 * tiles to the south-east: look for its sign."); over the site's sign once it is in view; gone once any
 * outpost's offer is opened on this visit, and whenever you are not on foot or have left the town.
 * Which sites are free is Leaf's word on the town (`Outposts.choices`), asked once a visit. With none
 * free, it says so and names the nearest town that has one, asking Leaf town by town, nearest first.
 */
import { townNames } from "@sequoia-leaf/country";
import { yardsOf } from "@sequoia-leaf/factory";
import { tilesText } from "@sequoia-leaf/kit/say.ts";
import { scope } from "@sequoia-leaf/kit/scope.ts";
import type { Plan } from "@sequoia-leaf/land";

import { countryside } from "../countryside.ts";
import { out } from "../figure/out.ts";
import { wayOf } from "../home/land.ts";
import { fromCountry, toCountry } from "../origin.ts";
import { S, type Tip } from "../state.ts";
import { thingsOf } from "./card.ts";
import { type OutpostChoices, type Outposts, outpostsOn } from "./leaf.ts";
import { offersOpened, outpostSigns } from "./offer.ts";
import { outpostsOffered } from "./open.ts";

/** How far beyond a town's square you may stand and still have just come there, in tiles: a trap's stop is just down from it. */
const ARRIVE = 8;
/** The most other towns asked, nearest first, for one with a site free. */
const ASK_MOST = 6;
/** Pixels of the art to a tile. */
const PX = 16;
/** How many times a town is asked while Leaf works it out ("coming"), the seconds it says apart. */
const TRIES = 15;

/** Over you, out of sight of it: the nearest free site's way and distance. */
export const freeAway = (tiles: number, way: string): string =>
  `An outpost site is free ${tilesText(tiles)} to the ${way}: look for its sign.`;
/** Over its sign, in sight. */
export const FREE_HERE = "This outpost site is free: press its sign.";
/** None free in the town: so, and the nearest town with one where there is. */
export const noneFree = (town: string, other: string | null): string =>
  other === null
    ? `No outpost site is free in ${town}.`
    : `No outpost site is free in ${town}. The nearest town with one is ${other}.`;

/** What Leaf has said of the town you came to: its free sites; or none free and the nearest town with one. */
type Word =
  | { readonly is: "asking" }
  | { readonly is: "free"; readonly sites: readonly number[] }
  | { readonly is: "none"; readonly other: string | null };

/** Waits `ms` of the page's clock (the scope's timer): between Leaf's "coming" and asking again. */
const pageWait = (ms: number): Promise<void> => new Promise<void>((go) => scope().after(ms, go));

/**
 * The visit: the town you came to, Leaf's word on it, and how many offers had been opened when you
 * came; the asking of Leaf about it, done once Leaf's last word is in (`asked`); and the clock it waits by.
 */
const visit: {
  town: number | null;
  word: Word;
  offers: number;
  leaf: Outposts;
  asking: Promise<void>;
  wait: (ms: number) => Promise<void>;
} = {
  town: null,
  word: { is: "asking" },
  offers: 0,
  leaf: outpostsOn(),
  asking: Promise.resolve(),
  wait: pageWait,
};

/** The asking of Leaf about the town you came to, done once its last word is in: what a test waits for. */
export const asked = (): Promise<void> => visit.asking;

/** The town nearest a tile of the country (`x`, `y`), and whether the tile is on its square or just down from it. */
function nearestTown(plan: Plan, x: number, y: number): { town: number; arrived: boolean } | null {
  const by = plan.towns.map((t) => ({ t, d: Math.hypot(t.x - x, t.y - y) })).toSorted((a, b) => a.d - b.d)[0];
  if (by === undefined) return null;
  const { t } = by;
  const arrived = Math.abs(t.x - x) <= t.square[0] + ARRIVE && Math.abs(t.y - y) <= t.square[1] + ARRIVE;
  return { town: t.id, arrived };
}

/** Whether a yard of yours stands in a town. */
const yoursIn = (plan: Plan, town: number): boolean =>
  yardsOf(S.home).some((y) => y.site !== null && plan.siteKnown(y.site)?.town === town);

/** Leaf's word on a town's sites, asked again in the seconds it says while it works the town out; the last word after `tries`, or with the visit over. */
async function wordOn(town: number, tries = TRIES): Promise<OutpostChoices> {
  const c = await visit.leaf.choices(town);
  if (c.is !== "coming" || tries <= 1 || visit.town === null) return c;
  await visit.wait(c.seconds * 1000);
  return wordOn(town, tries - 1);
}

/** Asks Leaf about the town you came to, then, with none free there, the other towns nearest first. */
async function ask(plan: Plan, town: number): Promise<void> {
  const here = await wordOn(town);
  if (visit.town !== town) return;
  const free = here.is === "chosen" ? here.sites.filter((s) => s.free && !s.yours).map((s) => s.site) : [];
  if (free.length > 0) {
    visit.word = { is: "free", sites: free };
    return;
  }
  const t = plan.towns[town];
  const others = plan.towns
    .filter((o) => o.id !== town && thingsOf(plan, o.id) !== null)
    .toSorted(
      (a, b) => Math.hypot(a.x - (t?.x ?? 0), a.y - (t?.y ?? 0)) - Math.hypot(b.x - (t?.x ?? 0), b.y - (t?.y ?? 0)),
    )
    .slice(0, ASK_MOST);
  const other = await firstWithFree(plan, others, town);
  if (visit.town === town) visit.word = { is: "none", other };
}

/** The name of the first of `towns` Leaf says has a site free, asked one at a time, nearest first; null for none, or the visit to `town` over. */
async function firstWithFree(
  plan: Plan,
  towns: readonly { readonly id: number }[],
  town: number,
): Promise<string | null> {
  const [o, ...rest] = towns;
  if (o === undefined || visit.town !== town) return null;
  const c = await wordOn(o.id);
  if (c.is === "chosen" && c.sites.some((s) => s.free && !s.yours)) return townNames(plan.towns).get(o.id) ?? null;
  return firstWithFree(plan, rest, town);
}

/**
 * The tip pointing a member who has come to an outpost town at its nearest free site (`words.ts` draws
 * it), or null; `seen`, whether a point of the page is in view. Asks Leaf about a town the first frame
 * you have come to it.
 */
export function outpostTip(seen: (x: number, y: number) => boolean): Tip | null {
  const c = countryside();
  const o = out();
  if (c === null || o === null || o.abroad.phase !== "foot" || !outpostsOffered()) return null;
  const plan = c.region.region.layout;
  const p = o.abroad.place;
  const at = toCountry(p.x, p.y);
  const [tx, ty] = [at.x / PX, at.y / PX];
  const near = nearestTown(plan, tx, ty);
  // Left the town you came to: the visit ends.
  if (near === null || (visit.town !== null && near.town !== visit.town)) visit.town = null;
  if (near === null || thingsOf(plan, near.town) === null || yoursIn(plan, near.town)) return null;
  if (visit.town === null) {
    if (!near.arrived) return null;
    Object.assign(visit, { town: near.town, word: { is: "asking" }, offers: offersOpened.n });
    visit.asking = ask(plan, near.town);
  }
  if (offersOpened.n > visit.offers) return null;
  return tipOf(plan, visit.word, p, seen);
}

/**
 * The tip for Leaf's word: over the sign of a free site in view (the nearest you, where several are),
 * else over you, the way to the free site nearest you now.
 */
function tipOf(
  plan: Plan,
  word: Word,
  you: { readonly x: number; readonly y: number },
  seen: (x: number, y: number) => boolean,
): Tip | null {
  const over = (text: string): Tip => ({ text, x: you.x, y: you.y - 28, under: you.y + 4 });
  if (word.is === "asking") return null;
  if (word.is === "none") return over(noneFree(townNames(plan.towns).get(visit.town ?? -1) ?? "this town", word.other));
  const far = (p: { readonly x: number; readonly y: number }): number => Math.hypot(p.x - you.x, p.y - you.y);
  const free = new Set(word.sites);
  const sign = outpostSigns()
    .filter((s) => free.has(s.site) && seen(s.foot.x, s.foot.y))
    .toSorted((a, b) => far(a.foot) - far(b.foot))[0];
  if (sign !== undefined) {
    const b = sign.board;
    return { text: FREE_HERE, x: b.x + b.w / 2, y: b.y - 2, under: sign.foot.y + 4 };
  }
  const gate = word.sites
    .flatMap((n) => {
      const g = plan.siteKnown(n)?.gate;
      return g === undefined || g === null ? [] : [fromCountry(g.x * PX + 8, g.y * PX + 8)];
    })
    .toSorted((a, b) => far(a) - far(b))[0];
  if (gate === undefined) return null;
  const [dx, dy] = [gate.x - you.x, gate.y - you.y];
  return over(freeAway(Math.round(Math.hypot(dx, dy) / PX), wayOf(dx, dy)));
}

/** Leaf and the clock as a test has them (`arrive.test.ts`); the visit forgotten. */
export function arriveWith(leaf: Outposts, wait: (ms: number) => Promise<void> = pageWait): void {
  Object.assign(visit, {
    town: null,
    word: { is: "asking" },
    offers: offersOpened.n,
    leaf,
    asking: Promise.resolve(),
    wait,
  });
}
