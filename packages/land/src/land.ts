/**
 * The land of a region: the ground of every tile, worked out from the seed a chunk at a time. The
 * world and every page run this same code on the same seed, so land is never sent.
 *
 * A region is `REGION` tiles across and ends at the sea. Its height (`relief.ts`) is made at three
 * sizes; its waters (`waters.ts`) are worked out once on a coarse grid: rivers that run down, join
 * and widen to the sea, each in a valley it has cut, and lakes in the hollows. Each tile is then
 * decided from what is known of it (`cover.ts`), and over that lie the things the layout puts down
 * (`Laid`): squares, roads, and each plot site's patches. Beyond its ground every tile has what the
 * page reads to draw it (`more`, laid out as `MORE` says), including where a trunk stands, which is
 * solid (`treeAt`, read by `solid.ts`). The land names no ground of the content: it is nine parts
 * of its own, mapped to grounds by `Game.land`.
 *
 * Nothing here costs by the region's area: the waters cost their fixed grid when the region opens,
 * and a chunk is made when first read and kept while in use. A tile is one function of its place: a
 * chunk works it out over its tiles with what they share worked out once, and a tile read alone
 * (`read`, `natural`) gives exactly what its chunk holds.
 */
import { Country, type TownAt } from "./country.ts";
import {
  ALONE,
  bankAside,
  bankFar,
  density,
  fieldOf,
  inField,
  isStill,
  lakeHold,
  LOW,
  MORE,
  P,
  partOf,
  resourceOf,
  type ResourceRoom,
  type Spot,
  spot,
  squareAt,
  squareOn,
  TREE_SQUARE,
  treeOf,
  waterPart,
  woodField,
  woodLine,
  writeMore,
} from "./cover.ts";
import { Deposits, type RoadLine } from "./deposits.ts";
import { Faces } from "./faces.ts";
import { Fields } from "./fields.ts";
import { type Laid, type Made, PartChunks, type Tile } from "./land-chunks.ts";
import { ramp } from "./noise.ts";
import { fromMiddle, groundAt, REGION } from "./relief.ts";
import { seaAbove, shoreOf, shoreRoom, stillAcross } from "./shore.ts";
import { GAP_LEAST, loneIn, slopeIn, Span } from "./span.ts";
import type { LandData } from "./starter.ts";
import { CELL, type LakeNear, noLake, noRiver, VALLEY, Waters, type WatersSent } from "./waters.ts";

export { DIRS, fieldOf, HEIGHT_FLOOR, HEIGHT_UNIT, inField, MORE, type MoreField } from "./cover.ts";
export { FACE_SLOPE } from "./faces.ts";
export { REGION, STEP } from "./relief.ts";
export { type Laid, PartChunks, type Tile } from "./land-chunks.ts";

/**
 * The land, as a number: how the seed is turned into ground and into what the page reads of it. A
 * page and a world say it in their hello (`Game.mark`), and a world keeps the number it was made
 * under (a world made under another starts afresh). It goes up whenever the land changes:
 * `test/land.test.ts` pins a hash of the test region's land beside each number.
 */
export const LAND_VERSION = 5;

export const LAND_CHUNK = 32;
const SHIFT = 5;
/** Tiles along a side of the heights one chunk works out: the chunk and a tile round it. */
const SPAN = LAND_CHUNK + 2;
/** Tiles along a side of the blocks a chunk's heights are worked out in, each with the rivers that may be nearest it. */
const BLOCK = 9;
const KEPT = 2048;
/** Within how many tiles, beyond its own reach, of another river's channel or a lake's water a river's bank wave is quieted (`#bankAside`). */
const BANK_QUIET = 2;
/** How far off, in tiles, another water across a river's bank is looked for (`#bankAside`): beyond it, it changes nothing there. */
const ACROSS_MOST = 12;
/** How low a place lies, at most, for the sea's water's edge to be looked for near it (`seaAbove`). */
const SEA_NEAR = 0.006;
const CHUNKS = REGION / LAND_CHUNK;

/** By the number the content gives each part. */
export type Parts = LandData["parts"];

const key = (cx: number, cy: number): number => cy * CHUNKS + cx;

export class Land {
  readonly seed: number;
  readonly parts: Parts;
  readonly waters: Waters;
  readonly #fields: Fields;
  readonly data: LandData;
  readonly #byPart: Uint8Array;
  readonly #chunks = new Map<number, Made>();
  /** Kept a while. */
  readonly #parts = new PartChunks(LAND_CHUNK, (cx, cy, out) => this.partsOf(cx, cy, out));
  readonly #laid = new Map<number, Laid[]>();
  readonly #sea: Made;
  #last: Made;
  #lastKey = -1;
  /** The heights a chunk works out, and those a tile read alone does. */
  readonly #span = new Span(SPAN);
  readonly #alone = new Span(SPAN);
  /** And how thickly trees stand on it. */
  readonly #one: Made = { ground: new Uint8Array(1), more: new Uint8Array(MORE.bytes) };
  readonly #oneDense = new Uint8Array(1);
  readonly #spot: Spot = spot(noRiver(), noLake());
  /** As `#keptAt` gives it back. */
  readonly #lakeKept: LakeNear = noLake();
  readonly #lake: LakeNear = noLake();
  /** And the room to work it out (`shoreOf`). */
  readonly #shore = { aside: 0, above: 0 };
  readonly #room = shoreRoom();
  /** Room to work out where the sea's edge lies (`seaAbove`). */
  readonly #seaRoom = shoreRoom();
  /** Between the river of the tile `#bankAside` last set and the other water beyond it. */
  #thin = 0;
  readonly #faces: Faces;
  /** As far as the land asks (`setTowns`), and what a resource's place near one asks of them. */
  readonly #country: Country;
  readonly #resources: ResourceRoom;
  /** And those that may lie on the tiles being made (`#make`, `read`, `natural`). */
  readonly #deposits: Deposits;

  /** Its waters worked out here or made from what the world sent (`sent`). */
  constructor(seed: number, data: LandData, sent: WatersSent | null = null) {
    this.seed = seed;
    this.parts = data.parts;
    this.data = data;
    const p = data.parts;
    this.#byPart = Uint8Array.from([p.open, p.wood, p.water, p.shallows, p.shore, p.road, p.bank, p.rock, p.face]);
    const sea = new Uint8Array(LAND_CHUNK * LAND_CHUNK * MORE.bytes);
    const deepSea = MORE.water.sea | inField(7, MORE.water.depth);
    for (let i = 0; i < LAND_CHUNK * LAND_CHUNK; i++) sea[i * MORE.bytes + MORE.kind] = deepSea;
    this.#sea = { ground: new Uint8Array(LAND_CHUNK * LAND_CHUNK).fill(p.water), more: sea };
    this.#last = this.#sea;
    this.waters = new Waters(seed, sent);
    this.#fields = new Fields(seed, this.waters);
    this.#faces = new Faces(seed, this.#fields, this.waters);
    this.#country = new Country(seed);
    this.#resources = { far: 0, town: (x, y) => this.#country.nearest(x, y, this.#resources) };
    this.#deposits = new Deposits(this, data);
  }

  /**
   * Tells the land where the region's towns stand (`towns.ts`), and its roads, before any chunk of it
   * is made: how far from a town a resource begins is measured from the nearest one, and each of a
   * town's home cells is given its deposits (`deposits.ts`), off the roads.
   */
  setTowns(towns: readonly TownAt[], roads: readonly RoadLine[]): void {
    if (this.#chunks.size > 0) throw new Error("The land's towns are set before any chunk of it is made.");
    this.#country.towns = towns;
    this.#deposits.setTowns(towns, roads);
    this.#parts.clear();
  }

  /** A road, a lane or a town's square (`lay`). */
  laidOn(cx: number, cy: number): boolean {
    return this.#laid.has(key(cx, cy));
  }

  /** In order. Chunks already made that they touch are made again when next read. */
  lay(laid: readonly Laid[]): void {
    for (const one of laid)
      for (let cy = one.y0 >> SHIFT; cy <= (one.y1 - 1) >> SHIFT; cy++)
        for (let cx = one.x0 >> SHIFT; cx <= (one.x1 - 1) >> SHIFT; cx++) {
          const list = this.#laid.get(key(cx, cy));
          if (list === undefined) this.#laid.set(key(cx, cy), [one]);
          else list.push(one);
          this.#chunks.delete(key(cx, cy));
        }
    this.#lastKey = -1;
  }

  /**
   * Fills the spot for a tile whose heights and slopes are known (`h` with its small rise and fall,
   * `sm` without, each with how it changes a tile east and south), whose river is in the spot and
   * whose lake is in `lake`.
   */
  #fill(
    x: number,
    y: number,
    h: readonly [number, number, number],
    sm: readonly [number, number, number],
    lake: LakeNear,
  ): Spot {
    const s = this.#spot;
    s.x = x;
    s.y = y;
    [s.h, s.gx, s.gy] = h;
    [s.sh, s.sx, s.sy] = sm;
    s.lake.level = lake.level;
    s.lake.inside = lake.inside;
    this.#fields.lows(x, y, s.lo);
    s.far = fromMiddle(x, y);
    s.wood = woodField(x, y, s.lo[LOW.wood] ?? 0, this.seed);
    s.line = woodLine(s.far, s.h);
    this.#country.shape(x, y, s);
    return s;
  }

  /** Its part's, or the deposit or the resource that lies on it. */
  #groundOf(s: Spot, part: number): number {
    if (part === P.water || part === P.shallows || part === P.face) return this.#byPart[part] ?? 0;
    const deposit = this.#deposits.at(s.x, s.y);
    const resource = deposit >= 0 ? deposit : resourceOf(s, part, this.data.resources, this.#resources);
    return resource >= 0 ? resource : (this.#byPart[part] ?? 0);
  }

  /**
   * The height a river leaves a place at, its bank set `aside` tiles out (`bankAside`): inside its
   * channel the bed under its water, level across its middle; beside it the ground falls toward it,
   * steeply further up its valley, and is raised where it lay lower than the water; out at the
   * valley's edge the land's own.
   */
  #carved(h: number, aside: number): number {
    const r = this.#spot.river;
    if (!r.found) return h;
    const u = r.u - aside;
    if (u < 0) {
      // The bed is as deep as it gets across the middle of the channel, by the channel's own line.
      const middle = Math.max(0.01, Math.min(r.half * 0.6, r.half - 0.75));
      return r.level - 0.0006 - Math.max(0, Math.min(1, -r.u / middle)) * 0.004;
    }
    const bank = r.level + 0.00035 * u + 1.2e-5 * u * u;
    const levee = u < 40 ? Math.max(h, r.level + 0.0003 + 0.00012 * u) : h;
    const cut = Math.min(levee, bank);
    const edge = (u - (VALLEY - 40)) / 40;
    return edge <= 0 ? cut : cut + (h - cut) * Math.min(1, edge * edge * (3 - 2 * edge));
  }

  /**
   * One tile's heights, carved by its own river (the nearest among `rivers`, which hold every stretch
   * that may be) beside its own lake (looked up only where `lakes` says one may be near), with its
   * lake and river, into a span at `at`. Where a lake's or the sea's own water stands (`isStill`) no
   * river carves it. Every tile of the land, in a chunk or alone, is worked out by this and nothing else.
   */
  #heightAt(
    sp: Span,
    at: number,
    x: number,
    y: number,
    rivers: readonly number[],
    acrossOf: () => readonly number[],
    lakes: boolean,
  ): void {
    const r = this.#spot.river;
    const lake = this.#lakeAt(sp, at, x, y, lakes);
    const sm = this.#fields.smooth(x, y);
    const h = groundAt(x, y, sm, lake.inside, this.seed);
    const hold = sp.hold[at] ?? 0;
    const shore = this.#shore;
    if (hold > 0) shoreOf(this.#fields, lake, x, y, sm, hold, this.seed, this.#room, shore);
    else [shore.aside, shore.above] = [0, Number.POSITIVE_INFINITY];
    const still = isStill(h, sm, lake, hold, shore.aside);
    const near = rivers.length > 0 && this.waters.nearest(x, y, rivers, r);
    const aside = near ? this.#asideAt(x, y, h, sm, lake, hold, acrossOf) : 0;
    this.#keepIn(sp, at, h, sm, still, near, aside);
  }

  /**
   * Keeps a tile's heights in a span at `at`, its heights before any river carves it `h` and `sm`,
   * whether still water stands on it, and its river (in the spot, where `near`) with its bank set
   * `aside`: carved by the river where no still water stands.
   */
  #keepIn(sp: Span, at: number, h: number, sm: number, still: boolean, near: boolean, aside: number): void {
    const r = this.#spot.river;
    const carves = near && !still;
    sp.still[at] = still ? 1 : 0;
    sp.aside[at] = aside;
    sp.thin[at] = near ? this.#thin : Number.POSITIVE_INFINITY;
    sp.raw[at] = sm;
    sp.heights[at] = carves ? this.#carved(h, aside) : h;
    sp.smooths[at] = carves ? this.#carved(sm, aside) : sm;
    sp.found[at] = near ? 1 : 0;
    // Water by its own heights and waters alone (`waterPart`): its lake's or the sea's own, its river's channel, or carved below the sea.
    sp.wet[at] = still || (near && r.u - aside < 0) || (sp.heights[at] ?? 0) < 0 ? 1 : 0;
    if (!near) return;
    sp.shallow[at] = r.shallow ? 1 : 0;
    [sp.u[at], sp.level[at], sp.half[at], sp.dx[at], sp.dy[at]] = [r.u - aside, r.level, r.half, r.dx, r.dy];
  }

  /** A tile's lake (looked up only where `lakes` says one may be near) and how firmly it holds the tile, kept in a span at `at`; gives back the lake. */
  #lakeAt(sp: Span, at: number, x: number, y: number, lakes: boolean): LakeNear {
    const lake = this.#lake;
    if (lakes) this.waters.lake(x, y, lake);
    else [lake.level, lake.inside] = [Number.NaN, 0];
    const hold = lakes ? lakeHold(lake, x, y, this.seed) : 0;
    [sp.lakeLevel[at], sp.lakeInside[at], sp.hold[at]] = [lake.level, lake.inside, hold];
    return lake;
  }

  /**
   * How far the bank of a tile's river (in the spot) is set aside there (`#bankAside`), its height
   * before any river carves it `h` and its smooth height `sm`, its lake `lake` holding it `hold` firmly
   * with its water's edge in `#shore`;
   * and how wide the land is there between two waters, into `#thin`. Beyond its waves' reach and with
   * no still water near, a river sets its bank nowhere aside, as `#bankAside` would find.
   */
  #asideAt(
    x: number,
    y: number,
    h: number,
    sm: number,
    lake: LakeNear,
    hold: number,
    acrossOf: () => readonly number[],
  ): number {
    const r = this.#spot.river;
    // Still water counts only where it lies across the place from the river, or ahead of it (as at a mouth): not where it lies the river's own side of the place.
    const edge = this.#room.edge;
    const lakeAcross = hold > 0 && stillAcross(edge.gx, edge.gy, r.nx, r.ny) ? this.#shore.above : Infinity;
    const sea = h > SEA_NEAR ? Infinity : seaAbove(this.#fields, x, y, h, sm, lake.inside, r, this.seed, this.#seaRoom);
    const aboveStill = Math.min(lakeAcross, sea);
    this.#thin = Number.POSITIVE_INFINITY;
    return Math.abs(r.u) < bankFar(r.half) || aboveStill < GAP_LEAST ? this.#bankAside(x, y, aboveStill, acrossOf) : 0;
  }

  /**
   * How far the bank of a place's river (in the spot) is set aside there: by its waves (`bankAside`),
   * as freely as the river's turning lets them (`Near.free`); but where the place lies between its
   * river's channel and another on its other side (another river's, or another arm of its own at a
   * bend, `Waters.across`), or still water `aboveStill` tiles from it (a lake's or the sea's), the waves
   * are quieted as the other comes near, and any land between them narrower than `GAP_LEAST` tiles is
   * water. So a mouth opens into its lake or the sea, two channels that meet run together, and no bit
   * of land is cut off between two waters.
   */
  #bankAside(x: number, y: number, aboveStill: number, acrossOf: () => readonly number[]): number {
    const r = this.#spot.river;
    const side = r.dx * r.ny - r.dy * r.nx > 0 ? 1 : 0;
    const wave = bankAside(r.u, x, y, r.nx, r.ny, side, r.half, this.seed);
    // A bank set in (land put into the water) is quieted further off: 7 tiles more.
    const quiet = BANK_QUIET + Math.abs(wave) + (wave < 0 ? 7 : 0);
    // Looked for only within the waves' reach of the channel, beyond which no other water changes the bank; among every stretch that may come within `ACROSS_MOST` of its block, which gives the same answer whatever block it is read in.
    const other =
      Math.abs(r.u) < bankFar(r.half) ? this.waters.across(x, y, acrossOf(), r.nx, r.ny, ACROSS_MOST) : ACROSS_MOST;
    this.#thin = r.u + Math.min(other, aboveStill);
    const gap = Math.max(0, GAP_LEAST - Math.min(other, aboveStill));
    // A bank set out into the land is quieted by a river across it, but not by still water: a bay beside a lake or the sea cuts nothing off.
    return gap + wave * ramp(other, 0, quiet) * (wave > 0 ? 1 : ramp(aboveStill, 0, quiet));
  }

  /**
   * The heights of a box of tiles `side` a side from `x0`, `y0`, into a span, in blocks each with the
   * rivers that may be nearest its tiles (`Waters.candidates`); with `plus`, only of the middle tile
   * and the four beside it, as a tile read alone needs.
   */
  #heightsOf(sp: Span, x0: number, y0: number, side: number, plus: boolean): void {
    sp.side = side;
    const lakes = this.waters.lakeNear(x0, y0, x0 + side, y0 + side);
    for (let by = 0; by < side; by += BLOCK)
      for (let bx = 0; bx < side; bx += BLOCK) {
        const [w, h] = [Math.min(BLOCK, side - bx), Math.min(BLOCK, side - by)];
        const rivers = this.waters.candidates(x0 + bx, y0 + by, w, h);
        let across: readonly number[] | null = null;
        const acrossOf = (): readonly number[] => (across ??= this.waters.within(x0 + bx, y0 + by, w, h, ACROSS_MOST));
        for (let ty = by; ty < by + h; ty++)
          for (let tx = bx; tx < bx + w; tx++)
            if (!plus || tx === 1 || ty === 1)
              this.#heightAt(sp, ty * side + tx, x0 + tx, y0 + ty, rivers, acrossOf, lakes);
      }
  }

  /** And gives back its lake. */
  #keptAt(sp: Span, at: number): LakeNear {
    const r = this.#spot.river;
    r.found = sp.found[at] === 1;
    if (r.found) {
      r.shallow = sp.shallow[at] === 1;
      r.u = sp.u[at] ?? 0;
      r.level = sp.level[at] ?? 0;
      r.half = sp.half[at] ?? 0;
      r.dx = sp.dx[at] ?? 0;
      r.dy = sp.dy[at] ?? 0;
    }
    this.#lakeKept.level = sp.lakeLevel[at] ?? Number.NaN;
    this.#lakeKept.inside = sp.lakeInside[at] ?? 0;
    this.#spot.hold = sp.hold[at] ?? 0;
    this.#spot.still = sp.still[at] === 1;
    this.#spot.aside = sp.aside[at] ?? 0;
    return this.#lakeKept;
  }

  /** Puts in the spot what the tile kept at `at` in a span is to its waters (its river, its lake, and whether it is alone among tiles of the other kind), and gives back its lake. */
  #watersIn(sp: Span, at: number): LakeNear {
    const lake = this.#keptAt(sp, at);
    const alone = loneIn(sp, at);
    this.#spot.alone = alone;
    // A tile alone among water runs as its river's; one alone among land is outside any water.
    const r = this.#spot.river;
    if (alone === ALONE.land && r.found) r.u = Math.min(r.u, -0.01);
    if (alone === ALONE.water) {
      this.#spot.still = false;
      if (r.found) r.u = Math.max(r.u, 0.01);
    }
    return lake;
  }

  /** And gives back its part. */
  #partIn(sp: Span, at: number, x: number, y: number): number {
    const lake = this.#watersIn(sp, at);
    const s = this.#fill(x, y, slopeIn(sp.heights, at, sp.side), slopeIn(sp.smooths, at, sp.side), lake);
    const [, gx, gy] = slopeIn(sp.raw, at, sp.side);
    s.face = this.#faces.at(x, y, sp.raw[at] ?? 0, gx, gy, s.lo[LOW.faceMin] ?? 0, s.lo[LOW.lean] ?? 0);
    return partOf(s, this.seed);
  }

  /**
   * Whether the tile kept at `at` in a span is dry land and no rock face: whether `#partIn` would
   * give it a part other than water, shallows and a rock face, asked by the same two questions
   * `partOf` asks first (`waterPart`, then whether it is a rock face) of the same numbers, and
   * nothing else of the tile worked out: the spot is filled only as far as the first reads it.
   */
  #dryIn(sp: Span, at: number, x: number, y: number): boolean {
    this.#watersIn(sp, at);
    this.#spot.h = sp.heights[at] ?? 0;
    if (waterPart(this.#spot) >= 0) return false;
    const [f, [, gx, gy]] = [this.#fields, slopeIn(sp.raw, at, sp.side)];
    return !this.#faces.at(x, y, sp.raw[at] ?? 0, gx, gy, f.low(x, y, LOW.faceMin), f.low(x, y, LOW.lean));
  }

  /**
   * A tile of the natural land, from its heights in a span: its ground, its more (but its trunk) and
   * how thickly trees stand on it, into `made` and `dense` at `i`. Gives back its part, the spot filled.
   */
  #tile(sp: Span, at: number, x: number, y: number, made: Made, dense: Uint8Array, i: number): number {
    const part = this.#partIn(sp, at, x, y);
    made.ground[i] = this.#groundOf(this.#spot, part);
    writeMore(this.#spot, part, made.more, i * MORE.bytes);
    made.more[i * MORE.bytes + MORE.tree] = 0;
    dense[i] = density(this.#spot);
    return part;
  }

  /** What one thing laid does to one tile of its box: a road laid over water is a bridge or a ford, as it says; wood laid where there was none is thick. */
  #layOn(one: Laid, x: number, y: number, made: Made, dense: Uint8Array, i: number): void {
    const p = this.parts;
    const was = made.ground[i] ?? 0;
    const now = one.over(x, y, was);
    if (now === was) return;
    made.ground[i] = now;
    const m = i * MORE.bytes + MORE.kind;
    const wet = was === p.water || was === p.shallows;
    const { bridge, ford } = MORE.road;
    const crossing = one.bridge === true ? bridge : ford;
    // A road says whether it crosses water there, and nothing else in those bits (a wood's depth).
    if (now === p.road) made.more[m] = wet ? crossing : (made.more[m] ?? 0) & ~(bridge | ford);
    else if (wet) made.more[m] = inField(MORE.cover.meadow, MORE.land.cover);
    if (now === p.wood) dense[i] = Math.max(dense[i] ?? 0, 200);
  }

  /** Whether the tree of a square stands on its foot's tile, kept at `i`: where that tile is wood and its roll is under how thickly trees stand there. If so its trunk is written there. */
  #stand(sx: number, sy: number, made: Made, dense: Uint8Array, i: number): void {
    const t = treeOf(sx, sy, this.seed);
    if (made.ground[i] !== this.parts.wood || t.roll >= (dense[i] ?? 0)) return;
    const { trunk } = MORE;
    const wood = fieldOf(made.more[i * MORE.bytes + MORE.kind] ?? 0, MORE.land.wood);
    made.more[i * MORE.bytes + MORE.tree] =
      trunk.here |
      inField((t.fx & 15) >> 1, trunk.fx) |
      inField((t.fy & 15) >> 1, trunk.fy) |
      (wood === MORE.wood.old && t.lone < 400 ? trunk.great : 0);
  }

  /** Its heights, each tile as `#tile` has it, then what is laid, then the trees whose feet are in it. */
  #make(cx: number, cy: number): Made {
    const n = LAND_CHUNK * LAND_CHUNK;
    const made: Made = { ground: new Uint8Array(n), more: new Uint8Array(n * MORE.bytes) };
    const [x0, y0] = [cx * LAND_CHUNK, cy * LAND_CHUNK];
    // First, as working them out reads the map of the land (`sketch`).
    this.#deposits.ready(x0, y0, x0 + LAND_CHUNK, y0 + LAND_CHUNK);
    const sp = this.#span;
    this.#fields.ready(x0 - 1, y0 - 1, SPAN);
    this.#heightsOf(sp, x0 - 1, y0 - 1, SPAN, false);
    const dense = new Uint8Array(n);
    this.#country.nearIn(x0, y0, x0 + LAND_CHUNK, y0 + LAND_CHUNK);
    for (let ty = 0; ty < LAND_CHUNK; ty++)
      for (let tx = 0; tx < LAND_CHUNK; tx++)
        this.#tile(sp, (ty + 1) * SPAN + tx + 1, x0 + tx, y0 + ty, made, dense, ty * LAND_CHUNK + tx);
    for (const one of this.#laid.get(key(cx, cy)) ?? []) {
      const [ax, ay] = [Math.max(x0, one.x0), Math.max(y0, one.y0)];
      const [bx, by] = [Math.min(x0 + LAND_CHUNK, one.x1), Math.min(y0 + LAND_CHUNK, one.y1)];
      for (let y = ay; y < by; y++)
        for (let x = ax; x < bx; x++) this.#layOn(one, x, y, made, dense, (y - y0) * LAND_CHUNK + (x - x0));
    }
    this.#trees(cx, cy, made, dense);
    return made;
  }

  /** Each as `#stand` has it. */
  #trees(cx: number, cy: number, made: Made, dense: Uint8Array): void {
    const [px0, py0] = [cx * LAND_CHUNK * 16, cy * LAND_CHUNK * 16];
    const size = LAND_CHUNK * 16;
    for (let sy = py0 / TREE_SQUARE; sy < (py0 + size) / TREE_SQUARE; sy++) {
      const [first] = squareAt(px0, sy * TREE_SQUARE, this.seed);
      for (let sx = first; sx <= first + size / TREE_SQUARE; sx++) {
        const t = treeOf(sx, sy, this.seed);
        const [lx, ly] = [(t.fx >> 4) - cx * LAND_CHUNK, (t.fy >> 4) - cy * LAND_CHUNK];
        if (lx >= 0 && ly >= 0 && lx < LAND_CHUNK && ly < LAND_CHUNK)
          this.#stand(sx, sy, made, dense, ly * LAND_CHUNK + lx);
      }
    }
  }

  /** Made if it is not kept. */
  #chunkOf(cx: number, cy: number): Made {
    if (cx < 0 || cy < 0 || cx >= CHUNKS || cy >= CHUNKS) return this.#sea;
    const k = key(cx, cy);
    if (k === this.#lastKey) return this.#last;
    let found = this.#chunks.get(k);
    if (found === undefined) {
      found = this.#make(cx, cy);
      if (this.#chunks.size >= KEPT) {
        // The chunk made longest ago goes: a map keeps its keys in the order they were set.
        const oldest = this.#chunks.keys().next().value;
        if (oldest !== undefined) this.#chunks.delete(oldest);
      }
      this.#chunks.set(k, found);
    }
    this.#lastKey = k;
    this.#last = found;
    return found;
  }

  /**
   * The grounds of a chunk, `LAND_CHUNK` by `LAND_CHUNK`, row by row. The array is the land's own:
   * read it, never write it. A chunk off the region is sea.
   */
  chunk(cx: number, cy: number): Uint8Array {
    return this.#chunkOf(cx, cy).ground;
  }

  /** What the page reads of a chunk's tiles beyond their grounds, `MORE.bytes` a tile, laid out as `MORE` says. The land's own: read it only. */
  more(cx: number, cy: number): Uint8Array {
    return this.#chunkOf(cx, cy).more;
  }

  /** Sea off the region. */
  at(x: number, y: number): number {
    return this.chunk(x >> SHIFT, y >> SHIFT)[(y & (LAND_CHUNK - 1)) * LAND_CHUNK + (x & (LAND_CHUNK - 1))] ?? 0;
  }

  /**
   * The tree whose square a point lies in (pixels of the region), as the land has it: the tile its
   * trunk stands on, and its foot in pixels of the region; null where no tree stands. Trees stand in
   * squares of two tiles, a row of them set aside by its own amount, and a trunk's foot is always
   * well inside its square (`treeOf`): no trunk reaches into another square, two are never nearer
   * than 14 pixels, and the trunk a tile holds is its own square's, so a trunk is solid exactly where
   * it is drawn.
   */
  treeAt(
    x: number,
    y: number,
  ): { readonly tx: number; readonly ty: number; readonly fx: number; readonly fy: number } | null {
    const [sx, sy] = squareAt(x, y, this.seed);
    const t = treeOf(sx, sy, this.seed);
    const [tx, ty] = [t.fx >> 4, t.fy >> 4];
    const more =
      this.more(tx >> SHIFT, ty >> SHIFT)[
        ((ty & (LAND_CHUNK - 1)) * LAND_CHUNK + (tx & (LAND_CHUNK - 1))) * MORE.bytes + MORE.tree
      ] ?? 0;
    return (more & MORE.trunk.here) === 0 ? null : { tx, ty, fx: t.fx, fy: t.fy };
  }

  /** As its chunk would (`#tile`), into `#one`; gives back its part, the spot filled. */
  #readAlone(x: number, y: number): number {
    this.#heightsOf(this.#alone, x - 1, y - 1, 3, true);
    this.#country.nearIn(x, y, x + 1, y + 1);
    return this.#tile(this.#alone, 4, x, y, this.#one, this.#oneDense, 0);
  }

  /**
   * A tile read alone, exactly as its chunk holds it: its ground and its more, with what is laid over
   * it and the trunk that stands on it, into `out`. Off the region, sea.
   */
  read(x: number, y: number, out: Tile): void {
    const [cx, cy] = [x >> SHIFT, y >> SHIFT];
    if (cx < 0 || cy < 0 || cx >= CHUNKS || cy >= CHUNKS) {
      out.ground = this.parts.water;
      out.more.set(this.#sea.more.subarray(0, MORE.bytes));
      return;
    }
    const [one, dense] = [this.#one, this.#oneDense];
    this.#deposits.ready(x, y, x + 1, y + 1);
    this.#readAlone(x, y);
    for (const thing of this.#laid.get(key(cx, cy)) ?? [])
      if (x >= thing.x0 && y >= thing.y0 && x < thing.x1 && y < thing.y1) this.#layOn(thing, x, y, one, dense, 0);
    const square = squareOn(x, y, this.seed);
    if (square !== null) this.#stand(square[0], square[1], one, dense, 0);
    out.ground = one.ground[0] ?? 0;
    out.more.set(one.more);
  }

  /**
   * The parts of the land over a chunk's tiles as the seed alone gives them (`P`), row by row into
   * `out` (`LAND_CHUNK` by `LAND_CHUNK`): without what is laid, without resources, and kept nowhere.
   * They are what its tiles are made from, and owe nothing to the region's towns: for placing them.
   */
  partsOf(cx: number, cy: number, out: Uint8Array): void {
    const [x0, y0] = [cx * LAND_CHUNK, cy * LAND_CHUNK];
    this.#country.nearIn(x0, y0, x0 + LAND_CHUNK, y0 + LAND_CHUNK);
    const sp = this.#span;
    this.#fields.ready(x0 - 1, y0 - 1, SPAN);
    this.#heightsOf(sp, x0 - 1, y0 - 1, SPAN, false);
    for (let ty = 0; ty < LAND_CHUNK; ty++)
      for (let tx = 0; tx < LAND_CHUNK; tx++)
        out[ty * LAND_CHUNK + tx] = this.#partIn(sp, (ty + 1) * SPAN + tx + 1, x0 + tx, y0 + ty);
  }

  /**
   * Whether each tile of a chunk is dry land and no rock face as the seed alone gives it, row by
   * row into `out` (`LAND_CHUNK` by `LAND_CHUNK`, 1 where it is): what `partsOf` says by a part
   * other than water, shallows and a rock face, at less than its cost, for whoever asks nothing
   * else of the tiles (`held.ts`). Without what is laid, and kept nowhere.
   */
  dryOf(cx: number, cy: number, out: Uint8Array): void {
    const [x0, y0, sp] = [cx * LAND_CHUNK, cy * LAND_CHUNK, this.#span];
    this.#fields.ready(x0 - 1, y0 - 1, SPAN);
    this.#heightsOf(sp, x0 - 1, y0 - 1, SPAN, false);
    for (let ty = 0; ty < LAND_CHUNK; ty++)
      for (let tx = 0; tx < LAND_CHUNK; tx++)
        out[ty * LAND_CHUNK + tx] = this.#dryIn(sp, (ty + 1) * SPAN + tx + 1, x0 + tx, y0 + ty) ? 1 : 0;
  }

  /**
   * Whether each tile of a chunk is no rock face as the seed alone gives it, row by row into `out`
   * (`LAND_CHUNK` by `LAND_CHUNK`, 1 where it is none): what `dryOf` says of a chunk no water
   * stands on any tile of (`surelyIn`), at a fraction of its cost (`Faces.none`).
   */
  facesOf(cx: number, cy: number, out: Uint8Array): void {
    this.#faces.none(cx * LAND_CHUNK, cy * LAND_CHUNK, LAND_CHUNK, out);
  }

  /**
   * The part of the land at a tile as the seed alone gives it (`P`), read without what is laid and
   * without resources: for placing towns and laying out roads. It is the part its chunk is made from
   * (`read`). Read a chunk at a time (`partsOf`), the chunks kept a while.
   */
  part(x: number, y: number): number {
    return this.#parts.at(x, y);
  }

  /** The highest and lowest smooth height over a box of tiles, and its steepest slope, by what bounds the land (`Fields.bounds`), into `out`. */
  bounds(x0: number, y0: number, x1: number, y1: number, out: { least: number; steepest: number }): void {
    this.#fields.bounds(x0, y0, x1, y1, out);
  }

  /** Its broad lie and middling hills, without the ground's small rise and fall or any river's valley. */
  smooth(x: number, y: number): number {
    return this.#fields.smooth(x, y);
  }

  /** Cheaper where tiles far apart are asked about. */
  partAlone(x: number, y: number): number {
    return this.#part(x, y);
  }

  /** Read alone, its height into `out`. */
  #part(x: number, y: number, out?: { h: number }): number {
    if (x < 0 || y < 0 || x >= REGION || y >= REGION) return P.water;
    const part = this.#readAlone(x, y);
    if (out !== undefined) out.h = this.#alone.heights[4] ?? 0;
    return part;
  }

  /**
   * The ground at a place as a map draws it, and its height into `out`: from the smooth height
   * alone (not the ground's small rise and fall), so no rock face, no single tree and no resource,
   * and woods by their broad lie, so that a map of the country has no speckle. Cheap enough to read
   * for every texel of a map. It is of the place alone: the same whatever was worked out before it.
   */
  sketch(x: number, y: number, out: { h: number }): number {
    return this.#byPart[this.sketchPart(x, y, out)] ?? 0;
  }

  /** The part of the land at a place as a map draws it (`sketch`, whose ground is this part's own), by its number in `P`, and its height into `out`. Off the region, water, and `out` left as it was. */
  sketchPart(x: number, y: number, out: { h: number }): number {
    if (x < 0 || y < 0 || x >= REGION || y >= REGION) return P.water;
    this.#country.nearIn(x, y, x + 1, y + 1);
    const list = this.waters.near(Math.floor(x / CELL), Math.floor(y / CELL));
    this.#spot.river.found = false;
    const near = list !== undefined && this.waters.nearest(x, y, list, this.#spot.river);
    const lake = this.waters.lake(x, y, noLake());
    const sm = this.#fields.smooth(x, y);
    const hold = lakeHold(lake, x, y, this.seed);
    const still = isStill(sm, sm, lake, hold, 0);
    const h = near && !still ? this.#carved(sm, 0) : sm;
    out.h = h;
    const sp = this.#spot;
    [sp.hold, sp.still, sp.aside, sp.alone] = [hold, still, 0, ALONE.not];
    const s = this.#fill(x, y, [h, 0, 0], [h, 0, 0], lake);
    s.wood = (s.lo[LOW.wood] ?? 0) + 0.065;
    // A map has no rock face: the spot would else still say whatever the last tile worked out was.
    s.face = false;
    s.sketched = true;
    const part = partOf(s, this.seed);
    s.sketched = false;
    return part;
  }

  /** The ground of a tile as the seed alone gives it, without what is laid, and its height into `out`: what its chunk is made from (`read`). */
  natural(x: number, y: number, out?: { h: number }): number {
    if (x < 0 || y < 0 || x >= REGION || y >= REGION) return this.parts.water;
    this.#deposits.ready(x, y, x + 1, y + 1);
    this.#part(x, y, out);
    return this.#one.ground[0] ?? 0;
  }
}
