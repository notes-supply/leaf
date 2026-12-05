/**
 * A town's home parcels and lanes, worked out whole (`workTown`): it takes seconds, so nobody that
 * must not wait does it (the world has it done on a thread of its own, `apps/world/src/planwork.ts`).
 *
 * First each cell's ground is read, in the order of the grid (the land is made a chunk at a time and
 * keeps few, so cells side by side are read one after another), and what the land gives there for a
 * home before any lane (`homeArea`). Of the cells that may give one, the wildest are left wild
 * where they would cover too much (`thinned`).
 *
 * Then the lanes are grown: each cell that may give a home is cut and takes its door (`cutHome`),
 * the cheapest to reach from the lanes so far first (`Lanes.next`).
 *
 * At the end the gates are moved to lanes that came by later, where that leaves a lane nobody needs
 * (`#regated`); every parcel is cut once more by the lanes that are left, so that it lies along each
 * lane that runs by its cell, and a cell that gave no home is tried again by them (`#filled`); the
 * branches of lane that cost the most for each parcel on them are left wild, where the lanes are
 * too many or the parcels cover too much (`#within`); of the lanes only those are kept that a
 * gate is on or that lead on to one (`settled`); and last, each parcel is given the holes wholly
 * inside it (`holedHome`), which changes no choice made before it.
 */
import type { Cell } from "./cells.ts";
import { cutHome, type Cutting, holedHome, homeArea, recutHome } from "./homecut.ts";
import type { Land } from "./land.ts";
import { homeCells, type Lane, Lanes, STRETCHES_MOST } from "./lanes.ts";
import {
  cellBox,
  COVER_MOST,
  coverOf,
  type Cut,
  groundsOf,
  type Needs,
  type Parcel,
  parcelId,
  thinned,
  wildness,
} from "./parcels.ts";
import type { TownPart } from "./plan.ts";
import type { Road } from "./roads.ts";
import type { Town } from "./towns.ts";

/**
 * A town's part of a region's plan, worked out whole from its land: its home parcels, and the lanes
 * they need. The land is read and nothing is laid on it: whoever adds the part to a plan lays its
 * lanes (`Plan.addTown`).
 */
export const workTown = (land: Land, town: Town, roads: readonly Road[], needs: Needs): TownPart =>
  new Homes(land, town, roads, needs).part();

/**
 * The lanes a town's parcels need, of those grown for them: each lane a gate is on, or that leads on
 * to one, numbered anew in the order they were grown, and the parcels with their ways by the new
 * numbers. A lane grown to a parcel since left wild, that leads on to no other, is none.
 */
export function settled(lanes: readonly Lane[], cuts: readonly Cut[]): { lanes: Lane[]; cuts: Cut[] } {
  const needed = new Set(cuts.flatMap((cut) => lanesOf(cut.parcel)));
  const numbers = new Map(lanes.filter((l) => needed.has(l.id)).map((l, n) => [l.id, n]));
  const anew = (id: number): number => numbers.get(id) ?? -1;
  return {
    lanes: lanes
      .filter((l) => needed.has(l.id))
      .map(({ id, points, length, toLane, toRoad, at }) => ({
        id: anew(id),
        points,
        length,
        toLane: toLane < 0 ? toLane : anew(toLane),
        toRoad,
        at,
      })),
    cuts: cuts.map(({ parcel, outline }) => {
      const way = parcel.way.map((s) => (s.on === "lane" ? { on: s.on, id: anew(s.id), length: s.length } : s));
      return { parcel: Object.assign({}, parcel, { way }), outline };
    }),
  };
}

/** The gate's own first. */
const lanesOf = (parcel: Parcel): number[] => parcel.way.flatMap((s) => (s.on === "lane" ? [s.id] : []));

/** By its way. */
const farBy = (parcel: Parcel): number => parcel.way.reduce((sum, s) => sum + s.length, 0);

/** The further from the square by its way first. */
const furthest = (a: Cut, b: Cut): number => farBy(b.parcel) - farBy(a.parcel) || a.parcel.n - b.parcel.n;

/** A branch of a town's lanes, by the lane it begins at: how many parcels' ways are by it, how many stretches it has (the lane and every lane that leads to it), and how wild its wildest parcel is. */
interface Branch {
  readonly id: number;
  parcels: number;
  stretches: number;
  wild: number;
}

/** How many times the parcels are gone over, at most, to move their gates to lanes already beside them (`Homes`): a gate moved may free another's lane. */
const REGATE_ROUNDS = 4;

/**
 * How many tiles a cell's parcel is likely to hold in the end, from the tiles its home holds with
 * every edge soft: a tenth more, for the lanes it will lie along; and for a cell that gives a home
 * only with a lane along it (0), which gives one about every other time, half a small parcel.
 */
const likely = (soft: number): number => (soft > 0 ? soft * 1.1 : 7500);

/**
 * How much more than a town's parcels may cover in the end the cells cover that lanes are grown to:
 * what is over is left wild at the end by what it costs in lanes (`Homes`, `#within`), the dearest
 * branches first, so that a town whose land would give more than it may hold keeps the parcels that
 * lie well along its lanes.
 */
const AHEAD = 1.15;

/** A cell that may give a home: its ground before any lane, and the tiles its home holds with every edge soft (0 where it gives none so). */
interface Read {
  readonly cell: Cell;
  readonly ground: Uint8Array;
  readonly area: number;
}

/** What the work reads and keeps as it goes. */
class Homes {
  readonly #lanes: Lanes;
  readonly #land: Land;
  readonly #town: Town;
  readonly #needs: Needs;
  /** By parcel id. */
  readonly #read = new Map<number, Read>();
  /** By parcel id. */
  readonly #wild = new Set<number>();

  constructor(land: Land, town: Town, roads: readonly Road[], needs: Needs) {
    [this.#land, this.#town, this.#needs] = [land, town, needs];
    this.#lanes = new Lanes(land, town, roads, homeCells(town, land.seed));
  }

  /**
   * The town's part: its home parcels and the lanes they need, all of the work. Each cell's ground
   * is read, and kept where the land may give a home there (`homeArea`). Then one cell at a time is
   * cut, whichever is the cheapest to reach then (`Lanes.next`), of those not left wild ahead
   * (`#tell`): its parcel is cut from the ground kept for it and takes its door (`cutHome`). Then
   * the parcels' gates are moved to lanes already beside them (`#regated`); they are cut once more
   * by the lanes that leaves and joined by the cells those give a home (`#filled`); the branches
   * that cost too many lanes or are over what the town may hold are left out (`#within`), and where
   * any was, the rest are cut by the lanes left once more; the lanes they need are kept
   * (`settled`); and each parcel is given its holes, by those lanes (`holedHome`).
   */
  part(): TownPart {
    for (const cell of this.#lanes.reached) {
      const { x0, y0, w, h } = cellBox(cell);
      const ground = groundsOf(this.#land, x0, y0, w, h);
      const { area, may } = homeArea(this.#land, cell, this.#town, this.#needs, ground);
      if (may) this.#read.set(parcelId("home", cell.x, cell.y), { cell, ground, area });
    }
    this.#tell();
    const cuts: Cut[] = [];
    for (let cell = this.#lanes.next(); cell !== undefined; cell = this.#lanes.next()) {
      const read = this.#read.get(parcelId("home", cell.x, cell.y));
      const cut =
        read === undefined ? null : cutHome(this.#land, cell, this.#lanes, this.#town, this.#needs, read.ground);
      if (cut !== null) cuts.push(cut);
    }
    const filled = this.#filled(this.#regated(cuts), true);
    const kept = this.#within(filled);
    const last = kept.length < filled.length ? this.#filled(kept, false) : kept;
    const needed = settled(this.#lanes.lanes, last);
    return { town: this.#town.id, lanes: needed.lanes, cuts: needed.cuts.map((cut) => this.#holed(cut, needed.lanes)) };
  }

  /** A parcel with the holes wholly inside it given to it, by the lanes the town keeps (`holedHome`). */
  #holed(cut: Cut, lanes: readonly Lane[]): Cut {
    const from = this.#read.get(cut.parcel.n);
    return from === undefined ? cut : holedHome(this.#land, from.cell, cut, lanes, this.#needs, from.ground);
  }

  /**
   * Once every cell is read: the wildest cells are left wild where the homes would cover too much
   * (`thinned`, each cell by the tiles its parcel is likely to hold in the end, `likely`; `AHEAD`
   * times as much as they may cover in the end), so that no lane is grown into a tract left wild;
   * and the lanes are told the rest: those that give a home with every edge soft, and those that
   * may give one only with a lane along them.
   */
  #tell(): void {
    const all = [...this.#read.values()].map(({ cell, area }) => ({
      cell,
      sure: area > 0,
      parcel: { n: parcelId("home", cell.x, cell.y), area: likely(area), cut: { x: cell.x, y: cell.y } },
    }));
    const kept = thinned(all, this.#town, this.#land.seed, COVER_MOST * AHEAD);
    const keeps = new Set(kept);
    for (const home of all) if (!keeps.has(home)) this.#wild.add(home.parcel.n);
    this.#lanes.expect(
      kept.filter((home) => home.sure).map((home) => home.cell),
      kept.filter((home) => !home.sure).map((home) => home.cell),
    );
  }

  /** How a cell is cut by the lanes `may` allows: those laid over its ground, and those along its edges. */
  #by(from: Read, may: (lane: Lane) => boolean): Cutting {
    return {
      lanes: this.#lanes,
      laid: this.#lanes.lanes.filter(may),
      along: this.#lanes.alongBy(from.cell, null, may),
      town: this.#town,
      needs: this.#needs,
      read: from.ground,
    };
  }

  /**
   * The parcels with their gates moved to lanes already beside them, where that leaves a lane nobody
   * needs: a parcel whose way has a lane only it uses is cut again with its gate on another lane
   * along its cell (`#moved`), the furthest parcels first, and so on until a round moves none. A
   * lane grown to one parcel alone goes when a later lane passed its cell.
   */
  #regated(cuts: readonly Cut[]): Cut[] {
    const use = new Map<number, number>();
    const used = (id: number): number => use.get(id) ?? 0;
    const count = (parcel: Parcel, by: number): void => {
      for (const id of lanesOf(parcel)) use.set(id, used(id) + by);
    };
    for (const cut of cuts) count(cut.parcel, 1);
    const out = new Map(cuts.map((cut) => [cut.parcel.n, cut]));
    for (let round = 0, moved = true; moved && round < REGATE_ROUNDS; round++) {
      moved = false;
      for (const cut of [...out.values()].toSorted(furthest)) {
        const again = this.#moved(cut, used);
        if (again === null) continue;
        count(cut.parcel, -1);
        count(again.parcel, 1);
        out.set(again.parcel.n, again);
        moved = true;
      }
    }
    return cuts.map((cut) => out.get(cut.parcel.n) ?? cut);
  }

  /** A parcel cut again with its gate on another lane along its cell, the one that frees the most lanes (`used` says how many parcels' ways each lane is on); null where none frees any, or the land gives no home by it. */
  #moved(cut: Cut, used: (id: number) => number): Cut | null {
    const from = this.#read.get(cut.parcel.n);
    const old = lanesOf(cut.parcel);
    if (from === undefined || !old.some((id) => used(id) === 1)) return null;
    const doors = this.#lanes
      .there(from.cell)
      .filter((door) => door.lane.id !== old[0])
      .map((door) => {
        const stretches = this.#lanes.wayFrom(door, door.lane.points[0] ?? from.cell);
        const way = stretches.flatMap((s) => (s.on === "lane" ? [s.id] : []));
        const freed = old.filter((id) => used(id) === 1 && !way.includes(id)).length;
        return { door, way, saves: freed - way.filter((id) => used(id) === 0).length };
      })
      .filter((d) => d.saves > 0)
      .toSorted((a, b) => b.saves - a.saves || a.door.k - b.door.k);
    for (const { door, way } of doors) {
      const stays = (l: Lane): boolean => way.includes(l.id) || used(l.id) > (old.includes(l.id) ? 1 : 0);
      const again = recutHome(this.#land, from.cell, door, this.#by(from, stays));
      if (again !== null) return again;
    }
    return null;
  }

  /**
   * The parcels cut once more by the lanes they need between them, so that each lies along every
   * such lane that runs by its cell (its gate on the lane it was on; a parcel the land gives no home
   * for so stays as it was); and with them, where `more` says so, the parcels of the cells that gave
   * none before and give one by those lanes, each with its gate on the nearest the square of the
   * lanes by it.
   */
  #filled(cuts: readonly Cut[], more: boolean): Cut[] {
    const needed = new Set(cuts.flatMap((cut) => lanesOf(cut.parcel)));
    const may = (lane: Lane): boolean => needed.has(lane.id);
    const out: Cut[] = [];
    for (const cut of cuts) {
      const from = this.#read.get(cut.parcel.n);
      const door = from && this.#lanes.there(from.cell, may).find((d) => d.lane.id === lanesOf(cut.parcel)[0]);
      const again = from && door && recutHome(this.#land, from.cell, door, this.#by(from, may));
      out.push(again ?? cut);
    }
    const had = new Set(cuts.map((cut) => cut.parcel.n));
    for (const [n, from] of more ? this.#read : []) {
      if (had.has(n) || this.#wild.has(n)) continue;
      const by = this.#by(from, may);
      for (const door of this.#lanes.there(from.cell, may)) {
        const cut = recutHome(this.#land, from.cell, door, by);
        if (cut === null) continue;
        out.push(cut);
        break;
      }
    }
    return out;
  }

  /**
   * The parcels less the branches of lane that cost the most, while the lanes they need come to
   * more than `STRETCHES_MOST` for each parcel or the parcels cover more than `COVER_MOST` of the
   * town's country: the branch with the most stretches for each parcel on it is left wild with its
   * parcels (of two as dear, the one with the fewer parcels, then the wilder), and so on. A branch
   * is a lane and every lane that leads to it. For the cover alone no branch goes with more parcels
   * than are over, while there is a smaller one.
   */
  #within(cuts: readonly Cut[]): Cut[] {
    const most = coverOf(this.#town);
    let kept = [...cuts];
    for (;;) {
      const branches = this.#branches(kept);
      const area = kept.reduce((sum, cut) => sum + cut.parcel.area, 0);
      const many = branches.length > STRETCHES_MOST * kept.length;
      if (!many && area <= most) return kept;
      const room = many ? kept.length : Math.max(1, Math.ceil(((area - most) * kept.length) / area));
      const dearer = (a: Branch, b: Branch): number =>
        Number(a.parcels > room) - Number(b.parcels > room) ||
        b.stretches / b.parcels - a.stretches / a.parcels ||
        a.parcels - b.parcels ||
        b.wild - a.wild ||
        a.id - b.id;
      const worst = branches.toSorted(dearer)[0]?.id ?? -1;
      kept = kept.filter((cut) => !lanesOf(cut.parcel).includes(worst));
    }
  }

  /** The branches of the lanes some parcels need, one for each lane (`Branch`). */
  #branches(cuts: readonly Cut[]): Branch[] {
    const [lanes, seed] = [this.#lanes.lanes, this.#land.seed];
    const on = new Map<number, Branch>();
    for (const { parcel } of cuts)
      for (const id of lanesOf(parcel)) {
        const branch = on.get(id) ?? { id, parcels: 0, stretches: 0, wild: 0 };
        branch.parcels++;
        branch.wild = Math.max(branch.wild, wildness(parcel.cut, seed));
        on.set(id, branch);
      }
    for (const id of on.keys())
      for (let at = lanes[id]; at !== undefined; at = lanes[at.toLane]) {
        const branch = on.get(at.id);
        if (branch !== undefined) branch.stretches++;
      }
    return [...on.values()];
  }
}
