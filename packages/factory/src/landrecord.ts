/**
 * A land as text, a land record: one canonical text for a land's parts (`LandParts`), read back by
 * Leaf and by a page alike, at once. The same parts always give the same text, and the text gives
 * back the same parts. Leaf names a record by the SHA-256 of its text, in hex, keeps it for good and
 * never changes it; a page fetches it once by that name (`docs/COUNTRY.md`, sections 6 and 8). The
 * name is Leaf's to work out and the rules take it as given (`landFromRecord`).
 *
 * The text is JSON with its keys in this order: `v` (1), `w` and `h`, `depot` (its middle tile), `origin` where a yard's
 * tiles are measured from another tile than the yard plot's corner,
 * `things` (the names of the things that lie in the ground, in the tables' order), `plots` (each
 * plot's id, name, why, price, ring, step, for one that asks to be cleared its clearing (its things in the tables'
 * order), for one whose rules count another size than its tiles its `area`, and for one kept with what it was worth
 * its `worth`), then two layers of the land's tiles, each in base64:
 *
 * - `ground`: each tile a byte, the place of what lies in it in `things` and 1 (0 for nothing) in its
 *   low four bits, 16 where the stream runs, 32 where it is forded, 64 where a redwood grows;
 * - `plot`: each tile its plot's place in `plots`, or 255 for none;
 * - `rich`, only on a land with seams (13-12): each tile its richness (`Land.rich`), 0 for an ordinary tile or a seam's
 *   size (`SEAM_SIZES`). A record without it, every record made before, reads as a land with none.
 *
 * Each layer is a run of bytes kept as runs: a byte, then how many more tiles in a row (reading
 * across, then down) have it, as a varint. A land's ground lies in patches and its plots in blobs,
 * so a land of 250 by 220 tiles is a few tens of kilobytes.
 */
import { fromBase64, Reader, toBase64, Writer } from "./bytes.ts";
import { SEAM_SIZES, type Wants } from "./content/items.ts";
import { isPlotId, type Land, type LandParts, makeLand, type PlotParts, SIDE_MOST } from "./land.ts";
import { type Steps, together } from "./steps.ts";
import { ALL_ITEMS, countsOf, isItem, type Item, itemName, itemNamed, NONE } from "./tables.ts";

/** The record's form: a text of another is no record this reads. */
const RECORD = 1;
/** How many things a record's ground may name: the four low bits of a tile's byte, less nothing. */
const THINGS_MOST = 15;
const [WATER, FORD, TRUNK] = [16, 32, 64];

/** A layer of bytes as runs: each byte, then how many more follow it alike. */
function runsOf(bytes: Uint8Array): string {
  const o = new Writer();
  for (let i = 0; i < bytes.length;) {
    const b = bytes[i] ?? 0;
    let n = 1;
    while (i + n < bytes.length && bytes[i + n] === b) n++;
    o.byte(b);
    o.varint(n - 1);
    i += n;
  }
  return toBase64(o.bytes());
}

/** A layer read back from its runs, as long as `tiles`; null for runs that are not exactly that many. */
function layerOf(text: unknown, tiles: number): Uint8Array | null {
  const bytes = typeof text === "string" ? fromBase64(text) : null;
  if (!bytes) return null;
  const out = new Uint8Array(tiles);
  const r = new Reader(bytes);
  let at = 0;
  while (!r.done) {
    const b = r.byte();
    const n = r.varint() + 1;
    if (r.over || at + n > tiles) return null;
    out.fill(b, at, at + n);
    at += n;
  }
  return at === tiles ? out : null;
}

/** A clearing's things in the tables' order, as a record keeps them. */
const keptWants = (w: Wants): Record<string, number> => {
  const counts = countsOf(w);
  return Object.fromEntries(ALL_ITEMS.flatMap((k) => ((counts[k] ?? 0) > 0 ? [[itemName(k), counts[k] ?? 0]] : [])));
};

/** A plot as a record keeps it, its keys in their order. */
const keptPlot = (p: PlotParts): Record<string, unknown> => ({
  id: p.id,
  name: p.name,
  why: p.why,
  price: p.price,
  ring: p.ring,
  step: p.step,
  ...(p.clearing ? { clearing: keptWants(p.clearing) } : {}),
  ...(p.area === undefined ? {} : { area: p.area }),
  ...(p.worth === undefined ? {} : { worth: p.worth }),
  ...(p.bare === undefined ? {} : { bare: p.bare }),
});

/** The things that lie in a land's ground, in the tables' order. */
function thingsIn(deposit: Uint8Array): Item[] {
  const seen = new Uint8Array(256);
  for (const d of deposit) if (d !== NONE) seen[d] = 1;
  return [...seen.keys()].filter((k): k is Item => seen[k] === 1 && isItem(k));
}

/** A land's record: its parts as one canonical text. A land whose ground holds more than 15 kinds of thing has none. */
export function landText(parts: LandParts): string {
  const { w, h, deposit, water, trunk, plot } = parts;
  const ford = parts.ford ?? new Uint8Array(w * h);
  const things = thingsIn(deposit);
  if (things.length > THINGS_MOST) throw new Error(`a land record names at most ${THINGS_MOST} things`);
  const place = new Uint8Array(256);
  things.forEach((k, n) => (place[k] = n + 1));
  const ground = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const d = deposit[i] ?? NONE;
    ground[i] =
      (d === NONE ? 0 : (place[d] ?? 0)) |
      (water[i] === 1 ? WATER : 0) |
      (ford[i] === 1 ? FORD : 0) |
      (trunk[i] === 1 ? TRUNK : 0);
  }
  return JSON.stringify({
    v: RECORD,
    w,
    h,
    depot: [parts.depot[0], parts.depot[1]],
    ...(parts.origin === undefined ? {} : { origin: [parts.origin[0], parts.origin[1]] }),
    things: things.map(itemName),
    plots: parts.plots.map(keptPlot),
    ground: runsOf(ground),
    plot: runsOf(plot),
    ...richOf(parts.rich),
  });
}

/** Whether a byte is a tile's richness as a record keeps it: 0, or a seam's size. */
const SEAMED = new Set<number>([0, ...SEAM_SIZES]);

/**
 * A land's richness as its record keeps it, canonically: each tile a seam's size or 0, anything else (1, an ordinary
 * tile, `Land.rich`) written as 0; and no layer at all for a land with no seam.
 */
function richOf(rich: Uint8Array | undefined): { rich?: string } {
  const kept = rich === undefined ? undefined : Uint8Array.from(rich, (r) => (SEAMED.has(r) ? r : 0));
  return kept?.some((r) => r !== 0) === true ? { rich: runsOf(kept) } : {};
}

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => typeof v === "object" && v !== null && !Array.isArray(v);
const whole = (v: unknown, most: number): number | null =>
  typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= most ? v : null;
const text = (v: unknown): string | null => (typeof v === "string" && v.length <= 1000 ? v : null);

/** A clearing as a record keeps it read back: each thing the tables have, a whole number above 0; null for any other. */
function wantsOf(v: unknown): Wants | null {
  if (!isRec(v)) return null;
  const out: Record<string, number> = {};
  for (const [name, n] of Object.entries(v)) {
    const k = itemNamed(name);
    const count = whole(n, 1e9);
    if (k === null || count === null || count === 0) return null;
    out[name] = count;
  }
  return out;
}

/** A plot as a record keeps it read back, or null. */
function plotOf(v: unknown): PlotParts | null {
  if (!isRec(v) || !isPlotId(v.id)) return null;
  const [name, why] = [text(v.name), text(v.why)];
  const [price, ring, step] = [whole(v.price, 1e12), whole(v.ring, 1e3), whole(v.step, 1e3)];
  if (name === null || why === null || price === null || ring === null || step === null) return null;
  const area = v.area === undefined ? undefined : whole(v.area, SIDE_MOST * SIDE_MOST);
  if (area === null || area === 0) return null;
  const worth = v.worth === undefined ? undefined : whole(v.worth, 1e12);
  if (worth === null) return null;
  if (v.bare !== undefined && typeof v.bare !== "boolean") return null;
  const bare = v.bare;
  return withClearing(
    {
      id: v.id,
      name,
      why,
      price,
      ring,
      step,
      ...(area === undefined ? {} : { area }),
      ...(worth === undefined ? {} : { worth }),
      ...(bare === undefined ? {} : { bare }),
    },
    v.clearing,
  );
}

/** A plot with the clearing a record keeps for it, if it keeps one; null for one that is no clearing. */
function withClearing(p: PlotParts, v: unknown): PlotParts | null {
  if (v === undefined) return p;
  const clearing = wantsOf(v);
  return clearing ? { ...p, clearing } : null;
}

/** A whole number no further from 0 than a land's side, as an origin's, or null. */
const atMost = (v: unknown): number | null =>
  typeof v === "number" && Number.isInteger(v) && Math.abs(v) <= SIDE_MOST ? v : null;

/** A record's size and depot's middle read back, or null. */
function sizeOf(raw: Rec): Pick<LandParts, "w" | "h" | "depot" | "origin"> | null {
  const [w, h] = [whole(raw.w, SIDE_MOST) || null, whole(raw.h, SIDE_MOST) || null];
  if (w === null || h === null || !Array.isArray(raw.depot)) return null;
  const [dx, dy] = [whole(raw.depot[0], w - 1), whole(raw.depot[1], h - 1)];
  if (dx === null || dy === null) return null;
  if (raw.origin === undefined) return { w, h, depot: [dx, dy] };
  // An origin off the land is kept as it is: a yard's tiles are measured from it, wherever it lies.
  const [ox, oy] = Array.isArray(raw.origin) ? [raw.origin[0], raw.origin[1]] : [null, null];
  const [x, y] = [atMost(ox), atMost(oy)];
  return x === null || y === null ? null : { w, h, depot: [dx, dy], origin: [x, y] };
}

/** A record's size, depot, things and plots read back, or null. */
function headOf(raw: unknown): (Pick<LandParts, "w" | "h" | "depot" | "origin" | "plots"> & { things: Item[] }) | null {
  if (!isRec(raw) || raw.v !== RECORD || !Array.isArray(raw.things) || !Array.isArray(raw.plots)) return null;
  const size = sizeOf(raw);
  const things = raw.things.flatMap((name) => itemNamed(name) ?? []);
  const plots = raw.plots.flatMap((v) => plotOf(v) ?? []);
  if (!size || things.length !== raw.things.length || things.length > THINGS_MOST) return null;
  return plots.length === raw.plots.length && plots.length < NONE ? { ...size, things, plots } : null;
}

/** A record's ground read back into a land's layers, each tile what its byte says; null for a byte no tile has. */
function groundOf(
  ground: Uint8Array,
  things: readonly Item[],
): Pick<LandParts, "deposit" | "water" | "ford" | "trunk"> | null {
  const n = ground.length;
  const [deposit, water, ford, trunk] = [
    new Uint8Array(n).fill(NONE),
    new Uint8Array(n),
    new Uint8Array(n),
    new Uint8Array(n),
  ];
  for (let i = 0; i < n; i++) {
    const g = ground[i] ?? 0;
    const thing = g & 15;
    if (g & 128 || thing > things.length) return null;
    if (thing > 0) deposit[i] = things[thing - 1] ?? NONE;
    water[i] = g & WATER ? 1 : 0;
    ford[i] = g & FORD ? 1 : 0;
    trunk[i] = g & TRUNK ? 1 : 0;
  }
  return { deposit, water, ford, trunk };
}

/** A record's parts read back: shape first, every tile's byte and plot one it can be; null for text that is no record. */
function partsOf(raw: unknown): LandParts | null {
  const head = headOf(raw);
  if (!head || !isRec(raw)) return null;
  const { w, h, depot, origin, things, plots } = head;
  const [ground, plot] = [layerOf(raw.ground, w * h), layerOf(raw.plot, w * h)];
  const layers = ground ? groundOf(ground, things) : null;
  const rich = raw.rich === undefined ? undefined : layerOf(raw.rich, w * h);
  if (rich === null || rich?.some((r) => !SEAMED.has(r)) === true) return null;
  return layers && plot
    ? {
        w,
        h,
        ...layers,
        ...(rich === undefined ? {} : { rich }),
        plot,
        plots,
        depot,
        ...(origin === undefined ? {} : { origin }),
      }
    : null;
}

/** A map can ask about plots without expanding the record's tile layers. */
export function plotsOfRecord(body: string): readonly PlotParts[] | null {
  try {
    return headOf(JSON.parse(body))?.plots ?? null;
  } catch {
    return null;
  }
}

/** A record's parts as made, read back (`landText` writes them again): null for text that is no record. */
export function landPartsOf(body: string): LandParts | null {
  try {
    return partsOf(JSON.parse(body));
  } catch {
    return null;
  }
}

/**
 * The land a record holds, named by its id (the SHA-256 of `body`, as Leaf names it): null for text
 * that is no record, or parts that are no land (a plot with no tiles, a tile on a plot not listed).
 */
export function landFromRecord(body: string, id: string): Land | null {
  return together(landSteps(body, id));
}

export function* landSteps(body: string, id: string): Steps<Land | null> {
  const parts = landPartsOf(body);
  if (!parts) return null;
  yield;
  try {
    return { ...(yield* makeLand(parts)), id };
  } catch {
    return null;
  }
}
