/**
 * The country's region on the page, as Leaf keeps its plan: nothing
 * of the plan is worked out here that Leaf has. `openCountry` fetches the waters and the plan's base
 * (`@sequoia-leaf/country`'s `partPath`) and opens the region on them (`openRegion`), which lays the
 * roads and squares. `CountryRegion.want` asks for the land over a box: each town whose country
 * reaches it and each stretch it touches, fetched the first time and kept from then on; `work` takes
 * what came into the region's plan a few steps at a time, so no frame does all of a town at once,
 * and says the box of land each changed (`came`). It draws nothing.
 *
 * A part Leaf has not kept yet comes back `202` with `Retry-After`: it is asked again after the
 * seconds Leaf says. A part that does not come at all (no answer, or another answer) is asked again
 * after `AGAIN_MS`; one Leaf has none of (`404`) not again unless told (`askAgain`). One that will not read is let go and
 * asked for again when next wanted. Copied in its shape from Outworks' `apps/page/src/planparts.ts`.
 */
import { COUNTRY_SEED, partPath, STARTER, STRETCHES, stretchPart, townPart, WATERS } from "@sequoia-leaf/country";
import { outside } from "@sequoia-leaf/kit/net.ts";
import type { Scope } from "@sequoia-leaf/kit/scope.ts";
import {
  keptIn,
  keptKey,
  keptOf,
  keptPiece,
  openRegion,
  readBase,
  readWaters,
  type Region,
  type Steps,
  STRETCH,
  stretchSteps,
  type TileBox,
  townSteps,
  WIDE,
} from "@sequoia-leaf/land";

import { KeptLand } from "./map/kept.ts";

/** Milliseconds before a part that did not come is asked for again. */
export const AGAIN_MS = 5_000;
/** Milliseconds of a frame `work` takes at most, and a step. */
export const PARTS_MS = 1;
/** Tiles round a town's home reach where its part may change the land: its lanes, and its sites' outlines. */
const TOWN_MARGIN = 200;
/** At most, for the land over a box to be fetched stretch by stretch: a box wider is the far map's, which would fetch the whole country. */
const STRETCHES_MOST = 2;
/**
 * Tiles a site of a stretch may reach past the stretch's own square: a site is cut from a cell of
 * its kind's grid and belongs to the stretch its cut point lies in, which is within a step of the
 * cell, so two steps of the widest grid (the frontier's) is as far as any goes.
 */
const SITE_REACH = 2 * WIDE.frontier.step;

/** What the page asks of Leaf for the plan: a part's answer, and a call after some milliseconds. A test stands in for both. */
export interface PartsNet {
  get(path: string): Promise<Response>;
  after(ms: number, fn: () => void): void;
}

/**
 * Leaf, through the kit's `outside`, and the page's scope for waiting. Leaf is let go if it has not
 * begun to answer by the kit's deadline (10 s); once it has, a part's bytes take as long as the line
 * takes (the waters, a megabyte, take seven seconds on a phone's slow line, and more on a slower one),
 * but no silence longer than that same deadline: on a slow line bytes come every few milliseconds, so
 * ten seconds of none is a line that has stopped (a stalled stream, a phone that slept), not a slow
 * one, and the part is let go and asked again as any that did not come.
 */
export const leafNet = (scope: Scope): PartsNet => ({
  get: async (path) => {
    const stop = new AbortController();
    const quiet = { release: scope.after(outside.deadline, () => stop.abort(), "map request") };
    const again = (): void => {
      quiet.release();
      quiet.release = scope.after(outside.deadline, () => stop.abort(), "map request");
    };
    const answer = await outside.fetch(path, { signal: stop.signal }).finally(() => quiet.release());
    if (answer.body === null) return answer;
    again();
    const body = answer.body.pipeThrough(
      new TransformStream<Uint8Array, Uint8Array>({
        transform: (bytes, to) => {
          again();
          to.enqueue(bytes);
        },
        flush: () => quiet.release(),
      }),
    );
    return new Response(body, { status: answer.status, statusText: answer.statusText, headers: answer.headers });
  },
  after: (ms, fn) => void scope.after(ms, fn, "map request"),
});

/** Waits the milliseconds given. */
const waited = (net: PartsNet, ms: number): Promise<void> => new Promise((go) => net.after(ms, go));

/**
 * A part's bytes from Leaf, asked again as Leaf says while it is coming, and after `AGAIN_MS` while
 * nothing answers; null where Leaf has none.
 */
export const fetchPart = (net: PartsNet, part: string): Promise<Uint8Array | null> => fetchBytes(net, partPath(part));

/**
 * Bytes from Leaf at a path, asked again as Leaf says while they are coming; where nothing answered
 * (or the bytes broke off), asked again at once the first time, then after `AGAIN_MS`; null where
 * Leaf has none.
 */
export async function fetchBytes(net: PartsNet, path: string): Promise<Uint8Array | null> {
  for (let broke = 0; ;) {
    // oxlint-disable-next-line no-await-in-loop -- one question at a time: the next is asked only when Leaf said when.
    const answer = await net.get(path).catch(() => null);
    // A body that breaks off part way is no answer: asked again like one that never came.
    // oxlint-disable-next-line no-await-in-loop -- as below.
    const body = answer?.status === 200 ? await answer.arrayBuffer().catch(() => null) : null;
    if (body !== null) return new Uint8Array(body);
    if (answer?.status === 404) return null;
    // No answer, or bytes broken off: asked again at once the first time (a page's opening on a slow line sees such a one).
    if ((answer === null || answer.status === 200) && broke++ === 0) continue;
    const seconds = Number(answer?.status === 202 ? answer.headers.get("retry-after") : Number.NaN);
    // oxlint-disable-next-line no-await-in-loop -- as above.
    await waited(net, Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : AGAIN_MS);
  }
}

/**
 * The page's region, opening or open: one asking of the waters and the base however many want the
 * country (the yard's countryside, the home chooser opened while it comes); asked again only after one
 * that did not open.
 */
const REGION_NOW: { opening: Promise<CountryRegion | null> | null } = { opening: null };

/** The page's region of the country (`REGION_NOW`): one opening of it, shared; null where Leaf has neither waters nor base, or they do not read. */
export function openCountry(net: PartsNet): Promise<CountryRegion | null> {
  if (REGION_NOW.opening !== null) return REGION_NOW.opening;
  const opening = openingCountry(net).then(
    (r) => {
      if (r === null) REGION_NOW.opening = null;
      return r;
    },
    (error: unknown) => {
      REGION_NOW.opening = null;
      throw error;
    },
  );
  REGION_NOW.opening = opening;
  return opening;
}

/**
 * The region of the country opened on its waters and base as Leaf sent them: the page's, and each land
 * worker's (`map/land.worker.ts`), the same way, so the ground either paints is the same to the pixel
 * (`map/floor-job.ts`). Null where the waters do not read.
 */
export function regionOn(waters: Uint8Array, base: Uint8Array): Region | null {
  const sent = readWaters(waters, COUNTRY_SEED);
  return sent === null ? null : openRegion(STARTER, COUNTRY_SEED, { base: readBase(base), waters: sent, works: false });
}

/** Parts asked for ahead of the region that takes them in (`askAhead`), by name: each taken by the region's own asking, once. */
const AHEAD = new Map<string, Promise<Uint8Array | null>>();

/**
 * A part asked for now, before the region is open (the waters are a megabyte): the town a yard's site
 * stands in, as soon as the site is known, so it shares the line with the waters rather than coming
 * after them. The region's own asking for it, once open, is this one.
 */
export function askAhead(net: PartsNet, part: string): void {
  if (!AHEAD.has(part)) AHEAD.set(part, fetchPart(net, part));
}

/** The region of the country, opened on the waters and the base fetched from Leaf; null where Leaf has neither, or they do not read. */
async function openingCountry(net: PartsNet): Promise<CountryRegion | null> {
  const [waters, base] = await Promise.all([fetchPart(net, WATERS), fetchPart(net, "base")]);
  const region = waters === null || base === null ? null : regionOn(waters, base);
  if (waters === null || base === null || region === null) {
    console.error("The country's waters or base did not come from Leaf whole; the country stays shut.");
    return null;
  }
  return new CountryRegion(net, region, { waters, base });
}

/** A part that came and is being taken in: its steps, begun at the first `work` after it came. */
interface Taking {
  readonly part: string;
  readonly steps: Steps<TileBox>;
}

/** No land: what a part that changes none gives. */
const NO_BOX: TileBox = { x0: 0, y0: 0, x1: -1, y1: -1 };

/**
 * Whether a box of tiles lies wholly within one town's home reach (its `home`, from its square): there
 * no site of a stretch can lie, as a second-kind site lies only beyond every town's home reach and a
 * frontier one beyond `SECOND_REACH` (the land's zones, `zoneAt`), so no stretch's part changes a tile
 * of it.
 */
function amongHomes(
  towns: readonly { readonly x: number; readonly y: number; readonly home: number }[],
  b: TileBox,
): boolean {
  const corners = [
    [b.x0, b.y0],
    [b.x1, b.y0],
    [b.x0, b.y1],
    [b.x1, b.y1],
  ] as const;
  return towns.some((t) => corners.every(([x, y]) => Math.hypot(x - t.x, y - t.y) < t.home));
}

/** The stretch along one side a tile lies in. */
const stretchOf = (v: number): number => Math.min(STRETCHES - 1, Math.max(0, Math.floor(v / STRETCH)));

/** The box of a stretch's part, in tiles. */
const stretchBox = (i: number, j: number): TileBox => ({
  x0: i * STRETCH,
  y0: j * STRETCH,
  x1: (i + 1) * STRETCH,
  y1: (j + 1) * STRETCH,
});

/** The country's region, its towns and stretches fetched as land is wanted. */
export class CountryRegion {
  readonly region: Region;
  readonly #net: PartsNet;
  /** Asked for, by name: never asked again unless it did not come. */
  readonly #asked = new Set<string>();
  /** Asked for, and Leaf had none of: asked for again only once told to (`askAgain`). */
  readonly #none = new Set<string>();
  /** Came, first first, being taken in. */
  readonly #taking: Taking[] = [];
  /** Told the box of land each part taken in changed. */
  readonly #came: ((box: TileBox) => void)[] = [];
  /** Told each part's bytes as it is taken in; and each part's bytes taken in so far, for whoever is told later. */
  readonly #bytes: ((part: string, bytes: Uint8Array) => void)[] = [];
  readonly #given: { readonly part: string; readonly bytes: Uint8Array }[] = [];
  /** The waters and the base the region was opened on, as Leaf sent them, for a land worker to open its own; none where it was opened otherwise. */
  readonly opened: { readonly waters: Uint8Array; readonly base: Uint8Array } | null;
  /** The region's land as the far rungs read it, the land Leaf keeps round the capital answering for its tiles as its pieces come (`wantKept`). */
  readonly kept: KeptLand;

  constructor(
    net: PartsNet,
    region: Region,
    opened: { readonly waters: Uint8Array; readonly base: Uint8Array } | null = null,
  ) {
    this.#net = net;
    this.region = region;
    this.opened = opened;
    this.kept = new KeptLand(region.land);
  }

  /** `fn` is told each part's bytes taken in so far and as each is taken in (`partIn`), for a land worker to take them in too. */
  gave(fn: (part: string, bytes: Uint8Array) => void): void {
    for (const g of this.#given) fn(g.part, g.bytes);
    this.#bytes.push(fn);
  }

  /** `fn` is told the box of land each part changes once it is taken in, for whoever draws it again. */
  came(fn: (box: TileBox) => void): void {
    this.#came.push(fn);
  }

  /**
   * The land over a box of tiles is wanted: each town whose home sites and lanes may reach it, and,
   * where the box is no wider than two stretches, each stretch it touches or whose sites may reach
   * into it (`SITE_REACH`), asked for once. Says whether every part it needs is in the region's plan.
   */
  want(box: TileBox): boolean {
    const plan = this.region.layout;
    let all = this.wantTowns(box);
    if (box.x1 - box.x0 > STRETCH * STRETCHES_MOST || box.y1 - box.y0 > STRETCH * STRETCHES_MOST) return all;
    // Among one town's home sites no stretch's site can lie: a near view at home needs the town's part alone.
    if (amongHomes(plan.towns, box)) return all;
    for (let j = stretchOf(box.y0 - SITE_REACH); j <= stretchOf(box.y1 - 1 + SITE_REACH); j++)
      for (let i = stretchOf(box.x0 - SITE_REACH); i <= stretchOf(box.x1 - 1 + SITE_REACH); i++) {
        if (plan.stretchPartKnown(i, j) !== undefined) continue;
        all = false;
        this.#ask(stretchPart(i, j));
      }
    return all;
  }

  /** The towns alone whose home sites and lanes may reach a box, each asked for once (a map far out draws no stretch's sites). Says whether every one is in. */
  wantTowns(box: TileBox): boolean {
    const plan = this.region.layout;
    let all = true;
    for (const t of plan.towns) {
      const [dx, dy] = [Math.max(box.x0 - t.x, 0, t.x - box.x1), Math.max(box.y0 - t.y, 0, t.y - box.y1)];
      const reach = t.home + TOWN_MARGIN;
      if (dx * dx + dy * dy >= reach * reach || plan.townPartKnown(t.id) !== undefined) continue;
      all = false;
      this.#ask(townPart(t.id));
    }
    return all;
  }

  /** One town's part, asked for once: a cart route's leg toward it is in view (`carts/carts.ts`). */
  wantTown(id: number): void {
    if (this.region.layout.townPartKnown(id) === undefined) this.#ask(townPart(id));
  }

  /**
   * The stretches named (`[i, j]`), each asked for once, for a page that knows which it needs (the
   * capital's larger sites: `secondStretches`). Says whether every one is in the region's plan.
   */
  wantStretches(stretches: readonly (readonly [number, number])[]): boolean {
    let all = true;
    for (const [i, j] of stretches) {
      if (this.region.layout.stretchPartKnown(i, j) !== undefined) continue;
      all = false;
      this.#ask(stretchPart(i, j));
    }
    return all;
  }

  /** The land Leaf keeps round the capital over a box, each piece (`land-<k>`) asked for once: a pixel a tile, the far rungs draw from them, working nothing of the land out. */
  wantKept(box: TileBox): void {
    const capital = this.region.layout.towns[0];
    if (capital === undefined) return;
    for (const k of keptIn(capital, box)) {
      const { x0, y0 } = keptPiece(capital, k);
      if (!this.#asked.has(keptKey(k))) this.kept.coming(x0, y0, true);
      this.#ask(keptKey(k), () => this.kept.coming(x0, y0, false));
    }
  }

  /** Whether any part that came is still being taken in. */
  get taking(): boolean {
    return this.#taking.length > 0;
  }

  /**
   * Every part Leaf had none of is asked for again when next wanted: for a yard on its site whose land
   * outside has not come in (`coming.ts`), on its own slow ladder, never each frame.
   */
  askAgain(): void {
    for (const part of this.#none) this.#asked.delete(part);
    this.#none.clear();
  }

  /** Fetched once (`fetchPart` asks again until it comes); one Leaf has none of is not asked for again (till `askAgain`). `none` is told it will not come, this time. */
  #ask(part: string, none: () => void = () => undefined): void {
    if (this.#asked.has(part)) return;
    this.#asked.add(part);
    // Asked for already, ahead of the region (`askAhead`): that asking is this one.
    const asking = AHEAD.get(part) ?? fetchPart(this.#net, part);
    AHEAD.delete(part);
    void asking.then(
      (bytes) => {
        if (bytes !== null) return this.#taking.push({ part, steps: this.#takeIn(part, bytes) });
        this.#none.add(part);
        return none();
      },
      // Whatever stopped the asking, the part is asked for again when next wanted.
      () => {
        this.#asked.delete(part);
        none();
      },
    );
  }

  /** A part read and added to the plan a step at a time (a town's lanes laid a few a step); gives the box of land it changed. */
  *#takeIn(part: string, bytes: Uint8Array): Steps<TileBox> {
    this.#given.push({ part, bytes });
    for (const fn of this.#bytes) fn(part, bytes);
    // A kept piece is the land as it is: what was drawn of it stands, and nothing is drawn again.
    const k = keptOf(part);
    if (k !== null) {
      if (this.kept.add(bytes)) return NO_BOX;
      // Its blocks are the land's then, not waiting for it.
      const capital = this.region.layout.towns[0];
      if (capital !== undefined) this.kept.coming(keptPiece(capital, k).x0, keptPiece(capital, k).y0, false);
      throw new Error("A kept piece of the land that does not read.");
    }
    return yield* partIn(this.region.layout, part, bytes);
  }

  /**
   * Takes in what came, a step at a time, for about `ms` milliseconds by `now`: the page's share of
   * the plan in a frame. A part that will not read is said as an error and asked for again when next
   * wanted.
   */
  work(ms = PARTS_MS, now: () => number = () => performance.now()): void {
    const until = now() + ms;
    while (this.#taking.length > 0 && now() < until) {
      const first = this.#taking[0];
      if (first === undefined) return;
      try {
        const next = first.steps.next();
        if (next.done !== true) continue;
        this.#taking.shift();
        for (const fn of this.#came) fn(next.value);
      } catch (error) {
        console.error(`The country's ${first.part} would not read; the page lets it go.`, error);
        this.#taking.shift();
        this.#asked.delete(first.part);
      }
    }
  }
}

/** A part of the plan (a town's, a stretch's) read and added to it a step at a time (a town's lanes laid a few a step); gives the box of land it changed. */
export function* partIn(plan: Region["layout"], part: string, bytes: Uint8Array): Steps<TileBox> {
  if (part.startsWith("town-")) {
    const town = yield* townSteps(bytes);
    yield* plan.addingTown(town);
    const t = plan.towns[town.town];
    const r = (t?.home ?? 0) + TOWN_MARGIN;
    return { x0: (t?.x ?? 0) - r, y0: (t?.y ?? 0) - r, x1: (t?.x ?? 0) + r, y1: (t?.y ?? 0) + r };
  }
  const stretch = yield* stretchSteps(bytes);
  plan.addStretch(stretch);
  // Its own square, and every site of it, which may lie partly in a neighbour's.
  const box = { ...stretchBox(stretch.i, stretch.j) };
  for (const { parcel: p } of stretch.cuts) {
    [box.x0, box.y0] = [Math.min(box.x0, p.x), Math.min(box.y0, p.y)];
    [box.x1, box.y1] = [Math.max(box.x1, p.x + p.w), Math.max(box.y1, p.y + p.h)];
  }
  return box;
}
