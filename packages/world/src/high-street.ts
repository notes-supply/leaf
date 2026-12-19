import { fit } from "./lay.ts";
import type { Grown, RegionFile, XY } from "./regions.ts";
import { along, type Edge, edgeLength, type Point, type Town } from "./world.ts";

export interface HighStreet {
  readonly town: Town;
  readonly lanes: readonly Edge[];
}
const xy = (p: Point): XY => [p.x, p.y];
const blend = (a: XY, b: XY, t: number, side: number): XY => {
  const dx = b[0] - a[0],
    dy = b[1] - a[1],
    f = side / (Math.hypot(dx, dy) || 1);
  return [a[0] + t * dx - dy * f, a[1] + t * dy + dx * f];
};

function replace(
  town: Town,
  original: readonly Edge[],
  at: (id: number) => XY | undefined,
  next: () => number,
  put: (n: number, p: XY) => void,
  save: (i: number, e: Edge) => void,
): HighStreet {
  const { square: q, node } = town,
    centre = at(node);
  const x = q.x + q.w / 2,
    y = q.y + q.h / 2;
  const border = (n: number) => {
    const p = at(n);
    return p && Math.abs(Math.max(Math.abs(p[0] - x) - q.w / 2, Math.abs(p[1] - y) - q.h / 2) - 11) < 0.01;
  };
  const joined = original.flatMap((e, i) => (e.kind === "lane" && border(e.a) && border(e.b) ? [i] : []));
  const lanes: Edge[] = [];
  if (!centre || !joined.length) return { town, lanes };
  const link = (i: number, a: number, b: number, waypoints: XY[], kind: Edge["kind"] = "lane") => {
    const from = at(a),
      to = at(b);
    if (!from || !to) throw Error("Town approach without an endpoint");
    const e = { a, b, kind, pieces: fit([from, ...waypoints, to], [1.3, 9]) };
    save(i, e);
    lanes.push(e);
  };
  const entries = new Set(joined.map((i) => original[i]?.a));
  const extra = [];
  const junctions = [];
  for (const i of joined) {
    const gate = original[i]?.a;
    if (gate === undefined) continue;
    const start = at(gate);
    if (!start) continue;
    const lead = original.findIndex(
      (e) =>
        e.a === gate &&
        e.kind === "lane" &&
        !entries.has(e.b) &&
        original.some((r) => r.a === node && r.kind === "square" && r.b === e.b),
    );
    const mouth = original[lead]?.b;
    const end = mouth !== undefined ? at(mouth) : undefined;
    if (mouth === undefined || !end) {
      extra.push({ gate, start, i });
      continue;
    }
    const through = original.findIndex((e) => e.a === node && e.b === mouth && e.kind === "square");
    const turn = Math.sin(town.id * 51.19 + gate * 1.7);
    const mid = next(),
      bend = 1.6 * turn;
    put(mid, blend(start, end, 0.5, bend));
    const tangent = blend(start, end, 0.45, bend),
      on = blend(start, end, 0.55, bend);
    link(i, gate, mid, [blend(start, end, 0.18, 0), tangent]);
    link(lead, mid, mouth, [on, blend(start, end, 0.85, 0)]);
    link(through, node, mouth, [blend(centre, end, 0.54, 0.48 * turn)], "square");
    if (Math.abs(end[0] - x) > 1) junctions.push({ mouth, end });
  }
  for (const { gate, start, i } of extra) {
    const candidates = junctions.toSorted((a, b) => Math.abs(a.end[0] - start[0]) - Math.abs(b.end[0] - start[0]));
    const fork = candidates[0];
    if (!fork) throw Error("Town without a through street");
    const side = Math.sign(fork.end[0] - x);
    const { end } = fork;
    if (town.kind === "capital") {
      const by = (across: number, down: number): XY => [x + side * across, y + down];
      link(i, gate, fork.mouth, [
        [start[0], start[1] + 1],
        by(16, -19.75),
        by(20.25, -17),
        by(22.5, -9),
        by(23.5, -2),
        by(19.5, 2.1),
        by(14, -0.5),
        by(14, 2.5),
      ]);
      continue;
    }
    const v = y - q.h / 2;
    link(i, gate, fork.mouth, [
      [start[0], start[1] + 2.5],
      [x + side * 8, v - 5],
      [end[0] + side * 1.25, v + 1],
      [end[0], end[1] - 2],
    ]);
  }
  return { town, lanes };
}

export function throughTowns(world: Grown): Grown {
  const nodes = [...world.nodes],
    edges = [...world.edges];
  const at = (n: number) => {
    const p = nodes[n];
    return p && xy(p);
  };
  const highStreets = world.towns.map((t) =>
    replace(
      t,
      world.edges,
      at,
      () => nodes.length,
      (n, [x, y]) => {
        nodes[n] = { x, y };
      },
      (i, e) => {
        edges[i] = e;
      },
    ),
  );
  return { ...world, nodes, edges, highStreets, freight: world };
}

export function approachRoads(file: RegionFile, town: Town): HighStreet {
  const nodes = [...file.nodes];
  const base = file.from.nodes;
  return replace(
    town,
    file.edges,
    (n) => nodes[n - base],
    () => base + nodes.length,
    (n, p) => {
      nodes[n - base] = p;
    },
    () => {},
  );
}

export function trace(street: HighStreet, visit: (x: number, y: number, d: number, through: boolean) => void) {
  for (const lane of street.lanes) {
    const length = edgeLength(lane);
    for (let i = 0; i <= Math.ceil(length * 3); i++) {
      const p = along(lane, i / 3);
      for (let y = Math.floor(p.y - 2); y <= p.y + 2; y++)
        for (let x = Math.floor(p.x - 2); x <= p.x + 2; x++) {
          const d = Math.hypot(x + 0.5 - p.x, y + 0.5 - p.y);
          if (d <= 2.25) visit(x, y, d, lane.kind !== "square");
        }
    }
  }
}
