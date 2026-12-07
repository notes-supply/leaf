/**
 * A neighbour's site held, its yard not drawn (`docs/COUNTRY.md` 11): what the page knows of it at that
 * moment shows, never bare land that reads as nobody's. The site is fenced along its outline in its
 * holder's tint (`holderTint`, the map's own: the same holder in the same colour at every rung), rails on
 * the ground and a stake every second tile, as the map fences it near in. At its gate a sign
 * (`figure/out-draw.ts`) says "Thistledown's yard is coming" while a home's yard has not come yet (Leaf
 * not asked yet, its still on its way, or its land's art being made). Where Leaf says the site holds no
 * yard, or for an outpost (no still is fetched for one), the sign is its holder's name alone. Once its yard
 * is drawn, the yard's own fence, gate and sign stand there, and none of this does.
 */
import type { Place } from "@sequoia-leaf/factory";
import { BARK } from "@sequoia-leaf/kit/palette.ts";
import { R } from "@sequoia-leaf/kit/pix.ts";
import { makeCanvas } from "@sequoia-leaf/kit/util.ts";
import type { Outline, Parcel } from "@sequoia-leaf/land";

import { TILE } from "../art/belts.ts";
import { pack } from "../art/ground.ts";
import { DEEP, spr, type Sprite } from "../art/pal.ts";
import type { Claim } from "../figure/claims.ts";
import type { View } from "../figure/crowd.ts";
import type { Put } from "../figure/you.ts";
import { edgesOf, holderTint, paintOf } from "../map/fences.ts";
import { cssOf, mixPacked } from "../map/looks.ts";
import { fromCountry } from "../origin.ts";

/** A held site whose yard is not drawn: its site, its holder's name (null while Leaf knows none), and whether its yard is coming. */
export interface Awaited {
  readonly site: number;
  readonly name: string | null;
  readonly coming: boolean;
}

/** What the page knows of the sites round you: who you are, the sites whose yards are drawn, Leaf's word of no yard, and which are within reach. */
export interface Knowing {
  readonly me: string;
  readonly drawn: ReadonlySet<number>;
  noYard(site: number): boolean;
  near(site: number): boolean;
}

/** The claims of others within reach whose yards are not drawn: a home's coming unless Leaf says it holds none; an outpost's never. */
export const awaitedOf = (claims: readonly Claim[], k: Knowing): Awaited[] =>
  claims.flatMap((c) =>
    c.owner === k.me || k.drawn.has(c.site) || !k.near(c.site)
      ? []
      : [{ site: c.site, name: c.name, coming: c.kind === "home" && !k.noYard(c.site) }],
  );

/** A held site's sign: its yard coming, or its holder's name alone; none where Leaf knows no name and nothing comes. */
export const heldWords = (name: string | null, coming: boolean): string | null =>
  coming ? (name === null ? "A yard is coming" : `${name}'s yard is coming`) : name;

/** A site's fence (`edgesOf`: each tile beside land not its own, and its side), but none across its gate's tile (`gate`, from its box's corner). */
export function fenceEdges(outline: Outline, gate: Place | null): Int32Array {
  const all = edgesOf(outline);
  if (gate === null) return all;
  const out: number[] = [];
  for (let e = 0; e + 2 < all.length; e += 3)
    if (all[e] !== gate.x || all[e + 1] !== gate.y) out.push(all[e] ?? 0, all[e + 1] ?? 0, all[e + 2] ?? 0);
  return Int32Array.from(out);
}

/** A held site as drawn: its box's corner (tiles of the country), its fence, and its holder's tint. */
export interface AwaitedDrawn extends Awaited {
  readonly corner: Place;
  readonly edges: Int32Array;
  readonly tint: number;
}

/** The held sites shown now (`showAwaited`). */
const shown: { list: readonly AwaitedDrawn[]; key: string } = { list: [], key: "" };

/**
 * The held sites whose yards are not drawn, now (from `stills/neighbours.ts`, each frame), each on its
 * plan's parcel (`siteOf`) with its outline and its gate (the claim's, in tiles of the country). Worked
 * out again only when the list changes, a site's fence kept from the list before where it was in it.
 */
export function showAwaited(
  list: readonly Awaited[],
  siteOf: (n: number) => { readonly p: Pick<Parcel, "x" | "y">; readonly outline: Outline } | undefined,
  gateOf: (n: number) => Place | null,
): void {
  const key = list.map((a) => `${a.site}:${a.coming ? 1 : 0}:${a.name ?? ""}`).join(",");
  if (key === shown.key) return;
  shown.key = key;
  const had = new Map(shown.list.map((a) => [a.site, a.edges]));
  shown.list = list.flatMap((a): AwaitedDrawn[] => {
    const s = siteOf(a.site);
    if (s === undefined) return [];
    const gate = gateOf(a.site);
    const edges =
      had.get(a.site) ??
      fenceEdges(s.outline, gate === null ? null : { x: Math.floor(gate.x) - s.p.x, y: Math.floor(gate.y) - s.p.y });
    return [{ ...a, corner: { x: s.p.x, y: s.p.y }, edges, tint: a.name === null ? 0 : holderTint(a.name) }];
  });
}

/** A held site shown now, by its site; none where its yard is drawn, or it is nobody's. */
export const awaitedAt = (site: number): AwaitedDrawn | undefined => shown.list.find((a) => a.site === site);

/** A neighbour's home's yard as the page knows it now, for the bar's words (`ui/abroad.ts`): drawn (or never asked of it here), coming, or none at all, by Leaf's word. */
export type YardNow = "drawn" | "coming" | "none";

/** What the page knows now of the yard on a held site (`site`, of `kind`): an outpost's is never told apart, as no still is fetched for one. */
export function yardNow(site: number, kind: Claim["kind"]): YardNow {
  const held = kind === "home" ? awaitedAt(site) : undefined;
  return held === undefined ? "drawn" : held.coming ? "coming" : "none";
}

/**
 * Whether the page is bringing a held site's yard (`p.n`, its site): shown now and coming. The map says so
 * under its holder's plate (`map/draw.ts`'s `YARD_COMING`), as its gate's sign does near in.
 */
export const yardComing = (p: { readonly n: number }): boolean => awaitedAt(p.n)?.coming === true;

/** The pictures of a holder's fence, by its tint: a rail across, a rail down, and a stake. */
interface FencePics {
  readonly across: HTMLCanvasElement;
  readonly down: HTMLCanvasElement;
  readonly stake: Sprite;
}
const pics = new Map<number, FencePics>();
/** How thick a rail is, in pixels, before its shade: two, to be seen on a phone at the near steps. */
const RAIL = 2;
/** A stake every so many tiles along the fence. */
const STAKE_EVERY = 2;

/**
 * A holder's fence: rails of its tint with a darker side toward the land beyond, and a wooden stake
 * capped in it. Drawn in the tint itself, not `dusk`'s: the near view lays the dusk over all it draws
 * (`lamplight.ts`), so the rail shows in the very colour the map's line has.
 */
function picsOf(tint: number): FencePics {
  const had = pics.get(tint);
  if (had) return had;
  const fence = pack(paintOf("taken", tint).fence);
  const [rail, shade] = [cssOf(fence), cssOf(mixPacked(fence, pack(DEEP[0] ?? BARK[0]), 0.45))];
  const across = makeCanvas(TILE, RAIL + 1);
  R(across.g, 0, 0, TILE, RAIL, rail);
  R(across.g, 0, RAIL, TILE, 1, shade);
  const down = makeCanvas(RAIL + 1, TILE);
  R(down.g, 0, 0, RAIL, TILE, rail);
  R(down.g, RAIL, 0, 1, TILE, shade);
  const stake = makeCanvas(4, 10);
  R(stake.g, 0, 2, 4, 8, BARK[2]);
  R(stake.g, 0, 2, 1, 8, BARK[3]);
  R(stake.g, 3, 2, 1, 8, BARK[0]);
  R(stake.g, 0, 0, 4, 3, rail);
  const made = { across: across.c, down: down.c, stake: spr(stake.c, 2, 10) };
  pics.set(tint, made);
  return made;
}

/** Whether a tile at `x`, `y` (the view's pixels) is in the view or a tile from it. */
const nearView = (x: number, y: number, view: View): boolean =>
  x >= -TILE && x <= view.w + TILE && y >= -TILE && y <= view.h + TILE;

/** Lists one edge of a held site's fence (its tile `lx`, `ly` from the box's corner, its `side`) where it is in view: its rail, and every second tile a stake. */
function putEdge(put: Put, view: View, a: AwaitedDrawn, p: FencePics, e: number): void {
  const [lx, ly, side] = [a.edges[e] ?? 0, a.edges[e + 1] ?? 0, a.edges[e + 2] ?? 0];
  const at = fromCountry((a.corner.x + lx) * TILE, (a.corner.y + ly) * TILE);
  const [x, y] = [at.x - view.x, at.y - view.y];
  if (!nearView(x, y, view)) return;
  const [east, south] = [side === 1, side === 2];
  put(
    side === 0 || south ? p.across : p.down,
    east ? x + TILE - RAIL - 1 : x,
    south ? y + TILE - RAIL - 1 : y,
    at.y + (south ? TILE - 1 : 0.5),
  );
  if ((lx + ly) % STAKE_EVERY !== 0) return;
  const [sx, sy] = [east ? x + TILE - 2 : x + 2, south ? y + TILE : y + 2];
  put(p.stake.c, sx - p.stake.ax, sy - p.stake.ay, at.y + sy - y);
}

/** Lists each held site's fence in view among what stands (`put`, the view's corner at `view`'s): its rails on the ground, and a stake every second tile. */
export function drawAwaited(put: Put, view: View): void {
  for (const a of shown.list) {
    const p = picsOf(a.tint);
    for (let e = 0; e + 2 < a.edges.length; e += 3) putEdge(put, view, a, p, e);
  }
}
