/**
 * The work of the plan's thread (`plan-thread.ts`): everything of the country's plan that is worked
 * out, and nothing else. Started with the folder parts are kept in and the seed (`PlanStart`), it is
 * asked for one part at a time by name (`make`): a part kept already is left as it is, one not yet
 * kept is worked out and kept (`partOrMade`, which writes it whole or not at all). Asked for the
 * order the parts still missing are best kept in (`order`), it gives them nearest the capital first.
 *
 * It opens a region of its own on the first part that needs one: the land, with the plan's base laid
 * (kept, else worked out now: about 45 seconds). Its region stays the land and the base: a part it
 * works out is written and let go, never added to its plan, so every part is worked out on the land
 * as the base alone leaves it, as `bun run bake` works each in a process of its own, and the same
 * bytes come out whatever order the parts are asked in. Between stretches it keeps only which tiles
 * a site may hold (`Held`), a cheaper reading of the same land.
 *
 * Copied in its shape from Outworks' `apps/world/src/planwork.ts` at `eff89a0`.
 */
import { heapStats } from "bun:jsc";

import { BASE, STARTER, STRETCHES, stretchPart, townPart, WATERS } from "@sequoia-leaf/country";
import {
  baseBytes,
  Held,
  KEPT_PIECE,
  keptOf,
  keptPiece,
  MAP_KINDS,
  mapKey,
  openRegion,
  readBase,
  readTown,
  type Region,
  STRETCH,
  stretchBytes,
  touchesKept,
  townBytes,
  watersBytes,
  workBase,
  workedMap,
  workedWaters,
  workKeptPiece,
  workStretch,
  workTown,
} from "@sequoia-leaf/land";
import { codeMark, partOrMade, type Plans } from "@sequoia-leaf/land/cache";

/** Where parts are kept, and the seed of the plan they are parts of. */
export interface PlanStart {
  readonly dir: string;
  readonly seed: number;
}

/** What keeping a part did: whether it was worked out now, how long that took, and the thread's heap after, in bytes. */
export interface Kept {
  readonly made: boolean;
  readonly ms: number;
  readonly heap: number;
}

/** A place, in tiles. */
interface At {
  readonly x: number;
  readonly y: number;
}

/** Tiles between the places looked at along a lane or a road, for the stretches it touches: less than a stretch, so none is passed over. */
const ALONG = 256;

/** The stretch along one side a tile lies in. */
const stretchOf = (v: number): number => Math.min(STRETCHES - 1, Math.max(0, Math.floor(v / STRETCH)));

/** One part at a time, as asked. */
export class PlanWork {
  readonly #seed: number;
  readonly #plans: Plans;
  #region: Region | null = null;
  /** The land with the towns the kept square touches laid, as a page has it there (`#keptPiece`). */
  #laid: Region | null = null;
  #held: Held | null = null;

  constructor(start: PlanStart) {
    this.#seed = start.seed;
    this.#plans = { carried: null, kept: start.dir, code: codeMark() };
  }

  /** A part's bytes, kept: as they are kept already, else made by `make` and kept; and whether they were made now. */
  #kept(key: string, make: () => Uint8Array<ArrayBuffer>): { bytes: Uint8Array<ArrayBuffer>; made: boolean } {
    return partOrMade(this.#plans, STARTER, this.#seed, key, make);
  }

  /**
   * The region, opened where it is not yet: the land, with the base laid as it is kept, else worked
   * out now and kept. Says too whether this very call worked the base out.
   */
  #open(): { region: Region; made: boolean } {
    if (this.#region !== null) return { region: this.#region, made: false };
    const kept = { made: false };
    const base = (land: Parameters<typeof workBase>[0]) => {
      const { bytes, made } = this.#kept(BASE, () => baseBytes(workBase(land)));
      kept.made = made;
      return readBase(bytes);
    };
    this.#region = openRegion(STARTER, this.#seed, { base, works: false });
    return { region: this.#region, made: kept.made };
  }

  /** A part's bytes as worked out now, on the region's land as its base alone leaves it. Throws for a name of no part. */
  #worked(key: string): Uint8Array<ArrayBuffer> {
    if (key === WATERS) return this.#region === null ? workedWaters(this.#seed) : watersBytes(this.#region.land.waters);
    const { land, layout } = this.#open().region;
    const map = MAP_KINDS.find((kind) => mapKey(kind) === key);
    if (map !== undefined) return workedMap(this.#seed, land, layout, map);
    const kept = keptOf(key);
    if (kept !== null) return this.#keptPiece(kept);
    const [is, a = "", b = ""] = key.split("-");
    const town = is === "town" ? layout.towns[Number(a)] : undefined;
    if (town !== undefined) return townBytes(workTown(land, town, layout.roads, STARTER.needs));
    const [i, j] = [Number(a), Number(b)];
    if (is === "stretch" && [i, j].every((n) => Number.isInteger(n) && n >= 0 && n < STRETCHES)) {
      this.#held ??= new Held(land);
      return stretchBytes(workStretch(land, layout.towns, i, j, this.#held));
    }
    throw new Error(`The plan has no part "${key}".`);
  }

  /**
   * A piece of the land kept round the capital (`land-<k>`): on a region of its own, opened once with
   * every town the kept square touches laid (their parts kept as any are), since a piece is the land as
   * a page has it there; the region the other parts are worked out on keeps its base alone.
   */
  #keptPiece(k: number): Uint8Array<ArrayBuffer> {
    if (this.#laid === null) {
      const base = readBase(this.#kept(BASE, () => baseBytes(workBase(this.#open().region.land))).bytes);
      const laid = openRegion(STARTER, this.#seed, { base, works: false });
      const capital = laid.layout.towns[0];
      for (const town of laid.layout.towns)
        if (capital !== undefined && touchesKept(capital, town))
          laid.layout.addTown(readTown(this.#kept(townPart(town.id), () => this.#worked(townPart(town.id))).bytes));
      this.#laid = laid;
    }
    const capital = this.#laid.layout.towns[0];
    if (capital === undefined) throw new Error("The plan has no capital.");
    const { x0, y0 } = keptPiece(capital, k);
    return workKeptPiece(this.#laid.land, x0, y0);
  }

  /** Keeps a part (worked out now where it is not kept yet), and says what that did. The base is kept as the region opens on it. */
  make(key: string): Kept {
    const began = performance.now();
    const made = key === BASE ? this.#open().made : this.#kept(key, () => this.#worked(key)).made;
    return { made, ms: Math.round(performance.now() - began), heap: heapStats().heapSize };
  }

  /**
   * Parts in the order they are best kept in: first the stretches the capital's sites, its lanes and
   * the roads out of it touch, then the other towns, then the other stretches, then the land kept round
   * the capital (wanted only a pixel a tile out, and asked for at the front when it is), each nearest
   * the capital first; any other part (the waters, the base, a map, the capital's own) before them all,
   * in the order given. Opens the region and reads the capital's part, keeping both where they are
   * not kept yet.
   */
  order(keys: readonly string[]): string[] {
    const { layout } = this.#open().region;
    const capital = layout.towns[0];
    if (capital === undefined) throw new Error("The plan has no capital.");
    const touched = this.#touched(capital.id);
    const far = (x0: number, y0: number, x1: number, y1: number): number =>
      Math.max(x0 - capital.x, 0, capital.x - x1) ** 2 + Math.max(y0 - capital.y, 0, capital.y - y1) ** 2;
    const rank = (key: string): readonly [number, number] => {
      const [is, a = "", b = ""] = key.split("-");
      const town = is === "town" && key !== townPart(capital.id) ? layout.towns[Number(a)] : undefined;
      if (town !== undefined) return [2, far(town.x, town.y, town.x, town.y)];
      const kept = keptOf(key);
      if (kept !== null) {
        const { x0, y0 } = keptPiece(capital, kept);
        return [4, far(x0, y0, x0 + KEPT_PIECE, y0 + KEPT_PIECE)];
      }
      if (is !== "stretch") return [0, 0];
      const [x, y] = [Number(a) * STRETCH, Number(b) * STRETCH];
      return [touched.has(key) ? 1 : 3, far(x, y, x + STRETCH, y + STRETCH)];
    };
    const ranks = new Map(keys.map((key, k) => [key, [...rank(key), k] as const]));
    const by = (key: string) => ranks.get(key) ?? [0, 0, 0];
    return keys.toSorted((p, q) => {
      const [a, b] = [by(p), by(q)];
      return a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
    });
  }

  /** The stretches a town's sites and lanes touch, and the roads that start or end at it. */
  #touched(town: number): Set<string> {
    const { layout } = this.#open().region;
    const part = readTown(this.#kept(townPart(town), () => this.#worked(townPart(town))).bytes);
    const touched = new Set<string>();
    const box = (x0: number, y0: number, x1: number, y1: number): void => {
      for (let j = stretchOf(y0); j <= stretchOf(y1); j++)
        for (let i = stretchOf(x0); i <= stretchOf(x1); i++) touched.add(stretchPart(i, j));
    };
    const along = (points: readonly At[]): void => {
      points.forEach((p, k) => {
        const q = points[k + 1] ?? p;
        const steps = Math.max(1, Math.ceil(Math.max(Math.abs(q.x - p.x), Math.abs(q.y - p.y)) / ALONG));
        for (let s = 0; s <= steps; s++) {
          const [x, y] = [p.x + ((q.x - p.x) * s) / steps, p.y + ((q.y - p.y) * s) / steps];
          box(x, y, x, y);
        }
      });
    };
    for (const { parcel } of part.cuts) box(parcel.x, parcel.y, parcel.x + parcel.w - 1, parcel.y + parcel.h - 1);
    for (const lane of part.lanes) along(lane.points);
    for (const road of layout.roads) if (road.from === town || road.to === town) along(road.points);
    return touched;
  }
}
