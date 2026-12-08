// Makes the country once: data/world.json, data/ground.png and data/height.png. Towns, river and roads are
// laid out by hand below; noise only dresses the ground. Same output every run. bun run make
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { deflateSync } from "node:zlib";

import {
  type Edge,
  type EdgeKind,
  type Ground,
  GROUNDS,
  HEIGHT_STEP,
  MIN_RADIUS,
  type Piece,
  SITE,
  type Site,
  SIZE,
  type Town,
  type TownKind,
  WIDTH,
  type WorldFile,
} from "../src/world.ts";

type XY = readonly [number, number];
const O: XY = [0, 0];
const G = (g: Ground): number => GROUNDS.indexOf(g);

// Towns: `k` columns of sites each side of the avenue, `north` and `south` lanes, a street between every three columns.
const TOWNS: readonly { name: string; kind: TownKind; at: XY; k: number; north: number; south: number; square: XY }[] =
  [
    { name: "Guild Town", kind: "capital", at: [2048, 2160], k: 5, north: 5, south: 4, square: [96, 72] },
    { name: "Elmwood", kind: "wood-edge", at: [1850, 540], k: 3, north: 1, south: 1, square: [40, 30] },
    { name: "Willowford", kind: "crossing", at: [2048, 3720], k: 3, north: 1, south: 1, square: [40, 30] },
    { name: "Broadfield", kind: "open", at: [3500, 2160], k: 3, north: 1, south: 1, square: [40, 30] },
    { name: "Cornton", kind: "open", at: [560, 2160], k: 3, north: 1, south: 1, square: [40, 30] },
    { name: "Stonecrag", kind: "hills", at: [560, 700], k: 3, north: 1, south: 1, square: [40, 30] },
    { name: "Herringmouth", kind: "harbour", at: [3260, 640], k: 3, north: 1, south: 1, square: [40, 30] },
  ];
const BLOCK = 3;
const COLUMN = SITE.w + 4;
const LANE_GAP = 2 * SITE.h + 13; // two rows of sites back to back, a lane between
/** Sites a town keeps as outposts (the last laid out); the capital keeps none. */
const OUTPOSTS = 4;
// Roads between towns' ends (N, S, E, W), through corners each rounded at its radius; each leaves and arrives in line with its street.
const ROADS: readonly (readonly [string, readonly number[], number, string])[] = [
  ["Guild Town N", [2048, 930, 1850, 850], 50, "Elmwood S"],
  ["Guild Town S", [], 0, "Willowford N"],
  ["Guild Town E", [], 0, "Broadfield W"],
  ["Guild Town W", [], 0, "Cornton E"],
  ["Cornton N", [560, 1700, 660, 1500, 660, 1200, 560, 1000], 150, "Stonecrag S"],
  ["Stonecrag E", [1100, 700, 1300, 540], 100, "Elmwood W"],
  ["Elmwood E", [2420, 540, 2660, 640], 150, "Herringmouth W"],
  ["Broadfield N", [3500, 1700, 3260, 1300], 150, "Herringmouth S"],
  ["Herringmouth E", [], 0, "Herringmouth quay"],
];
const pairs = (flat: readonly number[]): XY[] =>
  Array.from({ length: flat.length / 2 }, (_, i) => [flat[2 * i] ?? 0, flat[2 * i + 1] ?? 0]);
// The river: from the hills, round the west of the capital (swinging west where no town stands), east to the sea.
const RIVER = pairs([
  880, 0, 980, 180, 1120, 380, 1110, 700, 1150, 1000, 1000, 1250, 870, 1450, 960, 1700, 1130, 1900, 1160, 2200, 1110,
  2600, 1150, 2950, 1200, 3200, 1350, 3320, 1700, 3330, 2100, 3270, 2500, 3340, 2900, 3280, 3300, 3320, 3700, 3290,
  4096, 3310,
]);
/** The sea's edge as [y, x]: the harbour's bay in the north-east, land east of the capital, the river's mouth in the south-east. */
const COAST = pairs([
  0, 3880, 400, 3800, 900, 3830, 1150, 3960, 1500, 4400, 2900, 4400, 3150, 4120, 3300, 3990, 3700, 3820, 4096, 3560,
]);

// Noise: hashed value noise over octaves; it only shades the ground, so its exact shape does not matter.
const hash = (x: number, y: number, s: number): number => {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
function noise(x: number, y: number, s: number): number {
  const [ix, iy] = [Math.floor(x), Math.floor(y)];
  const [u, v] = [(x - ix) ** 2 * (3 - 2 * (x - ix)), (y - iy) ** 2 * (3 - 2 * (y - iy))];
  const a = hash(ix, iy, s) + (hash(ix + 1, iy, s) - hash(ix, iy, s)) * u;
  const b = hash(ix, iy + 1, s) + (hash(ix + 1, iy + 1, s) - hash(ix, iy + 1, s)) * u;
  return a + (b - a) * v;
}
function fbm(x: number, y: number, scale: number, s: number, octaves = 4): number {
  let [sum, amp, norm, f] = [0, 1, 0, 1 / scale];
  for (let o = 0; o < octaves; o++, amp /= 2, f *= 2)
    [sum, norm] = [sum + amp * noise(x * f, y * f, s + o), norm + amp];
  return sum / norm;
}
const lerpBy = (points: readonly XY[], y: number): number => {
  for (let i = 1; i < points.length; i++) {
    const [[y0, x0], [y1, x1]] = [points[i - 1] ?? O, points[i] ?? O];
    if (y <= y1) return x0 + ((x1 - x0) * (y - y0)) / (y1 - y0);
  }
  return points.at(-1)?.[1] ?? 0;
};
const coastAt = (y: number): number => lerpBy(COAST, y) + 20 * Math.sin(y / 170) + 120 * (fbm(0, y, 400, 7) - 0.5);
function nearLine(x: number, y: number, line: readonly XY[]): number {
  let best = Infinity;
  for (let i = 1; i < line.length; i++) {
    const [[ax, ay], [bx, by]] = [line[i - 1] ?? O, line[i] ?? O];
    const t = Math.max(
      0,
      Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2)),
    );
    best = Math.min(best, Math.hypot(x - ax - t * (bx - ax), y - ay - t * (by - ay)));
  }
  return best;
}

// The graph: a node is kept once by where it is.
const nodes: XY[] = [];
const nodeAt = new Map<string, number>();
const edges: Edge[] = [];
function node([x, y]: XY): number {
  const key = `${x},${y}`;
  const had = nodeAt.get(key) ?? nodes.push([x, y]) - 1;
  nodeAt.set(key, had);
  return had;
}
const round = (v: number, by = 100): number => Math.round(v * by) / by;
/** A straight street through points on one line, an edge between each two. */
function street(points: XY[], kind: EdgeKind): void {
  points.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1] ?? O, points[i] ?? O];
    if (a[0] !== b[0] || a[1] !== b[1]) edges.push({ a: node(a), b: node(b), kind, pieces: [{ line: [...a, ...b] }] });
  }
}
/** A road through corner points, each corner an arc of radius `r` tangent to the runs either side. */
function road(points: readonly XY[], r: number): void {
  const unit = (a: XY, b: XY): XY => [
    (b[0] - a[0]) / Math.hypot(b[0] - a[0], b[1] - a[1]),
    (b[1] - a[1]) / Math.hypot(b[0] - a[0], b[1] - a[1]),
  ];
  const corners = points.slice(1, -1).map((c, i) => {
    const [u, v] = [unit(points[i] ?? c, c), unit(c, points[i + 2] ?? c)];
    const turn = Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1]);
    return { c, u, v, turn, t: r * Math.tan(Math.abs(turn) / 2) };
  });
  const pieces: Piece[] = [];
  let from: XY = points[0] ?? O;
  corners.forEach(({ c, u, v, turn, t }, i) => {
    const room = Math.hypot(c[0] - (points[i]?.[0] ?? 0), c[1] - (points[i]?.[1] ?? 0)) - (corners[i - 1]?.t ?? 0);
    if (r < MIN_RADIUS || t > room) throw new Error(`no room for an arc of ${r} at ${c.join(",")}`);
    const t1: XY = [c[0] - u[0] * t, c[1] - u[1] * t];
    const side = Math.sign(turn);
    const centre: XY = [t1[0] - u[1] * r * side, t1[1] + u[0] * r * side];
    const a0 = Math.atan2(t1[1] - centre[1], t1[0] - centre[0]);
    pieces.push(
      { line: [round(from[0]), round(from[1]), round(t1[0]), round(t1[1])] },
      { arc: [round(centre[0]), round(centre[1]), r, round(a0, 1e6), round(a0 + turn, 1e6)] },
    );
    from = [c[0] + v[0] * t, c[1] + v[1] * t];
  });
  const [start, end] = [points[0] ?? O, points.at(-1) ?? O];
  pieces.push({ line: [round(from[0]), round(from[1]), ...end] });
  edges.push({ a: node(start), b: node(end), kind: "road", pieces });
}

// Each town: an avenue N–S and a high street E–W crossing at its square, lanes E–W, a row of sites each side of each lane.
const towns: Town[] = [];
const laid: Omit<Site, "id" | "name">[] = [];
const ends = new Map<string, XY>([["Herringmouth quay", [3990, 640]]]);
const yards: { x0: number; y0: number; x1: number; y1: number }[] = [];
TOWNS.forEach((t, id) => {
  const [[cx, cy], [sw, sh]] = [t.at, t.square];
  const offsets: number[] = [];
  const streets: number[] = [];
  let c = 8;
  for (let i = 0; i < t.k; i++, c += COLUMN) {
    if (i > 0 && i % BLOCK === 0) {
      streets.push(c + 4);
      c += 12;
    }
    offsets.push(c);
  }
  const reach = c + 8;
  const first = sh / 2 + 8 + SITE.h + 3;
  const lanes = [
    ...Array.from({ length: t.north }, (_, j) => cy - first - j * LANE_GAP),
    ...Array.from({ length: t.south }, (_, j) => cy + first + j * LANE_GAP),
  ];
  const [top, bottom] = [Math.min(...lanes) - SITE.h - 3 - 12, Math.max(...lanes) + SITE.h + 3 + 12];
  const xs = [-1, 1].flatMap((side) => streets.map((s) => cx + side * s));
  const mine: (typeof laid)[number][] = [];
  for (const yl of lanes) {
    const stops: XY[] = [[cx, yl], ...xs.map((x): XY => [x, yl])];
    for (const side of [1, -1])
      for (const o of offsets) {
        const x = side > 0 ? cx + o : cx - o - SITE.w;
        const gx = x + SITE.w / 2;
        stops.push([gx, yl]);
        for (const [y, gy] of [
          [yl - 3 - SITE.h, yl - 3],
          [yl + 3, yl + 3],
        ] as const) {
          street(
            [
              [gx, gy],
              [gx, yl],
            ],
            "spur",
          );
          mine.push({
            town: id,
            kind: "home",
            x,
            y,
            w: SITE.w,
            h: SITE.h,
            gate: { x: gx, y: gy },
            node: node([gx, gy]),
          });
        }
      }
    street(stops, "lane");
  }
  street([[cx, top], [cx, cy], [cx, bottom], ...lanes.map((y): XY => [cx, y])], "road");
  street([[cx - reach, cy], [cx, cy], [cx + reach, cy], ...xs.map((x): XY => [x, cy])], "road");
  for (const x of xs) street([[x, cy], ...lanes.map((y): XY => [x, y])], "lane");
  for (const [k, at] of Object.entries({
    N: [cx, top],
    S: [cx, bottom],
    E: [cx + reach, cy],
    W: [cx - reach, cy],
  } satisfies Record<string, XY>))
    ends.set(`${t.name} ${k}`, at);
  if (t.kind !== "capital") for (const s of mine.slice(-OUTPOSTS)) Object.assign(s, { kind: "outpost" });
  laid.push(...mine);
  yards.push({ x0: cx - reach - 30, y0: top - 30, x1: cx + reach + 30, y1: bottom + 30 });
  towns.push({
    id,
    name: t.name,
    kind: t.kind,
    square: { x: cx - sw / 2, y: cy - sh / 2, w: sw, h: sh },
    node: node([cx, cy]),
  });
});
for (const [from, via, r, to] of ROADS) {
  const [a, b] = [ends.get(from), ends.get(to)];
  if (a === undefined || b === undefined) throw new Error(`no end ${from} or ${to}`);
  road([a, ...pairs(via), b], r);
}

// The ground, one byte a tile (`groundOf` in world.ts), and a height every HEIGHT_STEP tiles.
const N = SIZE;
const ground = new Uint8Array(N * N);
const heights = new Uint8Array((N / HEIGHT_STEP) ** 2);
const put = (x: number, y: number, g: number, detail = 0): void => {
  if (x >= 0 && y >= 0 && x < N && y < N) ground[y * N + x] = g | (detail << 4);
};
/** How far a tile is from the nearest town's ground (0 on it). */
const fromTown = (x: number, y: number): number =>
  Math.min(...yards.map((t) => Math.hypot(Math.max(t.x0 - x, 0, x - t.x1 + 1), Math.max(t.y0 - y, 0, y - t.y1 + 1))));
for (let y = 0; y < N; y++) {
  const coast = coastAt(y);
  for (let x = 0; x < N; x++) {
    const sea = coast - x;
    const hills = Math.max(0, 1 - Math.hypot(x - 420, y - 380) / 1100);
    const h = Math.max(0, Math.min(1, fbm(x, y, 700, 1, 5) * 0.55 + hills * 0.75 - Math.max(0, 300 - sea) / 900));
    if (x % HEIGHT_STEP === 0 && y % HEIGHT_STEP === 0)
      heights[(y / HEIGHT_STEP) * (N / HEIGHT_STEP) + x / HEIGHT_STEP] = Math.round(h * 255);
    if (sea < 0) {
      const depth = Math.min(7, Math.floor(-sea / 14));
      put(x, y, depth < 2 ? G("shallows") : G("water"), depth);
      continue;
    }
    // The river wanders either side of its line, by noise taken only near it.
    const straight = nearLine(x, y, RIVER);
    const r =
      straight > 120
        ? straight
        : nearLine(x + 40 * (fbm(x, y, 220, 31) - 0.5), y + 40 * (fbm(y, x, 220, 37) - 0.5), RIVER);
    const wet = r < 40 ? 3 : r < 90 ? 2 : fbm(x, y, 300, 5) > 0.6 ? 1 : 0;
    const town = fromTown(x, y);
    // Rough ground eases off towards a town, so its sites stand on level grass without a hard edge round them.
    const rough = h - 0.25 * Math.max(0, 1 - town / 200);
    const cover = rough > 0.66 ? 2 : rough > 0.55 ? 1 : 0;
    // Woods thin out towards a town over a few hundred tiles, and thicken into the forest north of the wood-edge town.
    const forest = 0.45 * Math.min(1, Math.max(0, (420 - y) / 200)) * Math.max(0, 1 - Math.abs(x - 1900) / 1000);
    const woods = fbm(x, y, 260, 19) + forest - 0.25 * Math.max(0, 1 - town / 120);
    if (r < 6) put(x, y, G("water"), Math.min(7, 2 + Math.floor((6 - r) / 2)) | 8);
    else if (r < 8) put(x, y, G("shallows"), 1 | 8);
    else if (sea < 10) put(x, y, G("sand"));
    else if (r < 11) put(x, y, G("clay"));
    else if (town === 0) put(x, y, G("grass"), cover | (wet << 2));
    else if (rough > 0.78) put(x, y, fbm(x, y, 40, 11) > 0.6 ? G("face") : G("rock"));
    else if (rough > 0.66 && fbm(x, y, 60, 13) > 0.6) put(x, y, G("stone"));
    else if (r < 70 && y > 2900 && fbm(x, y, 120, 17) > 0.5 + r / 140) put(x, y, G("marsh"));
    else if (woods > 0.6) put(x, y, G("trees"), (rough > 0.55 ? 1 : wet >= 2 ? 2 : woods > 0.72 ? 3 : 0) | (wet << 2));
    else put(x, y, G("grass"), cover | (wet << 2));
  }
}
// Roads, lanes and spurs over it, a bridge where they cross water; squares paved.
const pieceAt = (p: Piece, s: number): readonly [number, number, number] => {
  if ("line" in p) {
    const [x0, y0, x1, y1] = p.line;
    const a = Math.atan2(y1 - y0, x1 - x0);
    return [x0 + Math.cos(a) * s, y0 + Math.sin(a) * s, a];
  }
  const [cx, cy, r, a0, a1] = p.arc;
  const a = a0 + (Math.sign(a1 - a0) * s) / r;
  return [cx + r * Math.cos(a), cy + r * Math.sin(a), a + (Math.sign(a1 - a0) * Math.PI) / 2];
};
for (const e of edges)
  for (const p of e.pieces) {
    const len =
      "line" in p ? Math.hypot(p.line[2] - p.line[0], p.line[3] - p.line[1]) : p.arc[2] * Math.abs(p.arc[4] - p.arc[3]);
    const half = (WIDTH[e.kind] - 1) / 2;
    for (let s = 0; s <= len; s += 0.5) {
      const [px, py, a] = pieceAt(p, s);
      for (let o = -half; o <= half; o += 0.5) {
        const [x, y] = [Math.round(px - Math.sin(a) * o), Math.round(py + Math.cos(a) * o)];
        const was = (ground[y * N + x] ?? 0) & 15;
        if (was !== G("road")) put(x, y, G("road"), was === G("water") || was === G("shallows") ? 1 : 0);
      }
    }
  }
for (const { square: q } of towns)
  for (let y = q.y; y < q.y + q.h; y++) for (let x = q.x; x < q.x + q.w; x++) put(x, y, G("stone"));

// Names: a site's from what lies round it, none twice.
const WORDS: Record<"water" | "wood" | "rock" | "sand" | "open", readonly [string, string]> = {
  water: [
    "Heron Otter Mill Reed Willow Alder Kingfisher Still Swan Ferry",
    "Bank Ford Reach Bend Pool Mere Water Brook",
  ],
  wood: [
    "Oak Ash Birch Elm Hazel Alder Rowan Beech Holly Yew Dark Deep Old Green",
    "Wood Copse Grove Holt Spinney Shaw Hurst Thicket",
  ],
  rock: ["Grey Stony Flint Raven Hawk Windy High Rough", "Crag Scar Tor Edge Stones Knoll Rocks"],
  sand: ["Pale Sandy Yellow Golden Bright Wide", "Sands Dunes Links Shore"],
  open: [
    "Long Broad Little High Low Green Fair Old Windy Sunny Still Bright Oak Ash Birch Elm Hazel Rowan Fox Hare Lark Wren Owl Raven Badger Kestrel Linnet Thrush Robin Finch",
    "Field Lea Meadow Green Close Croft Acre Rise Down Hill End Lane",
  ],
};
const used = new Set(TOWNS.map((t) => t.name));
const sites: Site[] = laid.map((s, id) => {
  const seen = new Map<number, number>();
  for (let y = s.y - 60; y < s.y + s.h + 60; y += 4)
    for (let x = s.x - 60; x < s.x + s.w + 60; x += 4)
      seen.set((ground[y * N + x] ?? 0) & 15, (seen.get((ground[y * N + x] ?? 0) & 15) ?? 0) + 1);
  const share = (...g: number[]): number =>
    g.reduce((n, k) => n + (seen.get(k) ?? 0), 0) / [...seen.values()].reduce((a, b) => a + b, 0);
  const character =
    share(G("water"), G("shallows")) > 0.04
      ? "water"
      : share(G("sand")) > 0.08
        ? "sand"
        : share(G("rock"), G("face"), G("stone")) > 0.1
          ? "rock"
          : share(G("trees")) > 0.25
            ? "wood"
            : "open";
  const [before, after] = WORDS[character].map((words) => words.split(" "));
  let name = "";
  for (let k = 0; name === "" || used.has(name) || name.split(" ")[0] === name.split(" ")[1]; k++)
    name = `${before?.[Math.floor(hash(id, k, 41) * before.length)]} ${after?.[Math.floor(hash(id, k, 43) * after.length)]}`;
  used.add(name);
  // A yard is laid out whole on its site, so every tile of it must be dry and level.
  for (let y = s.y; y < s.y + s.h; y++)
    for (let x = s.x; x < s.x + s.w; x++)
      if ([G("water"), G("shallows"), G("rock"), G("face")].includes((ground[y * N + x] ?? 0) & 15))
        throw new Error(`${name} has wet or rough ground at ${x},${y}`);
  return Object.assign({ id, name }, s);
});

// PNG, 8-bit grey; each row filtered against the row above, which is most of what keeps the file small.
const CRC = Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n >>> 0;
});
function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length);
  out.set(new TextEncoder().encode(type), 4);
  out.set(data, 8);
  let c = 0xffffffff;
  for (const b of out.subarray(4, 8 + data.length)) c = (CRC[(c ^ b) & 255] ?? 0) ^ (c >>> 8);
  view.setUint32(8 + data.length, (c ^ 0xffffffff) >>> 0);
  return out;
}
function png(side: number, grey: Uint8Array): Uint8Array {
  const raw = new Uint8Array((side + 1) * side);
  for (let y = 0; y < side; y++) {
    raw[y * (side + 1)] = 2;
    for (let x = 0; x < side; x++)
      raw[y * (side + 1) + 1 + x] = ((grey[y * side + x] ?? 0) - (y > 0 ? (grey[(y - 1) * side + x] ?? 0) : 0)) & 255;
  }
  const head = new Uint8Array(13);
  new DataView(head.buffer).setUint32(0, side);
  new DataView(head.buffer).setUint32(4, side);
  head[8] = 8;
  const parts = [
    Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", head),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", new Uint8Array(0)),
  ];
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  parts.reduce((at, p) => (out.set(p, at), at + p.length), 0);
  return out;
}

const OUT = join(import.meta.dir, "../data");
const file: WorldFile = { size: SIZE, nodes, edges, towns, sites };
// One edge, town or site a line, so a change to the country reads as a change to the things it changed.
const lines = Object.entries(file).map(
  ([k, v]) =>
    `"${k}": ${Array.isArray(v) ? `[\n${v.map((i) => JSON.stringify(i)).join(",\n")}\n]` : JSON.stringify(v)}`,
);
writeFileSync(join(OUT, "world.json"), `{\n${lines.join(",\n")}\n}\n`);
writeFileSync(join(OUT, "ground.png"), png(N, ground));
writeFileSync(join(OUT, "height.png"), png(N / HEIGHT_STEP, heights));
console.log(
  `${towns.length} towns, ${sites.filter((s) => s.kind === "home").length} home and ${sites.filter((s) => s.kind === "outpost").length} outpost sites, ${nodes.length} nodes, ${edges.length} edges`,
);
