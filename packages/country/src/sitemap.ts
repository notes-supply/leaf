/**
 * Sites far out drawn from their own land (`docs/COUNTRY.md` 11): what a far rung needs of a site's
 * land, a byte a tile (`SITE`), and a town's sites each with its box (`townSiteMap`),
 * as Leaf answers it from the records it keeps (a taken site's claim's land, a free site's natural
 * land) and as a page reads it. The near view lays a land over the country on its plots: its floor on
 * the plots cleared, the forest's under undergrowth on the rest, its stream and fords, its redwoods;
 * everywhere else the country. So the far rungs do, at their own pixels.
 */
import { type Land, landFromRecord, NONE, ownedFirst } from "@sequoia-leaf/factory";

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

/** Bytes a town's map begins with: its version and how many sites; then each site's box, then its codes. */
const HEAD = 2;
const BOX = 4;
const VERSION = 2;

/** A town's sites, each with its box and codes, as bytes (`readTownSiteMap`). */
export function townSiteMap(sites: readonly SiteCodes[]): Uint8Array<ArrayBuffer> {
  const size = sites.reduce((n, s) => n + BOX * 4 + s.w * s.h, HEAD * 4);
  const out = new Uint8Array(size);
  const view = new DataView(out.buffer);
  view.setUint32(0, VERSION, true);
  view.setUint32(4, sites.length, true);
  let at = HEAD * 4;
  for (const s of sites) {
    [s.x, s.y, s.w, s.h].forEach((v, k) => view.setUint32(at + k * 4, v, true));
    at += BOX * 4;
    out.set(s.codes.subarray(0, s.w * s.h), at);
    at += s.w * s.h;
  }
  return out;
}

/** A town's map's bytes read, its sites in order; null for anything else. */
export function readTownSiteMap(bytes: Uint8Array): SiteCodes[] | null {
  if (bytes.byteLength < HEAD * 4) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint32(0, true) !== VERSION) return null;
  const sites: SiteCodes[] = [];
  let at = HEAD * 4;
  for (let n = view.getUint32(4, true); n > 0; n--) {
    if (at + BOX * 4 > bytes.byteLength) return null;
    const [x, y, w, h] = [0, 1, 2, 3].map((k) => view.getUint32(at + k * 4, true));
    if (x === undefined || y === undefined || w === undefined || h === undefined) return null;
    at += BOX * 4;
    if (at + w * h > bytes.byteLength) return null;
    sites.push({ x, y, w, h, codes: bytes.subarray(at, at + w * h) });
    at += w * h;
  }
  return at === bytes.byteLength ? sites : null;
}

/** A site's land as Leaf keeps it: where its box lies, and its record's id and text. */
export interface SiteRecord {
  readonly x: number;
  readonly y: number;
  readonly id: string;
  readonly text: string;
}

/** A site's land's codes by its record's id, as `composeSiteMap` keeps them: a record never changes. */
export type CodesKept = Map<string, { readonly w: number; readonly h: number; readonly codes: Uint8Array } | null>;

/**
 * A town's map made from its sites' land records (`townSiteMap`): a record that does not read is the
 * country's. Each record's codes are worked out once and kept in `kept` (the `most` worked out last),
 * so a town's list that changes by a site costs that site's alone.
 */
export function composeSiteMap(
  records: readonly SiteRecord[],
  kept: CodesKept = new Map(),
  most = Number.POSITIVE_INFINITY,
): Uint8Array<ArrayBuffer> {
  const sites: SiteCodes[] = [];
  for (const r of records) {
    let had = kept.get(r.id);
    if (had === undefined) {
      const land = landFromRecord(r.text, r.id);
      had = land === null ? null : { w: land.w, h: land.h, codes: siteCodes(land) };
      if (kept.size >= most) kept.delete(kept.keys().next().value ?? r.id);
      kept.set(r.id, had);
    }
    if (had !== null) sites.push({ x: r.x, y: r.y, ...had });
  }
  return townSiteMap(sites);
}
