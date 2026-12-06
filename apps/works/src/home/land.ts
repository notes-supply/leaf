/**
 * What a site would be for the player's yard, before they take it (`docs/COUNTRY.md` 6): the site's
 * land made by the very function and rule Leaf makes it by when the site is taken (`siteLand` under
 * `homeRule` for the plots the yard holds anything of, `reachedPlots`), written as the land record
 * Leaf keeps (`landText`) and read back as Leaf reads it, so what is shown is the land the yard will
 * stand on, to the byte: the record's id (`recordId`, its SHA-256) is the one Leaf answers the take
 * with. The yard is set on it as Leaf sets it (`placeOn`), so its plots and pieces stand where they
 * will; a player with no yard yet sees the land alone, as a new yard there would have it.
 *
 * It is drawn a pixel or two a tile in the yard map's colours (`plan.ts`): every plot's ground, the
 * player's own plots lighter and edged in gold, what lies in each plot in the thing's own colour at
 * full strength (the yard's map shows it quietly, which is too quiet to choose by), the stream, the
 * redwoods, the player's pieces where they will stand, the depot, and each plot's edge; and said in
 * words: which things lie where, from the yard's depot ("Ore: 5 plots, to the south-west").
 */
import { homeRule, siteLand } from "@sequoia-leaf/country";
import {
  ALL_ITEMS,
  create,
  type Item,
  ITEM_INFO,
  LAND,
  type Land,
  landFromRecord,
  landText,
  NONE,
  placeOn,
  reachedPlots,
  redwoodAt,
  type Yard,
} from "@sequoia-leaf/factory";
import { BARK, CREAM, GOLD, GREEN, INK, PAPER, WATER } from "@sequoia-leaf/kit/palette.ts";
import type { Scope } from "@sequoia-leaf/kit/scope.ts";
import { makeCanvas } from "@sequoia-leaf/kit/util.ts";
import type { Parcel, Region } from "@sequoia-leaf/land";

import { DEEP } from "../art/pal.ts";
import { blockColour, hueOf, LYING } from "../plan.ts";

/** A site's land for the player's yard. */
export interface Preview {
  readonly site: number;
  /** The land record, as Leaf will keep it. */
  readonly text: string;
  readonly land: Land;
  /** The player's yard placed on it; a new yard there for a player with none. */
  readonly yard: Yard;
  /** How many plots the land has, and how many of them are the player's own already. */
  readonly plots: number;
  readonly yours: number;
  /** What lies in the plots that are not the player's, a thing at a time, with where. */
  readonly lies: readonly Lying[];
  /** Milliseconds the land took to make, on this page. */
  readonly ms: number;
}

/** A thing that lies in a site: how many plots it is in, and which way from the depot most of it lies. */
export interface Lying {
  readonly item: Item;
  readonly name: string;
  readonly colour: string;
  readonly plots: number;
  readonly where: string;
}

/** The eight ways, from east round by south, as words. */
const WAYS = ["east", "south-east", "south", "south-west", "west", "north-west", "north", "north-east"] as const;
/** Tiles from the depot within which a thing lies "near your yard". */
const NEAR = 24;

/** Which way a point lies from the depot, in words. */
export function wayFrom(depot: readonly [number, number], x: number, y: number): string {
  const [dx, dy] = [x - depot[0], y - depot[1]];
  if (Math.hypot(dx, dy) < NEAR) return "near your yard";
  const step = Math.round(Math.atan2(dy, dx) / (Math.PI / 4));
  return `to the ${WAYS[(step + 8) % 8] ?? "east"}`;
}

/** What lies in the plots a yard does not own, a thing at a time in the tables' order. */
export function liesIn(y: Yard): Lying[] {
  const { land } = y;
  const own = new Set<number>(y.plots);
  const out: Lying[] = [];
  for (const item of LYING) {
    const plots = new Set<number>();
    let [sx, sy, n] = [0, 0, 0];
    for (let i = 0; i < land.deposit.length; i++) {
      const plot = land.plot[i] ?? NONE;
      if (land.deposit[i] !== item || plot === NONE || own.has(plot)) continue;
      plots.add(plot);
      sx += i % land.w;
      sy += Math.floor(i / land.w);
      n++;
    }
    if (n === 0) continue;
    const info = ITEM_INFO[item];
    out.push({
      item,
      name: info?.name ?? "",
      colour: hueOf(item),
      plots: plots.size,
      where: wayFrom(land.depot, sx / n, sy / n),
    });
  }
  return out;
}

/** The guild land's plots, by id: a home whose yard holds only these may move (Leaf's own rule, `movingOf`). */
const GUILD_PLOTS = new Set(LAND.plots.map((p) => p.id));

/** Why a yard in its home may not move, in a player's words: the first of its site's own plots it has; null where it has none. */
export function staysWhy(y: Yard): string | null {
  const own = reachedPlots(y).find((id) => !GUILD_PLOTS.has(id));
  if (own === undefined) return null;
  const name = y.land.plots.find((p) => p.id === own)?.name ?? "a plot";
  return `Your yard has ${name}, one of this site's own plots, so it stays here.`;
}

/** Tiles of land a yard owns now. */
export const ownedTiles = (y: Yard): number => y.plots.reduce((sum, p) => sum + (y.land.plots[p]?.tiles ?? 0), 0);

/** The land record's id, as Leaf names it: the SHA-256 of its text, in hex. */
export async function recordId(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * A site's land for a yard (none: a player with no yard yet), as Leaf will make it when it is taken;
 * null where the yard cannot be placed on it, which Leaf would refuse too.
 */
export function previewOf(
  region: Region,
  p: Parcel,
  yard: Yard | null,
  now: () => number = () => performance.now(),
): Preview | null {
  const began = now();
  const reached = yard === null ? [] : reachedPlots(yard);
  const text = landText(siteLand(region, p, homeRule(reached)));
  const land = landFromRecord(text, "");
  if (land === null) return null;
  const placed = yard === null ? { yard: create({ land, seed: 0 }) } : placeOn(yard, land);
  if ("refused" in placed) return null;
  return {
    site: p.n,
    text,
    land,
    yard: placed.yard,
    plots: land.plots.length,
    yours: yard === null ? 0 : placed.yard.plots.length,
    lies: liesIn(placed.yard),
    ms: now() - began,
  };
}

/** The colour a tile of a preview is: the stream, a ford, a redwood, a piece, what lies there, or the plot's ground. */
function tileColour(y: Yard, i: number, own: ReadonlySet<number>): string {
  const { land } = y;
  const plot = land.plot[i] ?? NONE;
  if ((land.water[i] ?? 0) === 1) return (land.ford[i] ?? 0) === 1 ? PAPER[0] : WATER[1];
  if (plot === NONE) return INK;
  if (redwoodAt(y, i)) return DEEP[0];
  const kind = y.kind[i] ?? NONE;
  if (kind !== NONE) return blockColour(kind);
  const lies = ALL_ITEMS[land.deposit[i] ?? NONE];
  if (lies !== undefined) return hueOf(lies);
  return own.has(plot) ? GREEN[3] : GREEN[1];
}

/** The edge of a tile's plot: east or south of it lies another plot, or ground of no plot. */
const edgeAt = (land: Land, i: number, j: number): boolean => (land.plot[i] ?? NONE) !== (land.plot[j] ?? NONE);

/**
 * The lands shown, kept for the chooser's life: each site's for the plots the yard holds anything of
 * (made again for a yard that has reached further meanwhile), made a moment after it is asked for so
 * the panel can first say it is being drawn, and its picture made once (two pixels a tile).
 */
export class Previews {
  readonly #yard: () => Yard | null;
  readonly #made = new Map<string, Preview | null>();
  /** The lands being made, each by the scope that asked: one whose scope closed first (the chooser shut) is being made no longer. */
  readonly #making = new Map<string, Scope>();
  readonly #pictures = new WeakMap<Preview, HTMLCanvasElement>();
  readonly #ids = new WeakMap<Preview, string>();

  constructor(yard: () => Yard | null) {
    this.#yard = yard;
  }

  /** How many have been made: another number whenever one is. */
  get count(): number {
    return this.#made.size;
  }

  /** Milliseconds the last one took to make; null before any. */
  get lastMs(): number | null {
    return [...this.#made.values()].at(-1)?.ms ?? null;
  }

  #key(site: number): string {
    const yard = this.#yard();
    return `${site}|${yard === null ? "" : reachedPlots(yard).join(",")}`;
  }

  /** A site's land for the yard: made (null where the yard cannot be placed on it), or undefined while it is not. */
  of(site: number): Preview | null | undefined {
    return this.#made.get(this.#key(site));
  }

  /**
   * Makes a site's land a moment from now, while `life` lasts (the chooser up), once, and calls `made`.
   * Closed first, it is not made, and the next ask makes it.
   */
  make(site: Parcel, region: Region, life: Scope, made: () => void): void {
    const key = this.#key(site.n);
    if (this.#made.has(key) || this.#making.get(key)?.closed === false) return;
    this.#making.set(key, life);
    life.after(40, () => {
      this.#making.delete(key);
      const pv = previewOf(region, site, this.#yard());
      this.#made.set(key, pv);
      // Its record's id, worked out at once: a take is checked against it as Leaf answers, before the page opens again.
      if (pv !== null)
        void recordId(pv.text).then((id) => {
          this.#ids.set(pv, id);
          return id;
        });
      made();
    });
  }

  /** A land's record id, once worked out (a moment after the land is made). */
  idOf(pv: Preview): string | undefined {
    return this.#ids.get(pv);
  }

  /** A land's picture, made once. */
  picture(pv: Preview): HTMLCanvasElement {
    let c = this.#pictures.get(pv);
    if (c === undefined) {
      // A larger site's land (up to 600 tiles a side) a pixel a tile, as the panel shows it no wider.
      c = previewPicture(pv, pv.land.w > 300 ? 1 : 2);
      this.#pictures.set(pv, c);
    }
    return c;
  }
}

/** The preview's picture, `px` pixels a tile. */
export function previewPicture(pv: Preview, px: number): HTMLCanvasElement {
  const { yard: y } = pv;
  const { land } = y;
  const own = new Set<number>(y.plots);
  const { c, g } = makeCanvas(land.w * px, land.h * px);
  for (let i = 0; i < land.w * land.h; i++) {
    g.fillStyle = tileColour(y, i, own);
    g.fillRect((i % land.w) * px, Math.floor(i / land.w) * px, px, px);
  }
  // Each plot's edge, a pixel wide, on the east and south sides of its tiles; the player's own edged in gold.
  for (let i = 0; i < land.w * land.h; i++) {
    const [x, t] = [i % land.w, Math.floor(i / land.w)];
    const plot = land.plot[i] ?? NONE;
    if (plot === NONE) continue;
    const mine = own.has(plot);
    if (x + 1 < land.w && edgeAt(land, i, i + 1)) {
      g.fillStyle = mine !== own.has(land.plot[i + 1] ?? NONE) ? GOLD[1] : BARK[0];
      g.fillRect((x + 1) * px - 1, t * px, 1, px);
    }
    if (t + 1 < land.h && edgeAt(land, i, i + land.w)) {
      g.fillStyle = mine !== own.has(land.plot[i + land.w] ?? NONE) ? GOLD[1] : BARK[0];
      g.fillRect(x * px, (t + 1) * px - 1, px, 1);
    }
  }
  const [dx, dy] = land.depot;
  g.fillStyle = CREAM;
  g.fillRect((dx - 1) * px, (dy - 1) * px, px * 3, px * 3);
  return c;
}
