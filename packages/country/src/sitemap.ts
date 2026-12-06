/**
 * Sites far out drawn from their own land (`docs/COUNTRY.md` 11): what a far rung needs of a site's
 * land, a byte a tile (`SITE`), and a town's sites laid together over the box they cover (`townSiteMap`),
 * as Leaf answers it from the records it keeps (a taken site's claim's land, a free site's natural
 * land) and as a page reads it. The near view lays a land over the country on its plots: its floor on
 * the plots cleared, the forest's under undergrowth on the rest, its stream and fords, its redwoods;
 * everywhere else the country. So the far rungs do, at their own pixels.
 */
import { type Land, NONE, ownedFirst } from "@sequoia-leaf/factory";

/** What a tile of a site is, far out: the country's (off its plots, not its stream), a cleared plot, a wild plot, a redwood, the stream, a ford. */
export const SITE = { country: 0, cleared: 1, wild: 2, redwood: 3, water: 4, ford: 5 } as const;

/** Each tile of a land as the far rungs draw it, row by row; the plots in `cleared` cleared (a free site's: the clearing a new yard would own there). */
export function siteCodes(land: Land, cleared: ReadonlySet<number> = new Set(ownedFirst(land))): Uint8Array {
  const out = new Uint8Array(land.w * land.h);
  for (let i = 0; i < out.length; i++) {
    const plot = land.plot[i] ?? NONE;
    out[i] =
      land.water[i] === 1
        ? land.ford[i] === 1
          ? SITE.ford
          : SITE.water
        : (land.tree[i] ?? -1) >= 0
          ? SITE.redwood
          : plot === NONE
            ? SITE.country
            : cleared.has(plot)
              ? SITE.cleared
              : SITE.wild;
  }
  return out;
}

/** A site's codes and its box in the country's tiles (the land's box). */
export interface SiteCodes {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly codes: Uint8Array;
}

/** A town's sites' codes read: the box they cover, and its codes row by row (`SITE.country` off every site). */
export interface TownSiteMap {
  readonly x0: number;
  readonly y0: number;
  readonly w: number;
  readonly h: number;
  readonly codes: Uint8Array;
}

/** Bytes a town's map begins with: its version, then its box. */
const HEAD = 5;
const VERSION = 1;

/** A town's sites laid together over the box they cover, as bytes (`readTownSiteMap`): none, an empty box. */
export function townSiteMap(sites: readonly SiteCodes[]): Uint8Array<ArrayBuffer> {
  const x0 = Math.min(...sites.map((s) => s.x));
  const y0 = Math.min(...sites.map((s) => s.y));
  const [w, h] =
    sites.length === 0
      ? [0, 0]
      : [Math.max(...sites.map((s) => s.x + s.w)) - x0, Math.max(...sites.map((s) => s.y + s.h)) - y0];
  const out = new Uint8Array(HEAD * 4 + w * h);
  const head = new DataView(out.buffer, 0, HEAD * 4);
  [VERSION, sites.length === 0 ? 0 : x0, sites.length === 0 ? 0 : y0, w, h].forEach((v, k) =>
    head.setUint32(k * 4, v, true),
  );
  const codes = out.subarray(HEAD * 4);
  for (const s of sites)
    for (let j = 0; j < s.h; j++)
      for (let i = 0; i < s.w; i++) {
        const c = s.codes[j * s.w + i] ?? SITE.country;
        if (c !== SITE.country) codes[(s.y - y0 + j) * w + (s.x - x0 + i)] = c;
      }
  return out;
}

/** A town's map's bytes read; null for anything else. */
export function readTownSiteMap(bytes: Uint8Array): TownSiteMap | null {
  if (bytes.byteLength < HEAD * 4) return null;
  const head = new DataView(bytes.buffer, bytes.byteOffset, HEAD * 4);
  const [version = 0, x0 = 0, y0 = 0, w = 0, h = 0] = Array.from({ length: HEAD }, (_, k) =>
    head.getUint32(k * 4, true),
  );
  if (version !== VERSION || bytes.byteLength !== HEAD * 4 + w * h) return null;
  return { x0, y0, w, h, codes: new Uint8Array(bytes.buffer, bytes.byteOffset + HEAD * 4, w * h) };
}
