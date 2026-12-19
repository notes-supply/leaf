import type { Solid } from "@sequoia-leaf/factory";
import { along, edgeLength, pieceLength, type Point, route, type World } from "@sequoia-leaf/world";

import { type Crossing, islandAt } from "./crossings.ts";
import { type Clearing, near } from "./range.ts";
import { Roadbed } from "./roadbed.ts";
import type { Streets } from "./walk.ts";

const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const feet = (p: Point) => ({ x: p.x * 16, y: p.y * 16 });

/** Let the same cart roads carry walkers across a river or round the back of an estate.
 * Endpoints at private gates aren't junctions. Keep the last leg short enough for the
 * walker's ordinary, sliced search, including on a country phone. */
export class Trails {
  readonly roads: World;
  readonly #bridges: readonly Crossing[];
  readonly #streets: Streets;
  readonly bed: Roadbed;
  readonly #gates: { at: Point; id: number }[] = [];
  readonly #junctions: { at: Point; id: number }[] = [];
  constructor(roads: World, streets: Streets, bridges: readonly Crossing[] = []) {
    this.#bridges = bridges;
    this.#streets = streets;
    this.roads = roads;
    this.bed = new Roadbed(roads, bridges);
    const gates = new Set(roads.sites.map((s) => s.node));
    roads.nodes.forEach((p, id) => {
      (gates.has(id) ? this.#gates : this.#junctions).push({ at: feet(p), id });
    });
  }

  closest(p: Point) {
    let best;
    let d = Infinity;
    for (const node of this.#junctions) {
      const n = dist(p, node.at);
      if (n < d) {
        d = n;
        best = node;
      }
    }
    return best;
  }
  #separated(a: Point, b: Point) {
    const n = Math.min(512, Math.ceil(dist(a, b) / 16));
    for (let i = 1; i < n; i++) {
      const t = i / n;
      const why = this.#streets.footing(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t);
      if (why === "bank" || why === "estate") return true;
    }
    return false;
  }
  /** A gate has its own spur. Its junction can be hundreds of tiles away
   * and the nearest crossing can be across a river. Follow that spur first. */
  #join(p: Point) {
    const gate = this.#gates.find((g) => dist(p, g.at) < 16 * 12);
    const first = this.closest(p);
    if (gate && (!first || dist(p, gate.at) < dist(p, first.at))) return gate;
    if (!first || !this.#separated(p, first.at)) return first;
    const nearest = this.#junctions.map((node) => ({ node, d: dist(p, node.at) })).toSorted((a, b) => a.d - b.d);
    const tried = new Map<number, number>();
    for (const { node } of nearest) {
      const bearing = Math.round((Math.atan2(node.at.y - p.y, node.at.x - p.x) * 6) / Math.PI);
      const n = tried.get(bearing) ?? 0;
      if (n >= 2) continue;
      tried.set(bearing, n + 1);
      if (node !== first && !this.#separated(p, node.at)) return node;
    }
    return first;
  }
  way(from: Point, to: Point): Point[] {
    const a = islandAt(this.#bridges, from),
      b = islandAt(this.#bridges, to);
    if (a && a === b) return [to];
    const path = this.#mainland(a ? feet(a.land) : from, b ? feet(b.land) : to);
    if (a) path.unshift(feet(a.isle), feet(a.land));
    if (b) path.push(feet(b.isle), to);
    return path;
  }
  #mainland(from: Point, to: Point): Point[] {
    const local = dist(from, to) < 120 * 16 && !this.#separated(from, to);
    if (local && !this.bed.covers(from.x / 16, from.y / 16)) return [to];
    const a = this.#join(from),
      b = this.#join(to);
    if (!a || !b) return [to];
    if (local && (dist(from, a.at) > 2 * 16 || dist(to, b.at) > 3 * 16)) return [to];
    if (a === b) return this.#separated(from, to) ? [a.at, to] : [to];
    const edges = route(this.roads, a.id, b.id);
    if (!edges) return [to];
    const stops: Point[] = [];
    const add = (p: Point) => {
      if (dist(p, stops.at(-1) ?? from) > 2 * 16) stops.push(p);
    };
    add(a.at);
    let at = a.id;
    for (const index of edges) {
      const edge = this.roads.edges[index];
      if (!edge) continue;
      const length = edgeLength(edge);
      const forward = edge.a === at;
      let d = 0;
      for (const piece of forward ? edge.pieces : edge.pieces.toReversed()) {
        const lengthHere = pieceLength(piece);
        const stride = "arc" in piece ? Math.min(7, Math.sqrt(piece.arc[2] * 2)) : 42;
        const n = Math.ceil(lengthHere / stride);
        for (let i = 1; i <= n; i++) {
          const by = d + (lengthHere * i) / n;
          add(feet(along(edge, forward ? by : length - by)));
        }
        d += lengthHere;
      }
      at = at === edge.a ? edge.b : edge.a;
    }
    while (stops.length && dist(stops.at(-1) ?? to, to) < 4 * 16) stops.pop();
    stops.push(to);
    return stops;
  }
}

/** A trip to a sign, gate or shop never opts somebody into a fight. Steer freely
 * across a boundary or deliberately tap inside it to take part. */
export function safeWay(solid: Solid, places: readonly Clearing[], from: Point, to: Point): Solid {
  const start = near(places, from, 6),
    end = near(places, to);
  const avoid = places.filter((p) => p !== start && p !== end);
  if (!avoid.length) return solid;
  return { version: () => solid.version(), at: (x, y) => solid.at(x, y) ?? (near(avoid, { x, y }, 3) ? "wall" : null) };
}
