/**
 * A site's land: `siteLand(region, site, rule)` gives the parts the
 * factory makes a land from (`LandParts`, which `landOf` takes) for a site of the plan. It is pure:
 * the same site and rule give the same parts, byte for byte, and a rule of another version another
 * land. It runs once, when a site is taken, and what it gives is kept and never made again.
 *
 * The box is the site's box. Water in it outside the outline stays water, shallows forded, so a
 * waterwheel may stand on a bank; every other tile outside the outline is on no plot and holds
 * nothing. The stamp (`stamp.ts`) is laid tile for tile, and its stream carried on into the site
 * (`stream.ts`); the rest of the outline is divided into
 * natural plots (`grow.ts`), whose rings, prices and clearings follow the guild land's (`rings.ts`),
 * in which the seed's ground and the rule's beds are laid (`deposits.ts`), and which are named for
 * what they are (`names.ts`). The plots are numbered the stamp's first, in the guild land's order (a new yard's
 * oval yard plot, then its role plots), then the natural plots ring by ring, the nearest the depot first.
 */
import { tilesText, whole } from "@sequoia-leaf/core";
import { hashU } from "@sequoia-leaf/core/plane.ts";
import {
  type Holds,
  item,
  LAND,
  type LandParts,
  NONE,
  type PlotParts,
  type Yard,
  YARD_PLOT,
} from "@sequoia-leaf/factory";
import type { Parcel, Region } from "@sequoia-leaf/land";
import type { Site, World } from "@sequoia-leaf/world";

import { boxOf, type Built, builtNeeds, builtOf, grownBy, type Holding, ROOM } from "./built.ts";
import { blob, type FirstRing, type Held, type Laid, layDeposits, layHouse } from "./deposits.ts";
import {
  FIRST_BEDS,
  FIRST_REDWOODS,
  GROWN_YARD,
  ROLE_IDS,
  ROLE_REDWOODS,
  rolePlotsOn,
  STREAM_BANKS,
  STREAM_NEAR,
  STREAM_ROOM,
} from "./first.ts";
import { SEED, type SiteGround, siteGround, treesAround } from "./ground.ts";
import { besideOf, type Grown, growPlots } from "./grow.ts";
import { faultsOf, fieldExcess, fieldLook, LOOK, moatOf, pocketsOf, ribbon } from "./look.ts";
import { type Facts, Namer } from "./names.ts";
import { bumped, poolsOn, roundedOut, shoresOn, SLIGHT, wave } from "./pools.ts";
import { pricesOf } from "./rings.ts";
import { CLEAR, HOME_BOX, type Laying, ringBoxOf, roomOn } from "./room.ts";
import { type DepositName, DEPOSITS, homeRule, noDeposits, Refusal, type SiteRule } from "./rule.ts";
import { laySeams } from "./seams.ts";
import { poolsFor, streamThrough } from "./stream.ts";

/** Kinds of ground a natural plot's border runs between (`grow.ts`): open ground, wood and water. */
const KIND = { open: 0, wood: 1, water: 2 } as const;
/** Tiles of wood among the 5 by 5 round a tile for it to count as wood where plots meet: so a lone tree is no edge. */
const WOODED = 13;

/**
 * The most plots a land whose natural plots are grown larger holds (`grownWithin`): well inside both
 * the rules' 250 (`SiteRule.plots.most`) and the 254 a land record can number. Growth lands within a
 * few plots of what its size asks, so a land regrown to this never comes near either.
 */
export const REGROWN_MOST = 200;
/** How many times plots are grown larger, at most, before a land is given up; each time at least a twentieth larger. */
const REGROWINGS = 12;

/**
 * Natural plots grown on a field for a land of `first` plots before them: of the rule's size, as every
 * land has always been made; and only where those would be more than the rule allows (a large
 * outline), grown larger, their size following the field's tiles, until the land holds at most
 * `REGROWN_MOST`. So a land that could be made before is made the same, byte for byte.
 */
function grownWithin(
  field: Parameters<typeof growPlots>[0],
  rule: SiteRule,
  salt: number,
  first: number,
  ringAt?: (x: number, y: number) => number,
): Grown {
  const { near } = rule.plots;
  const nearAt = (i: number): boolean => {
    const ring = ringAt?.(i % field.w, Math.floor(i / field.w)) ?? 0;
    return ring >= 1 && ring <= (near?.rings ?? 0);
  };
  const grow = (about: number): Grown =>
    growPlots(
      field,
      about,
      rule.plots.least,
      salt,
      near === undefined || ringAt === undefined
        ? null
        : { about: Math.round((near.about * about) / rule.plots.about), at: nearAt },
    );
  const grown = grow(rule.plots.about);
  if (first + grown.count <= rule.plots.most) return grown;
  let [about, regrown] = [rule.plots.about, grown];
  for (let k = 0; k < REGROWINGS && first + regrown.count > REGROWN_MOST; k++) {
    // As many times larger as there are too many, rounded up, and at least a twentieth: plots' count
    // follows their size, though not a plot at a time.
    about = Math.max(Math.ceil(about * 1.05), Math.ceil((about * regrown.count) / Math.max(1, REGROWN_MOST - first)));
    regrown = grow(about);
  }
  return regrown;
}

/** The parts of a site's land under a rule. The site's town's part must be in the region's plan. */
export const siteLand = (region: Region, site: Parcel, rule: SiteRule): HomeParts =>
  landParts(siteGround(region, site), rule);

/**
 * A site's land under a rule, or why it cannot be made (`Refusal`, in a player's words): a site whose land cannot be
 * made for a yard is not offered to it. Anything else thrown is a fault, and is thrown on.
 */
export function landOr(g: SiteGround, rule: SiteRule): HomeParts | { readonly refused: string } {
  try {
    return landParts(g, rule);
  } catch (e) {
    if (e instanceof Refusal) return { refused: e.message };
    throw e;
  }
}

/** `landOr` on a site of a plan whose town part is added. */
export const siteLandOr = (region: Region, site: Parcel, rule: SiteRule): HomeParts | { readonly refused: string } =>
  landOr(siteGround(region, site), rule);

/**
 * The rule a yard's land is made under, the one the page shows and the move lays: a new yard's for none. A yard that has
 * run is laid round what it has, every tile it owns kept (12-12, the lead); only one made a moment ago, at a new member's
 * first take, takes a new yard's land. `back` to a home it stood on with a box no larger (`SiteRule.home.back`).
 */
export function yardRule(y: Yard | null, back = false): SiteRule {
  const built = y === null ? null : builtOf(y);
  return homeRule(built?.ran === true ? { ...built, fresh: false } : built, back);
}

/** A box in tiles. */
export interface Size {
  readonly w: number;
  readonly h: number;
}

/** The guild land's plot ids: a plot of one was the guild's, not a site's own. */
const GUILD_IDS = new Set(LAND.plots.map((p) => p.id));

/**
 * Whether a yard has bought a plot of its site's own land, one the guild land has not and that had a price (a plot its
 * land was laid with, or carried on by a move, is its own at no price): settled there, it moves only to grow
 * (`SETTLED_ROOM`) or back to a home it stood on.
 */
export const settled = (y: Yard): boolean =>
  y.plots.some((p) => {
    const plot = y.land.plots[p];
    return plot !== undefined && !GUILD_IDS.has(plot.id) && plot.price > 0;
  });

/**
 * A settled yard moves only to a site holding this many times its land's tiles inside its outline (13-12, the lead): a
 * move is for growing, not shopping for shapes.
 */
export const SETTLED_ROOM = 1.5;

/** The box of what a yard keeps where it stands (`builtOf`'s kept tiles): the box a home it leaves remembers. */
export function keptBox(y: Yard): Size | null {
  const b = builtOf(y);
  const box = boxOf(b.kept, b.w);
  return box && { w: box.w, h: box.h };
}

/**
 * Whether a yard comes back to a home it stood on (`stood`, the box it left it with) with a box no larger than the room
 * it took there: that box with `CLEAR` tiles all round, which the home's outline held. Its land is laid anew on every
 * move, so the box of what it keeps may come back a few tiles larger with nothing more built.
 */
export function backTo(y: Yard, stood: Size | null): boolean {
  if (stood === null) return false;
  const box = keptBox(y);
  return box !== null && box.w <= stood.w + 2 * CLEAR && box.h <= stood.h + 2 * CLEAR;
}

/**
 * Why a settled yard may not move to a site of ground `g`, in a player's words: its outline holds fewer tiles than
 * `SETTLED_ROOM` times its land's. Null for a yard not settled, one coming `back`, or a site large enough.
 */
export function settledRefusal(g: Pick<SiteGround, "inside">, y: Yard, back: boolean): string | null {
  if (back || !settled(y)) return null;
  let land = 0;
  for (const p of y.land.plot) if (p !== NONE) land++;
  const need = Math.ceil(land * SETTLED_ROOM);
  let has = 0;
  for (const t of g.inside) has += t;
  if (has >= need) return null;
  return `Your yard has bought land, so it moves only to a site of ${tilesText(need)} or more. This one has ${whole(has)}.`;
}
/** What a yard needs of a site: the box it must have (`fits`), and the yard box that holds it with room (`roomy`). */
export interface Needs extends Size {
  readonly room: Size;
}

/**
 * What a rule's yard needs on a site. It must have the box the land maker stands it in (`roomOn`): what it built and the
 * ground kept round it (a new yard's, or one that built nothing but its depot, the homestead's), with `CLEAR` tiles all
 * round (none back on a home it stood on, `SiteRule.home.back`). Its land, owned and to buy, is the generator's to lay or refuse (12-12, the lead: a first test never rules out a
 * home the generator lays). With room (`room`), a yard box holds that and all its land too (`builtNeeds`).
 */
export function ruleNeeds({ home }: SiteRule): Needs {
  const built = home?.built;
  if (built === undefined || built === null || built.fresh) {
    const box = { w: HOME_BOX.w + 2 * CLEAR, h: HOME_BOX.h + 2 * CLEAR };
    return { ...box, room: box };
  }
  const kept = boxOf(built.kept, built.w) ?? { w: 3, h: 3 };
  const clear = home?.back === true ? 0 : CLEAR;
  return { w: kept.w + 2 * clear, h: kept.h + 2 * clear, room: builtNeeds(built) };
}

/** What a yard needs of a site (`ruleNeeds` of `yardRule`). */
export const yardNeeds = (y: Yard | null): Needs => ruleNeeds(yardRule(y));

/**
 * Whether a home site may hold a yard that needs `need` (`yardNeeds`): the site's box is at least what it must have, both
 * ways, so the land maker could stand it there. A first test: the generator lays it or says why not. The take refuses
 * `too_small` exactly where it does not, without making the site's land; the page offers only the sites it may hold.
 */
export const fits = (site: Size, need: Size): boolean => site.w >= need.w && site.h >= need.h;

/**
 * Whether a site's ground has room for a yard that needs `need` (`ruleNeeds`): the box of what it keeps, `CLEAR` tiles all
 * round, wholly inside the site's outline, as its land is laid there (`roomOn`, which `relaidParts` lays it by). The
 * move's own test, and so the map's (`yardRoom`): a site that passes `fits` by its box alone may have no such room.
 */
export const holdsYard = (g: Pick<SiteGround, "w" | "h" | "inside" | "gate" | "yard">, need: Size): boolean =>
  roomOn(g, { w: need.w - 2 * CLEAR, h: need.h - 2 * CLEAR, depot: [0, 0] }) !== null;

/** Whether a home site's yard box (`Site.yard`, by the gate, wholly on its own land) holds a yard with room: `room` both ways. */
export const roomy = (site: { readonly yard: Size }, room: Size): boolean =>
  site.yard.w >= room.w && site.yard.h >= room.h;

/**
 * The home suggested for a yard that needs `need` (`yardNeeds`): of the home sites `taken` leaves free that it fits, those
 * whose yard box holds it with room (`roomy`) first; then those whose yard box is the smallest, and of those the one
 * nearest the capital's square. A small yard so never takes a site only a large one fits while a smaller one is free, and
 * a large one is sent where its land has room before it is sent where the generator may refuse it. The page's suggestion,
 * the sweep's and the rehearsal's.
 */
export function suggestedHome(
  w: World,
  need: Size & { readonly room?: Size },
  taken: (site: Site) => boolean,
): Site | undefined {
  const capital = w.towns.find((t) => t.kind === "capital") ?? w.towns[0];
  if (capital === undefined) return undefined;
  const [cx, cy] = [capital.square.x + capital.square.w / 2, capital.square.y + capital.square.h / 2];
  const room = need.room ?? need;
  const order = (s: Site): readonly [number, number, number] => [
    roomy(s, room) ? 0 : 1,
    s.yard.w * s.yard.h,
    Math.hypot(s.x + s.w / 2 - cx, s.y + s.h / 2 - cy),
  ];
  const before = (a: readonly number[], b: readonly number[]): boolean => {
    const k = a.findIndex((v, i) => v !== b[i]);
    return k >= 0 && (a[k] ?? 0) < (b[k] ?? 0);
  };
  let best: { site: Site; by: readonly [number, number, number] } | undefined;
  for (const site of w.sites) {
    if (site.kind !== "home" || taken(site) || !fits(site, need)) continue;
    const by = order(site);
    if (best === undefined || before(by, best.by)) best = { site, by };
  }
  return best?.site;
}

/** A home's land's parts, with how many plots at the head of its list its yard owns there (`owns`). */
export type HomeParts = LandParts & { readonly owns: number };

/** The parts of a land made from a site's ground under a rule. */
export function landParts(g: SiteGround, rule: SiteRule): HomeParts {
  if (rule.home === null) return { ...outpostParts(g, rule), owns: 1 };
  const { built } = rule.home;
  const parts =
    built === null || built.fresh ? { ...grownParts(g, rule, built), owns: 1 } : relaidParts(g, rule, built);
  plotEveryTile(g, parts);
  return parts;
}

/** How many times a kept land's holes are grown again with larger plots, at most, to stay within the rule's most plots. */
const FILLINGS = 12;

/**
 * A kept land's holes filled (12-13: lands made before leaf#923 left ground inside their home's outline on no plot):
 * natural plots for sale grown over them as every home's are (`grownWithin`, `naturalOn`), numbered after the land's own,
 * priced no lower than the yard could buy before; a sliver too small for one joins the plot it meets most
 * (`plotEveryTile`). Every tile on a plot keeps its plot and all that lies on it.
 */
export function filledParts(g: SiteGround, parts: LandParts, rule: SiteRule, owned: readonly number[]): HomeParts {
  const on: Laying = {
    w: parts.w,
    deposit: parts.deposit.slice(),
    water: parts.water.slice(),
    ford: parts.ford?.slice() ?? new Uint8Array(parts.w * parts.h),
    trunk: parts.trunk.slice(),
    plot: parts.plot.slice(),
  };
  const free = Uint8Array.from(g.inside, (v, i) => (v === 1 && on.plot[i] === NONE && on.water[i] !== 1 ? 1 : 0));
  const salt = hashU(g.salt, rule.version, 0xf111);
  // Plots of a home's size, larger only as the room left under the rule's most plots asks: a twentieth more at a time.
  const field = fieldOf(g, on, free);
  const room = rule.plots.most - parts.plots.length;
  let about = Math.max(rule.plots.about, Math.ceil(free.reduce((n, v) => n + v, 0) / Math.max(1, room)));
  let grown = growPlots(field, about, rule.plots.least, salt);
  for (let k = 0; k < FILLINGS && grown.count > room; k++) {
    about = Math.max(Math.ceil(about * 1.05), Math.ceil((about * grown.count) / Math.max(1, room)));
    grown = growPlots(field, about, rule.plots.least, salt);
  }
  const last = Math.max(0, ...parts.plots.map((p) => p.ring));
  const made =
    grown.count === 0 || parts.plots.length + grown.count > rule.plots.most
      ? { ...parts, ...on }
      : naturalOn(
          g,
          on,
          { of: grown.of, count: grown.count, last },
          { plots: parts.plots, depot: parts.depot },
          rule,
          salt,
        );
  const filled: HomeParts = {
    ...made,
    owns: owned.length,
    ...(parts.origin === undefined ? {} : { origin: parts.origin }),
    ...(parts.rich === undefined ? {} : { rich: parts.rich }),
  };
  plotEveryTile(g, filled, (q) => owned.includes(q));
  return filled;
}

/**
 * Every dry tile inside a home's outline on no plot, in pieces, joins the plot it meets most (12-13: a member's home
 * outline claimed ground no plot held, which the page called off the map): a natural plot for sale first, then one the
 * yard could buy next (`area` kept, so its price reads the same), then its own (`own`). A piece meeting no plot is left: no
 * land maker lays one.
 */
function plotEveryTile(g: SiteGround, parts: HomeParts, own = (q: number): boolean => q < parts.owns): void {
  const { plot, water, plots } = parts;
  const loose = (i: number): boolean => g.inside[i] === 1 && plot[i] === NONE && water[i] !== 1;
  const rank = (q: number): number => (own(q) ? 2 : plots[q]?.area === undefined ? 0 : 1);
  const near4 = [0, 0, 0, 0];
  const seen = new Uint8Array(g.w * g.h);
  for (let i = 0; i < g.w * g.h; i++) {
    if (seen[i] === 1 || !loose(i)) continue;
    seen[i] = 1;
    const piece = [i];
    const met = new Map<number, number>();
    for (let k = 0; k < piece.length; k++)
      for (const j of besideOf(piece[k] ?? 0, g.w, g.h, near4)) {
        if (j < 0) continue;
        if (loose(j)) {
          if (seen[j] === 0) {
            seen[j] = 1;
            piece.push(j);
          }
        } else if (plot[j] !== NONE) met.set(plot[j] ?? NONE, (met.get(plot[j] ?? NONE) ?? 0) + 1);
      }
    const to = [...met].toSorted((a, z) => rank(a[0]) - rank(z[0]) || z[1] - a[1] || a[0] - z[0])[0]?.[0];
    if (to !== undefined) for (const t of piece) plot[t] = to;
  }
}

/** The id a plot a yard owned before the world carries on under on its land laid again: kept apart from the guild's. */
export const relaidId = (id: string): string => (id === YARD_PLOT ? id : `r-${baseId(id)}`);

/** A plot's id with what a re-lay kept it apart by (`relaidId`, `offerId`) taken off: kept apart once, on every move. */
const baseId = (id: string): string => id.replace(/^(?:[rn]-)+/, "");

/**
 * What a yard keeps on its land (`placeOn`): each plot it owned, and each it could buy next, as the plot carrying it on,
 * by id. A new yard's, or one that built nothing but its depot, keeps its yard plot.
 */
export function holdsOn(b: Built | null, parts: HomeParts): Holds {
  if (b === null || b.fresh) return { ids: { [YARD_PLOT]: YARD_PLOT } };
  const here = new Set(parts.plots.map((p) => p.id));
  return {
    ids: Object.fromEntries(
      b.plots.flatMap((p) => {
        const id = p.owned ? relaidId(p.id) : offerId(p.id);
        return here.has(id) ? [[p.id, id]] : [];
      }),
    ),
  };
}

/**
 * The way a cart would take from the site's gate to the depot's door (`door`) over the land as laid so far, as the
 * page's lane starts and steps (`apps/works/src/lane.ts`): the gate's tile stepped onto the land, the first tile a
 * cart may cross in from it, then across, down or corner to corner over tiles of the site with nothing standing (`stands`),
 * no water but a ford, no redwood; with the tiles beside each, a way three wide. None where no way is.
 */
function laneWay(g: SiteGround, on: Laying, stands: Uint8Array, door: readonly [number, number]): number[] {
  const { w, h } = g;
  const passes = (i: number): boolean =>
    g.inside[i] === 1 && stands[i] !== 1 && (on.water[i] !== 1 || on.ford[i] === 1) && on.trunk[i] !== 1;
  let [tx, tz] = g.gate;
  const [dx0, dz0] = [door[0] - tx, door[1] - 2 - tz];
  const onLand = (x: number, z: number): boolean => x >= 0 && z >= 0 && x < w && z < h && g.inside[z * w + x] === 1;
  for (let k = 0; k < 6 && !onLand(tx, tz); k++)
    if (Math.abs(dx0) >= Math.abs(dz0)) tx += Math.sign(dx0);
    else tz += Math.sign(dz0);
  let out: readonly [number, number] =
    Math.abs(dx0) >= Math.abs(dz0) ? [-Math.sign(dx0) || 1, 0] : [0, -Math.sign(dz0) || 1];
  let best = -Infinity;
  for (const d of [
    [0, 1],
    [0, -1],
    [1, 0],
    [-1, 0],
  ] as const) {
    if (onLand(tx + d[0], tz + d[1])) continue;
    const away = -(d[0] * (door[0] - tx) + d[1] * (door[1] - 2 - tz));
    if (away > best) [best, out] = [away, d];
  }
  let start = -1;
  for (let d = 0; d <= 3 && start < 0; d++)
    for (const side of [0, 1, -1, 2, -2]) {
      const [x, z] = [tx - out[0] * d + out[1] * side, tz - out[1] * d + out[0] * side];
      if (x >= 0 && z >= 0 && x < w && z < h && passes(z * w + x)) {
        start = z * w + x;
        break;
      }
    }
  const end = door[1] * w + door[0];
  if (start < 0) return [];
  const back = new Int32Array(w * h).fill(-2);
  back[start] = -1;
  const todo = [start];
  for (let k = 0; k < todo.length && back[end] === -2; k++) {
    const t = todo[k] ?? 0;
    const [x, z] = [t % w, Math.floor(t / w)];
    for (let dz = -1; dz <= 1; dz++)
      for (let dx = -1; dx <= 1; dx++) {
        const [a, c] = [x + dx, z + dz];
        const j = c * w + a;
        if ((dx === 0 && dz === 0) || a < 0 || c < 0 || a >= w || c >= h || back[j] !== -2 || !passes(j)) continue;
        if (dx !== 0 && dz !== 0 && (!passes(z * w + a) || !passes(c * w + x))) continue;
        back[j] = t;
        todo.push(j);
      }
  }
  if (back[end] === -2) return [];
  const way: number[] = [];
  for (let t = end; t >= 0; t = back[t] ?? -1)
    for (let dz = -1; dz <= 1; dz++)
      for (let dx = -1; dx <= 1; dx++) {
        const [a, c] = [(t % w) + dx, Math.floor(t / w) + dz];
        if (a >= 0 && c >= 0 && a < w && c < h) way.push(c * w + a);
      }
  return way;
}

/** Each piece of the land `own` marks, by its tiles, the largest first. */
function ownPiecesOf(g: SiteGround, own: Uint8Array): number[][] {
  const seen = new Uint8Array(own.length);
  const near = [0, 0, 0, 0];
  const out: number[][] = [];
  for (let i = 0; i < own.length; i++) {
    if (own[i] !== 1 || seen[i] === 1) continue;
    seen[i] = 1;
    const todo = [i];
    for (let k = 0; k < todo.length; k++)
      for (const j of besideOf(todo[k] ?? 0, g.w, g.h, near))
        if (j >= 0 && own[j] === 1 && seen[j] === 0) {
          seen[j] = 1;
          todo.push(j);
        }
    out.push(todo);
  }
  return out.toSorted((a, b) => b.length - a.length);
}

/**
 * Joins the pieces of the land `own` marks till there are no more than `most`: each time the largest to the nearest
 * other, by the shortest way over the site's free ground (no water, no plot), every tile of it owned. Where none is (the
 * site's water between them), it stops: the gate holds such a yard.
 */
function joinedUp(g: SiteGround, on: Laying, own: Uint8Array, most: number): void {
  const near = [0, 0, 0, 0];
  for (let pieces = ownPiecesOf(g, own); pieces.length > Math.max(1, most); pieces = ownPiecesOf(g, own)) {
    const main = new Set(pieces[0]);
    const back = new Map<number, number>();
    const todo = [...main];
    for (const i of todo) back.set(i, -1);
    let reached = -1;
    for (let k = 0; k < todo.length && reached < 0; k++)
      for (const j of besideOf(todo[k] ?? 0, g.w, g.h, near)) {
        if (j < 0 || back.has(j)) continue;
        if (own[j] === 1 && !main.has(j)) {
          reached = todo[k] ?? -1;
          break;
        }
        if (g.inside[j] !== 1 || on.water[j] === 1 || on.plot[j] !== NONE) continue;
        back.set(j, todo[k] ?? -1);
        todo.push(j);
      }
    if (reached < 0) return;
    for (let t = reached; t >= 0 && !main.has(t); t = back.get(t) ?? -1) own[t] = 1;
  }
}

/**
 * Each plot of the yard's own (numbered below `owns`) one piece (12-12, the lead): of a plot in more, the largest kept,
 * and each tile of the rest given to an owned plot it lies beside, till none is left apart.
 */
function onePiece(g: SiteGround, on: Laying, owns: number): void {
  const near = [0, 0, 0, 0];
  for (let round = 0; round < 8; round++) {
    let moved = false;
    for (let q = 0; q < owns; q++) {
      const mask = Uint8Array.from(on.plot, (p) => (p === q ? 1 : 0));
      const pieces = ownPiecesOf(g, mask);
      for (const stray of pieces.slice(1)) {
        // Given out from its edge in: each tile to the owned plot beside it, the others after.
        const left = new Set(stray);
        for (let pass = 0; left.size > 0 && pass < stray.length; pass++)
          for (const i of left) {
            const to = besideOf(i, g.w, g.h, near).find((j) => {
              const r = j >= 0 ? (on.plot[j] ?? NONE) : NONE;
              return r !== NONE && r < owns && r !== q;
            });
            if (to === undefined) continue;
            on.plot[i] = on.plot[to] ?? q;
            left.delete(i);
            moved = true;
          }
      }
    }
    if (!moved) return;
  }
}

/** How far, in tiles, a built yard's land sways in and out as it grows round what it built: lobes about a plot's side long. */
const SWAY = 14;

/** Tiles between the swells of a growing front (`growOwn`). */
const FRONT_EVERY = 5;

/** A smooth number from 0 to 1 over the site, a lattice of hashes `SWAY` tiles apart blended between. */
function sway(x: number, y: number, salt: number): number {
  const [fx, fy] = [x / SWAY, y / SWAY];
  const [x0, y0] = [Math.floor(fx), Math.floor(fy)];
  const [tx, ty] = [fx - x0, fy - y0];
  const [sx, sy] = [tx * tx * (3 - 2 * tx), ty * ty * (3 - 2 * ty)];
  const at = (i: number, j: number): number => hashU(x0 + i, y0 + j, salt) / 2 ** 32;
  const top = at(0, 0) + (at(1, 0) - at(0, 0)) * sx;
  return top + (at(0, 1) + (at(1, 1) - at(0, 1)) * sx - top) * sy;
}

/** The most a re-laid yard's owned land, and each plot it could buy, may come to, for the tiles they count (`heldTo`, `heldOffers`). */
const OWN_MOST = 1.1;

/**
 * Each plot a re-laid yard could buy (places `from` to `to` on `parts.plot`) held to at most `OWN_MOST` times the tiles it
 * counts (`area`, 13-12, the lead): its tiles furthest from the yard's land go to a natural plot past it that they touch,
 * else to another plot it could buy still short of its own most, never one holding anything (a thing in the ground,
 * water, a redwood) and never one whose going would part it.
 */
function heldOffers(g: SiteGround, parts: LandParts, from: number, to: number): void {
  const { plot } = parts;
  const near = [0, 0, 0, 0];
  const count = new Map<number, number>();
  for (const q of plot) if (q !== NONE) count.set(q, (count.get(q) ?? 0) + 1);
  const mostOf = (q: number): number => {
    const area = parts.plots[q]?.area;
    return area === undefined ? Infinity : Math.floor(area * OWN_MOST);
  };
  for (let pass = 0; pass < 3; pass++)
    for (let q = from; q < to; q++) {
      const most = mostOf(q);
      if ((count.get(q) ?? 0) <= most) continue;
      shed(q, most);
    }
  function shed(q: number, most: number): void {
    const tiles: number[] = [];
    for (let i = 0; i < plot.length; i++) if (plot[i] === q) tiles.push(i);
    // Steps from its tiles beside the yard's land, through its own.
    const far = new Int32Array(plot.length).fill(-1);
    const todo = tiles.filter((i) => besideOf(i, g.w, g.h, near).some((j) => j >= 0 && (plot[j] ?? NONE) < from));
    for (const i of todo) far[i] = 0;
    for (let k = 0; k < todo.length; k++)
      for (const j of besideOf(todo[k] ?? 0, g.w, g.h, near))
        if (j >= 0 && plot[j] === q && far[j] === -1) {
          far[j] = (far[todo[k] ?? 0] ?? 0) + 1;
          todo.push(j);
        }
    const holds = (i: number): boolean =>
      (parts.deposit[i] ?? NONE) !== NONE || parts.water[i] === 1 || parts.trunk[i] === 1;
    for (const i of tiles.toSorted((a, z) => (far[z] ?? 0) - (far[a] ?? 0) || z - a)) {
      if ((count.get(q) ?? 0) <= most) break;
      // Nor one beside a thing it holds: the ground a gatherer there is worked from.
      if (holds(i) || besideOf(i, g.w, g.h, near).some((j) => j >= 0 && holds(j)) || partsOf(g, plot, q, i)) continue;
      // A natural plot it touches first (by how much), else a plot it could buy with room left.
      const by = new Map<number, number>();
      for (const j of besideOf(i, g.w, g.h, near)) {
        const p = j < 0 ? NONE : (plot[j] ?? NONE);
        const room = p >= to || (p >= from && p !== q && (count.get(p) ?? 0) < mostOf(p));
        if (p !== NONE && room) by.set(p, (by.get(p) ?? 0) + (p >= to ? 8 : 1));
      }
      const into = [...by].toSorted((a, z) => z[1] - a[1] || a[0] - z[0])[0]?.[0];
      if (into === undefined) continue;
      plot[i] = into;
      count.set(q, (count.get(q) ?? 0) - 1);
      count.set(into, (count.get(into) ?? 0) + 1);
    }
  }
}

/**
 * A re-laid yard's owned land (places below `owns` on `parts.plot`) held to at most `most` tiles once its land is made,
 * the hollows it closes in given it: its tiles furthest from what it keeps (`kept`) go to the plot past it they touch most,
 * never one holding anything, one it keeps, or one whose going would part its plot.
 */
function heldOwned(g: SiteGround, parts: LandParts, owns: number, to: number, kept: Uint8Array, most: number): void {
  const { plot } = parts;
  const near = [0, 0, 0, 0];
  const count = new Map<number, number>();
  for (const q of plot) if (q !== NONE) count.set(q, (count.get(q) ?? 0) + 1);
  // A plot it could buy takes a tile only while under its own most (`heldOffers`); a natural plot past them, always.
  const room = (p: number): boolean => {
    const area = parts.plots[p]?.area;
    return p >= to || area === undefined || (count.get(p) ?? 0) < Math.floor(area * OWN_MOST);
  };
  let have = 0;
  for (const q of plot) if (q !== NONE && q < owns) have++;
  if (have <= most) return;
  const far = new Int32Array(plot.length).fill(-1);
  const todo: number[] = [];
  for (let i = 0; i < plot.length; i++)
    if (kept[i] === 1 && (plot[i] ?? NONE) < owns) {
      far[i] = 0;
      todo.push(i);
    }
  for (let k = 0; k < todo.length; k++)
    for (const j of besideOf(todo[k] ?? 0, g.w, g.h, near))
      if (j >= 0 && (plot[j] ?? NONE) < owns && far[j] === -1) {
        far[j] = (far[todo[k] ?? 0] ?? 0) + 1;
        todo.push(j);
      }
  const holds = (i: number): boolean =>
    (parts.deposit[i] ?? NONE) !== NONE || parts.water[i] === 1 || parts.trunk[i] === 1;
  for (const i of todo.filter((t) => kept[t] !== 1).toSorted((a, z) => (far[z] ?? 0) - (far[a] ?? 0) || z - a)) {
    if (have <= most) break;
    const q = plot[i] ?? NONE;
    // Nor one beside a thing it holds, nor one a plot it could buy meets its land by.
    const beside = besideOf(i, g.w, g.h, near);
    const meets = beside.some((j) => j >= 0 && (holds(j) || ((plot[j] ?? NONE) >= owns && (plot[j] ?? NONE) < to)));
    if (holds(i) || meets || partsOf(g, plot, q, i)) continue;
    const by = new Map<number, number>();
    for (const j of besideOf(i, g.w, g.h, near)) {
      const p = j < 0 ? NONE : (plot[j] ?? NONE);
      if (p !== NONE && p >= owns && room(p)) by.set(p, (by.get(p) ?? 0) + (p >= to ? 8 : 1));
    }
    const into = [...by].toSorted((a, z) => z[1] - a[1] || a[0] - z[0])[0]?.[0];
    if (into === undefined) continue;
    plot[i] = into;
    count.set(into, (count.get(into) ?? 0) + 1);
    have--;
  }
}

/** Whether taking tile `i` from plot `q` would part the tiles of `q` round it: more than one run of them among its eight. */
function partsOf(g: SiteGround, plot: Uint8Array, q: number, i: number): boolean {
  const [x, y] = [i % g.w, Math.floor(i / g.w)];
  const ring = [
    [-1, -1],
    [0, -1],
    [1, -1],
    [1, 0],
    [1, 1],
    [0, 1],
    [-1, 1],
    [-1, 0],
  ] as const;
  const at = ring.map(([ex, ey]) => {
    const [a, c] = [x + ex, y + ey];
    return a >= 0 && c >= 0 && a < g.w && c < g.h && plot[c * g.w + a] === q;
  });
  let runs = 0;
  for (let k = 0; k < 8; k++) if (at[k] && !at[(k + 7) % 8]) runs++;
  return runs > 1;
}

/**
 * Takes `own` back to at most `most` tiles: the tiles furthest from what it keeps (`kept`, across and down through what
 * it owns) first, so lobes go from their tips, and never one whose going would part the tiles round it, so its land stays
 * in as many pieces as it was. What it keeps is never taken.
 */
function heldTo(g: SiteGround, own: Uint8Array, kept: Uint8Array, most: number): void {
  let have = own.reduce((n, v) => n + v, 0);
  if (have <= most) return;
  const far = new Int32Array(g.w * g.h).fill(-1);
  const todo: number[] = [];
  for (let i = 0; i < own.length; i++)
    if (own[i] === 1 && kept[i] === 1) {
      far[i] = 0;
      todo.push(i);
    }
  const near = [0, 0, 0, 0];
  for (let k = 0; k < todo.length; k++)
    for (const j of besideOf(todo[k] ?? 0, g.w, g.h, near))
      if (j >= 0 && own[j] === 1 && far[j] === -1) {
        far[j] = (far[todo[k] ?? 0] ?? 0) + 1;
        todo.push(j);
      }
  // Round a tile, its eight neighbours in order: owned runs among them more than one, and taking it would part them.
  const ring = [
    [-1, -1],
    [0, -1],
    [1, -1],
    [1, 0],
    [1, 1],
    [0, 1],
    [-1, 1],
    [-1, 0],
  ] as const;
  const parts = (i: number): boolean => {
    const [x, y] = [i % g.w, Math.floor(i / g.w)];
    const at = ring.map(([ex, ey]) => {
      const [a, c] = [x + ex, y + ey];
      return a >= 0 && c >= 0 && a < g.w && c < g.h && own[c * g.w + a] === 1;
    });
    let runs = 0;
    for (let k = 0; k < 8; k++) if (at[k] === true && at[(k + 7) % 8] !== true) runs++;
    return runs > 1;
  };
  const order = todo.filter((i) => kept[i] !== 1).toSorted((a, z) => (far[z] ?? 0) - (far[a] ?? 0) || z - a);
  for (const i of order) {
    if (have <= most) break;
    if (parts(i)) continue;
    own[i] = 0;
    have--;
  }
}

/**
 * Grows `own` over the site's outline until it holds `want` tiles: always the free tile it reaches cheapest, a step
 * costing more where the land sways in, so it grows in lobes along the land rather than as a ring, and its front swells
 * every few tiles. Takes no water.
 */
function growOwn(g: SiteGround, on: Laying, own: Uint8Array, want: number, salt: number): void {
  let have = own.reduce((n, v) => n + v, 0);
  const cost = new Float64Array(g.w * g.h).fill(Infinity);
  const heap = new MinHeap();
  const near = [0, 0, 0, 0];
  const open = (j: number): boolean => j >= 0 && own[j] === 0 && g.inside[j] === 1 && on.water[j] === 0;
  const reach = (i: number): void => {
    for (const j of besideOf(i, g.w, g.h, near)) {
      if (!open(j)) continue;
      const [x, z] = [j % g.w, Math.floor(j / g.w)];
      // Lobes along the land, and a finer swell along the front, so it never runs straight beside where it grew from.
      const step = (0.5 + wave(x, z, salt ^ 0xf1e, FRONT_EVERY)) / (0.15 + sway(x, z, salt));
      const c = (cost[i] === Infinity ? 0 : (cost[i] ?? 0)) + step;
      if (c < (cost[j] ?? Infinity)) {
        cost[j] = c;
        heap.push(c, j);
      }
    }
  };
  for (let i = 0; i < own.length; i++) if (own[i] === 1) reach(i);
  while (have < want) {
    const j = heap.pop();
    if (j === undefined) throw new Refusal("This site has no room for all the land your yard owns.");
    if (own[j] === 1) continue;
    own[j] = 1;
    have++;
    reach(j);
  }
}

/** A heap of tiles by cost, the cheapest first. */
class MinHeap {
  readonly #keys: number[] = [];
  readonly #vals: number[] = [];

  push(key: number, val: number): void {
    const [k, v] = [this.#keys, this.#vals];
    let i = k.length;
    k.push(key);
    v.push(val);
    while (i > 0) {
      const up = (i - 1) >> 1;
      if ((k[up] ?? 0) <= key) break;
      [k[i], v[i]] = [k[up] ?? 0, v[up] ?? 0];
      i = up;
    }
    [k[i], v[i]] = [key, val];
  }

  pop(): number | undefined {
    const [k, v] = [this.#keys, this.#vals];
    if (k.length === 0) return undefined;
    const top = v[0];
    const [lastK, lastV] = [k.pop() ?? 0, v.pop() ?? 0];
    if (k.length > 0) {
      let i = 0;
      for (;;) {
        const [l, r] = [2 * i + 1, 2 * i + 2];
        let m = i;
        let mk = lastK;
        if (l < k.length && (k[l] ?? 0) < mk) [m, mk] = [l, k[l] ?? 0];
        if (r < k.length && (k[r] ?? 0) < mk) [m, mk] = [r, k[r] ?? 0];
        if (m === i) break;
        [k[i], v[i]] = [k[m] ?? 0, v[m] ?? 0];
        i = m;
      }
      [k[i], v[i]] = [lastK, lastV];
    }
    return top;
  }
}

/**
 * A built yard's land (12-10): no guild plot. What it built is laid tile for tile where its box finds room (`roomOn`),
 * with the ground it stood on round it (`MARGIN`) and the land it owned near it (`ROOM`); its land grows from there in
 * lobes along the site (`growOwn`) until it holds at least the tiles it owned. Each plot it owned is carried on with the
 * size its rules counted (`ownPlotsOn`), so prices and rises read what they read, and what lay on it (each thing
 * in the ground, stream, ford, standing redwood) is laid on it again by count (`carryOn`). Round it, a crown of fields
 * (`crownOn`): the plots it could buy next, each a field meeting its land, at the same price, holding all it held, and
 * natural fields between; past them, natural plots for sale over the rest of the outline, of a guild plot's size,
 * ringed on from the ring it could buy next, priced and given what lies in them as every home's are. What it owns and
 * could buy is laid so it reaches all of it (`reachOn`), by another chance where not, within a budget of work (`WORK`).
 * Every tile it keeps is measured from where its origin falls, so nothing it built moves.
 */
function relaidParts(g: SiteGround, rule: SiteRule, b: Built): HomeParts {
  const box = boxOf(b.kept, b.w);
  if (box === null) throw new Error("A built yard keeps no tile.");
  const from = [b.depot[0] - box.x, b.depot[1] - box.y] as const;
  const at = roomOn(g, { w: box.w, h: box.h, depot: from }, rule.home?.back === true ? 0 : CLEAR);
  if (at === null) throw new Refusal("This site has no room for your yard.");
  const [dx, dy] = [at.x - box.x, at.y - box.y];
  const on = layingOf(g);
  const salt = hashU(g.salt, rule.version, 0x5174e);
  const own = new Uint8Array(g.w * g.h);
  const fell = new Uint8Array(g.w * g.h);
  const near4 = [0, 0, 0, 0];
  // Water stays where something stands on it or beside it (a waterwheel draws from it); the rest is carried on by count.
  const drawn = (i: number): boolean =>
    b.stand[i] === 1 || besideOf(i, b.w, b.h, near4).some((j) => j >= 0 && b.stand[j] === 1);
  for (let i = 0; i < b.kept.length; i++) {
    if (b.kept[i] !== 1) continue;
    const j = (Math.floor(i / b.w) + dy) * g.w + (i % b.w) + dx;
    own[j] = 1;
    fell[j] = b.felled[i] ?? 0;
    on.deposit[j] = b.deposit[i] ?? NONE;
    const water = b.water[i] === 1 && drawn(i) ? 1 : 0;
    on.water[j] = water;
    on.ford[j] = water === 1 ? (b.ford[i] ?? 0) : 0;
    on.trunk[j] = b.trunk[i] ?? 0;
  }
  const kept = own.slice();
  // Never fewer tiles than it owns, and no more than `OWN_MOST` times what its plots count (`area`, carried unchanged from
  // land to land), or than it owns where that is more already (13-12, the lead): a yard laid again never grows past where
  // it stood, so it fits again where it stood, and never gives up land it had.
  const counted = b.plots.reduce((n, p) => n + (p.owned ? p.tiles : 0), 0);
  const most = Math.max(b.owned, Math.floor(counted * OWN_MOST));
  // Its edge grown out unevenly and rounded, so the land kept round what it built is no box.
  roundedOut(g, on, own, salt);
  growOwn(g, on, own, b.owned, salt);
  bumped(g, on, own, salt);
  // Its owned land in no more pieces than it was (12-12, the lead): pieces apart joined by the shortest way over the site.
  joinedUp(g, on, own, b.pieces);
  heldTo(g, own, kept, most);
  const carried = new Uint8Array(g.w * g.h);
  const depot: [number, number] = [b.depot[0] + dx, b.depot[1] + dy];
  const ours = ownPlotsOn(g, on, own, b, [dx, dy], salt);
  onePiece(g, on, ours.length);
  // The lane's way from the site's gate to the depot's door kept free of what is laid from here on (12-12, the lead):
  // where a cart could go before the water and redwoods it carries are laid, it still can after.
  const stands = new Uint8Array(g.w * g.h);
  b.stand.forEach((v, i) => {
    if (v === 1) stands[(Math.floor(i / b.w) + dy) * g.w + (i % b.w) + dx] = 1;
  });
  for (const i of laneWay(g, on, stands, [b.depot[0] + dx, b.depot[1] + dy + 2])) kept[i] = 1;
  const lay: Lay = { g, on, kept, carried, owns: ours.length, near: [0, 0, 0, 0], depot, span: b.span };
  // What it owns and could buy laid so it reaches all of it and can work every thing in the ground (12-12, the lead): a
  // laying that would close ground off is laid again by another chance, `LAYS` times at most, else the home refuses.
  const was = keptLaying(on, own, carried);
  // What it reaches before anything is laid: never less after (land it owned apart, across water, stays as it was).
  const before = reachOn(g, on, ours.length, 0, depot, b.span);
  // Each chance whole (every plot it could buy at its tiles, holding all it held, no moat) and reaching all it did is
  // laid; the first that also gives every field the look (`look.ts`) at once, else the one coming nearest it (fewest
  // fields failing it, then least past its bounds): the look is aimed at, never refused for (12-12, the lead).
  let crown: Crown | null = null;
  let best: { readonly crown: Crown; readonly laid: KeptLaying } | null = null;
  let reached = false;
  let refused: Refusal | null = null;
  // A fixed budget of work, in steps, not seconds, so a yard is laid the same every time: each chance as many steps as
  // the tiles it owns, `WORK` steps in all, `LAYS` chances at most and one at least.
  let owns = 0;
  for (let i = 0; i < on.plot.length; i++) if ((on.plot[i] ?? NONE) < ours.length) owns++;
  const chances = Math.max(1, Math.min(LAYS, Math.floor(WORK / Math.max(1, owns))));
  for (let t = 0; t < chances && crown === null; t++) {
    if (t > 0) laidBack(was, on, own, carried);
    // A chance whose plots find no room fails alone; the others still stand.
    let laid: Crown;
    try {
      laid = layAll(lay, b, own, fell, ours, [dx, dy], rule, t === 0 ? salt : hashU(salt, t, 0x1a75));
    } catch (e) {
      if (!(e instanceof Refusal)) throw e;
      refused = e;
      continue;
    }
    const reach = reachOn(g, on, ours.length, laid.offers.length, depot, b.span);
    if (closedOff(before, reach, g, on) || !reach.offers) continue;
    // Nor any plot, water or worked thing its old land reached, as the gate holds (`relay-gate.ts`).
    if ([...plotsReachedBefore(b)].some((p) => !reach.plots.has(p))) continue;
    const [was0, now0] = [
      drawnBefore(b),
      drawnOf(g.w, g.h, (i) => (on.plot[i] ?? NONE) < ours.length, on.water, on.trunk, on.deposit, reach.reached),
    ];
    if (now0.water < was0.water || [...was0.worked].some(([d, k]) => (now0.worked.get(d) ?? 0) < k)) continue;
    reached = true;
    // Whole, and no field a ribbon: land a player pays for and cannot build on is never laid (12-12, the lead).
    if (!laid.whole || laid.ribbons > 0) continue;
    if (laid.faults.failing === 0) crown = laid;
    else if (
      best === null ||
      laid.faults.failing < best.crown.faults.failing ||
      (laid.faults.failing === best.crown.faults.failing && laid.faults.excess < best.crown.faults.excess)
    )
      best = { crown: laid, laid: keptLaying(on, own, carried) };
  }
  if (crown === null && best !== null) {
    laidBack(best.laid, on, own, carried);
    crown = best.crown;
  }
  if (crown === null && !reached && refused !== null) throw refused;
  if (crown === null)
    throw new Refusal(
      reached
        ? "This site has no room for the land your yard could buy next."
        : "This site has no room to lay what your yard owns and could buy where it can reach all of it.",
    );
  // Past them, natural plots of about a guild plot's size, as the guild land's plots near it were: the crown's natural
  // fields round its land first, as laid (`crownOn`), then grown over the rest.
  for (const t of crown.fields.flat()) on.plot[t] = NONE;
  const near = grownBy(own, g.w, g.h, NEAR_PLOTS);
  const ringAt = (x: number, y: number): number => (near[y * g.w + x] === 1 ? 1 : 0);
  // The plots round it are of the ring it could buy next, as on the land it stood on, and one more for each plot out.
  const last = Math.max(0, b.next - 1);
  const first = [...ours.map((p) => p.parts), ...crown.offers.map((p) => p.parts)];
  const fields = new Uint8Array(g.w * g.h);
  for (const t of crown.fields.flat()) fields[t] = 1;
  const free = Uint8Array.from(g.inside, (v, i) => (v === 1 && on.plot[i] === NONE && fields[i] === 0 ? 1 : 0));
  const grown = grownWithin(fieldOf(g, on, free), rule, salt, first.length + crown.fields.length, ringAt);
  const of = grown.of.slice();
  crown.fields.forEach((tiles, c) => {
    for (const t of tiles) of[t] = grown.count + c;
  });
  const count = grown.count + crown.fields.length;
  const parts = naturalOn(g, on, { of, count, last }, { plots: first, depot }, rule, salt);
  // No moat and no pocket on the land as made, the natural plots past the crown laid too: dry ground on no plot inside
  // the site, beside the yard's land or closed in by plots, joins the plot it meets most (by construction: a plot ends a
  // few tiles larger, never smaller); one still left makes the home refuse.
  const mine = (p: number): boolean => p < ours.length;
  const plot = parts.plot;
  const loose = (i: number): boolean => g.inside[i] === 1 && plot[i] === NONE && parts.water[i] !== 1;
  const seenLoose = new Uint8Array(g.w * g.h);
  for (let i = 0; i < g.w * g.h; i++) {
    if (seenLoose[i] === 1 || !loose(i)) continue;
    seenLoose[i] = 1;
    const piece = [i];
    let open = false;
    for (let k = 0; k < piece.length; k++)
      for (const j of besideOf(piece[k] ?? 0, g.w, g.h, near4)) {
        if (j < 0 || g.inside[j] !== 1) open = true;
        else if (loose(j) && seenLoose[j] === 0) {
          seenLoose[j] = 1;
          piece.push(j);
        }
      }
    const byLand = piece.some((t) => besideOf(t, g.w, g.h, near4).some((j) => j >= 0 && mine(plot[j] ?? NONE)));
    if (open && !byLand) continue;
    // To the plot not its own it meets most; closed in by its own land alone, to the plot of its own it meets most.
    const [theirs, ours0] = [new Map<number, number>(), new Map<number, number>()];
    for (const t of piece)
      for (const j of besideOf(t, g.w, g.h, near4)) {
        const q = j >= 0 ? (plot[j] ?? NONE) : NONE;
        const to = mine(q) ? ours0 : theirs;
        if (q !== NONE) to.set(q, (to.get(q) ?? 0) + 1);
      }
    const most = (m: Map<number, number>) => [...m].toSorted((a, z) => z[1] - a[1] || a[0] - z[0])[0]?.[0];
    const to = most(theirs) ?? (open ? undefined : most(ours0));
    if (to !== undefined) for (const t of piece) plot[t] = to;
  }
  const touching = new Set<number>();
  parts.plot.forEach((q, i) => {
    if (!mine(q) && besideOf(i, g.w, g.h, near4).some((j) => j >= 0 && mine(parts.plot[j] ?? NONE))) touching.add(q);
  });
  const round = (p: number): boolean => p !== NONE && (mine(p) || p < first.length || touching.has(p));
  // A hollow its plots close in, inside the site's outline: to the plot it meets most, another's first. Ground past the
  // outline is not the site's: no plot takes it (12-12, Astra round 7), and a hollow touching it is open.
  const seenHollow = new Uint8Array(g.w * g.h);
  for (let i = 0; i < g.w * g.h; i++) {
    if (seenHollow[i] === 1 || plot[i] !== NONE || parts.water[i] === 1 || g.inside[i] !== 1) continue;
    seenHollow[i] = 1;
    const piece = [i];
    let closed = true;
    const [theirs, ours0] = [new Map<number, number>(), new Map<number, number>()];
    for (let k = 0; k < piece.length; k++)
      for (const j of besideOf(piece[k] ?? 0, g.w, g.h, near4)) {
        const q = j >= 0 ? (plot[j] ?? NONE) : NONE;
        if (j < 0 || g.inside[j] !== 1) closed = false;
        else if (q === NONE && parts.water[j] !== 1) {
          if (seenHollow[j] === 0) {
            seenHollow[j] = 1;
            piece.push(j);
          }
        } else if (!round(q)) closed = false;
        else if (q !== NONE) (mine(q) ? ours0 : theirs).set(q, ((mine(q) ? ours0 : theirs).get(q) ?? 0) + 1);
      }
    const most = (m: Map<number, number>) => [...m].toSorted((a, z) => z[1] - a[1] || a[0] - z[0])[0]?.[0];
    const to = most(theirs) ?? most(ours0);
    if (closed && to !== undefined) for (const t of piece) plot[t] = to;
  }
  heldOffers(g, parts, ours.length, ours.length + crown.offers.length);
  heldOwned(g, parts, ours.length, ours.length + crown.offers.length, kept, most);
  if (
    moatOf(parts.plot, g.w, g.h, NONE, mine) > LOOK.moat ||
    pocketsOf(parts.plot, parts.water, g.w, g.h, NONE, round, g.inside) > 0
  )
    throw new Refusal("This site has no room for the land your yard could buy next.");
  return { ...parts, origin: [b.origin[0] + dx, b.origin[1] + dy], owns: ours.length };
}

/** How many chances a re-lay lays what a yard owns and could buy with, at most, before its home refuses (`relaidParts`). */
const LAYS = 8;
/** The steps of work a re-lay may take over all its chances: a chance as many as the tiles the yard owns (`relaidParts`). */
const WORK = 120_000;

/** A laying's arrays as they were, to lay again from (`keptLaying`, `laidBack`). */
interface KeptLaying {
  readonly arrays: readonly Uint8Array[];
  readonly own: Uint8Array;
  readonly carried: Uint8Array;
}
const keptLaying = (on: Laying, own: Uint8Array, carried: Uint8Array): KeptLaying => ({
  arrays: [on.deposit, on.water, on.ford, on.trunk, on.plot].map((a) => a.slice()),
  own: own.slice(),
  carried: carried.slice(),
});
function laidBack(was: KeptLaying, on: Laying, own: Uint8Array, carried: Uint8Array): void {
  [on.deposit, on.water, on.ford, on.trunk, on.plot].forEach((a, k) => a.set(was.arrays[k] ?? a));
  own.set(was.own);
  carried.set(was.carried);
}

/**
 * Lays what a re-laid yard owns (`carryOn`, `carryRest`, its fords), then the crown of fields round its land and in it
 * the plots it could buy (`crownOn`), each holding what it held, then breaks its carried water's straight shores.
 */
function layAll(
  lay: Lay,
  b: Built,
  own: Uint8Array,
  fell: Uint8Array,
  ours: readonly Carried[],
  shift: readonly [number, number],
  rule: SiteRule,
  salt: number,
): Crown {
  const { g, on, kept, carried } = lay;
  const rest = ours.flatMap((p, q) => carryOn(lay, own, fell, q, p.holds, salt, true));
  carryRest(lay, own, ours.length, summed(rest), salt);
  // The fords its owned plots had, all told, on the water carried on to them.
  const owned = (i: number): boolean => (on.plot[i] ?? NONE) < ours.length;
  const fordsHad = ours.reduce((n, p) => n + p.holds.ford, 0);
  const fordsHas = on.plot.reduce((n, _p, i) => n + (owned(i) && on.water[i] === 1 && on.ford[i] === 1 ? 1 : 0), 0);
  fordsOn(lay, owned, fordsHad - fordsHas);
  const crown = crownOn(g, on, own, b, shift, ours.length, rule, salt);
  // A plot it could buy carried whole, everything that lay in it, or this chance fails (12-11, the lead).
  const landReached = ownReached(g, on, ours.length, lay.depot, b.span);
  const whole = crown.offers.every(
    (p, k) => carryOn(lay, own, fell, ours.length + k, p.holds, salt, false, landReached).length === 0,
  );
  // Where a plot it could buy meets its own land, either side: kept dry, so each stays beside it on ground it can build.
  const sale = ours.length + crown.offers.length;
  const across = (i: number): boolean => {
    const q = on.plot[i] ?? NONE;
    if (q === NONE || q >= sale) return false;
    return besideOf(i, g.w, g.h, lay.near).some((k) => {
      const r = k >= 0 ? (on.plot[k] ?? NONE) : NONE;
      return r !== NONE && r < sale && r < ours.length !== q < ours.length;
    });
  };
  // Last, no straight shore left on the water carried on: a bay or a spit where one is, none closing ground off.
  const own0 = ownCuts(lay);
  const reachedNow = ownReached(g, on, ours.length, lay.depot, b.span);
  const cutsAt = (i: number, q: number): boolean => {
    if (q < ours.length) return own0([i]);
    if (q >= sale) return false;
    const walks = (j: number): boolean =>
      j >= 0 && g.inside[j] === 1 && on.water[j] === 0 && on.trunk[j] === 0 && on.plot[j] === q;
    const near = [0, 0, 0, 0];
    const fromLand = (): number[] =>
      Array.from(on.plot.keys()).filter(
        (j) => walks(j) && besideOf(j, g.w, g.h, near).some((k) => k >= 0 && reachedNow[k] === 1),
      );
    return closes(g, walks, fromLand)([i]);
  };
  shoresOn(
    g,
    on,
    carried,
    (i, q) =>
      g.inside[i] === 1 &&
      on.plot[i] === q &&
      kept[i] !== 1 &&
      on.water[i] === 0 &&
      on.deposit[i] === NONE &&
      on.trunk[i] === 0 &&
      !across(i) &&
      !cutsAt(i, q),
  );
  return whole ? crown : { ...crown, whole: false };
}

/**
 * Whether laying water or redwoods on `tiles` would close ground off: of the tiles `walks` allows (no water, no redwood),
 * those reached from `starts` across and down, fewer than now but for `tiles` themselves. For the yard's own land, from its
 * depot; for a plot it could buy, from its own dry land beside it, as if bought.
 */
function closes(
  g: SiteGround,
  walks: (i: number) => boolean,
  starts: () => readonly number[],
): (tiles: readonly number[]) => boolean {
  const near = [0, 0, 0, 0];
  // One mark a tile (1 reached, 2 off) and one queue for every count, the marks cleared from the tiles queued.
  const seen = new Uint8Array(g.w * g.h);
  const todo = new Int32Array(g.w * g.h + 64);
  const count = (from: readonly number[], off: readonly number[]): number => {
    for (const i of off) seen[i] = 2;
    let n = 0;
    // Every start not off is counted, as often as it is named; the walk from them, each tile once.
    for (const i of from)
      if (seen[i] !== 2 && walks(i)) {
        seen[i] = 1;
        todo[n++] = i;
      }
    for (let k = 0; k < n; k++) {
      besideOf(todo[k] ?? 0, g.w, g.h, near);
      for (let m = 0; m < 4; m++) {
        const j = near[m] ?? -1;
        if (j >= 0 && seen[j] === 0 && walks(j)) {
          seen[j] = 1;
          todo[n++] = j;
        }
      }
    }
    for (let k = 0; k < n; k++) seen[todo[k] ?? 0] = 0;
    for (const i of off) seen[i] = 0;
    return n;
  };
  return (tiles) => {
    // One tile whose ground beside it is one stretch round it closes nothing off.
    if (tiles.length === 1 && single(g, walks, tiles[0] ?? 0)) return false;
    // The starts are read once: nothing changes between the two counts.
    const from = starts();
    const had = count(from, []);
    const lost = tiles.filter((i) => walks(i)).length;
    return count(from, tiles) < had - lost;
  };
}

/**
 * Whether tile `i` closes nothing off if it cannot be walked: the tiles beside it `walks` allows, across and down, are
 * joined round it through the tiles at its corners, as one stretch.
 */
function single(g: SiteGround, walks: (i: number) => boolean, i: number): boolean {
  const [x, z] = [i % g.w, Math.floor(i / g.w)];
  const ok = (a: number, c: number): boolean => a >= 0 && c >= 0 && a < g.w && c < g.h && walks(c * g.w + a);
  // Round it: north, east, south, west, and between each two the corner.
  const sides = [ok(x, z - 1), ok(x + 1, z), ok(x, z + 1), ok(x - 1, z)];
  const corners = [ok(x + 1, z - 1), ok(x + 1, z + 1), ok(x - 1, z + 1), ok(x - 1, z - 1)];
  let stretches = 0;
  for (let k = 0; k < 4; k++) if (sides[k] && !(sides[(k + 3) % 4] && corners[(k + 3) % 4])) stretches++;
  return stretches <= 1 || sides.every((v, k) => v && corners[k]);
}

/** How many chances a plot for sale's things are laid with, at most, before the yard is laid again (`carryOn`). */
const FIELD_LAYS = 6;

/**
 * The yard's own tiles a piece may stand on (no water, no redwood) reached from its depot, across and down, and under
 * anything by tunnel as far as its tunnels run (`span`, as the rules' `reach.ts` steps): 1 on each.
 */
function ownReached(g: SiteGround, on: Laying, owns: number, depot: readonly [number, number], span = 0): Uint8Array {
  const near = [0, 0, 0, 0];
  const mine = (i: number): boolean =>
    i >= 0 && g.inside[i] === 1 && on.water[i] === 0 && on.trunk[i] === 0 && (on.plot[i] ?? NONE) < owns;
  const out = new Uint8Array(g.w * g.h);
  const start = depot[1] * g.w + depot[0];
  const todo = mine(start) ? [start] : [];
  for (const i of todo) out[i] = 1;
  const steps = [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1],
  ] as const;
  for (let k = 0; k < todo.length; k++) {
    const i = todo[k] ?? 0;
    for (const j of besideOf(i, g.w, g.h, near))
      if (j >= 0 && out[j] === 0 && mine(j)) {
        out[j] = 1;
        todo.push(j);
      }
    // A tunnel from a tile beside it, under up to `span` tiles, coming up on one of its own.
    const [x, z] = [i % g.w, Math.floor(i / g.w)];
    for (const [sx, sz] of steps) {
      const [ax, az] = [x + sx, z + sz];
      if (ax < 0 || az < 0 || ax >= g.w || az >= g.h || !mine(az * g.w + ax)) continue;
      for (let s = 1; s <= span; s++) {
        const [ex, ez] = [x + sx * (s + 2), z + sz * (s + 2)];
        if (ex < 0 || ez < 0 || ex >= g.w || ez >= g.h) break;
        const e = ez * g.w + ex;
        if (mine(e) && out[e] === 0) {
          out[e] = 1;
          todo.push(e);
        }
      }
    }
  }
  return out;
}

/**
 * Whether every tile of plot `q` (its `tiles`) a piece may stand on (no water, no redwood) is reached from the yard's own
 * land its depot reaches (`reached`), across and down through such tiles of it.
 */
function fieldReached(g: SiteGround, on: Laying, reached: Uint8Array, q: number, tiles: readonly number[]): boolean {
  const near = [0, 0, 0, 0];
  const walks = (i: number): boolean =>
    i >= 0 && g.inside[i] === 1 && on.water[i] === 0 && on.trunk[i] === 0 && (on.plot[i] ?? NONE) === q;
  const mine = (i: number): boolean => i >= 0 && reached[i] === 1;
  const all = tiles.filter(walks);
  const got = new Set(all.filter((i) => besideOf(i, g.w, g.h, near).some(mine)));
  const round = [...got];
  for (let k = 0; k < round.length; k++)
    for (const j of besideOf(round[k] ?? 0, g.w, g.h, near))
      if (walks(j) && !got.has(j)) {
        got.add(j);
        round.push(j);
      }
  return got.size === all.length;
}

/**
 * What a re-laid yard reaches: from its depot, across and down over its own tiles a piece may stand on (no water, no
 * redwood), which tiles (`reached`) and plots it reaches; and whether, of each plot it could buy (numbered `owns` to
 * `owns + offers`) counted as bought and lying by land it reaches, it reaches every such tile from there (`offers`). A thing in
 * the ground on a tile reached is worked from the tile it was reached from. Tunnels are not counted on: what it
 * reaches it reaches without one.
 */
function reachOn(
  g: SiteGround,
  on: Laying,
  owns: number,
  offers: number,
  depot: readonly [number, number],
  span: number,
): { readonly reached: Uint8Array; readonly plots: ReadonlySet<number>; readonly offers: boolean } {
  const reached = ownReached(g, on, owns, depot, span);
  const near4r = [0, 0, 0, 0];
  const plots = new Set<number>();
  for (let i = 0; i < reached.length; i++) if (reached[i] === 1) plots.add(on.plot[i] ?? NONE);
  // Each plot it could buy, from its own land its depot reaches.
  const tilesOf = new Map<number, number[]>();
  for (let i = 0; i < on.plot.length; i++) {
    const q = on.plot[i] ?? NONE;
    if (q >= owns && q < owns + offers) (tilesOf.get(q) ?? tilesOf.set(q, []).get(q) ?? []).push(i);
  }
  for (const [q, tiles] of tilesOf)
    if (
      tiles.some((i) => besideOf(i, g.w, g.h, near4r).some((j) => j >= 0 && reached[j] === 1)) &&
      !fieldReached(g, on, reached, q, tiles)
    )
      return { reached, plots, offers: false };
  return { reached, plots, offers: true };
}

/**
 * Whether a laying closed off what the yard reached before anything was laid (`was`): a tile it reached that a piece
 * may still stand on and it reaches no more, or a plot it reached and reaches no more.
 */
function closedOff(
  was: ReturnType<typeof reachOn>,
  now: ReturnType<typeof reachOn>,
  g: SiteGround,
  on: Laying,
): boolean {
  for (const p of was.plots) if (!now.plots.has(p)) return true;
  for (let i = 0; i < was.reached.length; i++)
    if (was.reached[i] === 1 && now.reached[i] === 0 && on.water[i] === 0 && on.trunk[i] === 0 && g.inside[i] === 1)
      return true;
  return false;
}

/** What lies on the tiles of plot `q`: each thing in the ground, stream, ford, and standing redwoods (`fell`: felled). */
function holdingOf(
  g: SiteGround,
  on: Laying,
  q: number,
  fell: Uint8Array,
  tiles: Iterable<number> = on.plot.keys(),
): Holding {
  const deposit = new Map<number, number>();
  let [water, ford, trees] = [0, 0, 0];
  for (const i of tiles) {
    if (on.plot[i] !== q) continue;
    const d = on.deposit[i] ?? NONE;
    if (d !== NONE) deposit.set(d, (deposit.get(d) ?? 0) + 1);
    water += on.water[i] === 1 ? 1 : 0;
    ford += on.water[i] === 1 && on.ford[i] === 1 ? 1 : 0;
    // A redwood counted once, by its north-west trunk tile; one it felled is no standing redwood.
    const [x, z] = [i % g.w, Math.floor(i / g.w)];
    if (
      fell[i] !== 1 &&
      on.trunk[i] === 1 &&
      (x === 0 || on.trunk[i - 1] !== 1 || on.plot[i - 1] !== q) &&
      (z === 0 || on.trunk[i - g.w] !== 1 || on.plot[i - g.w] !== q)
    )
      trees++;
  }
  return { deposit, water, ford, trees };
}

/**
 * Grows plot `q` by `n` tiles of the site's outline next to it that no plot has, nor water, as its owned land where it is
 * owned (`own`); fewer where the outline has no more.
 */
function growPlot(g: SiteGround, on: Laying, own: Uint8Array | null, q: number, n: number): number {
  const near = [0, 0, 0, 0];
  const seen = new Uint8Array(on.plot.length);
  const todo = Array.from(on.plot.keys()).filter((i) => on.plot[i] === q);
  for (const i of todo) seen[i] = 1;
  let added = 0;
  for (let k = 0; k < todo.length && added < n; k++)
    for (const j of besideOf(todo[k] ?? 0, g.w, g.h, near)) {
      if (j < 0 || seen[j] === 1 || added >= n) continue;
      seen[j] = 1;
      if (g.inside[j] !== 1 || on.plot[j] !== NONE || on.water[j] === 1) continue;
      on.plot[j] = q;
      if (own !== null) own[j] = 1;
      added++;
      todo.push(j);
    }
  return added;
}

/** What a carried plot still lacks: tiles of a thing in the ground, stream, or redwoods. */
interface Want {
  readonly kind: "deposit" | "water" | "trees";
  readonly d: number;
  readonly n: number;
}

/** What plot `q` lacks of `want`. */
function lacks(
  g: SiteGround,
  on: Laying,
  q: number,
  want: Holding,
  fell: Uint8Array,
  tiles?: Iterable<number>,
): Want[] {
  const has = holdingOf(g, on, q, fell, tiles);
  const out: Want[] = [];
  for (const [d, n] of want.deposit)
    if (n > (has.deposit.get(d) ?? 0)) out.push({ kind: "deposit", d, n: n - (has.deposit.get(d) ?? 0) });
  const water = Math.max(want.water - has.water, want.ford - has.ford);
  if (water > 0) out.push({ kind: "water", d: NONE, n: water });
  if (want.trees > has.trees) out.push({ kind: "trees", d: NONE, n: want.trees - has.trees });
  return out;
}

/** A re-laid land being laid: its ground, what is laid so far, the tiles kept as they lay, and the water carried on so far. */
interface Lay {
  readonly g: SiteGround;
  readonly on: Laying;
  readonly kept: Uint8Array;
  readonly carried: Uint8Array;
  /** How many plots are the yard's own (numbered below), and a buffer for the tiles beside one. */
  readonly owns: number;
  readonly near: number[];
  /** Where its depot stands, which its land is reached from, and how far its tunnels run under. */
  readonly depot: readonly [number, number];
  readonly span: number;
}

/**
 * Lays what is wanted on the tiles `ok` allows (each nothing on it, never kept round what the yard built): each thing in
 * the ground in beds, water as natural pools (`poolsOn`), redwoods two tiles square with a tile clear of any other trunk
 * (so no two are read as one); in natural patches, never at their old spots; no pool or redwood where `cuts` says it
 * would close ground off. Gives what it found no room for.
 */
function layWants(
  { g, on, kept, carried }: Lay,
  ok: (i: number, w: Want) => boolean,
  wants: readonly Want[],
  salt: number,
  cuts: (tiles: readonly number[]) => boolean = () => false,
  among: readonly number[] | null = null,
): Want[] {
  let now: Want | undefined = wants[0];
  const free = (i: number): boolean =>
    now !== undefined &&
    ok(i, now) &&
    kept[i] !== 1 &&
    on.deposit[i] === NONE &&
    on.water[i] === 0 &&
    on.trunk[i] === 0;
  const clear = (x: number, z: number): boolean => {
    for (let b = z - 1; b <= z + 2; b++)
      for (let a = x - 1; a <= x + 2; a++)
        if (a >= 0 && b >= 0 && a < g.w && b < g.h && on.trunk[b * g.w + a] === 1) return false;
    return true;
  };
  const short: Want[] = [];
  let k = 0;
  for (const w of wants) {
    now = w;
    if (w.kind === "water") {
      const left = poolsOn(g, on, carried, free, w.n, hashU(salt, k++, 0xb0d), cuts);
      if (left > 0) short.push({ ...w, n: left });
      continue;
    }
    let left = w.n;
    let spots = (among ?? Array.from(on.plot.keys())).filter(free);
    for (let tries = 0; left > 0; tries++) {
      if (spots.length === 0 || tries > 40 * w.n + 200) break;
      const centre = spots[hashU(salt, k++, 0xca7) % spots.length] ?? 0;
      if (w.kind === "trees") {
        const [x, z] = [centre % g.w, Math.floor(centre / g.w)];
        const square = [centre, centre + 1, centre + g.w, centre + g.w + 1];
        if (x + 1 >= g.w || z + 1 >= g.h || !square.every(free) || !clear(x, z) || cuts(square)) continue;
        for (const j of square) on.trunk[j] = 1;
        left--;
        spots = spots.filter(free);
        continue;
      }
      const bed = blob(g.w, g.h, centre, Math.min(left, 24), new Set(spots), hashU(salt, k, 0xbed));
      for (const j of bed) {
        on.deposit[j] = w.d;
      }
      left -= bed.length;
      spots = spots.filter(free);
    }
    if (left > 0) short.push({ ...w, n: left });
  }
  return short;
}

/**
 * Lays on plot `q` what lay on the plot it carries on (`want`) and it does not hold yet, by count (`layWants`). An owned
 * plot (`grows`) grows first where it has too little free room, and gives what it still has no room for, to be laid on
 * the yard's other plots (`carryRest`); a plot for sale holds what it has room for. Then its fords, as many as it had.
 */
function carryOn(
  lay: Lay,
  own: Uint8Array,
  fell: Uint8Array,
  q: number,
  want: Holding,
  salt: number,
  grows: boolean,
  known?: Uint8Array,
): Want[] {
  const { g, on, kept } = lay;
  let ofQ: number[] = [];
  for (let i = 0; i < on.plot.length; i++) if (on.plot[i] === q) ofQ.push(i);
  const wants = lacks(g, on, q, want, fell, ofQ);
  if (wants.length === 0) return [];
  // A plot it could buy keeps the tiles where it meets the yard's dry land free of water and redwoods: it stays beside it.
  const meets = (i: number): boolean =>
    !grows &&
    besideOf(i, g.w, g.h, lay.near).some((k) => k >= 0 && (on.plot[k] ?? NONE) < lay.owns && on.water[k] === 0);
  // Things in the ground may lie where it meets the land: they leave it dry.
  const mine = (i: number, w?: Want): boolean => on.plot[i] === q && (w?.kind === "deposit" || !meets(i));
  const room = ofQ.reduce(
    (a, i) =>
      a + (mine(i) && kept[i] !== 1 && on.deposit[i] === NONE && on.water[i] === 0 && on.trunk[i] === 0 ? 1 : 0),
    0,
  );
  const needs = wants.reduce((a, w) => a + (w.kind === "trees" ? 9 * w.n : w.n), 0);
  // An owned plot grows as the yard's land; a plot it could buy is laid as a field of the tiles it had (`crownOn`).
  if (grows && room < needs * 2) {
    growPlot(g, on, own, q, needs * 2 - room);
    ofQ = [];
    for (let i = 0; i < on.plot.length; i++) if (on.plot[i] === q) ofQ.push(i);
  }
  // An owned plot's water is laid with the rest of the yard's (`carryRest`), so the yard has a few ponds, not one a plot.
  const here = grows ? wants.filter((w) => w.kind !== "water") : wants;
  if (grows)
    return [
      ...layWants(lay, mine, here, hashU(salt, q, 0xca1), ownCuts(lay), ofQ),
      ...wants.filter((w) => w.kind === "water"),
    ];
  // A plot it could buy is carried whole, everything that lay in it, or not at all (12-11, the lead): the yard is held. It
  // is laid so every tile of it a piece may stand on is reached from the yard's land, counted as bought (12-12, the lead):
  // by another chance where it is not, `FIELD_LAYS` times at most (`relaidParts` then lays the whole yard again).
  const tiles = Array.from(on.plot.keys()).filter((i) => on.plot[i] === q);
  const was = tiles.map((i) => [
    on.deposit[i] ?? NONE,
    on.water[i] ?? 0,
    on.ford[i] ?? 0,
    on.trunk[i] ?? 0,
    lay.carried[i] ?? 0,
  ]);
  // What its land reaches (`known`, where the land is laid): only this plot's tiles change below.
  const reached = known ?? ownReached(g, on, lay.owns, lay.depot, lay.span);
  for (let t = 0; t < FIELD_LAYS; t++) {
    if (t > 0)
      tiles.forEach((i, k) => {
        const [d = NONE, w = 0, f = 0, r = 0, c = 0] = was[k] ?? [];
        [on.deposit[i], on.water[i], on.ford[i], on.trunk[i], lay.carried[i]] = [d, w, f, r, c];
      });
    const walks = (i: number): boolean =>
      i >= 0 && g.inside[i] === 1 && on.water[i] === 0 && on.trunk[i] === 0 && on.plot[i] === q;
    const fromLand = (): number[] =>
      tiles.filter((i) => besideOf(i, g.w, g.h, lay.near).some((j) => j >= 0 && reached[j] === 1));
    const short = layWants(lay, mine, here, hashU(salt, q, 0xca1 + t), closes(g, walks, fromLand));
    // What it has no room for, the last chance: given back, so the yard is laid again by another (`relaidParts`).
    if (short.length > 0 && t === FIELD_LAYS - 1) return short;
    if (short.length === 0 && fieldReached(g, on, reached, q, tiles)) break;
  }
  fordsOn(lay, mine, want.ford - holdingOf(g, on, q, fell).ford);
  return [];
}

/** Whether laying water or redwoods on some tiles of a re-laid yard's own land would close any of it off from its depot. */
const ownCuts = ({ g, on, owns, depot }: Lay): ((tiles: readonly number[]) => boolean) =>
  closes(
    g,
    (i) => i >= 0 && g.inside[i] === 1 && on.water[i] === 0 && on.trunk[i] === 0 && (on.plot[i] ?? NONE) < owns,
    () => [depot[1] * g.w + depot[0]],
  );

/** Makes `n` tiles of water on the tiles `mine` allows fords, none kept as it lay. */
function fordsOn({ on, kept }: Lay, mine: (i: number) => boolean, n: number): void {
  let fords = n;
  for (let i = 0; i < on.plot.length && fords > 0; i++)
    if (mine(i) && kept[i] !== 1 && on.water[i] === 1 && on.ford[i] === 0) {
      on.ford[i] = 1;
      fords--;
    }
}

/** Wants of one kind and thing summed into one. */
function summed(wants: readonly Want[]): Want[] {
  const by = new Map<string, Want>();
  for (const w of wants) {
    const key = `${w.kind} ${w.d}`;
    by.set(key, { ...w, n: (by.get(key)?.n ?? 0) + w.n });
  }
  return [...by.values()];
}

/** Lays what the yard's owned plots had no room for on any of them (numbered below `owns`), growing its land as it must. */
function carryRest(lay: Lay, own: Uint8Array, owns: number, rest: readonly Want[], salt: number): void {
  const { g, on } = lay;
  let left = rest;
  for (let round = 0; left.length > 0; round++) {
    if (
      round > 0 &&
      !moreLand(g, on, own, owns, left.reduce((a, w) => a + (w.kind === "trees" ? 9 * w.n : w.n), 0) + 16, salt)
    )
      throw new Refusal("This site has no room for all the land your yard owns.");
    if (round > 12) throw new Refusal("This site has no room for all the land your yard owns.");
    left = layWants(lay, (i) => (on.plot[i] ?? NONE) < owns, left, hashU(salt, round, 0x2e57), ownCuts(lay));
  }
}

/**
 * Grows a re-laid yard's land by `n` tiles (`growOwn`), each new tile on the nearest of its own plots (numbered below
 * `owns`); whether any was added.
 */
function moreLand(g: SiteGround, on: Laying, own: Uint8Array, owns: number, n: number, salt: number): boolean {
  const had = own.reduce((a, v) => a + v, 0);
  try {
    growOwn(g, on, own, had + n, salt);
  } catch (e) {
    if (!(e instanceof Refusal)) throw e;
  }
  const near = [0, 0, 0, 0];
  const todo = Array.from(on.plot.keys()).filter((i) => own[i] === 1 && (on.plot[i] ?? NONE) < owns);
  for (let k = 0; k < todo.length; k++)
    for (const j of besideOf(todo[k] ?? 0, g.w, g.h, near))
      if (j >= 0 && own[j] === 1 && on.plot[j] === NONE) {
        on.plot[j] = on.plot[todo[k] ?? 0] ?? NONE;
        todo.push(j);
      }
  return own.reduce((a, v) => a + v, 0) > had;
}

/** Tiles round a re-laid yard's land within which the natural plots for sale are grown a guild plot's size. */
const NEAR_PLOTS = 24;

/** A plot carried on to a re-laid land: its parts, and what lay on it to lay on it again (`carryOn`). */
interface Carried {
  readonly parts: PlotParts;
  readonly holds: Holding;
}

/**
 * A re-laid yard's own plots on its land (`own`), numbered `0` up on `on.plot`: each plot it owned (its yard plot first),
 * under its id kept apart (`relaidId`), its name, ring and step, owned so priced at nothing (what it was worth kept,
 * `worth`) and asking no clearing, and the size the rules counted it (`area`). The tiles laid as they lay keep the plot they were on; a plot none of whose
 * tiles were laid so starts on the free owned tile furthest from the others (its land grown a little where none is
 * free); the rest of the land goes to the nearest.
 */
function ownPlotsOn(
  g: SiteGround,
  on: Laying,
  own: Uint8Array,
  b: Built,
  [dx, dy]: readonly [number, number],
  salt: number,
): Carried[] {
  const ours = b.plots
    .flatMap((p, k) => (p.owned ? [k] : []))
    .toSorted((x, z) => {
      const [px, pz] = [b.plots[x]?.id === YARD_PLOT ? 0 : 1, b.plots[z]?.id === YARD_PLOT ? 0 : 1];
      return px - pz || x - z;
    });
  const place = new Map(ours.map((p, k) => [p, k]));
  const label = new Int32Array(g.w * g.h).fill(-1);
  for (let j = 0; j < label.length; j++) {
    if (own[j] !== 1) continue;
    const [x, z] = [(j % g.w) - dx, Math.floor(j / g.w) - dy];
    if (x < 0 || z < 0 || x >= b.w || z >= b.h || b.kept[z * b.w + x] !== 1) continue;
    const k = place.get(b.plot[z * b.w + x] ?? NONE);
    if (k !== undefined) label[j] = k;
  }
  const near = [0, 0, 0, 0];
  /** Each owned tile's steps from the nearest labelled one, across and down through owned tiles. */
  const steps = (): Int32Array => {
    const out = new Int32Array(label.length).fill(-1);
    const todo: number[] = [];
    for (let j = 0; j < label.length; j++)
      if ((label[j] ?? -1) >= 0) {
        out[j] = 0;
        todo.push(j);
      }
    for (let k = 0; k < todo.length; k++)
      for (const j of besideOf(todo[k] ?? 0, g.w, g.h, near))
        if (j >= 0 && own[j] === 1 && out[j] === -1) {
          out[j] = (out[todo[k] ?? 0] ?? 0) + 1;
          todo.push(j);
        }
    return out;
  };
  // A plot with no tile laid as it lay starts where the land is furthest from every other, the land grown where none is.
  const has = new Set(Array.from(label).filter((k) => k >= 0));
  for (let k = 0; k < ours.length; k++) {
    if (has.has(k)) continue;
    const spare = (): boolean => own.some((v, j) => v === 1 && (label[j] ?? -1) < 0);
    if (!spare()) growOwn(g, on, own, own.reduce((a, v) => a + v, 0) + 16, salt);
    const d = steps();
    let best = -1;
    for (let j = 0; j < label.length; j++)
      if (own[j] === 1 && (label[j] ?? -1) < 0 && (best < 0 || (d[j] ?? 0) > (d[best] ?? 0))) best = j;
    if (best < 0) throw new Refusal("This site has no room for all the land your yard owns.");
    label[best] = k;
    has.add(k);
  }
  // The rest of its land to the nearest plot, across and down, and corner to corner: none of it left on no plot.
  const todo = Array.from(label.keys()).filter((j) => (label[j] ?? -1) >= 0);
  for (let k = 0; k < todo.length; k++) {
    const i = todo[k] ?? 0;
    const [x, z] = [i % g.w, Math.floor(i / g.w)];
    for (let ez = -1; ez <= 1; ez++)
      for (let ex = -1; ex <= 1; ex++) {
        const [a, c] = [x + ex, z + ez];
        const j = c * g.w + a;
        if (a < 0 || c < 0 || a >= g.w || c >= g.h || own[j] !== 1 || label[j] !== -1) continue;
        label[j] = label[i] ?? -1;
        todo.push(j);
      }
  }
  label.forEach((k, j) => k >= 0 && (on.plot[j] = k));
  return ours.map((p): Carried => {
    const was = b.plots[p];
    if (was === undefined) throw new Error(`No plot ${p}.`);
    const parts = { id: relaidId(was.id), name: was.name, why: was.why, price: 0, ring: was.ring, step: was.step };
    // What it was worth is kept, as it is priced at nothing now: none for a plot it owned at no price.
    // What it was worth carried on from land to land: its base price the first time, as kept after.
    const worth = was.worth ?? was.price;
    return { parts: { ...parts, area: was.tiles, bare: was.bare, ...(worth > 0 ? { worth } : {}) }, holds: was.holds };
  });
}

/**
 * Whether any thing in the ground on plot `p` of a built yard's old land was worked from its land, the plot counted as
 * bought: a tile of it with a tile beside it reached from the depot, across and down over its own plots and `p` (no
 * water, no redwood), and under anything by tunnel as far as its tunnels ran (`span`).
 */
function workedBefore(b: Built, p: number): boolean {
  const known = workedOf.get(b) ?? workedOf.set(b, new Map()).get(b);
  const had = known?.get(p);
  if (had !== undefined) return had;
  const out = workedFrom(b, p);
  known?.set(p, out);
  return out;
}
/** `workedBefore`'s answers, each worked out once a yard: its old land is the same every chance. */
const workedOf = new WeakMap<Built, Map<number, boolean>>();

function workedFrom(b: Built, p: number): boolean {
  const reached = oldReached(b, p);
  const near = [0, 0, 0, 0];
  for (let i = 0; i < reached.length; i++)
    if (
      b.plot[i] === p &&
      (b.deposit[i] ?? NONE) !== NONE &&
      besideOf(i, b.w, b.h, near).some((j) => j >= 0 && reached[j] === 1)
    )
      return true;
  return false;
}

/**
 * The plots it owned that its old land reached, numbered as laid again (its yard plot first, then as they lay,
 * `ownPlotsOn`): a laying reaching fewer is the gate's to hold (`relay-gate.ts`), so no chance lays one.
 */
function plotsReachedBefore(b: Built): ReadonlySet<number> {
  const had = plotsBefore.get(b);
  if (had !== undefined) return had;
  const reached = oldReached(b, -1);
  const ours = b.plots
    .flatMap((p, k) => (p.owned ? [k] : []))
    .toSorted((x, z) => {
      const [px, pz] = [b.plots[x]?.id === YARD_PLOT ? 0 : 1, b.plots[z]?.id === YARD_PLOT ? 0 : 1];
      return px - pz || x - z;
    });
  const out = new Set<number>();
  for (let i = 0; i < reached.length; i++) if (reached[i] === 1) out.add(ours.indexOf(b.plot[i] ?? NONE));
  out.delete(-1);
  plotsBefore.set(b, out);
  return out;
}
const plotsBefore = new WeakMap<Built, ReadonlySet<number>>();

/** Of a land's own tiles: the water it draws from (pools with a reached tile beside) and, of each thing, the tiles worked. */
function drawnOf(
  w: number,
  h: number,
  owned: (i: number) => boolean,
  water: ArrayLike<number>,
  trunk: ArrayLike<number>,
  deposit: ArrayLike<number>,
  reached: ArrayLike<number>,
): { readonly water: number; readonly worked: ReadonlyMap<number, number> } {
  const near = [0, 0, 0, 0];
  const worked = new Map<number, number>();
  const seen = new Uint8Array(w * h);
  let drawn = 0;
  for (let i = 0; i < w * h; i++) {
    if (!owned(i)) continue;
    const d = deposit[i] ?? NONE;
    if (
      d !== NONE &&
      water[i] !== 1 &&
      trunk[i] !== 1 &&
      besideOf(i, w, h, near).some((j) => j >= 0 && reached[j] === 1)
    )
      worked.set(d, (worked.get(d) ?? 0) + 1);
    if (water[i] !== 1 || seen[i] === 1) continue;
    seen[i] = 1;
    const pool = [i];
    let by = false;
    for (let k = 0; k < pool.length; k++)
      for (const j of besideOf(pool[k] ?? 0, w, h, near)) {
        if (j < 0) continue;
        if (reached[j] === 1) by = true;
        if (seen[j] === 0 && water[j] === 1 && owned(j)) {
          seen[j] = 1;
          pool.push(j);
        }
      }
    if (by) drawn += pool.length;
  }
  return { water: drawn, worked };
}

/** What its old land drew from and worked (`drawnOf`), once a yard. */
function drawnBefore(b: Built): ReturnType<typeof drawnOf> {
  const had = drawnWas.get(b);
  if (had !== undefined) return had;
  const out = drawnOf(
    b.w,
    b.h,
    (i) => b.plots[b.plot[i] ?? NONE]?.owned === true,
    b.water,
    b.trunk,
    b.deposit,
    oldReached(b, -1),
  );
  drawnWas.set(b, out);
  return out;
}
const drawnWas = new WeakMap<Built, ReturnType<typeof drawnOf>>();

/** What a built yard's old land reached from its depot over its own plots and `p` (`workedBefore`). */
function oldReached(b: Built, p: number): Uint8Array {
  const n = b.w * b.h;
  const mine = (i: number): boolean => {
    const q = b.plot[i] ?? NONE;
    return (q === p || b.plots[q]?.owned === true) && b.water[i] === 0 && b.trunk[i] === 0;
  };
  const reached = new Uint8Array(n);
  const start = b.depot[1] * b.w + b.depot[0];
  const todo = mine(start) ? [start] : [];
  for (const i of todo) reached[i] = 1;
  const near = [0, 0, 0, 0];
  for (let k = 0; k < todo.length; k++) {
    const i = todo[k] ?? 0;
    const [x, z] = [i % b.w, Math.floor(i / b.w)];
    for (const j of besideOf(i, b.w, b.h, near))
      if (j >= 0 && reached[j] === 0 && mine(j)) {
        reached[j] = 1;
        todo.push(j);
      }
    for (const [sx, sz] of [
      [-1, 0],
      [1, 0],
      [0, -1],
      [0, 1],
    ] as const) {
      const [ax, az] = [x + sx, z + sz];
      if (ax < 0 || az < 0 || ax >= b.w || az >= b.h || !mine(az * b.w + ax)) continue;
      for (let s = 1; s <= b.span; s++) {
        const [ex, ez] = [x + sx * (s + 2), z + sz * (s + 2)];
        if (ex < 0 || ez < 0 || ex >= b.w || ez >= b.h) break;
        const e = ez * b.w + ex;
        if (mine(e) && reached[e] === 0) {
          reached[e] = 1;
          todo.push(e);
        }
      }
    }
  }
  return reached;
}

/** The id a plot a yard could buy next carries on under on its land laid again. */
export const offerId = (id: string): string => `n-${baseId(id)}`;

/** A field's front on the yard's land, at least, in tiles; and its front over its side (the root of its tiles), about. */
const FRONT = 4;
const FRONT_SHARE = 1.2;
/** Tiles between the knots of the slight unevenness the fields' edges follow (`crownOn`). */
const KNOT = 6;
/** Ground behind the land's edge shallower than this, in tiles, holds no plot it could buy (`crownOn`). */
const SHALLOW = 6;
/** How far a field's far edge wanders in and out, at most, in tiles (`crownOn`). */
const DEPTH_SWAY = 4;
/** How far round the edge the sides between fields wander, at most, in tiles (`crownOn`). */
const SIDE_SWAY = 5;
/** How much more ground than its tiles a plot's front must have behind it, as deep as it may lie (`crownOn`). */
const SPARE = 1.15;
/** How many times the fields are mended to the look, at most (`crownOn`). */
const REPAIRS = 6;
/** Rows of ground from the land within which no tile is left on no field (`crownOn`). */
const FILL = 6;
/** Rows of ground next to the land behind a plot's front that no other plot grows over, about (`crownOn`). */
const KEEP_FRONT = 4;

/** Smooth unevenness over the ground, 0 to 1, with knots `apart` tiles apart, by `salt`. */
const smoothOf =
  (salt: number, apart = KNOT) =>
  (x0: number, z0: number): number => {
    const knot = (a: number, c: number): number => (hashU(hashU(salt, a, 0x6e07), c, 0x6e07) % 1024) / 1024;
    const [x, z] = [x0 / apart, z0 / apart];
    const [a, c] = [Math.floor(x), Math.floor(z)];
    const [u, v] = [x - a, z - c];
    const top = knot(a, c) * (1 - u) + knot(a + 1, c) * u;
    const low = knot(a, c + 1) * (1 - u) + knot(a + 1, c + 1) * u;
    return top * (1 - v) + low * v;
  };

/**
 * Plots it could buy in the order they are laid round the land's edge from `start`: those worked from the land before
 * (`reach`) where the edge is by the land its depot reaches, the others elsewhere, each kind in its own order (`crownOn`).
 */
function reorderedBy<O extends { readonly reach: boolean }>(
  order: readonly O[],
  start: number,
  shallow: (t: number) => boolean,
  cutOff: (t: number) => boolean,
  lengthAt: (t: number, o: O, k: number) => number,
  edge: number,
): O[] {
  const [worked, others] = [order.filter((o) => o.reach), order.filter((o) => !o.reach)];
  const out: O[] = [];
  for (let t = start; out.length < order.length && t - start < 2 * edge;) {
    if (shallow(t)) {
      t++;
      continue;
    }
    const o = (!cutOff(t) && worked.length > 0) || others.length === 0 ? worked.shift() : others.shift();
    if (o === undefined) {
      t++;
      continue;
    }
    if (o.reach && cutOff(t)) {
      worked.unshift(o);
      t++;
      continue;
    }
    t += Math.max(1, lengthAt(t, o, out.length));
    out.push(o);
  }
  return [...out, ...worked, ...others];
}

/** The crown of fields round a re-laid yard's land (`crownOn`): the plots it could buy, and the natural fields between. */
interface Crown {
  readonly offers: Carried[];
  readonly fields: readonly (readonly number[])[];
  /** Whether every plot it could buy is laid whole, at its tiles, and there is no moat (`look.ts`). */
  readonly whole: boolean;
  /** How near its fields come to the look (`look.ts`): how many fail it, and by how much past its bounds all told. */
  readonly faults: { readonly failing: number; readonly excess: number };
  /** How many of its fields are ribbons (`ribbon`, `look.ts`): one, and the chance is not laid. */
  readonly ribbons: number;
}

/**
 * The crown of fields round a re-laid yard's land (12-12, the lead), made so, in one pass: each a field meeting the land
 * with its own body, none a strip or a ring, no ground on no plot between them and the land.
 *
 * Ground round the land too narrow for a field (in no three-by-three square of free ground) or a hollow too small for a
 * plot is given to the land. Then one flood from the land's edge over the free ground gives each tile how far it lies
 * from the land, by steps a little uneven (`KNOT`), and the tile of the land's edge it is nearest. The edge, taken round
 * the land, is cut into fronts: one for each plot it could buy, is clearing or has cleared, in the order they lay round
 * the land before, a larger plot a longer front (about `FRONT_SHARE` its side), long enough that the ground behind holds
 * it; and between them, the gaps as they lay, natural fields of a near plot's size. A field is the tiles nearest its
 * front, the nearest first, as many as it is laid to: depths differ, so it is a crown of fields, not a ring. Each in one
 * piece, a piece cut off given to the field it meets most. A plot it could buy is laid whole, numbered from `from`, under
 * its id kept apart (`offerId`), its name, ring, step, price and clearing, and the size the rules counted it (`area`), so
 * it costs what it cost, a little larger where it holds water or redwoods so they lie clear of its ways through; where
 * the ground cannot hold one, the home refuses.
 */
function crownOn(
  g: SiteGround,
  on: Laying,
  own: Uint8Array,
  b: Built,
  [dx, dy]: readonly [number, number],
  from: number,
  rule: SiteRule,
  salt: number,
): Crown {
  const n = g.w * g.h;
  const near = [0, 0, 0, 0];
  const open = (i: number): boolean => i >= 0 && g.inside[i] === 1 && on.plot[i] === NONE && on.water[i] === 0;
  const owned = (i: number): boolean => i >= 0 && (on.plot[i] ?? NONE) < from;
  const dry = (i: number): boolean => owned(i) && on.water[i] === 0 && on.trunk[i] === 0;
  // Ground too narrow for a field, beside the land or through ground as narrow from it: given to the plot beside it.
  const wide = new Uint8Array(n);
  for (let z = 0; z + 2 < g.h; z++)
    for (let x = 0; x + 2 < g.w; x++) {
      let all = true;
      for (let c = z; c < z + 3 && all; c++) for (let a = x; a < x + 3 && all; a++) all = open(c * g.w + a);
      if (all) for (let c = z; c < z + 3; c++) for (let a = x; a < x + 3; a++) wide[c * g.w + a] = 1;
    }
  const giveToLand = (seeds: Iterable<number>, also: (i: number) => boolean): void => {
    const todo = [...seeds];
    for (let k = 0; k < todo.length; k++) {
      const i = todo[k] ?? 0;
      if (!open(i)) continue;
      const by = besideOf(i, g.w, g.h, near).find((j) => dry(j));
      if (by === undefined) continue;
      on.plot[i] = on.plot[by] ?? NONE;
      own[i] = 1;
      for (const j of besideOf(i, g.w, g.h, near)) if (open(j) && also(j)) todo.push(j);
    }
  };
  const besideLand = (i: number): boolean => besideOf(i, g.w, g.h, near).some((j) => dry(j));
  giveToLand(
    Array.from(on.plot.keys()).filter((i) => open(i) && wide[i] === 0 && besideLand(i)),
    (j) => wide[j] === 0,
  );
  // A hollow of free ground beside the land too small for a plot: given to it too.
  const seen = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    if (seen[i] === 1 || !open(i)) continue;
    seen[i] = 1;
    const pocket = [i];
    for (let k = 0; k < pocket.length; k++)
      for (const j of besideOf(pocket[k] ?? 0, g.w, g.h, near))
        if (open(j) && seen[j] === 0) {
          seen[j] = 1;
          pocket.push(j);
        }
    if (pocket.length < rule.plots.least && pocket.some(besideLand)) {
      const inPocket = new Set(pocket);
      giveToLand(pocket.filter(besideLand), (j) => inPocket.has(j));
    }
  }
  // Each plot it could buy, is clearing or has cleared: where it lay (its middle, as this land has its tiles), and the
  // tiles it is laid to: as many as it had, or its counted size if more.
  const wanted = b.plots.flatMap((was, p) => {
    if (!was.offer) return [];
    let [sx, sz, sn] = [0, 0, 0];
    for (let i = 0; i < b.plot.length; i++)
      if (b.plot[i] === p) [sx, sz, sn] = [sx + (i % b.w) + dx, sz + Math.floor(i / b.w) + dy, sn + 1];
    // Room for its water and redwoods to lie clear of its ground's ways through (as many tiles again as its water, two a redwood).
    const room = was.holds.water + 2 * was.holds.trees;
    const least = Math.max(was.tiles, sn);
    return sn === 0 ? [] : [{ p, mx: sx / sn, mz: sz / sn, tiles: least + room, least, reach: workedBefore(b, p) }];
  });
  // The land's edge: free tiles beside its dry ground. One flood from it: each free tile's distance, a little uneven, and
  // the tile of the edge it is nearest.
  const dist = new Int32Array(n).fill(-1);
  const src = new Int32Array(n).fill(-1);
  const uneven = smoothOf(salt);
  const costs = new Uint8Array(n);
  const cost = (i: number): number => (costs[i] ||= 5 + Math.floor(2 * uneven(i % g.w, Math.floor(i / g.w))));
  const edge: number[] = [];
  for (let i = 0; i < n; i++) if (open(i) && besideOf(i, g.w, g.h, near).some((j) => dry(j))) edge.push(i);
  const steps: number[][] = [[...edge]];
  for (const e of edge) [dist[e], src[e]] = [0, e];
  for (let d = 0; d < steps.length; d++)
    for (const i of steps[d] ?? []) {
      if (dist[i] !== d) continue;
      for (const j of besideOf(i, g.w, g.h, near)) {
        if (!open(j)) continue;
        const to = d + cost(j);
        if (dist[j] !== -1 && (dist[j] ?? 0) <= to) continue;
        [dist[j], src[j]] = [to, src[i] ?? -1];
        (steps[to] ??= []).push(j);
      }
    }
  if (edge.length === 0) {
    if (wanted.length > 0) throw new Refusal("This site has no room for the land your yard could buy next. #2");
    return { offers: [], fields: [], whole: true, ribbons: 0, faults: { failing: 0, excess: 0 } };
  }
  // The edge taken round the land, from its middle.
  let [cx, cz, cn] = [0, 0, 0];
  for (let i = 0; i < n; i++) if (owned(i)) [cx, cz, cn] = [cx + (i % g.w), cz + Math.floor(i / g.w), cn + 1];
  [cx, cz] = [cx / Math.max(1, cn), cz / Math.max(1, cn)];
  const bearing = (x: number, z: number): number => Math.atan2(z - cz, x - cx);
  // Walked along: from the tile of least bearing, each time to the next edge tile beside it (across, down or corner to
  // corner) the least way further round; where none is, to the one next round by bearing. So a front is one stretch.
  const byBearing = edge.toSorted(
    (a, c) => bearing(a % g.w, Math.floor(a / g.w)) - bearing(c % g.w, Math.floor(c / g.w)) || a - c,
  );
  const isEdge = new Set(edge);
  const walked = new Set<number>();
  const round: number[] = [];
  const turnOf = (from: number, to: number): number =>
    ((bearing(to % g.w, Math.floor(to / g.w)) - bearing(from % g.w, Math.floor(from / g.w)) + 3 * Math.PI) %
      (2 * Math.PI)) -
    Math.PI;
  for (let here = byBearing[0] ?? -1, next = 0; here >= 0;) {
    round.push(here);
    walked.add(here);
    const [x, z] = [here % g.w, Math.floor(here / g.w)];
    let [best, least] = [-1, Infinity];
    for (let b = z - 1; b <= z + 1; b++)
      for (let a = x - 1; a <= x + 1; a++) {
        const j = b * g.w + a;
        if (a < 0 || b < 0 || a >= g.w || b >= g.h || !isEdge.has(j) || walked.has(j)) continue;
        const turn = turnOf(here, j);
        const key = turn >= 0 ? turn : turn + 4 * Math.PI;
        if (key < least) [best, least] = [j, key];
      }
    if (best < 0) {
      while (next < byBearing.length && walked.has(byBearing[next] ?? -1)) next++;
      best = byBearing[next] ?? -1;
    }
    here = best;
  }
  const cellOf = new Map<number, number[]>();
  for (let i = 0; i < n; i++) {
    const e = src[i] ?? -1;
    if (e >= 0) (cellOf.get(e) ?? cellOf.set(e, []).get(e) ?? []).push(i);
  }
  const place = new Map(round.map((e, r) => [e, r]));
  // Where the ground behind the edge is shallower than a field (`SHALLOW` tiles, about, over a few tiles of edge), no
  // plot it could buy has its front: natural fields take it.
  const deepAt = round.map((e) => Math.max(0, ...(cellOf.get(e) ?? []).map((i) => dist[i] ?? 0)) / 5.5);
  // Nor beside land of its own its depot does not reach (across water from it): a plot bought there could not be worked.
  const reachedOwn = ownReached(g, on, from, [b.depot[0] + dx, b.depot[1] + dy], b.span);
  // Where the land its depot reaches has too little edge for them all (land of its own across water, no tunnel yet), those
  // whose things were not worked from its land before lie by the land apart, as they did: `apart` lets them, from the
  // fourth sizing on (`workedBefore`).
  const sizing = { apart: false };
  const cutOff = (t: number): boolean => !besideOf(at(t), g.w, g.h, near).some((j) => j >= 0 && reachedOwn[j] === 1);
  const unreached = (t: number): boolean => !sizing.apart && cutOff(t);
  // The free ground behind each edge tile, all told, as one stretch of ground (closed in by its land, water and the
  // site's edge): a plot it could buy fronts none with less left than it is laid to, the plots before it counted.
  const partOf = new Int32Array(n).fill(-1);
  const sizes: number[] = [];
  for (let i = 0; i < n; i++) {
    if (partOf[i] !== -1 || dist[i] === -1) continue;
    const piece = [i];
    partOf[i] = sizes.length;
    for (let k = 0; k < piece.length; k++)
      for (const j of besideOf(piece[k] ?? 0, g.w, g.h, near))
        if (j >= 0 && partOf[j] === -1 && (dist[j] ?? -1) >= 0) {
          partOf[j] = sizes.length;
          piece.push(j);
        }
    sizes.push(piece.length);
  }
  let left = sizes.slice();
  const cramped = (t: number, o: { readonly tiles: number }): boolean => (left[partOf[at(t)] ?? -1] ?? 0) < o.tiles;
  const using = (t: number, o: { readonly tiles: number }): void => {
    const p = partOf[at(t)] ?? -1;
    if (p >= 0) left[p] = (left[p] ?? 0) - o.tiles;
  };
  const shallow = (t: number): boolean => {
    if (unreached(t)) return true;
    // A stretch of edge by reached land shorter than a front is no place for one.
    let run = 0;
    while (run < FRONT && !unreached(t + run)) run++;
    if (run < FRONT) return true;
    let most = 0;
    for (let r = t - 2; r <= t + 2; r++)
      most = Math.max(most, deepAt[((r % round.length) + round.length) % round.length] ?? 0);
    return most < SHALLOW;
  };
  // Fronts round it: the plots it could buy in the order they lay round it, the gaps between them natural fields.
  let order = wanted.toSorted((a, c) => bearing(a.mx, a.mz) - bearing(c.mx, c.mz) || a.p - c.p);
  const about = rule.plots.near?.about ?? rule.plots.about;
  const sideOf = (tiles: number, k: number): number =>
    Math.max(FRONT, Math.round(FRONT_SHARE * Math.sqrt(tiles) * (0.6 + (hashU(salt, k, 0xf0e7) % 750) / 1000)));
  const fronts: { readonly k: number; readonly tiles: number; readonly least?: number; readonly edge: number[] }[] = [];
  const at = (t: number): number => round[((t % round.length) + round.length) % round.length] ?? 0;
  const first = order[0];
  // From where the first lay, less half its front.
  let pos = 0;
  if (first !== undefined) {
    const want = bearing(first.mx, first.mz);
    pos = round.findIndex((e) => bearing(e % g.w, Math.floor(e / g.w)) >= want);
    pos = (pos < 0 ? 0 : pos) - Math.floor(sideOf(first.tiles, 0) / 2);
  }
  // Turned a little round by the chance it is laid with, so another chance lays the fronts elsewhere.
  pos += Math.round(((hashU(salt, 0x7a11, 0) % 1000) / 1000 - 0.5) * (round.length / 6));
  const end = pos + round.length;
  const fieldsIn = (gap: number): void => {
    // A gap too short for a field goes to the front before it.
    const side = sideOf(about, fronts.length + 7);
    const count = Math.round(gap / side);
    if (count === 0) {
      const last = fronts.at(-1);
      for (let t = 0; t < gap; t++) last?.edge.push(at(pos + t));
      pos += gap;
      return;
    }
    for (let f = 0; f < count; f++) {
      const len = Math.round((gap * (f + 1)) / count) - Math.round((gap * f) / count);
      fronts.push({ k: -1, tiles: about, edge: Array.from({ length: len }, (_, t) => at(pos + t)) });
      pos += len;
    }
  };
  // Each a front long enough that the ground behind it where it lies, as deep as a field of its size may be, holds it
  // and some (`SPARE`): at least its side, about, at first; then deeper fields with fronts of two thirds their side,
  // then of `FRONT`, where the edge is too short. Shallow ground before one goes to natural fields; the gaps between
  // them, shares of the edge left as wide as they lay round the land before.
  const sideMost = (tiles: number): number => Math.max(FRONT, Math.round(0.65 * Math.sqrt(tiles)));
  const deeps = new Map<number, Float64Array>();
  for (const [e, cell] of cellOf) deeps.set(e, Float64Array.from(cell, (i) => dist[i] ?? 0).toSorted());
  const within = (t: number, deep: number): number => {
    const d = deeps.get(at(t));
    if (d === undefined) return 0;
    let [lo, hi] = [0, d.length];
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if ((d[m] ?? 0) <= deep) lo = m + 1;
      else hi = m;
    }
    return lo;
  };
  const reachedEdge = Math.max(1, round.filter((_e, t) => !shallow(t)).length);
  const asked = order.reduce((a, o) => a + o.tiles, 0);
  const lengthAt = (t0: number, o: (typeof order)[number], k: number, deeper: number): number => {
    const deep = 5.5 * Math.sqrt(o.tiles) * 1.6 * 1.25 ** deeper;
    // Its share of the edge the land's depot reaches, in proportion to its tiles, and no less than a front.
    const share = Math.max(FRONT, Math.floor((0.9 * reachedEdge * o.tiles) / Math.max(1, asked)));
    const least =
      deeper === 0 ? Math.min(sideOf(o.tiles, k), share) : deeper < 2 ? Math.min(sideMost(o.tiles), share) : FRONT;
    let [len, held] = [0, 0];
    const ask = o.tiles * (deeper < 3 ? SPARE : 1);
    for (
      ;
      (len < least || held < ask) &&
      len < round.length &&
      !unreached(t0 + len) &&
      !(o.reach && sizing.apart && cutOff(t0 + len));
      len++
    )
      held += within(t0 + len, deep);
    return len;
  };
  const start = pos;
  for (let deeper = 0; ; deeper++) {
    sizing.apart = deeper >= 3;
    if (deeper === 6) throw new Refusal("This site has no room for the land your yard could buy next.");
    // Last, where the land its depot reaches is short: those worked from it before on it as it comes round, the others on
    // the rest, each kind in the order they lay, so no edge is passed over for want of one.
    if (deeper === 5)
      order = reorderedBy(
        order,
        start,
        (t) => shallow(t),
        (t) => cutOff(t),
        (t, o, k) => lengthAt(t, o, k, 4),
        round.length,
      );
    // How much edge they take, laid end to end.
    let t = start;
    left = sizes.slice();
    const lens: number[] = [];
    for (const [k, o] of order.entries()) {
      while ((shallow(t) || cramped(t, o) || (o.reach && sizing.apart && cutOff(t))) && t - start < round.length) t++;
      using(t, o);
      lens.push(lengthAt(t, o, k, deeper));
      t += lens[k] ?? 0;
    }
    if (t - start > round.length || lens.some((l) => l < FRONT)) continue;
    // Laid with the gaps as they lay round the land, else end to end with the gap after the last.
    const share = round.length - (t - start);
    let laid = false;
    for (const spare of [share, 0]) {
      fronts.length = 0;
      pos = start;
      laid = true;
      left = sizes.slice();
      for (const [k, o] of order.entries()) {
        let skip = 0;
        // One whose things were worked from the land before fronts the land its depot reaches, wherever it lies.
        const apartFor = (t: number): boolean => o.reach && sizing.apart && cutOff(t);
        while ((shallow(pos + skip) || cramped(pos + skip, o) || apartFor(pos + skip)) && pos + skip < end) skip++;
        if (skip > 0) fieldsIn(skip);
        using(pos, o);
        const len = lengthAt(pos, o, k, deeper);
        const rest = lens.slice(k + 1).reduce((a, l) => a + l, 0);
        if (len < FRONT || pos + len + (spare === 0 ? 0 : rest) > end) {
          laid = false;
          break;
        }
        fronts.push({ k, tiles: o.tiles, least: o.least, edge: Array.from({ length: len }, (_, u) => at(pos + u)) });
        pos += len;
        const next = order[k + 1] ?? first;
        if (next === undefined || spare === 0) continue;
        const turn = (bearing(next.mx, next.mz) - bearing(o.mx, o.mz) + 4 * Math.PI) % (2 * Math.PI) || 2 * Math.PI;
        const gap = k === order.length - 1 ? end - pos : Math.round((spare * turn) / (2 * Math.PI));
        fieldsIn(Math.max(0, Math.min(gap, end - pos - rest)));
      }
      if (laid) break;
    }
    if (laid) break;
  }
  if (order.length === 0) fieldsIn(round.length);
  if (pos < end) fieldsIn(end - pos);
  // Each tile to the field whose front its nearest edge tile is on, moved round the edge by a little that grows with its
  // depth (`SIDE_SWAY` tiles at most, smoothly), so the sides between fields wander.
  const fieldRound = new Int32Array(round.length).fill(-1);
  fronts.forEach((f, c) => {
    for (const e of f.edge) fieldRound[place.get(e) ?? 0] = c;
  });
  const sway = smoothOf(hashU(salt, 0x51de, 0), KNOT - 2);
  const regionOf: number[][] = fronts.map(() => []);
  const regionAt = new Int32Array(n).fill(-1);
  for (let i = 0; i < n; i++) {
    const r = place.get(src[i] ?? -1);
    if (r === undefined) continue;
    // No more than a third of its own front, so a narrow field's ground stays behind its front.
    const most = Math.min(SIDE_SWAY, (fronts[fieldRound[r] ?? 0]?.edge.length ?? 0) / 3);
    const rows = Math.min(1, (dist[i] ?? 0) / 5.5 / 4);
    const shift = Math.round(most * rows * (2 * sway(i % g.w, Math.floor(i / g.w)) - 1));
    const c = fieldRound[(((r + shift) % round.length) + round.length) % round.length] ?? -1;
    if (c >= 0) regionOf[c]?.push(i);
    regionAt[i] = c;
  }
  // Nearest the land first, its far edge a little uneven (`DEPTH_SWAY` tiles, smoothly), so depths wander.
  const deepSway = smoothOf(hashU(salt, 0xdee9, 0), KNOT - 2);
  const keys = new Float64Array(n).fill(NaN);
  const keyOf = (i: number): number => {
    const k = keys[i] ?? NaN;
    if (!Number.isNaN(k)) return k;
    const key = (dist[i] ?? 0) + 5.5 * DEPTH_SWAY * (2 * deepSway(i % g.w, Math.floor(i / g.w)) - 1);
    keys[i] = key;
    return key;
  };
  for (const tiles of regionOf) tiles.sort((a, z) => keyOf(a) - keyOf(z) || a - z);
  const claim = new Int32Array(n).fill(-1);
  const tilesOf: number[][] = fronts.map(() => []);
  /**
   * Whether a field is a plot it could buy already at `OWN_MOST` times its tiles (13-12, the lead): it takes no more, so
   * a plot carried from land to land keeps its tiles, never fewer and at most a tenth more.
   */
  const full = (c: number): boolean => {
    const f = fronts[c];
    return f !== undefined && f.k >= 0 && (tilesOf[c]?.length ?? 0) >= Math.floor(f.tiles * OWN_MOST);
  };
  const take = (c: number, t: number): void => {
    const was = claim[t] ?? -1;
    if (was >= 0 && was !== c) tilesOf[was] = (tilesOf[was] ?? []).filter((u) => u !== t);
    claim[t] = c;
    tilesOf[c]?.push(t);
  };
  const by = [0, 0, 0, 0];
  // A field grown from its front over its own ground (`regionAt`) no field has, the lowest `keyOf` first, to `want` tiles.
  const claimOwn = (c: number, want: number): void => {
    for (const e of fronts[c]?.edge ?? []) if (claim[e] === -1) take(c, e);
    const edgeOf = new Set<number>();
    const add = (t: number): void => {
      for (const j of besideOf(t, g.w, g.h, by))
        if (j >= 0 && regionAt[j] === c && claim[j] === -1 && open(j)) edgeOf.add(j);
    };
    for (const t of tilesOf[c] ?? []) add(t);
    while ((tilesOf[c]?.length ?? 0) < want && edgeOf.size > 0) {
      let [best, low] = [-1, Infinity];
      for (const j of edgeOf) if (keyOf(j) < low || (keyOf(j) === low && j < best)) [best, low] = [j, keyOf(j)];
      edgeOf.delete(best);
      if (claim[best] !== -1) continue;
      take(c, best);
      add(best);
    }
  };
  // A field grown on to `want` tiles over free ground `ok` allows, from what it has: each time the free tile beside it
  // that is most its own ground (`regionAt`), with most of its tiles round it, nearest the land, so it grows as a blob in
  // its own sector, never a line.
  const growTo = (c: number, want: number, ok: (j: number) => boolean): void => {
    const mine = tilesOf[c] ?? [];
    const edgeOf = new Set<number>();
    const add = (t: number): void => {
      for (const j of besideOf(t, g.w, g.h, by)) if (j >= 0 && claim[j] !== c && ok(j)) edgeOf.add(j);
    };
    for (const t of mine) add(t);
    while (mine.length < want && edgeOf.size > 0) {
      let [best, score] = [-1, -Infinity];
      for (const j of edgeOf) {
        const has = besideOf(j, g.w, g.h, by).filter((k) => k >= 0 && claim[k] === c).length;
        const here = has + (regionAt[j] === c ? 2 : 0) - keyOf(j) / 4 - j * 1e-9;
        if (here > score) [best, score] = [j, here];
      }
      edgeOf.delete(best);
      if (claim[best] === c || !ok(best)) continue;
      take(c, best);
      add(best);
    }
  };
  const pieceOf = (c: number): number[][] => {
    const pieces: number[][] = [];
    const left = new Set(tilesOf[c]);
    for (const t of tilesOf[c] ?? []) {
      if (!left.has(t)) continue;
      left.delete(t);
      const piece = [t];
      for (let k = 0; k < piece.length; k++)
        for (const j of besideOf(piece[k] ?? 0, g.w, g.h, near))
          if (left.has(j)) {
            left.delete(j);
            piece.push(j);
          }
      pieces.push(piece);
    }
    return pieces.toSorted((a, z) => z.length - a.length);
  };
  // Free ground a plot it could buy may grow over: no field has it, and it is not the rows next to the land behind
  // another such plot's front (`KEEP_FRONT`), so every front stays its own.
  // A natural field's ground past the row and a half next to the land is free to it too, the natural field the less.
  const freeFor =
    (c: number, rows: number) =>
    (j: number): boolean => {
      const r = regionAt[j] ?? -1;
      const near = (dist[j] ?? 0) < 1.5 * 5.5;
      const theirs = r >= 0 && r !== c && ((fronts[r]?.k ?? -1) >= 0 ? (dist[j] ?? 0) < rows * 5.5 : near && rows > 0);
      const held = claim[j] ?? -1;
      const free = held === -1 || (held !== c && (fronts[held]?.k ?? 0) < 0 && (!near || rows === 0));
      return open(j) && free && (dist[j] ?? -1) >= 0 && !theirs;
    };
  // The plots it could buy first, one at a time, the least room to spare first: each grown from its front over free
  // ground (`growTo`) to as many tiles as it is laid to: its own and the natural fields' ground first; hemmed in, others'
  // too but the rows next to the land behind their fronts (`KEEP_FRONT`, then a row and a half); one still short makes
  // the home refuse.
  const spareOf = (c: number): number => (regionOf[c]?.length ?? 0) - (fronts[c]?.tiles ?? 0);
  const sold = fronts.flatMap((f, c) => (f.k >= 0 ? [c] : [])).toSorted((a, z) => spareOf(a) - spareOf(z) || a - z);
  // All grown together from their fronts, so none closes another in: each turn each takes as many tiles as it is larger
  // than the least of them, each the free tile beside it that is most its own ground, with most of its tiles round it,
  // nearest the land (`growTo`'s choice); over their own and the natural fields' ground first, then, those short, over
  // others' too but the rows next to the land behind their fronts (`KEEP_FRONT`, then a row and a half).
  for (const c of sold) for (const e of fronts[c]?.edge ?? []) if (claim[e] === -1) take(c, e);
  // Each first over its own ground, which no other plot shares (`claimOwn`), so none is closed in before it has it.
  for (const c of sold) claimOwn(c, fronts[c]?.tiles ?? 0);
  const least = Math.max(1, Math.min(...sold.map((c) => fronts[c]?.tiles ?? 1)));
  for (const rows of [KEEP_FRONT, 1.5, 0]) {
    const growing = sold.filter((c) => (tilesOf[c]?.length ?? 0) < (fronts[c]?.tiles ?? 0));
    for (let more = true; more;) {
      more = false;
      for (const c of growing) {
        const want = fronts[c]?.tiles ?? 0;
        const had = tilesOf[c]?.length ?? 0;
        if (had >= want) continue;
        growTo(c, Math.min(want, had + Math.max(1, Math.round(want / least))), freeFor(c, rows));
        if ((tilesOf[c]?.length ?? 0) > had) more = true;
      }
    }
  }
  // Then the natural fields, each grown from its front the same way, up to a near plot's size.
  const unclaimed = (j: number): boolean => open(j) && claim[j] === -1 && (dist[j] ?? -1) >= 0;
  fronts.forEach((f, c) => {
    if (f.k >= 0) return;
    claimOwn(c, f.tiles);
    growTo(c, f.tiles, unclaimed);
  });
  // Each in one piece, and no natural field a sliver: a piece cut off from the rest, or a natural field under half a
  // plot's least, goes to the field (or the land) it meets most.
  const handOn = (c: number, piece: readonly number[]): void => {
    const by = new Map<number, number>();
    for (const t of piece)
      for (const j of besideOf(t, g.w, g.h, near)) {
        const o = j < 0 ? -1 : owned(j) ? -2 : (claim[j] ?? -1);
        if (o !== c && o !== -1 && !full(o)) by.set(o, (by.get(o) ?? 0) + 1);
      }
    const to = [...by].toSorted((a, z) => z[1] - a[1] || a[0] - z[0])[0]?.[0] ?? -1;
    const gone = new Set(piece);
    tilesOf[c] = (tilesOf[c] ?? []).filter((t) => !gone.has(t));
    for (const t of piece) {
      claim[t] = -1;
      if (to >= 0) take(to, t);
    }
    if (to === -2) giveToLand(piece, (j) => gone.has(j));
  };
  fronts.forEach((f, c) => {
    for (const piece of pieceOf(c).slice(1)) handOn(c, piece);
    if (f.k < 0 && (tilesOf[c]?.length ?? 0) > 0 && (tilesOf[c]?.length ?? 0) < rule.plots.least / 2)
      handOn(c, [...(tilesOf[c] ?? [])]);
  });
  // Smoothed: twice, each tile of a natural field to the field most of the eight round it are of, where that is another
  // (no front changes hands, and a plot it could buy never gives a tile), so no edge is a jag or a spur.
  for (let pass = 0; pass < 2; pass++) {
    const was = claim.slice();
    for (let i = 0; i < n; i++) {
      const c = was[i] ?? -1;
      if (c < 0 || (dist[i] ?? 0) === 0 || (fronts[c]?.k ?? -1) >= 0) continue;
      const [x, z] = [i % g.w, Math.floor(i / g.w)];
      const count = new Map<number, number>();
      for (let b = z - 1; b <= z + 1; b++)
        for (let a = x - 1; a <= x + 1; a++) {
          const o = a >= 0 && b >= 0 && a < g.w && b < g.h ? (was[b * g.w + a] ?? -1) : -1;
          if (o >= 0 && !(a === x && b === z)) count.set(o, (count.get(o) ?? 0) + 1);
        }
      const [top, most] = [...count].toSorted((p, q) => q[1] - p[1] || p[0] - q[0])[0] ?? [c, 0];
      if (top !== c && most >= 5) claim[i] = top;
    }
    tilesOf.forEach((_t, c) => (tilesOf[c] = []));
    for (let i = 0; i < n; i++) if ((claim[i] ?? -1) >= 0) tilesOf[claim[i] ?? 0]?.push(i);
  }
  // A plot it could buy still short of its tiles: this chance fails, and the yard is laid again by another.
  let short = false;
  for (const c of sold) {
    const want = fronts[c]?.tiles ?? 0;
    for (const rows of [Infinity, KEEP_FRONT, 1.5, 0])
      if ((tilesOf[c]?.length ?? 0) < want) growTo(c, want, freeFor(c, rows));
    if ((tilesOf[c]?.length ?? 0) < (fronts[c]?.least ?? want)) short = true;
  }
  // Mended to the look (`look.ts`), `REPAIRS` times at most: of each field, its narrow and tail tiles let go (never its
  // front), then grown back as a blob to its size. A side runs straight where there is no room to wander; no tile is
  // ever let go to break one.
  for (let pass = 0; pass < REPAIRS; pass++) {
    let any = false;
    fronts.forEach((f, c) => {
      const tiles = tilesOf[c] ?? [];
      if (tiles.length === 0) return;
      const faults = faultsOf(claim, g.w, g.h, c, tiles);
      const bad = new Set([...faults.narrow, ...faults.tail].filter((t) => (dist[t] ?? 0) > 0));
      if (bad.size === 0) return;
      any = true;
      const had = [...tiles];
      for (const t of bad) claim[t] = -1;
      const left = tiles.filter((t) => !bad.has(t));
      tilesOf[c] = left;
      const pieces = pieceOf(c);
      const fronted = (piece: readonly number[]): number => piece.filter((t) => (dist[t] ?? 0) === 0).length;
      const best = pieces.toSorted((a, z) => fronted(z) - fronted(a) || z.length - a.length)[0] ?? [];
      for (const piece of pieces) if (piece !== best) for (const t of piece) claim[t] = -1;
      tilesOf[c] = [...best];
      for (const rows of f.k >= 0 ? [KEEP_FRONT, 1.5] : [Infinity]) {
        const ok = f.k >= 0 ? freeFor(c, rows) : unclaimed;
        if ((tilesOf[c]?.length ?? 0) < f.tiles) growTo(c, f.tiles, (j) => ok(j) && !bad.has(j));
      }
      // One it cannot grow back to its size is left as it was.
      if (f.k >= 0 && (tilesOf[c]?.length ?? 0) < (f.least ?? f.tiles)) {
        for (const t of tilesOf[c] ?? []) claim[t] = -1;
        for (const t of had) claim[t] = c;
        tilesOf[c] = had;
      }
    });
    if (!any) break;
  }
  for (const c of sold) {
    const want = fronts[c]?.tiles ?? 0;
    for (const rows of [Infinity, KEEP_FRONT, 1.5, 0])
      if ((tilesOf[c]?.length ?? 0) < want) growTo(c, want, freeFor(c, rows));
  }
  // Short only of the tiles it had: the room for its water is had where there is ground for it.
  short = sold.some((c) => (tilesOf[c]?.length ?? 0) < (fronts[c]?.least ?? fronts[c]?.tiles ?? 0));
  // A natural field the mending left under half a plot's least goes to the field it meets most.
  fronts.forEach((f, c) => {
    if (f.k < 0 && (tilesOf[c]?.length ?? 0) > 0 && (tilesOf[c]?.length ?? 0) < rule.plots.least / 2)
      handOn(c, [...(tilesOf[c] ?? [])]);
  });
  // No moat: free ground near the land no field has joins the field it meets most, the nearest the land first.
  // And any within two tiles of its land, its water too: no plot past the crown touches it.
  const byLand = new Uint8Array(n);
  for (let i = 0; i < n; i++)
    if (owned(i)) {
      const [x, z] = [i % g.w, Math.floor(i / g.w)];
      for (let b = z - 2; b <= z + 2; b++)
        for (let a = x - 2; a <= x + 2; a++) if (a >= 0 && b >= 0 && a < g.w && b < g.h) byLand[b * g.w + a] = 1;
    }
  const fill = Array.from(on.plot.keys())
    .filter(
      (i) => open(i) && claim[i] === -1 && (((dist[i] ?? -1) >= 0 && (dist[i] ?? 0) <= FILL * 5.5) || byLand[i] === 1),
    )
    .toSorted((a, z) => (dist[a] ?? 0) - (dist[z] ?? 0) || a - z);
  for (let pass = 0, more = true; more && pass < FILL * 4; pass++) {
    more = false;
    for (const i of fill) {
      if (claim[i] !== -1) continue;
      const count = new Map<number, number>();
      for (const j of besideOf(i, g.w, g.h, by))
        if (j >= 0 && (claim[j] ?? -1) >= 0 && !full(claim[j] ?? 0))
          count.set(claim[j] ?? 0, (count.get(claim[j] ?? 0) ?? 0) + 1);
      const to = [...count].toSorted((a, z) => z[1] - a[1] || a[0] - z[0])[0]?.[0];
      if (to === undefined) continue;
      take(to, i);
      more = true;
    }
  }
  // What is left beside its dry land, with no field beside it: its land's.
  giveToLand(
    fill.filter((i) => claim[i] === -1 && besideLand(i)),
    (j) => claim[j] === -1 && byLand[j] === 1,
  );
  // No pocket: dry ground on no field closed in by its land and its fields joins the field it meets most (its land where
  // it meets no field), so no tile inside land a player pays for is on no plot. A field ends a tile or two larger for
  // the same Coin, never smaller.
  const seenFree = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    if (seenFree[i] === 1 || !open(i) || claim[i] !== -1) continue;
    seenFree[i] = 1;
    const pocket = [i];
    let closed = true;
    for (let k = 0; k < pocket.length; k++)
      for (const j of besideOf(pocket[k] ?? 0, g.w, g.h, by)) {
        if (j < 0) closed = false;
        else if (open(j) && claim[j] === -1) {
          if (seenFree[j] === 0) {
            seenFree[j] = 1;
            pocket.push(j);
          }
        } else if (!owned(j) && (claim[j] ?? -1) < 0) closed = false;
      }
    if (!closed) continue;
    const count = new Map<number, number>();
    for (const t of pocket)
      for (const j of besideOf(t, g.w, g.h, by))
        if (j >= 0 && (claim[j] ?? -1) >= 0) count.set(claim[j] ?? 0, (count.get(claim[j] ?? 0) ?? 0) + 1);
    const to = [...count].toSorted((a, z) => z[1] - a[1] || a[0] - z[0])[0]?.[0];
    if (to === undefined) giveToLand(pocket.filter(besideLand), (j) => pocket.includes(j));
    else for (const t of pocket) take(to, t);
  }
  // Numbered: the plots it could buy from `from`, in their order round the land; the natural fields after them.
  const offers = fronts.filter((f) => f.k >= 0);
  const naturals = fronts.flatMap((f, c) => (f.k < 0 && (tilesOf[c]?.length ?? 0) > 0 ? [c] : []));
  if (from + offers.length + naturals.length >= NONE) throw new Refusal("This site's land would have too many plots.");
  fronts.forEach((f, c) => {
    const q = f.k >= 0 ? from + offers.findIndex((o) => o.k === f.k) : from + offers.length + naturals.indexOf(c);
    for (const t of tilesOf[c] ?? []) on.plot[t] = q;
  });
  // Whether each field looks a field, and the land has no moat (`look.ts`): where not, it is laid again by another chance.
  // The ground past the crown, on no plot yet, is the natural plots' to come: not its own, so an edge on it is outer.
  const toCome = Uint8Array.from(on.plot, (p, i) =>
    p === NONE && g.inside[i] === 1 && on.water[i] === 0 ? NONE - 1 : p,
  );
  // How near each field comes to the look: the fields failing it, and by how much past its bounds all told.
  let [failing, excess, ribbons] = [0, 0, 0];
  fronts.forEach((_f, c) => {
    const tiles = tilesOf[c] ?? [];
    if (tiles.length === 0) return;
    const looks = fieldLook(
      toCome,
      g.w,
      g.h,
      on.plot[tiles[0] ?? 0] ?? NONE,
      tiles,
      dry,
      (i) => owned(i) || (claim[i] ?? -1) >= 0,
      NONE,
    );
    if (ribbon(looks)) ribbons++;
    const past = fieldExcess(looks);
    if (past.size === 0) return;
    failing++;
    for (const v of past.values()) excess += v;
  });
  const whole = !short && moatOf(on.plot, g.w, g.h, NONE, (p) => p < from) <= LOOK.moat;
  return {
    whole,
    ribbons,
    faults: { failing, excess },
    offers: offers.map(({ k }): Carried => {
      const p = order[k]?.p ?? -1;
      const was = b.plots[p];
      if (was === undefined) throw new Error(`No plot ${p}.`);
      const parts = {
        id: offerId(was.id),
        name: was.name,
        why: was.why,
        price: was.price,
        ring: was.ring,
        step: was.step,
      };
      return {
        parts: {
          ...parts,
          ...(was.clearing === null ? {} : { clearing: was.clearing }),
          area: was.tiles,
          bare: was.bare,
        },
        holds: was.holds,
      };
    }),
    fields: naturals.map((c) => tilesOf[c] ?? []),
  };
}

/** The guild yard plot as a new yard's land lists it, first: its name, price, ring and step. */
const YARD_PARTS: PlotParts = (() => {
  const p = LAND.plots.find((q) => q.id === YARD_PLOT);
  if (p === undefined) throw new Error("The guild land has no yard plot.");
  const { id, name, why, price, ring, step } = p;
  return { id, name, why, price, ring, step };
})();

/**
 * A new yard's land, or the land a yard that built nothing but its depot moves to (`first.ts`): no guild plot. In the
 * homestead's box (`roomOn`), the grown yard plot laid round the depot; natural plots over the rest, ringed by the
 * homestead's box; a stream, and what the guild first ring holds, laid where every goal of tiers 0 to 3 opens no more
 * plots and Coins than on the guild land (`rolePlotsOn`, `FIRST_BEDS`). Refuses a site that cannot carry all of it. A
 * yard moving here keeps its depot's offset from its origin (`built`), so its depot stands on this one.
 */
function grownParts(g: SiteGround, rule: SiteRule, built: Built | null, rounded = true): LandParts {
  const box = roomOn(g, HOME_BOX);
  if (box === null) throw new Refusal("This site has no room for a new yard's first land.");
  const on = layingOf(g);
  const salt = hashU(g.salt, rule.version, 0x5174e);
  const depot: [number, number] = [box.x + HOME_BOX.depot[0], box.y + HOME_BOX.depot[1]];
  const [ox, oy] = [depot[0] - GROWN_YARD.depot[0], depot[1] - GROWN_YARD.depot[1]];
  for (const t of GROWN_YARD.tiles) {
    const i = (oy + t.dy) * g.w + ox + t.dx;
    on.plot[i] = 0;
    on.deposit[i] = t.deposit;
  }
  // A yard that stood on the guild land keeps its room by its depot: its yard plot holds every tile within `ROOM` of it,
  // its edge grown out unevenly so it is no box. A yard made at its first take never stood there, and takes a new
  // yard's land as it is.
  if (built !== null && built.ran) {
    const yard = Uint8Array.from(on.plot, (p) => (p === 0 ? 1 : 0));
    for (let z = depot[1] - 1 - ROOM; z <= depot[1] + 1 + ROOM; z++)
      for (let x = depot[0] - 1 - ROOM; x <= depot[0] + 1 + ROOM; x++) {
        const i = z * g.w + x;
        if (x >= 0 && z >= 0 && x < g.w && z < g.h && g.inside[i] === 1 && on.water[i] === 0) yard[i] = 1;
      }
    if (rounded) {
      roundedOut(g, on, yard, salt, SLIGHT);
      bumped(g, on, yard, salt, 2);
    }
    yard.forEach((v, i) => v === 1 && on.plot[i] === NONE && (on.plot[i] = 0));
  }
  // Where the rounded room leaves too little for the first ring (its stream), the room is laid square, as it was.
  if (rounded && built !== null && built.ran)
    try {
      return withOrigin(firstRingOn(g, on, { plots: [YARD_PARTS], depot }, rule, salt, ringBoxOf(box)), depot, built);
    } catch (e) {
      if (!(e instanceof Refusal)) throw e;
      return grownParts(g, rule, built, false);
    }
  return withOrigin(firstRingOn(g, on, { plots: [YARD_PARTS], depot }, rule, salt, ringBoxOf(box)), depot, built);
}

/** A new yard's land with its origin: its depot as far from it as the guild's, or as the yard's own land had it. */
function withOrigin(parts: LandParts, depot: readonly [number, number], built: Built | null): LandParts {
  // A new yard is made on the guild land, its depot as far from its origin as the guild's.
  const [dx, dy] =
    built === null
      ? [LAND.depot[0] - LAND.origin[0], LAND.depot[1] - LAND.origin[1]]
      : [built.depot[0] - built.origin[0], built.depot[1] - built.origin[1]];
  return { ...parts, origin: [depot[0] - dx, depot[1] - dy] };
}

/**
 * A new yard's land past its oval yard plot (`first`): a role plot for each guild role (`ROLES`), grown beside it and
 * priced as that guild plot; the stream through the stream's plot, with the guild's banks on the yard's side; natural
 * plots over the rest, ringed by the homestead's box; then what lies in them, the role plots given what their guild plots
 * hold (`FIRST_BEDS`), each within the guild's belt distance of the depot, and the first ring the guild's redwoods.
 */
function firstRingOn(
  g: SiteGround,
  on: Laying,
  first: { readonly plots: readonly PlotParts[]; readonly depot: readonly [number, number] },
  rule: SiteRule,
  salt: number,
  ringAt: (x: number, y: number) => number,
): LandParts {
  const { depot } = first;
  // The role plots first, beside the yard plot; then natural plots over the rest, numbered after them.
  const free = Uint8Array.from(g.inside, (v, i) => (v === 1 && on.plot[i] === NONE ? 1 : 0));
  const roles = rolePlotsOn(
    g,
    Uint8Array.from(on.plot, (p) => (p === NONE ? 0 : 1)),
    free,
    salt,
  );
  const rest = grownWithin(fieldOf(g, on, free), rule, salt, first.plots.length + roles.length, ringAt);
  const of = Int32Array.from(rest.of, (p) => (p >= 0 ? p + roles.length : -1));
  roles.forEach((tiles, k) => tiles.forEach((i) => (of[i] = k)));
  const count = rest.count + roles.length;
  const rings = ringsOf(of, count, on.plot, g, 0, ringAt).map((r, p) => (p < roles.length ? 1 : r));
  const [opener, stream, resin] = [0, 1, 2];
  // The stream through its plot from the first start that leaves the plot the guild Stream Bend's room and banks on the
  // yard's side; each other tried in turn, the land as it was.
  const banked = roles[stream] ?? [];
  const yardRoom = (): number => {
    const side = yardSide(g, on, of, [stream]);
    return banked.filter((i) => side[i] === 1).length;
  };
  // Room for Stream Bend's sand by the yard: its nearest tiles by belt over the stream's plot, as near all told.
  const sand = FIRST_BEDS.find((b) => b.d === "sand" && b.role === "stream");
  const sandFits = (): boolean => {
    if (sand === undefined) return true;
    const belt = beltSteps(g, on, of, depot, [stream]);
    const near = banked.flatMap((i) => ((belt[i] ?? -1) >= 0 ? [belt[i] ?? 0] : [])).toSorted((a, b) => a - b);
    return near.length >= sand.sided && near.slice(0, sand.sided).reduce((a, d) => a + d, 0) <= sand.sidedSteps;
  };
  // The stream leaves resin's plot room for its beds that a belt reaches (it may lie by the stream's alone).
  const resinNeeds = FIRST_BEDS.reduce((a, b) => a + (b.role === "resin" ? b.sided : 0), 0);
  const resinReached = (): boolean => {
    const belt = beltSteps(g, on, of, depot, [opener, stream, resin]);
    return (roles[resin] ?? []).filter((i) => (belt[i] ?? -1) >= 0).length >= resinNeeds;
  };
  const [water, ford] = [on.water.slice(), on.ford.slice()];
  let laid = false;
  for (let pick = 0; pick < STREAM_TRIES && !laid; pick++) {
    if (pick > 0) [on.water, on.ford].forEach((a, k) => a.set(k === 0 ? water : ford));
    if (streamThrough(on, g, banked, depot, STREAM_NEAR, salt, pick) === 0) break;
    laid =
      poolsFor(on, g, banked, STREAM_BANKS, salt, () => yardSide(g, on, of, [stream])) >= STREAM_BANKS &&
      yardRoom() >= STREAM_ROOM &&
      sandFits() &&
      resinReached();
  }
  if (!laid) throw new Refusal("This site has no room for a stream and waterwheels by your yard.");
  // Sand and clay with the stream as on the guild land, or by it where there is no more room; resin by it, by belt over
  // its plot and the stream's, which the goals that need resin open too; the opener what the guild's step-1 plot holds.
  const beds = FIRST_BEDS.map(({ d, role, tiles, far, sided, sidedSteps }) => ({
    d,
    tiles,
    far,
    sided,
    sidedSteps,
    // Resin's by belt over every role plot, which the goals that need it (the lanterns) open.
    sidePlots: role === "opener" ? [opener] : role === "resin" ? [resin, stream, opener] : [stream],
    // Resin Grove's deadfall by whichever of resin's plot and the opener lies nearer (the lanterns open both); every
    // other bed by the yard on its own plot, another role's tiles by the yard being that role's.
    nearPlots:
      role === "resin" && d === "deadfall"
        ? [resin, opener]
        : [role === "opener" ? opener : role === "resin" ? resin : stream],
    plots:
      role === "resin"
        ? [resin, stream]
        : role === "stream"
          ? [stream, resin]
          : d === "clay"
            ? [opener, stream]
            : [opener],
  }));
  const steps = (plots: readonly number[]): Int32Array => beltSteps(g, on, of, depot, plots);
  // Each role plot its guild plot's redwoods, so it keeps that plot's room; the rest of the guild first ring's on the
  // ring's other plots, then the second ring's, the nearest the yard's land first (a new yard's first ring may be its
  // role plots alone, where the yard stands by its gate).
  const others = [1, 2].flatMap((ring) => rings.flatMap((r, p) => (r === ring && p >= roles.length ? [p] : [])));
  const rolesHold = ROLE_REDWOODS.opener + ROLE_REDWOODS.stream + ROLE_REDWOODS.resin;
  const redwoods = [
    { plots: [opener], least: ROLE_REDWOODS.opener },
    { plots: [stream], least: ROLE_REDWOODS.stream },
    { plots: [resin], least: ROLE_REDWOODS.resin },
    {
      plots: others,
      least: Math.max(0, FIRST_REDWOODS - rolesHold),
      last: new Set(others.filter((p) => rings[p] === 2)),
    },
  ];
  const parts = naturalOn(g, on, { of, count, last: 0, rings, as: ROLE_IDS }, first, rule, salt, ringAt, {
    redwoods,
    beds,
    steps,
  });
  // Its banks again, with the redwoods and things laid: a waterwheel stands on none of a redwood's tiles.
  if (banksBy(parts, first.plots.length + stream) < STREAM_BANKS)
    throw new Refusal("This site has no room for waterwheels by your yard.");
  return parts;
}

/** A land's banks on plot `p` a belt reaches from its yard plot (its first) over that plot: dry tiles with no redwood beside the stream. */
function banksBy(parts: LandParts, p: number): number {
  const { w, plot, water, trunk } = parts;
  const may = (i: number): boolean => (plot[i] === 0 || plot[i] === p) && water[i] === 0 && trunk[i] === 0;
  const seen = new Uint8Array(plot.length);
  const todo = Array.from(plot.keys()).filter((i) => plot[i] === 0 && may(i));
  for (const i of todo) seen[i] = 1;
  let banks = 0;
  for (let k = 0; k < todo.length; k++) {
    const i = todo[k] ?? 0;
    const beside = [i - 1, i + 1, i - w, i + w].filter(
      (j) => j >= 0 && j < plot.length && Math.abs((j % w) - (i % w)) <= 1,
    );
    if (plot[i] === p && beside.some((j) => water[j] === 1)) banks++;
    for (const j of beside)
      if (seen[j] === 0 && may(j)) {
        seen[j] = 1;
        todo.push(j);
      }
  }
  return banks;
}

/** 1 on the dry tiles of these natural plots and the plots laid (the yard's) a belt reaches from those without crossing the stream. */
function yardSide(g: SiteGround, on: Laying, of: Int32Array, plots: readonly number[]): Uint8Array {
  const side = new Uint8Array(g.w * g.h);
  const may = (i: number): boolean => on.water[i] === 0 && (on.plot[i] !== NONE || plots.includes(of[i] ?? -1));
  const todo = Array.from(on.plot.keys()).filter((i) => on.plot[i] !== NONE && on.water[i] === 0);
  for (const i of todo) side[i] = 1;
  const near = [0, 0, 0, 0];
  for (let k = 0; k < todo.length; k++)
    for (const j of besideOf(todo[k] ?? 0, g.w, g.h, near))
      if (j >= 0 && side[j] === 0 && may(j)) {
        side[j] = 1;
        todo.push(j);
      }
  return side;
}

/** Each tile's belt distance from the depot over tiles a piece may stand on (no stream, no redwood) of the plots laid (the yard's) and these natural plots; -1 where a belt does not reach. */
function beltSteps(
  g: SiteGround,
  on: Laying,
  of: Int32Array,
  depot: readonly [number, number],
  plots: readonly number[],
): Int32Array {
  const may = (i: number): boolean =>
    on.water[i] === 0 && on.trunk[i] === 0 && (on.plot[i] !== NONE || plots.includes(of[i] ?? -1));
  const steps = new Int32Array(g.w * g.h).fill(-1);
  const start = depot[1] * g.w + depot[0];
  const todo = [start];
  steps[start] = 0;
  const near = [0, 0, 0, 0];
  for (let k = 0; k < todo.length; k++) {
    const i = todo[k] ?? 0;
    for (const j of besideOf(i, g.w, g.h, near))
      if (j >= 0 && steps[j] === -1 && may(j)) {
        steps[j] = (steps[i] ?? 0) + 1;
        todo.push(j);
      }
  }
  return steps;
}

/** What the plots laid first (a stamp, or the oval yard plot) have, ring by ring: their tiles, and the tiles of each thing on them. */
function heldOf(on: Laying, plots: readonly PlotParts[]): Map<number, Held> {
  const held = new Map<number, { tiles: number; holds: Record<DepositName, number> }>();
  on.plot.forEach((k, i) => {
    const ring = plots[k]?.ring;
    if (ring === undefined || ring < 1) return;
    const h = held.get(ring) ?? { tiles: 0, holds: noDeposits() };
    h.tiles++;
    const d = DEPOSITS.find((name) => item(name) === on.deposit[i]);
    if (d !== undefined) h.holds[d]++;
    held.set(ring, h);
  });
  return held;
}

/** Starts a new yard's stream tries, at most, before a site is said to have no room for it. */
const STREAM_TRIES = 24;

/** Each plot's tiles and middle. */
function middlesOf(of: Int32Array, count: number, w: number): { n: number; x: number; y: number }[] {
  const sums = Array.from({ length: count }, () => ({ n: 0, x: 0, y: 0 }));
  of.forEach((p, i) => {
    const s = sums[p];
    if (s !== undefined) [s.n, s.x, s.y] = [s.n + 1, s.x + (i % w), s.y + Math.floor(i / w)];
  });
  return sums.map((s) => ({ n: s.n, x: s.x / Math.max(1, s.n), y: s.y / Math.max(1, s.n) }));
}

/** A site's land's arrays before anything is laid: the seed's water and fords, nothing else. */
const layingOf = (g: SiteGround): Laying => {
  const n = g.w * g.h;
  return {
    w: g.w,
    deposit: new Uint8Array(n).fill(NONE),
    water: Uint8Array.from(g.ground, (v) => (v === SEED.water || v === SEED.shallows ? 1 : 0)),
    ford: Uint8Array.from(g.ground, (v) => (v === SEED.shallows ? 1 : 0)),
    trunk: new Uint8Array(n),
    plot: new Uint8Array(n).fill(NONE),
  };
};

/** What natural plots are grown over: the free tiles, the kinds of ground plots meet along, and the bands of the land's height. */
const fieldOf = (g: SiteGround, on: Laying, free: Uint8Array) => ({
  free,
  kinds: kindsOf(g, on.water),
  bands: Uint8Array.from(g.high, (v) => v >> 5),
  w: g.w,
  h: g.h,
});

/**
 * Each thing laid on a natural plot workable once the plot is bought, the plots bought in the order their steps open
 * them (12-12, the lead): a plot beside owned land bought alone, any other with the plots of the steps up to its own
 * (`unworkedPlots`); from the depot, a gatherer on a tile of a thing must have a tile beside it reached to put out on. A bed tile that could not be worked
 * moves to a free tile of its own plot that can, beside its bed where one is; where its plot has none, to the nearest
 * plot of the same step that has. Plots are `of`'s natural plots (each `steps`) and the first plots the yard does not
 * own (`on.plot`'s, as places in `firsts`); the yard owns its own plot and those relaid round what it built.
 */
function workableBeds(
  g: SiteGround,
  on: Laying,
  of: Int32Array,
  steps: readonly number[],
  firsts: readonly PlotParts[],
  depot: readonly [number, number],
  laid: Laid[],
): void {
  const n = g.w * g.h;
  const near = [0, 0, 0, 0];
  const count = steps.length;
  // Each tile's plot as one number: a natural plot as itself, a first plot not owned after them; owned land -1.
  const owned = (q: number): boolean => firsts[q]?.id === YARD_PLOT || (firsts[q]?.id.startsWith("r-") ?? false);
  // A plot it could buy is laid as it was (`carryOn`), its things where they lay: not moved here.
  const offered = (q: number): boolean => firsts[q]?.id.startsWith("n-") ?? false;
  const plotAt = (i: number): number => {
    const q = on.plot[i] ?? NONE;
    if (q < firsts.length) return owned(q) ? -1 : offered(q) ? -3 : count + q;
    const p = of[i] ?? -1;
    return p < 0 ? -2 : p;
  };
  const stepOf = (p: number): number => (p < count ? (steps[p] ?? Infinity) : (firsts[p - count]?.step ?? Infinity));
  const stepAt = (i: number): number => {
    const p = plotAt(i);
    if (p === -3) return firsts[on.plot[i] ?? 0]?.step ?? Infinity;
    return p === -1 ? -1 : p < 0 ? Infinity : stepOf(p);
  };
  const walks = (i: number): boolean => g.inside[i] === 1 && on.water[i] === 0 && on.trunk[i] === 0;
  // When each tile is first reached: by the step its plots are bought at.
  const when = new Float64Array(n).fill(Infinity);
  const start = depot[1] * g.w + depot[0];
  const order = [-1, ...new Set(steps)].toSorted((a, b) => a - b);
  let frontier = walks(start) ? [start] : [];
  for (const i of frontier) when[i] = -1;
  const waiting: number[] = [];
  for (const s of order) {
    const todo = [...frontier, ...waiting.splice(0)];
    for (let k = 0; k < todo.length; k++) {
      const i = todo[k] ?? 0;
      for (const j of besideOf(i, g.w, g.h, near)) {
        if (j < 0 || when[j] !== Infinity || !walks(j)) continue;
        if (stepAt(j) > s) {
          waiting.push(i);
          continue;
        }
        when[j] = s;
        todo.push(j);
      }
    }
    frontier = [];
  }
  const tilesOf = new Map<number, number[]>();
  for (let i = 0; i < n; i++) {
    const p = plotAt(i);
    if (p >= 0) (tilesOf.get(p) ?? tilesOf.set(p, []).get(p) ?? []).push(i);
  }
  const reachedIn = new Map<number, { readonly got: Set<number>; readonly base: (j: number) => boolean }>();
  const reachOf = (p: number): { readonly got: Set<number>; readonly base: (j: number) => boolean } => {
    const had = reachedIn.get(p);
    if (had !== undefined) return had;
    const tiles = tilesOf.get(p) ?? [];
    const sp = stepOf(p);
    const byFirst = tiles.some((i) => besideOf(i, g.w, g.h, near).some((j) => j >= 0 && plotAt(j) === -1));
    const base = (j: number): boolean => (byFirst ? when[j] === -1 : (when[j] ?? Infinity) <= sp && plotAt(j) !== p);
    const mine = new Set(tiles);
    const got = new Set(tiles.filter((i) => walks(i) && besideOf(i, g.w, g.h, near).some((j) => j >= 0 && base(j))));
    const todo = [...got];
    for (let k = 0; k < todo.length; k++)
      for (const j of besideOf(todo[k] ?? 0, g.w, g.h, near))
        if (j >= 0 && mine.has(j) && !got.has(j) && walks(j)) {
          got.add(j);
          todo.push(j);
        }
    const out = { got, base };
    reachedIn.set(p, out);
    return out;
  };
  const workedIn = (i: number, p: number): boolean => {
    const r = reachOf(p);
    return besideOf(i, g.w, g.h, near).some((j) => j >= 0 && (r.got.has(j) || r.base(j)));
  };
  const nameOf = (d: number): DepositName | undefined => DEPOSITS.find((x) => item(x) === d);
  const middle = (tiles: readonly number[]): [number, number] => {
    let [x, z] = [0, 0];
    for (const t of tiles) [x, z] = [x + (t % g.w), z + Math.floor(t / g.w)];
    return [x / Math.max(1, tiles.length), z / Math.max(1, tiles.length)];
  };
  // Each plot's free tiles a gatherer could work, found once; a tile given a thing is skipped after.
  const freeIn = new Map<number, number[]>();
  const freeOf = (p: number): number[] => {
    const had = freeIn.get(p);
    if (had !== undefined) return had;
    const out = (tilesOf.get(p) ?? []).filter((t) => on.deposit[t] === NONE && walks(t) && workedIn(t, p));
    freeIn.set(p, out);
    return out;
  };
  const middles = new Map([...tilesOf].map(([p, ts]) => [p, middle(ts)]));
  for (const [p, tiles] of tilesOf) {
    const s = stepOf(p);
    const bad = tiles.filter((i) => on.deposit[i] !== NONE && !(walks(i) && workedIn(i, p)));
    for (const d of new Set(bad.map((i) => on.deposit[i] ?? NONE))) {
      const moving = bad.filter((i) => on.deposit[i] === d);
      const name = nameOf(d);
      // Beside its bed where it can: of the free tiles that can be worked, the nearest the bed's middle.
      const bed = tiles.filter((t) => on.deposit[t] === d && !moving.includes(t));
      const [mx, mz] = middle(bed.length > 0 ? bed : moving);
      const far = (t: number): number => ((t % g.w) - mx) ** 2 + (Math.floor(t / g.w) - mz) ** 2;
      // Its own plot first, then the plots of the same step, the nearest first.
      const others = [...tilesOf.keys()]
        .filter((o) => o !== p && o < count === p < count && stepOf(o) === s)
        .map((o) => {
          const [ox, oz] = middles.get(o) ?? [0, 0];
          return { o, far: (ox - mx) ** 2 + (oz - mz) ** 2 };
        })
        .toSorted((x, c) => x.far - c.far || x.o - c.o)
        .map((x) => x.o);
      let k = 0;
      for (const q of [p, ...others]) {
        if (k >= moving.length) break;
        const room = freeOf(q)
          .filter((t) => on.deposit[t] === NONE)
          .toSorted((x, c) => far(x) - far(c) || x - c);
        for (const to of room) {
          if (k >= moving.length) break;
          const i = moving[k++] ?? 0;
          on.deposit[i] = NONE;
          on.deposit[to] = d;
          if (name !== undefined && q !== p) {
            const [from, into] = [p < count ? laid[p] : undefined, q < count ? laid[q] : undefined];
            if (from) from.tiles[name]--;
            if (into) into.tiles[name]++;
          }
        }
      }
      // Nowhere to go: a tile no one could work is no tile of it.
      for (; k < moving.length; k++) {
        on.deposit[moving[k] ?? 0] = NONE;
        const from = p < count && name !== undefined ? laid[p] : undefined;
        if (from && name !== undefined) from.tiles[name]--;
      }
    }
  }
}

/**
 * The natural plots grown on a site (`of`, `count`), round the plots laid first (`first`: a home's
 * stamp, or an outpost's house plot, the last ring among them `last`): their rings, deposits, prices
 * and names, numbered after the first, the nearest the depot first ring by ring; and the land's parts.
 */
function naturalOn(
  g: SiteGround,
  on: Laying,
  grown: {
    readonly of: Int32Array;
    readonly count: number;
    readonly last: number;
    readonly rings?: number[];
    /** The guild plots whose roles the first natural plots take, by their places (a new yard's, `first.ts`). */
    readonly as?: readonly string[];
  },
  first: { readonly plots: readonly PlotParts[]; readonly depot: readonly [number, number] },
  rule: SiteRule,
  salt: number,
  ringAt?: (x: number, y: number) => number,
  firstRing: FirstRing | null = null,
): LandParts {
  if (first.plots.length + grown.count > rule.plots.most)
    throw new Refusal(`This site's land would have ${first.plots.length + grown.count} plots, too many.`);
  const rings = grown.rings ?? ringsOf(grown.of, grown.count, on.plot, g, grown.last, ringAt);
  // Prices and steps by size, ring and place, which nothing laid changes: first places are chosen by the steps the land
  // will have. What a plot holds chooses only its clearing.
  const guild = new Set(first.plots.map((p) => p.id));
  const sized = middlesOf(grown.of, grown.count, g.w).map((m, p) => ({
    ring: rings[p] ?? 0,
    tiles: m.n,
    far: (m.x - first.depot[0]) ** 2 + (m.y - first.depot[1]) ** 2,
    as: grown.as?.[p],
  }));
  const steps = pricesOf(
    sized.map((z) => ({ ring: z.ring, tiles: z.tiles, far: z.far, as: z.as, holds: new Set<DepositName>() })),
    rule.clearing,
    guild,
  ).map((c) => c.step);
  const laid = layDeposits(
    g,
    { of: grown.of, rings },
    on,
    rule,
    salt,
    first.depot,
    firstRing,
    steps,
    heldOf(on, first.plots),
  );
  workableBeds(g, on, grown.of, steps, first.plots, first.depot, laid);
  const facts = factsOf(g, grown.of, laid, on.water, first.depot, rule.plots.about);
  const priced = pricesOf(
    facts.map((f, p) => ({
      ring: rings[p] ?? 0,
      tiles: f.tiles,
      far: sized[p]?.far ?? 0,
      as: sized[p]?.as,
      holds: holding(f.laid),
    })),
    rule.clearing,
    guild,
  );
  // The role plots first, in their order (a new yard's: right after its yard plot); then ring by ring, the nearest first.
  const role = (p: number): number => (grown.as?.[p] === undefined ? Infinity : p);
  const order = facts
    .map((_, p) => p)
    .toSorted(
      (a, b) =>
        (role(a) === role(b) ? 0 : role(a) < role(b) ? -1 : 1) ||
        (rings[a] ?? 0) - (rings[b] ?? 0) ||
        far(facts[a]) - far(facts[b]) ||
        a - b,
    );
  const namer = new Namer(first.plots);
  // Round a re-laid yard, no natural plot is put up for sale at a lower step than it could buy before (12-12, the lead);
  // its price is its kind's.
  const built = rule.home?.built;
  const floor =
    built === undefined || built === null || built.fresh || !Number.isFinite(built.lowest) ? 0 : built.lowest;
  const natural = order.map((p): PlotParts => {
    const [f, cost] = [facts[p], priced[p]];
    if (f === undefined || cost === undefined) throw new Error(`No plot ${p}.`);
    const named = namer.name(f, hashU(salt, p));
    return {
      ...named,
      price: cost.price,
      ring: rings[p] ?? 0,
      step: Math.max(cost.step, floor),
      clearing: cost.clearing,
    };
  });
  const place = new Int32Array(grown.count);
  order.forEach((p, k) => (place[p] = first.plots.length + k));
  grown.of.forEach((p, i) => p >= 0 && (on.plot[i] = place[p] ?? NONE));
  const { deposit, water, ford, trunk, plot } = on;
  return { w: g.w, h: g.h, deposit, water, ford, trunk, plot, plots: [...first.plots, ...natural], depot: first.depot };
}

/** The ring an outpost's first natural plots take: as a home's beyond the guild land's first ring, priced and cleared from its second. */
const OUTPOST_LAST = 1;
/** An outpost's house plot as a land lists it, first: the plot a new yard owns, priced at nothing. */
const HOUSE_PLOT: PlotParts = {
  id: YARD_PLOT,
  name: "The Outpost",
  why: "The ground round the outpost's house. It comes with the outpost.",
  price: 0,
  ring: 0,
  step: 0,
};

/**
 * An outpost's land (`outpostRule`): no stamp; natural plots grown over the whole outline, and of
 * them the one nearest the gate the house's (its first plot, which comes with the claim), the house on
 * the nine of its tiles nearest the gate, laid first (`layHouse`: its ground's own things, and a bed
 * of each of its town's two things within the house's power); the rest priced and cleared from the
 * guild land's second ring, and given the rule's deposits.
 */
function outpostParts(g: SiteGround, rule: SiteRule): LandParts {
  const on = layingOf(g);
  const salt = hashU(g.salt, rule.version, 0x5174e);
  // The house's plot is among those grown: the land's first.
  const grown = grownWithin(fieldOf(g, on, Uint8Array.from(g.inside)), rule, salt, 0);
  const house = houseOn(g, grown.of);
  if (house === null) throw new Error("No plot of the site holds the outpost's house.");
  // The house's plot comes first; the others keep their order after it.
  const of = Int32Array.from(grown.of, (p) => (p === house.plot ? -1 : p > house.plot ? p - 1 : p));
  grown.of.forEach((p, i) => p === house.plot && (on.plot[i] = 0));
  layHouse(
    g,
    Int32Array.from(grown.of, (p) => (p === house.plot ? 0 : -1)),
    on,
    rule,
    salt,
    house.at,
  );
  const first = { plots: [HOUSE_PLOT], depot: house.at };
  const parts = naturalOn(g, on, { of, count: grown.count - 1, last: OUTPOST_LAST }, first, rule, salt);
  // Its seams on the land as made (`seams.ts`): the first by the house's beds, the rest on the plots it clears next.
  return rule.seams === null ? parts : laySeams(parts, rule.seams, house.at).parts;
}

/**
 * Where an outpost's house stands: the middle of the nine tiles of one plot nearest the gate, on the
 * plot nearest the gate that has such room; none where no plot has.
 */
function houseOn(g: SiteGround, of: Int32Array): { readonly plot: number; readonly at: [number, number] } | null {
  let best: { plot: number; at: [number, number]; far: number } | null = null;
  for (let y = 1; y < g.h - 1; y++)
    for (let x = 1; x < g.w - 1; x++) {
      const p = of[y * g.w + x] ?? -1;
      if (p < 0 || !nineOf(of, g.w, x, y, p)) continue;
      const far = (x - g.gate[0]) ** 2 + (y - g.gate[1]) ** 2;
      if (best === null || far < best.far) best = { plot: p, at: [x, y], far };
    }
  return best && { plot: best.plot, at: best.at };
}

/** Whether the nine tiles round (x, y) are all of plot `p`. */
const nineOf = (of: Int32Array, w: number, x: number, y: number, p: number): boolean =>
  [-1, 0, 1].every((dy) => [-1, 0, 1].every((dx) => of[(y + dy) * w + x + dx] === p));

/** Squared tiles from the depot. */
const far = (f: Facts | undefined): number => (f === undefined ? 0 : f.dx ** 2 + f.dy ** 2);

/** The things that lie in a plot, as its clearing is chosen by. */
const holding = (laid: Laid): Set<DepositName> => new Set(DEPOSITS.filter((d) => laid.tiles[d] > 0));

/** Each tile's kind of ground where plots meet: water, wood where wood is thick round it, else open. */
function kindsOf(g: SiteGround, water: Uint8Array): Uint8Array {
  const trees = treesAround(g, 2);
  return Uint8Array.from(trees, (n, i) => (water[i] === 1 ? KIND.water : n >= WOODED ? KIND.wood : KIND.open));
}

/**
 * Each natural plot's ring. A home's (`ringAt`): the ring whose box from the stamp holds the plot's middle, as the guild
 * plot it stands for had; one beyond the last box, one more than the furthest ring for a plot that touches a plot of
 * one, and one more for each plot between. An outpost's: one past `last` for a plot that touches its first plots, and
 * one more for each plot between it and one that does.
 */
function ringsOf(
  of: Int32Array,
  count: number,
  stamped: Uint8Array,
  g: SiteGround,
  last: number,
  ringAt?: (x: number, y: number) => number,
): number[] {
  if (ringAt !== undefined) return ringsByBox(of, count, g, ringAt);
  const steps: number[] = Array.from({ length: count }, () => -1);
  const touch = Array.from({ length: count }, () => new Set<number>());
  const near = [0, 0, 0, 0];
  const todo: number[] = [];
  of.forEach((p, i) => {
    if (p < 0) return;
    for (const j of besideOf(i, g.w, g.h, near)) {
      const q = j < 0 ? -1 : (of[j] ?? -1);
      if (q >= 0 && q !== p) touch[p]?.add(q);
      if (j >= 0 && stamped[j] !== NONE && steps[p] === -1) {
        steps[p] = 0;
        todo.push(p);
      }
    }
  });
  for (let k = 0; k < todo.length; k++) {
    const p = todo[k] ?? 0;
    for (const q of [...(touch[p] ?? [])].toSorted((a, b) => a - b))
      if (steps[q] === -1) {
        steps[q] = (steps[p] ?? 0) + 1;
        todo.push(q);
      }
  }
  const most = Math.max(0, ...steps);
  return steps.map((s) => last + 1 + (s < 0 ? most + 1 : s));
}

/** A home's natural plots' rings (`ringsOf`): by the ring box holding each plot's middle, then by steps beyond the last. */
function ringsByBox(of: Int32Array, count: number, g: SiteGround, ringAt: (x: number, y: number) => number): number[] {
  const sums = Array.from({ length: count }, () => ({ n: 0, x: 0, y: 0 }));
  of.forEach((p, i) => {
    const s = sums[p];
    if (s !== undefined) [s.n, s.x, s.y] = [s.n + 1, s.x + (i % g.w), s.y + Math.floor(i / g.w)];
  });
  const rings = sums.map((s) => (s.n === 0 ? 0 : ringAt(Math.floor(s.x / s.n), Math.floor(s.y / s.n))));
  const furthest = Math.max(1, ...rings);
  const touch = Array.from({ length: count }, () => new Set<number>());
  const near = [0, 0, 0, 0];
  of.forEach((p, i) => {
    if (p < 0) return;
    for (const j of besideOf(i, g.w, g.h, near)) {
      const q = j < 0 ? -1 : (of[j] ?? -1);
      if (q >= 0 && q !== p) touch[p]?.add(q);
    }
  });
  const todo = rings.flatMap((r, p) => (r > 0 ? [p] : []));
  const steps: number[] = rings.map((r) => (r > 0 ? 0 : -1));
  for (let k = 0; k < todo.length; k++) {
    const p = todo[k] ?? 0;
    for (const q of [...(touch[p] ?? [])].toSorted((a, b) => a - b))
      if (steps[q] === -1) {
        steps[q] = (steps[p] ?? 0) + 1;
        todo.push(q);
      }
  }
  // Beyond the boxes, a step a plot; a plot no step reaches (cut off by water) takes the next ring past them all.
  const most = Math.max(0, ...steps);
  return rings.map((r, p) => (r > 0 ? r : furthest + Math.max(1, steps[p] === -1 ? most + 1 : (steps[p] ?? 0))));
}

/** What each natural plot is, as it is priced and named. */
function factsOf(
  g: SiteGround,
  of: Int32Array,
  laid: readonly Laid[],
  water: Uint8Array,
  depot: readonly [number, number],
  about: number,
): Facts[] {
  const sums = laid.map(() => ({ n: 0, x: 0, y: 0, xx: 0, yy: 0, xy: 0, wood: 0, high: 0, bank: false }));
  const near = [0, 0, 0, 0];
  of.forEach((p, i) => {
    const s = sums[p];
    if (s === undefined) return;
    const [x, y] = [i % g.w, Math.floor(i / g.w)];
    [s.n, s.x, s.y, s.xx, s.yy, s.xy] = [s.n + 1, s.x + x, s.y + y, s.xx + x * x, s.yy + y * y, s.xy + x * y];
    s.wood += g.ground[i] === SEED.trees ? 1 : 0;
    s.high += g.high[i] ?? 0;
    s.bank ||= besideOf(i, g.w, g.h, near).some((j) => j >= 0 && water[j] === 1);
  });
  return sums.map((s, p): Facts => {
    const [mx, my] = [s.x / s.n, s.y / s.n];
    const [a, c, b] = [s.xx / s.n - mx * mx, s.yy / s.n - my * my, s.xy / s.n - mx * my];
    const spread = Math.sqrt(((a - c) / 2) ** 2 + b * b);
    const [wide, narrow] = [(a + c) / 2 + spread, Math.max(0.25, (a + c) / 2 - spread)];
    const own = laid[p];
    if (own === undefined) throw new Error(`No plot ${p}.`);
    return {
      tiles: s.n,
      about,
      laid: own,
      woods: s.wood / s.n,
      bank: s.bank,
      high: s.high / s.n / 255,
      long: Math.sqrt(wide / narrow),
      dx: mx - depot[0],
      dy: my - depot[1],
    };
  });
}
