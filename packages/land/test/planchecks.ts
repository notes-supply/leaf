import { P } from "../src/cover.ts";
import { tilesNear } from "../src/dry.ts";
import { type Region } from "../src/game.ts";
import { cheapestWays, type Lane, LANE_COVER, STRETCHES_MOST } from "../src/lanes.ts";
import { apart } from "../src/noise.ts";
/**
 * How sound a region's plan is, its faults looked for tile by tile and counted, for the tests: towns placed and spaced, every town joined
 * to the metropolis by road, roads and lanes over dry ground but where they cross on a bridge or at a
 * ford, and parcels that never overlap, lie on no road, water, rock face or town's own ground, and
 * have what their kind needs and every hole wholly inside them that is land they may hold, with a
 * gate and a way to the town's square; a town's lanes a tree with
 * a gate at every end, and no more of them than `STRETCHES_MOST` for each parcel (`treeFaults`).
 * Each fault is a sentence. And what a town's lanes come to, counted (`laneCounts`).
 */
import { type Cut, giveHoles, groundsOf, homeFaults, type Needs, type Parcel } from "../src/parcels.ts";
import type { Plan, TownPart } from "../src/plan.ts";
import { BRIDGE_MOST, type Road, ROAD_COVER } from "../src/roads.ts";
import { SPACING, TOWNS_LEAST, TOWNS_MOST } from "../src/towns.ts";
import { WIDE } from "../src/wide.ts";

/** The towns' faults: too few or too many smaller towns, or two nearer than `SPACING`. */
export function townFaults(plan: Plan): string[] {
  const faults: string[] = [];
  const small = plan.towns.length - 1;
  if (small < TOWNS_LEAST || small > TOWNS_MOST) faults.push(`${small} smaller towns`);
  for (const a of plan.towns.slice(1))
    for (const b of plan.towns.slice(a.id + 1))
      if (apart(a.x - b.x, a.y - b.y) < SPACING)
        faults.push(`towns ${a.id} and ${b.id} are ${Math.round(apart(a.x - b.x, a.y - b.y))} tiles apart`);
  return faults;
}

/** Each a sentence. */
export function joinFaults(plan: Plan): string[] {
  const reached = new Set([0]);
  for (let grew = true; grew;) {
    grew = false;
    for (const r of plan.roads)
      if (reached.has(r.from) !== reached.has(r.to)) {
        reached.add(r.from);
        reached.add(r.to);
        grew = true;
      }
  }
  return plan.towns.filter((t) => !reached.has(t.id)).map((t) => `town ${t.id} is not joined to the metropolis`);
}

/** How many tiles of water a bridge from point `k` of a road to the next crosses along its line, the first wet tile to the last. */
function wetRun(region: Region, a: { x: number; y: number }, b: { x: number; y: number }): number {
  const long = Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y));
  let [first, last] = [-1, -1];
  for (let d = 0; d <= long; d++) {
    const t = long === 0 ? 0 : d / long;
    const part = region.land.part(Math.round(a.x + (b.x - a.x) * t), Math.round(a.y + (b.y - a.y) * t));
    if (part === P.water || part === P.shallows) {
      if (first < 0) first = d;
      last = d;
    }
  }
  return first < 0 ? 0 : last - first + 1;
}

/** A road's ends' faults: one not at the town it joins. */
function endFaults(region: Region, road: Road): string[] {
  const faults: string[] = [];
  const [from, to] = [region.layout.towns[road.from], region.layout.towns[road.to]];
  const [first, last] = [road.points[0], road.points.at(-1)];
  if (from === undefined || first === undefined || first.x !== from.x || first.y !== from.y)
    faults.push(`road ${road.id} does not start at its town`);
  if (to === undefined || last === undefined || last.x !== to.x || last.y !== to.y)
    faults.push(`road ${road.id} does not reach its town`);
  return faults;
}

/** A bridge's faults, from a road's point `k` to the next: not straight across, or longer than `BRIDGE_MOST`. */
function bridgeFaults(region: Region, road: Road, k: number): string[] {
  const [a, b] = [road.points[k] ?? { x: 0, y: 0 }, road.points[k + 1] ?? { x: 0, y: 0 }];
  const faults: string[] = [];
  if (a.x !== b.x && a.y !== b.y) faults.push(`road ${road.id}: a bridge at point ${k} not straight across`);
  if (wetRun(region, a, b) > BRIDGE_MOST) faults.push(`road ${road.id}: a bridge of ${wetRun(region, a, b)} tiles`);
  return faults;
}

/** One stride's faults, from a road's point `k` to the next, crossing as `kind` says where it does. */
function strideFaults(region: Region, road: Road, k: number, kind: "bridge" | "ford" | undefined): string[] {
  const { land } = region;
  const p = land.parts;
  const faults: string[] = [];
  const [a, b] = [road.points[k] ?? { x: 0, y: 0 }, road.points[k + 1] ?? { x: 0, y: 0 }];
  if (kind === "bridge") faults.push(...bridgeFaults(region, road, k));
  for (const [x, y] of tilesNear(a.x, a.y, b.x, b.y, ROAD_COVER)) {
    const part = land.part(x, y);
    if (part === P.face) faults.push(`road ${road.id}: a rock face at ${x},${y}`);
    else if (part === P.water && kind !== "bridge") faults.push(`road ${road.id}: deep water at ${x},${y}`);
    else if (part === P.shallows && kind === undefined)
      faults.push(`road ${road.id}: shallows at ${x},${y} with no ford`);
  }
  for (const [x, y] of tilesNear(a.x, a.y, b.x, b.y, 0.5))
    if (land.at(x, y) !== p.road) faults.push(`road ${road.id}: ${x},${y} under its line is not road`);
  return faults;
}

/**
 * A road's faults, tile by tile at its walking width: a tile of deep water where it is no bridge, a
 * rock face anywhere, a bridge not straight along a row or a column or longer than `BRIDGE_MOST`,
 * shallows where it is neither a bridge nor a ford, a tile under its line that is not road ground,
 * and an end that is not at its town. Given `near`, only the strides within its reach of its place
 * are looked at, and every crossing.
 */
export function roadFaults(
  region: Region,
  road: Road,
  near?: { readonly x: number; readonly y: number; readonly r: number },
): string[] {
  const crossing = new Map(road.crossings.map((c) => [c.from, c.kind]));
  const faults = endFaults(region, road);
  // With `near`, the strides within its reach are looked at and every crossing anywhere: the gate's cheaper look.
  const within = (k: number): boolean => {
    if (near === undefined || crossing.has(k)) return true;
    const a = road.points[k] ?? near;
    return apart(a.x - near.x, a.y - near.y) <= near.r;
  };
  for (let k = 0; k + 1 < road.points.length; k++)
    if (within(k)) faults.push(...strideFaults(region, road, k, crossing.get(k)));
  return faults;
}

/** A lane's faults, tile by tile at its walking width: water or a rock face anywhere (lanes cross no water), or a tile under its line that is not road ground. */
export function laneFaults(region: Region, lane: Lane): string[] {
  const { land } = region;
  const faults: string[] = [];
  for (let k = 0; k + 1 < lane.points.length; k++) {
    const [a, b] = [lane.points[k] ?? { x: 0, y: 0 }, lane.points[k + 1] ?? { x: 0, y: 0 }];
    for (const [x, y] of tilesNear(a.x, a.y, b.x, b.y, LANE_COVER)) {
      const part = land.part(x, y);
      if (part === P.water || part === P.shallows || part === P.face)
        faults.push(`lane ${lane.id}: ${x},${y} is not dry land`);
    }
    for (const [x, y] of tilesNear(a.x, a.y, b.x, b.y, 0.5))
      if (land.at(x, y) !== land.parts.road) faults.push(`lane ${lane.id}: ${x},${y} under its line is not road`);
  }
  return faults;
}

/** Whether two parcels' outlines share a tile: whether any run of the one, where their boxes meet, lies over a run of the other. */
function overlap(a: Cut, b: Cut): boolean {
  const [p, q] = [a.parcel, b.parcel];
  const meet = {
    x0: Math.max(p.x, q.x) - p.x,
    y0: Math.max(p.y, q.y) - p.y,
    x1: Math.min(p.x + p.w, q.x + q.w) - p.x,
    y1: Math.min(p.y + p.h, q.y + q.h) - p.y,
  };
  let shared = false;
  const [dx, dy] = [p.x - q.x, p.y - q.y];
  a.outline.walk((ly, x0, x1) => {
    if (shared) return;
    const there = { x0: x0 + dx, y0: ly + dy, x1: x1 + dx, y1: ly + dy + 1 };
    b.outline.walk(() => void (shared = true), there);
  }, meet);
  return shared;
}

/** A parcel's faults of its box and outline: a box not on multiples of 16 or over three times its area, a tile of its outline that is water, shallows, a rock face or road or on a town's own ground, and an area other than its outline's. */
function shapeFaults(region: Region, cut: Cut): string[] {
  const { land, layout } = region;
  const p = land.parts;
  const c = cut.parcel;
  const faults: string[] = [];
  if (c.x % 16 !== 0 || c.y % 16 !== 0 || c.w % 16 !== 0 || c.h % 16 !== 0 || c.w * c.h > c.area * 3)
    faults.push(`parcel ${c.n}: its box ${c.x},${c.y} ${c.w}x${c.h}`);
  let area = 0;
  // Only the towns whose own ground could reach the parcel's box are asked of each tile.
  const near = layout.towns.filter(
    (t) => apart(Math.max(c.x - t.x, 0, t.x - c.x - c.w), Math.max(c.y - t.y, 0, t.y - c.y - c.h)) < t.ground,
  );
  cut.outline.walk((ly, x0, x1) => {
    for (let lx = x0; lx < x1; lx++) {
      area++;
      const [x, y] = [c.x + lx, c.y + ly];
      const g = land.at(x, y);
      if (g === p.water || g === p.shallows || g === p.face || g === p.road)
        faults.push(`parcel ${c.n}: ${x},${y} is not its own ground`);
      if (near.some((t) => apart(x - t.x, y - t.y) < t.ground))
        faults.push(`parcel ${c.n}: ${x},${y} is a town's own ground`);
    }
  });
  if (area !== c.area) faults.push(`parcel ${c.n}: its outline holds ${area} tiles, not ${c.area}`);
  return faults;
}

/** Each a sentence. */
export function overlaps(cuts: readonly Cut[]): string[] {
  const faults: string[] = [];
  for (const [n, cut] of cuts.entries())
    for (const other of cuts.slice(n + 1)) {
      const [c, o] = [cut.parcel, other.parcel];
      if (c.x < o.x + o.w && o.x < c.x + c.w && c.y < o.y + o.h && o.y < c.y + c.h && overlap(cut, other))
        faults.push(`parcels ${c.n} and ${o.n} overlap`);
    }
  return faults;
}

/** A parcel of the country's holes that were not given to it and could be (`giveHoles`): a sentence where there are any. A home parcel's are among its own faults (`homeFaults`). */
function wideHoleFaults(region: Region, cut: Cut): string[] {
  const c = cut.parcel;
  if (c.kind === "home") return [];
  const grounds = groundsOf(region.land, c.x, c.y, c.w, c.h);
  const rule = { most: WIDE[c.kind].most, parts: region.land.parts, needs: null };
  const { given } = giveHoles(cut.outline.box(), grounds, c.w, c.h, c.area, rule);
  return given > 0 ? [`parcel ${c.n}: ${given} holes wholly inside it that are land it may hold`] : [];
}

/**
 * Parcels' faults: two whose outlines share a tile; each one's box and outline (`shapeFaults`); a
 * hole wholly inside one that is land it may hold and was not given to it; and for a home parcel,
 * further from its town than its home parcels reach, without what a home needs (`homeFaults`), or
 * without a gate beside road ground on its outline and a way from it.
 */
export function parcelFaults(region: Region, cuts: readonly Cut[], needs: Needs): string[] {
  const faults = overlaps(cuts);
  for (const cut of cuts) {
    faults.push(...shapeFaults(region, cut), ...wideHoleFaults(region, cut));
    if (cut.parcel.kind === "home") faults.push(...homeParcelFaults(region, cut, needs));
  }
  return faults;
}

/** A home parcel's own faults: its town's reach, what a home needs, its gate and its way. */
function homeParcelFaults(region: Region, cut: Cut, needs: Needs): string[] {
  const c = cut.parcel;
  const town = region.layout.towns[c.town];
  const faults = homeFaults(region.land, cut, needs).map((f) => `parcel ${c.n}: ${f}`);
  if (town === undefined) return [...faults, `parcel ${c.n}: no town ${c.town}`];
  if (beyondReach(cut, town)) return [...faults, `parcel ${c.n}: beyond its town's home parcels' reach`];
  const gate = c.gate;
  const road = region.land.parts.road;
  if (gate === null) return [...faults, `parcel ${c.n}: no gate`];
  if (!cut.outline.has(gate.x - c.x, gate.y - c.y)) faults.push(`parcel ${c.n}: its gate is not on its outline`);
  const beside = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ].some(([dx = 0, dy = 0]) => region.land.at(gate.x + dx, gate.y + dy) === road);
  if (!beside) faults.push(`parcel ${c.n}: its gate is not beside a lane or a road`);
  faults.push(...wayFaults(region, cut));
  return faults;
}

/** Whether any tile of a home parcel lies further from its town than the town's home parcels reach: the ends of its runs are its tiles furthest along each row. */
function beyondReach(cut: Cut, town: { readonly x: number; readonly y: number; readonly home: number }): boolean {
  const c = cut.parcel;
  let beyond = false;
  cut.outline.walk((ly, x0, x1) => {
    const far = Math.max(Math.abs(c.x + x0 - town.x), Math.abs(c.x + x1 - 1 - town.x));
    beyond ||= apart(far, c.y + ly - town.y) > town.home;
  });
  return beyond;
}

/** A gate's way's faults: stretches that do not follow on from each other, the first not the lane its gate is on, the last not reaching the town's square, or a length below 0. */
function wayFaults(region: Region, cut: Cut): string[] {
  const c = cut.parcel;
  const part = region.layout.townPartKnown(c.town);
  if (part === undefined) return [`parcel ${c.n}: its town's part is not known`];
  const first = c.way[0];
  if (first === undefined || first.on !== "lane") return [`parcel ${c.n}: its way does not start on a lane`];
  const faults: string[] = [];
  const gateLane = part.lanes[first.id];
  if (gateLane === undefined || !nearLine(gateLane.points, c.gate ?? { x: 0, y: 0 }, 3.5))
    faults.push(`parcel ${c.n}: its gate is not on its way's first lane`);
  for (let k = 0; k + 1 < c.way.length; k++) faults.push(...linkFaults(part.lanes, c, k));
  faults.push(...lastFaults(region, part.lanes, c));
  if (c.way.some((s) => !(s.length >= 0))) faults.push(`parcel ${c.n}: a stretch of its way has no length`);
  return faults;
}

/** Whether stretch `k` of a parcel's way leads to the next: a lane to the lane or road it branches from. */
function linkFaults(lanes: readonly Lane[], c: Parcel, k: number): string[] {
  const [s, t] = [c.way[k], c.way[k + 1]];
  const lane = s === undefined ? undefined : lanes[s.id];
  if (lane === undefined || t === undefined) return [];
  if (t.on === "lane" && lane.toLane !== t.id)
    return [`parcel ${c.n}: its way's lane ${lane.id} does not lead to lane ${t.id}`];
  if (t.on === "road" && lane.toRoad !== t.id)
    return [`parcel ${c.n}: its way's lane ${lane.id} does not lead to road ${t.id}`];
  return [];
}

/** Whether the last stretch of a parcel's way reaches its town's square: a lane that branches from nothing (it starts at the square), or a road with an end at the town. */
function lastFaults(region: Region, lanes: readonly Lane[], c: Parcel): string[] {
  const last = c.way.at(-1);
  if (last === undefined) return [];
  if (last.on === "lane") {
    const lane = lanes[last.id];
    return lane !== undefined && (lane.toRoad >= 0 || lane.toLane >= 0) ? [`parcel ${c.n}: its way stops short`] : [];
  }
  const road = region.layout.roads[last.id];
  return road === undefined || (road.from !== c.town && road.to !== c.town)
    ? [`parcel ${c.n}: its way's road does not reach its town`]
    : [];
}

function nearLine(points: readonly { x: number; y: number }[], at: { x: number; y: number }, reach: number): boolean {
  for (let k = 0; k + 1 < points.length; k++) {
    const [a, b] = [points[k] ?? at, points[k + 1] ?? at];
    for (const [x, y] of tilesNear(a.x, a.y, b.x, b.y, reach)) if (x === at.x && y === at.y) return true;
  }
  return false;
}

/** How many gates are on each of a town's lanes, by the lane's number: the parcels whose way starts on it. */
function gatesOn(part: TownPart): number[] {
  const gates = part.lanes.map(() => 0);
  for (const { parcel } of part.cuts) {
    const first = parcel.way[0];
    if (first !== undefined && first.on === "lane" && first.id < gates.length)
      gates[first.id] = (gates[first.id] ?? 0) + 1;
  }
  return gates;
}

/**
 * The faults of a town's lanes as a tree: a lane whose number is not its place among them; one that
 * leads to a lane that is not there, or round to itself; one that ends with no gate on it (no lane
 * branches from it and no parcel's way starts on it); and more stretches of lane than
 * `STRETCHES_MOST` for each home parcel. Each a sentence that begins with "lanes".
 */
export function treeFaults(part: TownPart): string[] {
  const { lanes, cuts, town } = part;
  const faults: string[] = [];
  const gates = gatesOn(part);
  const branches = lanes.map(() => 0);
  lanes.forEach((lane, n) => {
    if (lane.id !== n) faults.push(`lanes of town ${town}: lane ${lane.id} is at place ${n}`);
    if (lane.toLane < 0) return;
    if (lanes[lane.toLane] === undefined) faults.push(`lanes of town ${town}: lane ${lane.id} leads to no lane`);
    else branches[lane.toLane] = (branches[lane.toLane] ?? 0) + 1;
    let at: Lane | undefined = lane;
    for (let steps = 0; at !== undefined && at.toLane >= 0; steps++) {
      if (steps > lanes.length) {
        faults.push(`lanes of town ${town}: lane ${lane.id} leads round to itself`);
        break;
      }
      at = lanes[at.toLane];
    }
  });
  lanes.forEach((lane, n) => {
    if (branches[n] === 0 && gates[n] === 0) faults.push(`lanes of town ${town}: lane ${lane.id} ends at no gate`);
  });
  if (lanes.length > STRETCHES_MOST * cuts.length)
    faults.push(`lanes of town ${town}: ${lanes.length} stretches for ${cuts.length} parcels`);
  return faults;
}

export interface LaneCounts {
  readonly stretches: number;
  readonly parcels: number;
  /** How many stretches have no gate on them, one, and two or more; and how many the median stretch has. */
  readonly byGates: readonly [number, number, number];
  readonly medianGates: number;
  /** A gate's way to the square against the cheapest way there along cell edges and roads: the median of the town's gates, the worst, and every gate whose way is over `FAR_WAY` times the cheapest. */
  readonly wayMedian: number;
  readonly wayWorst: number;
  readonly far: readonly FarGate[];
}

/** A gate far from its town's square by its lanes: its parcel, where it is, how far by its way, and how many times the cheapest way that is. */
export interface FarGate {
  readonly parcel: number;
  readonly x: number;
  readonly y: number;
  readonly way: number;
  readonly ratio: number;
}

/** Before the check says where it is. */
export const FAR_WAY = 2.5;

/** The upper of the two middle ones where they are even in number; 0 of none. */
const median = (values: readonly number[]): number => values.toSorted((a, b) => a - b)[values.length >> 1] ?? 0;

/**
 * What a town's lanes come to (`LaneCounts`). The cheapest way from a gate is from the nearer end of
 * the stretch its gate is on, along dry cell edges to a corner that may join a road and on by the
 * road (`cheapestWays`), with the straight way from the gate to that end.
 */
export function laneCounts(region: Region, part: TownPart): LaneCounts {
  const town = region.layout.towns[part.town];
  const cheapest = town === undefined ? undefined : cheapestWays(region.land, town, region.layout.roads);
  const gates = gatesOn(part);
  const far: FarGate[] = [];
  const ratios: number[] = [];
  for (const { parcel } of part.cuts) {
    const lane = part.lanes[parcel.way[0]?.id ?? -1];
    const gate = parcel.gate;
    if (lane === undefined || gate === null || cheapest === undefined) continue;
    const ends = [lane.points[0], lane.points.at(-1)].flatMap((p) => (p === undefined ? [] : [p]));
    const least = Math.min(...ends.map((p) => cheapest(p) + apart(p.x - gate.x, p.y - gate.y)));
    const way = parcel.way.reduce((sum, s) => sum + s.length, 0);
    const ratio = way / least;
    if (!Number.isFinite(least) || !(ratio >= 0)) continue;
    ratios.push(ratio);
    if (ratio > FAR_WAY) far.push({ parcel: parcel.n, x: gate.x, y: gate.y, way, ratio });
  }
  return {
    stretches: part.lanes.length,
    parcels: part.cuts.length,
    byGates: [
      gates.filter((n) => n === 0).length,
      gates.filter((n) => n === 1).length,
      gates.filter((n) => n > 1).length,
    ],
    medianGates: median(gates),
    wayMedian: median(ratios),
    wayWorst: Math.max(0, ...ratios),
    far,
  };
}

/** Every fault of a town's part: its lanes', tile by tile and as a tree, and its parcels'. */
export const townPartFaults = (region: Region, part: TownPart, needs: Needs): string[] => [
  ...part.lanes.flatMap((lane) => laneFaults(region, lane)),
  ...treeFaults(part),
  ...parcelFaults(region, part.cuts, needs),
];
