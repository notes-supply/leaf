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
import { type Facts, Namer } from "./names.ts";
import { bumped, poolsOn, roundedOut, shoresOn, SLIGHT, wave } from "./pools.ts";
import { pricesOf } from "./rings.ts";
import { CLEAR, HOME_BOX, type Laying, ringBoxOf, roomOn } from "./room.ts";
import { type DepositName, DEPOSITS, homeRule, noDeposits, Refusal, type SiteRule } from "./rule.ts";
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

/** The rule a yard's land is made under: what it has built (`builtOf`); a new yard's for none. */
export const yardRule = (y: Yard | null): SiteRule => homeRule(y === null ? null : builtOf(y));

/**
 * The box a rule's yard needs on a site: round what it built and the ground kept round it (`builtNeeds`); a new yard's
 * (or one that built nothing but its depot), the homestead's; each with `CLEAR` tiles all round.
 */
export function ruleNeeds({ home }: SiteRule): { readonly w: number; readonly h: number } {
  const built = home?.built;
  return built === undefined || built === null || built.fresh
    ? { w: HOME_BOX.w + 2 * CLEAR, h: HOME_BOX.h + 2 * CLEAR }
    : builtNeeds(built);
}

/** The box a yard needs on a site (`ruleNeeds` of `yardRule`). */
export const yardNeeds = (y: Yard | null): { readonly w: number; readonly h: number } => ruleNeeds(yardRule(y));

/**
 * Whether a home site holds a yard that needs `need` (`yardNeeds`): its yard box (`Site.yard`, by the gate, wholly on its
 * own land) is at least that both ways. Every home site holds a new yard. The take refuses `too_small` exactly where it
 * does not, without making the site's land; the page offers and suggests only the sites it holds.
 */
export const fits = (
  site: { readonly yard: { readonly w: number; readonly h: number } },
  need: { readonly w: number; readonly h: number },
): boolean => site.yard.w >= need.w && site.yard.h >= need.h;

/**
 * The home suggested for a yard that needs `need` (`yardNeeds`): of the home sites `taken` leaves free that fit it, those
 * whose yard box is the smallest that fits, and of those the one nearest the capital's square. A small yard so never takes
 * a site only a large one fits while a smaller one is free. The page's suggestion and the rehearsal's both.
 */
export function suggestedHome(
  w: World,
  need: { readonly w: number; readonly h: number },
  taken: (site: Site) => boolean,
): Site | undefined {
  const capital = w.towns.find((t) => t.kind === "capital") ?? w.towns[0];
  if (capital === undefined) return undefined;
  const [cx, cy] = [capital.square.x + capital.square.w / 2, capital.square.y + capital.square.h / 2];
  const order = (s: Site): readonly [number, number] => [
    s.yard.w * s.yard.h,
    Math.hypot(s.x + s.w / 2 - cx, s.y + s.h / 2 - cy),
  ];
  let best: { site: Site; by: readonly [number, number] } | undefined;
  for (const site of w.sites) {
    if (site.kind !== "home" || taken(site) || !fits(site, need)) continue;
    const by = order(site);
    if (best === undefined || by[0] < best.by[0] || (by[0] === best.by[0] && by[1] < best.by[1])) best = { site, by };
  }
  return best?.site;
}

/** A home's land's parts, with how many plots at the head of its list its yard owns there (`owns`). */
export type HomeParts = LandParts & { readonly owns: number };

/** The parts of a land made from a site's ground under a rule. */
export function landParts(g: SiteGround, rule: SiteRule): HomeParts {
  if (rule.home === null) return { ...outpostParts(g, rule), owns: 1 };
  const { built } = rule.home;
  if (built === null || built.fresh) return { ...grownParts(g, rule, built), owns: 1 };
  return relaidParts(g, rule, built);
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
  const near = new Int32Array(4);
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
  const near = new Int32Array(4);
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
  const near = new Int32Array(4);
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

/**
 * Grows `own` over the site's outline until it holds `want` tiles: always the free tile it reaches cheapest, a step
 * costing more where the land sways in, so it grows in lobes along the land rather than as a ring, and its front swells
 * every few tiles. Takes no water.
 */
function growOwn(g: SiteGround, on: Laying, own: Uint8Array, want: number, salt: number): void {
  let have = own.reduce((n, v) => n + v, 0);
  const cost = new Float64Array(g.w * g.h).fill(Infinity);
  const heap = new MinHeap();
  const near = new Int32Array(4);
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
 * size its rules counted (`ownPlotsOn`), so prices, rises and smog read what they read, and what lay on it (each thing
 * in the ground, stream, ford, standing redwood) is laid on it again by count (`carryOn`). The plots it could buy next
 * are carried on beside it the same way, no larger and at the same price (`offersOn`). Its stream carried on into the
 * site (`stream.ts`); natural plots for sale over the rest of the outline, of a guild plot's size next to it, ringed on
 * from the ring it could buy next, priced and given what lies in them as every home's are. Every tile it keeps is
 * measured from where its origin falls, so nothing it built moves.
 */
function relaidParts(g: SiteGround, rule: SiteRule, b: Built): HomeParts {
  const box = boxOf(b.kept, b.w);
  if (box === null) throw new Error("A built yard keeps no tile.");
  const at = roomOn(g, { w: box.w, h: box.h, depot: [b.depot[0] - box.x, b.depot[1] - box.y] });
  if (at === null) throw new Refusal("This site has no room for your yard.");
  const [dx, dy] = [at.x - box.x, at.y - box.y];
  const on = layingOf(g);
  const salt = hashU(g.salt, rule.version, 0x5174e);
  const own = new Uint8Array(g.w * g.h);
  const fell = new Uint8Array(g.w * g.h);
  const near4 = new Int32Array(4);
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
  // Its edge grown out unevenly and rounded, so the land kept round what it built is no box.
  roundedOut(g, on, own, salt);
  growOwn(g, on, own, b.owned, salt);
  bumped(g, on, own, salt);
  // Its owned land in no more pieces than it was (12-12, the lead): pieces apart joined by the shortest way over the site.
  joinedUp(g, on, own, b.pieces);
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
  const lay: Lay = { g, on, kept, carried, owns: ours.length, near: new Int32Array(4) };
  const rest = ours.flatMap((p, q) => carryOn(lay, own, fell, q, p.holds, salt, true));
  carryRest(lay, own, ours.length, summed(rest), salt);
  // The fords its owned plots had, all told, on the water carried on to them.
  const owned = (i: number): boolean => (on.plot[i] ?? NONE) < ours.length;
  const fordsHad = ours.reduce((n, p) => n + p.holds.ford, 0);
  const fordsHas = on.plot.reduce((n, _p, i) => n + (owned(i) && on.water[i] === 1 && on.ford[i] === 1 ? 1 : 0), 0);
  fordsOn(lay, owned, fordsHad - fordsHas);
  const offers = offersOn(g, on, b, [dx, dy], ours.length);
  offers.forEach((p, k) => carryOn(lay, own, fell, ours.length + k, p.holds, salt, false));
  // Where a plot it could buy meets its own land, either side: kept dry, so each stays beside it on ground it can build.
  const sale = ours.length + offers.length;
  const across = (i: number): boolean => {
    const q = on.plot[i] ?? NONE;
    if (q === NONE || q >= sale) return false;
    return besideOf(i, g.w, g.h, lay.near).some((k) => {
      const r = k >= 0 ? (on.plot[k] ?? NONE) : NONE;
      return r !== NONE && r < sale && r < ours.length !== q < ours.length;
    });
  };
  // Last, no straight shore left on the water carried on: a bay or a spit where one is.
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
      !across(i),
  );
  // Past them, natural plots of about a guild plot's size, as the guild land's plots near it were.
  const near = grownBy(own, g.w, g.h, NEAR_PLOTS);
  const ringAt = (x: number, y: number): number => (near[y * g.w + x] === 1 ? 1 : 0);
  // The plots round it are of the ring it could buy next, as on the land it stood on, and one more for each plot out.
  const last = Math.max(0, b.next - 1);
  const first = [...ours.map((p) => p.parts), ...offers.map((p) => p.parts)];
  const free = Uint8Array.from(g.inside, (v, i) => (v === 1 && on.plot[i] === NONE ? 1 : 0));
  const grown = grownWithin(fieldOf(g, on, free), rule, salt, first.length, ringAt);
  const parts = naturalOn(g, on, { ...grown, last }, { plots: first, depot }, rule, salt);
  return { ...parts, origin: [b.origin[0] + dx, b.origin[1] + dy], owns: ours.length };
}

/** What lies on the tiles of plot `q`: each thing in the ground, stream, ford, and standing redwoods (`fell`: felled). */
function holdingOf(g: SiteGround, on: Laying, q: number, fell: Uint8Array): Holding {
  const deposit = new Map<number, number>();
  let [water, ford, trees] = [0, 0, 0];
  for (let i = 0; i < on.plot.length; i++) {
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
  const near = new Int32Array(4);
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
function lacks(g: SiteGround, on: Laying, q: number, want: Holding, fell: Uint8Array): Want[] {
  const has = holdingOf(g, on, q, fell);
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
  readonly near: Int32Array;
}

/**
 * Lays what is wanted on the tiles `ok` allows (each nothing on it, never kept round what the yard built): each thing in
 * the ground in beds, water as natural pools (`poolsOn`), redwoods two tiles square with a tile clear of any other trunk
 * (so no two are read as one); in natural patches, never at their old spots. Gives what it found no room for.
 */
function layWants(
  { g, on, kept, carried }: Lay,
  ok: (i: number) => boolean,
  wants: readonly Want[],
  salt: number,
): Want[] {
  const free = (i: number): boolean =>
    ok(i) && kept[i] !== 1 && on.deposit[i] === NONE && on.water[i] === 0 && on.trunk[i] === 0;
  const clear = (x: number, z: number): boolean => {
    for (let b = z - 1; b <= z + 2; b++)
      for (let a = x - 1; a <= x + 2; a++)
        if (a >= 0 && b >= 0 && a < g.w && b < g.h && on.trunk[b * g.w + a] === 1) return false;
    return true;
  };
  const short: Want[] = [];
  let k = 0;
  for (const w of wants) {
    if (w.kind === "water") {
      const left = poolsOn(g, on, carried, free, w.n, hashU(salt, k++, 0xb0d));
      if (left > 0) short.push({ ...w, n: left });
      continue;
    }
    let left = w.n;
    let spots = Array.from(on.plot.keys()).filter(free);
    for (let tries = 0; left > 0; tries++) {
      if (spots.length === 0 || tries > 40 * w.n + 200) break;
      const centre = spots[hashU(salt, k++, 0xca7) % spots.length] ?? 0;
      if (w.kind === "trees") {
        const [x, z] = [centre % g.w, Math.floor(centre / g.w)];
        const square = [centre, centre + 1, centre + g.w, centre + g.w + 1];
        if (x + 1 >= g.w || z + 1 >= g.h || !square.every(free) || !clear(x, z)) continue;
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
): Want[] {
  const { g, on, kept } = lay;
  const wants = lacks(g, on, q, want, fell);
  if (wants.length === 0) return [];
  // A plot it could buy keeps the tiles where it meets the yard's dry land free of water and redwoods: it stays beside it.
  const meets = (i: number): boolean =>
    !grows &&
    besideOf(i, g.w, g.h, lay.near).some((k) => k >= 0 && (on.plot[k] ?? NONE) < lay.owns && on.water[k] === 0);
  const mine = (i: number): boolean => on.plot[i] === q && !meets(i);
  const room = on.plot.reduce(
    (a, _v, i) =>
      a + (mine(i) && kept[i] !== 1 && on.deposit[i] === NONE && on.water[i] === 0 && on.trunk[i] === 0 ? 1 : 0),
    0,
  );
  const tiles = wants.reduce((a, w) => a + (w.kind === "trees" ? 9 * w.n : w.n), 0);
  // An owned plot grows as the yard's land; a plot it could buy grows on its own, so it holds all it held.
  if (room < tiles * 2) growPlot(g, on, grows ? own : null, q, tiles * 2 - room);
  // An owned plot's water is laid with the rest of the yard's (`carryRest`), so the yard has a few ponds, not one a plot.
  const here = grows ? wants.filter((w) => w.kind !== "water") : wants;
  const short = layWants(lay, mine, here, hashU(salt, q, 0xca1));
  if (grows) return [...short, ...wants.filter((w) => w.kind === "water")];
  // A plot it could buy is carried whole, everything that lay in it, or not at all (12-11, the lead): the yard is held.
  if (short.length > 0) throw new Refusal("This site has no room for the land your yard could buy next.");
  fordsOn(lay, mine, want.ford - holdingOf(g, on, q, fell).ford);
  return [];
}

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
    left = layWants(lay, (i) => (on.plot[i] ?? NONE) < owns, left, hashU(salt, round, 0x2e57));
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
  const near = new Int32Array(4);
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
  const near = new Int32Array(4);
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
    return { parts: { ...parts, area: was.tiles, ...(worth > 0 ? { worth } : {}) }, holds: was.holds };
  });
}

/** The most tiles a plot a yard could buy is first grown along the yard's land, so it meets it along a stretch (`offersOn`). */
const CONTACT = 8;

/** The chains a plot left short tries for each tile it lacks, through its neighbours (`offersOn`). */
const CHAINS = 24;

/** The ways a re-lay tries to lay the plots a yard could buy whole before it holds the yard (`offersOn`). */
const LAYINGS = 16;

/** The id a plot a yard could buy next carries on under on its land laid again. */
export const offerId = (id: string): string => `n-${baseId(id)}`;

/**
 * The plots a re-laid yard could buy next, and those it holds and does not own (cleared, being cleared), carried on
 * beside its land, numbered from `from` on `on.plot`: each given a tile next to the land first, so every one stays for
 * sale, then grown from it to no more tiles than it had, under its id kept apart (`offerId`), its name, ring, step,
 * price and clearing, and the size the rules counted it (`area`), so it costs what it cost.
 */
function offersOn(g: SiteGround, on: Laying, b: Built, [dx, dy]: readonly [number, number], from: number): Carried[] {
  const near = new Int32Array(4);
  const open = (j: number): boolean => j >= 0 && g.inside[j] === 1 && on.plot[j] === NONE && on.water[j] === 0;
  // Next to a plot the yard owns (numbered below `from`), so it is for sale there as it was; with a buffer of its own, as
  // it is asked inside loops over `near`.
  const nearMine = new Int32Array(4);
  const mine = (j: number): boolean =>
    besideOf(j, g.w, g.h, nearMine).some(
      (k) => k >= 0 && (on.plot[k] ?? NONE) < from && on.water[k] === 0 && on.trunk[k] === 0,
    );
  // How many free tiles a seed reaches, up to `most`, through tiles free now.
  const reaches = (seed: number, most: number): number => {
    const seen = new Set([seed]);
    const todo = [seed];
    for (let t = 0; t < todo.length && todo.length < most; t++)
      for (const j of besideOf(todo[t] ?? 0, g.w, g.h, near))
        if (!seen.has(j) && open(j)) {
          seen.add(j);
          todo.push(j);
        }
    return todo.length;
  };
  // Each plot it could buy, is clearing or has cleared: where it lay (as this land has those tiles), its middle, and the
  // tiles it is laid whole to: as many as it had, or its counted size if more.
  const wanted = b.plots.flatMap((was, p) => {
    if (!was.offer) return [];
    let [sx, sz, sn] = [0, 0, 0];
    const lay: number[] = [];
    for (let i = 0; i < b.plot.length; i++) {
      if (b.plot[i] !== p) continue;
      const [x, z] = [(i % b.w) + dx, Math.floor(i / b.w) + dy];
      [sx, sz, sn] = [sx + x, sz + z, sn + 1];
      if (x >= 0 && z >= 0 && x < g.w && z < g.h) lay.push(z * g.w + x);
    }
    return sn === 0 ? [] : [{ p, held: was.held, lay, mx: sx / sn, mz: sz / sn, tiles: Math.max(was.tiles, sn) }];
  });
  // Laid in turn, a bounded number of ways (`LAYINGS`), the same ways for the same yard and ground: the plots it holds
  // first, then in their order, the largest first, the smallest first, or shuffled by the site's chance; each grown a
  // tile at a time or by its size. The first way that lays every one whole is kept; where none does, the yard is held.
  const salt = hashU(g.salt, 0x1a7);
  const ways: ((x: (typeof wanted)[number], z: (typeof wanted)[number]) => number)[] = [
    (x, z) => x.p - z.p,
    (x, z) => z.tiles - x.tiles || x.p - z.p,
    (x, z) => x.tiles - z.tiles || x.p - z.p,
  ];
  for (let k = 0; ways.length < LAYINGS; k++)
    ways.push((x, z) => hashU(salt, k, x.p) - hashU(salt, k, z.p) || x.p - z.p);
  for (const [n, way] of ways.entries()) {
    const laid = layOffers(
      wanted.toSorted((x, z) => Number(z.held) - Number(x.held) || way(x, z)),
      n % 2 === 1,
      n >= 4 ? (n - 4) / (LAYINGS - 4) : -1,
    );
    if (laid !== null) return laid;
    // Taken up again for the next way.
    for (let i = 0; i < on.plot.length; i++) if ((on.plot[i] ?? NONE) >= from && on.plot[i] !== NONE) on.plot[i] = NONE;
  }
  throw new Refusal("This site has no room for the land your yard could buy next.");

  /**
   * One tile more for plot `k`, short of its tiles and ringed in by the others: along the shortest chain of plots for
   * sale from it to one with free ground beside it, each gives the one before it a tile next to it, one it can spare (it
   * stays joined and next to the yard's land), and the last grows a tile onto the free ground. Says whether one moved.
   */
  function pushed(grown: number[][], k: number): boolean {
    const plotAt = (j: number): number => (on.plot[j] ?? NONE) - from;
    const ours = (q: number) => (j: number) => j >= 0 && plotAt(j) === q;
    // Whether plot `q` stays joined across and down, and next to the yard's land, without tile `t`.
    const spares = (q: number, t: number): boolean => {
      const rest = (grown[q] ?? []).filter((j) => j !== t);
      if (rest.length === 0 || !rest.some(mine)) return false;
      const left = new Set(rest);
      const seen = new Set([rest[0] ?? -1]);
      const todo = [rest[0] ?? -1];
      for (let i = 0; i < todo.length; i++)
        for (const j of besideOf(todo[i] ?? 0, g.w, g.h, near))
          if (left.has(j) && !seen.has(j)) {
            seen.add(j);
            todo.push(j);
          }
      return seen.size === rest.length;
    };
    const free = (q: number): number => {
      let edge = -1;
      for (const i of grown[q] ?? [])
        for (const j of besideOf(i, g.w, g.h, near))
          if (open(j)) {
            if (!mine(j)) return j;
            if (edge < 0) edge = j;
          }
      return edge;
    };
    // The plots next to each plot, by the shortest chain from `k`; a link that cannot give (no tile it can spare beside
    // the one it gives to) is left out and the chain sought again, a bounded number of times.
    const banned = new Set<string>();
    for (let tries = 0; tries < CHAINS; tries++) {
      const back = new Map<number, number>([[k, -1]]);
      const todo = [k];
      let failed: string | null = null;
      for (let i = 0; i < todo.length && failed === null; i++) {
        const u = todo[i] ?? 0;
        if (u !== k) {
          if (free(u) >= 0) {
            // The chain back to `k`: each plot gives the one before it a tile beside it.
            const chain: number[] = [u];
            for (let v = back.get(u) ?? -1; v >= 0; v = back.get(v) ?? -1) chain.push(v);
            // Each give made before the next is chosen, so none takes the tile that joins one just given; all undone
            // where the chain cannot finish.
            const moves: [number, number, number][] = [];
            const give = (giver: number, taker: number, t: number): void => {
              grown[giver] = (grown[giver] ?? []).filter((x) => x !== t);
              grown[taker]?.push(t);
              on.plot[t] = from + taker;
            };
            for (let c = 0; c + 1 < chain.length; c++) {
              const [giver, taker] = [chain[c] ?? 0, chain[c + 1] ?? 0];
              const t = (grown[giver] ?? []).find(
                (x) => besideOf(x, g.w, g.h, near).some(ours(taker)) && spares(giver, x),
              );
              if (t === undefined) {
                failed = `${giver},${taker}`;
                break;
              }
              give(giver, taker, t);
              moves.push([giver, taker, t]);
            }
            // Onto free ground beside a tile it keeps, so it stays one piece.
            const onto = failed === null ? free(u) : -1;
            if (onto >= 0) {
              on.plot[onto] = from + u;
              grown[u]?.push(onto);
              return true;
            }
            for (const [giver, taker, t] of moves.toReversed()) give(taker, giver, t);
            failed ??= `${chain[1] ?? -1},${u}`;
            continue;
          }
        }
        for (const t of grown[u] ?? [])
          for (const j of besideOf(t, g.w, g.h, near)) {
            const q = j >= 0 ? plotAt(j) : -1;
            if (q >= 0 && q < grown.length && !back.has(q) && !banned.has(`${q},${u}`)) {
              back.set(q, u);
              todo.push(q);
            }
          }
      }
      if (failed === null) return false;
      banned.add(failed);
    }
    return false;
  }

  /** The plots in `order` laid whole (`bySize`: each grows by its size a turn, else a tile), or null where one is not. */
  function layOffers(order: readonly (typeof wanted)[number][], bySize: boolean, spread: number): Carried[] | null {
    // Spread (`spread`, 0 or more: how far round the stretches start, in stretches): each its own stretch of the land's
    // edge, the stretches round it in the order the plots lay round it, so none is crowded into a corner by the outline.
    const spot = new Map<number, number>();
    if (spread >= 0) {
      let [cx, cz, cn] = [0, 0, 0];
      on.plot.forEach((q, j) => {
        if ((q ?? NONE) < from) [cx, cz, cn] = [cx + (j % g.w), cz + Math.floor(j / g.w), cn + 1];
      });
      [cx, cz] = [cx / Math.max(1, cn), cz / Math.max(1, cn)];
      const bearing = (x: number, z: number): number => Math.atan2(z - cz, x - cx);
      const edge = Array.from(on.plot.keys())
        .filter((j) => open(j) && mine(j))
        .toSorted((a, b) => bearing(a % g.w, Math.floor(a / g.w)) - bearing(b % g.w, Math.floor(b / g.w)) || a - b);
      const round = order.toSorted((a, b) => bearing(a.mx, a.mz) - bearing(b.mx, b.mz) || a.p - b.p);
      round.forEach(({ p }, k) => {
        const at =
          edge[Math.floor(((k + 0.5 + spread) * edge.length) / Math.max(1, round.length)) % Math.max(1, edge.length)];
        if (at !== undefined) spot.set(p, at);
      });
    }
    // First a tile for each, next to the yard's land, so none is left without one by those grown before it: of the tiles
    // with room round them for all of it, where it lay against the land, nearest its middle; else the free tile next to
    // the land nearest its middle; else, the land ringed, the free tile anywhere nearest its middle.
    const seeded: { readonly p: number; readonly seed: number; readonly tiles: number }[] = [];
    for (const { p, lay, mx, mz, tiles } of order) {
      const far = (j: number): number => ((j % g.w) - mx) ** 2 + (Math.floor(j / g.w) - mz) ** 2;
      const nearest = (among: Iterable<number>, by: (j: number) => boolean): number => {
        const ok = [...among].filter((j) => open(j) && by(j)).toSorted((x, z) => far(x) - far(z));
        return ok.find((j) => reaches(j, tiles) >= tiles) ?? ok[0] ?? -1;
      };
      const there = spot.get(p);
      const seed = [
        there !== undefined && open(there) ? there : -1,
        nearest(lay, mine),
        nearest(on.plot.keys(), mine),
        nearest(on.plot.keys(), () => true),
      ].find((j) => j >= 0);
      if (seed === undefined) return null;
      on.plot[seed] = from + seeded.length;
      seeded.push({ p, seed, tiles });
    }
    // How far each is grown along the yard's land first: half the free tiles along it shared among them, `CONTACT` at
    // most and two at least, so the land's edge is not taken up by the first ones grown.
    const border = Array.from(on.plot.keys()).filter((j) => open(j) && mine(j)).length;
    const contact = Math.max(2, Math.min(CONTACT, Math.floor(border / Math.max(1, 2 * seeded.length))));
    // Then all grown together, so none is ringed in by one grown before it, each to as many tiles as it had.
    const least = Math.min(...seeded.map(({ tiles }) => tiles));
    const grown = seeded.map(({ seed }) => [seed]);
    for (let more = true; more;) {
      more = false;
      seeded.forEach(({ tiles }, k) => {
        const todo = grown[k] ?? [];
        for (let turn = bySize ? Math.max(1, Math.round(tiles / least)) : 1; turn > 0 && todo.length < tiles; turn--) {
          // Along the yard's land for its first tiles (`CONTACT`), so it meets the land along a stretch a pond or a
          // redwood cannot close; then away from it, so the land's edge is left for the others' tiles next to it.
          const along = todo.length < contact;
          let [outward, edge] = [-1, -1];
          for (const i of todo) {
            for (const j of besideOf(i, g.w, g.h, near))
              if (open(j)) {
                if (mine(j) === along) {
                  outward = j;
                  break;
                }
                if (edge < 0) edge = j;
              }
            if (outward >= 0) break;
          }
          const take = outward >= 0 ? outward : edge;
          if (take < 0) break;
          on.plot[take] = from + k;
          todo.push(take);
          more = true;
        }
      });
    }
    // One left short takes the tiles it lacks through its neighbours, each giving one and taking one, to free ground.
    for (const [k, { tiles }] of seeded.entries())
      while ((grown[k]?.length ?? 0) < tiles && pushed(grown, k)) {
        // `pushed` moved one tile its way.
      }
    // One still short is laid again after them: from a tile next to the land with room for all of it.
    for (const [k, { tiles }] of seeded.entries()) {
      const had = grown[k] ?? [];
      if (had.length >= tiles) continue;
      for (const j of had) on.plot[j] = NONE;
      const seed = Array.from(on.plot.keys()).find((j) => open(j) && mine(j) && reaches(j, tiles) >= tiles);
      if (seed === undefined) return null;
      on.plot[seed] = from + k;
      const todo = [seed];
      for (let t = 0; t < todo.length && todo.length < tiles; t++)
        for (const j of besideOf(todo[t] ?? 0, g.w, g.h, near))
          if (todo.length < tiles && open(j)) {
            on.plot[j] = from + k;
            todo.push(j);
          }
      grown[k] = todo;
    }
    return seeded.map(({ p }): Carried => {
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
        parts: { ...parts, ...(was.clearing === null ? {} : { clearing: was.clearing }), area: was.tiles },
        holds: was.holds,
      };
    });
  }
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
  const near = new Int32Array(4);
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
  const near = new Int32Array(4);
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
  const natural = order.map((p): PlotParts => {
    const [f, cost] = [facts[p], priced[p]];
    if (f === undefined || cost === undefined) throw new Error(`No plot ${p}.`);
    const named = namer.name(f, hashU(salt, p));
    return { ...named, price: cost.price, ring: rings[p] ?? 0, step: cost.step, clearing: cost.clearing };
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
  return naturalOn(g, on, { of, count: grown.count - 1, last: OUTPOST_LAST }, first, rule, salt);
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
  const near = new Int32Array(4);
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
  const near = new Int32Array(4);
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
  const near = new Int32Array(4);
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
