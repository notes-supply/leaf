// bun apps/api/test/load/post-stage.ts <new fixture file> [scale 1|3] [routes 0|12|15|24] [town]
// Only synthetic data. Build separately so creating four lands cannot inflate the service peak.
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { landOr } from "@sequoia-leaf/country";
import { gateRule, gateSeams, worldSiteGround } from "@sequoia-leaf/country/world";
import * as F from "@sequoia-leaf/factory";
import { keptPieces } from "@sequoia-leaf/factory/cells.ts";
import { push, WAITING } from "@sequoia-leaf/factory/kinds/rings.ts";
import { running } from "@sequoia-leaf/factory/test/running.ts";
import * as W from "@sequoia-leaf/world";
import { readGrey } from "@sequoia-leaf/world/png";

// Synthetic 68-plot home at a real gate. Use the same three outpost sites,
// terrain, seams and gate distances for every repeat of a comparison.
export const HOME = 197;
export const SITES = [65, 149, 77];
export const SAVED = Date.UTC(2026, 11, 13, 12);
function need<A>(value: A | null | undefined): A {
  if (value == null) throw Error("The fixture no longer fits the world");
  return value;
}
const data = (f: string) => readFileSync(fileURLToPath(import.meta.resolve("@sequoia-leaf/world/data/" + f)));
function gatesOf() {
  const world = W.readWorld(data("world.json").toString());

  const ground = {
    size: world.size,
    ground: readGrey(data("ground.png")).bytes,
    height: readGrey(data("height.png")).bytes,
    sites: readGrey(data("sites.png")).bytes,
  };
  const h = need(world.sites.find((s) => s.id === HOME));

  return SITES.map((id) => {
    const place = world.sites.findIndex((s) => s.id === id);
    const s = need(world.sites[place]);
    const length = Math.round(
      need(W.route(world, h.node, s.node)).reduce((n, i) => n + W.edgeLength(need(world.edges[i])), 0),
    );
    const p = landOr(worldSiteGround(ground, s, place), gateRule(world, s));
    if ("refused" in p) throw Error(p.refused);
    const rich = need(p.rich);
    return {
      site: id,
      length,
      rich: gateSeams(world, s).rich,
      body: F.landText(p),
      seams: Array.from(rich.keys()).filter((i) => rich[i]),
    };
  });
}
type Gate = ReturnType<typeof gatesOf>[number];
const landOf = (body: string) => need(F.landFromRecord(body, Bun.CryptoHasher.hash("sha256", body, "hex")));

const count = (y: F.Yard) => keptPieces(y).length;
function put(y: F.Yard, k: F.Kind, x: number, z: number, dir: F.Dir = 0, g = 1) {
  const j = F.at(y, x, z);
  if (j < 0 || y.kind[j] !== F.NONE) throw Error("occupied " + [k, x, z, y.kind[j]]);
  const v = F.setDown(y, k, x, z, dir, 1e12, { grade: g });
  if (!v.ok) throw Error(v.why + " " + [k, x, z, y.site, g]);
  return j;
}
function full(y: F.Yard) {
  y.done = [...F.ALL_GOALS];
  for (const [j, l, f] of [
    [0, 180, 2],
    [1, 60, 1],
    [3, 2, 0],
  ] as const) {
    y.launches.levels[j] = l;
    y.launches.ever[f] = y.launches.spent[f] = (l * (l + 1)) / 2;
  }
  F.reopen(y);
}
function yardPost(home: F.Yard, gate: Gate, n: number, supplies: number) {
  const y = F.addOutpost(home, landOf(gate.body), gate.site);
  y.plots = y.land.plots.map((p) => p.plot);
  const {
      w,
      h,
      depot: [cx, cy],
    } = y.land,
    steps = [1, w, -1, -w];
  const x = (i: number) => i % w,
    z = (i: number) => Math.floor(i / w);
  const seams = gate.seams;

  const left = Math.max(0, Math.min(cx, ...seams.map(x)) - 9),
    top = Math.max(0, Math.min(cy, ...seams.map(z)) - 9);
  const right = Math.min(w - 1, Math.max(cx, ...seams.map(x)) + 9),
    bottom = Math.min(h - 1, Math.max(cy, ...seams.map(z)) + 9);
  const free = new Set<number>();
  for (let a = left; a <= right; a++)
    for (let b = top; b <= bottom; b++) {
      const i = b * w + a;
      if (!seams.includes(i) && !F.refusal(y, F.BELT, a, b, 1e8)) free.add(i);
    }
  const dst = (i: number, j: number) => Math.abs(x(i) - x(j)) + Math.abs(z(i) - z(j));
  // Partition the seams along the narrower run to each dock. Join each
  // seam to the nearest branch of its line, tunnelling on the rocky site.

  const ways = new Map<number, F.Dir>();
  const tubes: { i: number; dir: F.Dir; span: number }[] = [];
  const docks = [];
  const plan = layout(gate.site, n);
  const axis = plan.horizontal ? x : z;
  function direction(step: number) {
    const dir = steps.indexOf(step);
    if (!F.isDir(dir)) throw Error("not a neighbour");
    return dir;
  }
  for (const [dock, good, first, size] of plan.lines) {
    const seeds = seams
      .filter((i) => y.land.deposit[i] === good)
      .toSorted((a, b) => axis(a) - axis(b))
      .slice(first, first + size);
    if (seeds.length !== size || !free.has(dock)) throw Error("gate changed");
    const tree = new Set<number>([dock]);
    free.delete(dock);
    for (const i of seeds.toSorted((a, b) => dst(dock, a) - dst(dock, b))) {
      const q = [i],
        prev = new Map<number, number>();
      let end = -1;
      path: for (const cur of q)
        for (const len of gate.site === 65 ? [1, 4, 5, 6, 7, 9, 10] : [1])
          for (const d of steps) {
            const next = cur + d * len;
            if (dst(next, cur) !== len) continue;
            if (
              len > 1 &&
              (!free.has(cur + d) ||
                !free.has(next - d) ||
                !F.tunnelExit(y, x(cur + d), z(cur + d), direction(d), len - 3))
            )
              continue;
            if (tree.has(next)) {
              end = next;
              prev.set(next, cur);
              break path;
            }
            if (free.has(next) && !prev.has(next)) {
              prev.set(next, cur);
              q.push(next);
            }
          }
      if (end === -1) throw Error("no path to dock");
      while (end !== i) {
        const cur = need(prev.get(end));
        const len = dst(cur, end),
          d = (end - cur) / len;
        if (len > 1) {
          if (!free.delete(cur + d) || !free.delete(end - d)) throw Error("no path to dock");
          tubes.push({ i: cur + d, dir: direction(d), span: len - 3 });
        }
        if (cur !== i && !free.has(cur)) throw Error("no path to dock");
        ways.set(cur, direction(d));
        if (cur !== i) {
          tree.add(cur);
          free.delete(cur);
        }
        end = cur;
      }
    }

    docks.push({ dock, n: size });
  }
  for (const [i, d] of ways) put(y, seams.includes(i) ? F.GATHERER : F.BELT, x(i), z(i), d, seams.includes(i) ? 4 : 9);
  for (const { i, dir, span } of tubes) {
    const res = F.setDown(y, F.TUNNEL, x(i), z(i), dir, 1e9, { grade: 9, span });
    if (!res.ok) throw Error(res.why);
  }
  for (const { dock } of docks) put(y, F.LOADING, x(dock), z(dock));
  const pos = [...free].toSorted((a, b) => dst(a, cy * w + cx) - dst(b, cy * w + cx));
  const drop = need(pos.find((i) => [i + 1, i + 2, i + 1 + w].every((j) => free.has(j))));
  put(y, F.CARTDOCK, x(drop), z(drop));
  put(y, F.SPLITTER, x(drop) + 1, z(drop), 0, 9);
  put(y, F.BOILER, x(drop) + 2, z(drop));
  put(y, F.BOILER, x(drop) + 1, z(drop) + 1);
  for (let a = left; a < right; a += 6)
    for (let b = top; b < bottom; b += 6) {
      const p = pos.find((i) => x(i) >= a && x(i) < a + 6 && z(i) >= b && z(i) < b + 6 && y.kind[i] === F.NONE);
      if (p !== undefined) put(y, F.PYLON, x(p), z(p));
    }
  F.repower(y);
  for (const i of seams) if (!F.litAt(y, i)) throw Error("dark " + [y.site, x(i), z(i)]);

  // At 24 routes each gate takes four supply lines as well as sending four loads.
  const drops = [drop];
  while (drops.length < supplies) {
    const i = need(
      pos.find(
        (tile) => x(tile) + 1 < w && free.has(tile + 1) && y.kind[tile] === F.NONE && y.kind[tile + 1] === F.NONE,
      ),
    );
    drops.push(put(y, F.CARTDOCK, x(i), z(i)));
    put(y, F.BOILER, x(i) + 1, z(i));
  }
  return { docks, drops };
}
function homeOf(source: F.Yard, variation: number, side: number, supply: number) {
  const { w, h, depot } = source.land;
  const pad = (from: Uint8Array, fill = 0) => {
    const a = new Uint8Array(side * side).fill(fill);
    for (let row = 0; row < h; row++) a.set(from.subarray(row * w, (row + 1) * w), row * side);
    return a;
  };
  const deposit = pad(source.land.deposit, F.NONE);
  for (let k = 0; k < supply; k++) deposit[(h + 5) * side + 3 * k] = F.item("deadfall");
  deposit[side * side - 1 - variation] = F.item("sand");
  const plot = new Uint8Array(side * side);
  for (let i = 0; i < side * side; i++)
    if (i % side >= w || Math.floor(i / side) >= h) plot[i] = 1 + Math.floor((i * 67) / (side * side));
  const body = F.landText({
    w: side,
    h: side,
    depot,
    deposit,
    water: pad(source.land.water),
    trunk: new Uint8Array(side * side),
    plot,
    plots: Array.from({ length: 68 }, (_, n) => ({
      id: n ? "plot-" + n : F.YARD_PLOT,
      name: "Plot " + n,
      why: "",
      price: 0,
      ring: 0,
      step: 0,
    })),
  });
  const land = landOf(body);
  const placed = F.placeOn(source, land);
  if ("refused" in placed || placed.returned?.length) throw Error("placement");
  const y = placed.yard;
  y.plots = land.plots.map((p) => p.plot);
  full(y);
  return { y, body };
}
function save(y: F.Yard, bodies: string[]) {
  y.at = SAVED - F.LEAD * F.TICK_MS;
  y.seen = F.here(y);
  const state = F.encode(y);
  const lands = new Map(
    bodies.map((b) => {
      const l = landOf(b);
      return [need(l.id), l];
    }),
  );
  const v = F.decode(state, lands);

  if (!v || F.check(v) !== F.check(y)) throw Error("bad readback");
  return { state, bodies };
}
async function neighbours() {
  const small = await running(195),
    big = await running(4836);
  const all = [];
  for (let i = 0; i < 45; i++) {
    const { y, body } = homeOf(i < 3 ? big.yard : small.yard, i, i < 3 ? 264 : 160, 0);
    all.push(save(y, [body]));
  }

  return all;
}
function attach(y: F.Yard, ends: Parameters<typeof F.joinYards>[1], length: number) {
  // Above the current limit these are synthetic capacity cases.
  if (y.routes.length >= F.ROUTES_EACH * y.outposts.length)
    y.routes.push(F.routeOf({ ...ends, id: y.routesMade++, length, since: y.tick + F.CARTS_WAIT }));
  else {
    const why = F.joinYards(y, ends);
    if (why) throw Error(why);
  }
  const r = need(y.routes.at(-1));
  r.carts = F.cartsMost(length);
  if (r.carts !== 60 || length !== r.length) throw Error("cart limit");
}
async function stage(scale: number, n: number, town: boolean) {
  const gates = n ? gatesOf() : [];
  const target = 4836 * scale;
  const trimmed = n ? (n === 24 ? 23 : n === 15 ? 22 : 21) : 0;
  const base = await running(target - 39 * trimmed);
  const supplies = n === 24 ? 4 : 1;
  const { y, body } = homeOf(base.yard, 0, 264, gates.length * supplies);
  const start = base.yard.land.w + 3;
  let x = start;
  const h = base.yard.land.h;
  y.towns = { ...y.towns, between: gates.map((g) => ({ a: null, b: g.site, length: g.length })) };
  const ys = gates.map((g, j) => yardPost(y, g, n === 12 ? j + 2 : 4, supplies));
  for (const [j, g] of gates.entries()) {
    const { docks, drops } = need(ys[j]);
    for (const [k, drop] of drops.entries()) {
      const column = (j + 3 * k) * 3;
      put(y, F.GATHERER, column, h + 5);
      const load = put(y, F.LOADING, column + 1, h + 5);
      attach(y, { from: null, load, to: g.site, drop }, g.length);
    }
    for (const d of docks) {
      const dock = put(y, F.CARTDOCK, x, 0, 1);
      attach(y, { from: g.site, load: d.dock, to: null, drop: dock }, g.length);
      const units = Math.ceil((d.n * Math.ceil(g.rich / 4)) / 6) + 1;
      for (let k = 0; k < units; k++) {
        const row = 2 * k + 1;
        put(y, F.SPLITTER, x, row, 1, 9);
        if (k + 1 < units) put(y, F.BELT, x, row + 1, 1, 9);
        put(y, F.UNPACKER, x + 1, row);
        put(y, F.BELT, x + 3, row, 0, 9);
        put(y, F.STOP, x + 4, row);
      }
      x += 6;
    }
  }
  if (n) {
    for (let a = start - 1; a < x - 1; a += 6) for (let b = 2; b <= 48; b += 8) put(y, F.PYLON, a, b);
    for (let a = 1; a < start; a += 8) put(y, F.PYLON, a, h + 2);
    if (town) put(y, F.LOADING, 39, h + 5);
    const left = target - count(y);

    if (left < 0) throw Error("short " + left);
    for (let i = 0; i < left; i++) put(y, F.BELT, i % 200, h + 10 + Math.floor(i / 200));
  }
  F.repower(y);
  for (let i = 0; i < y.kind.length; i++)
    if ((y.kind[i] === F.UNPACKER || y.kind[i] === F.GATHERER) && !F.litAt(y, i))
      throw Error("dark home " + [i % 264, Math.floor(i / 264)]);
  y.history = [];
  const bodies = [body, ...gates.map((g) => g.body)];
  if (count(y) !== target) throw Error("piece count");

  if (n) {
    F.stepTo(y, y.tick + 8000);
    if (y.routes.length !== n || y.routes.some((r) => !r.sizes.slice(1, 61).some(Boolean))) throw Error("empty fleet");
  }
  if (town) {
    // Load the cart under the last order. Play refreshes the world on arrival at the target.
    y.towns = {
      ...y.towns,
      names: ["Town"],
      ways: [2600],
      orders: [{ n: 1, want: F.untally({ pipe: 1600 }, 1600), cap: F.untally({ pipe: 400 }, 400), last: [] }],
      builds: [[F.item("tarmac")]],
    };
    const why = F.sendToTown(y, null, (h + 5) * y.land.w + 39, 0);
    if (why) throw Error(why);
    const route = need(y.routes.at(-1));
    route.carts = F.cartsMost(route.length);
    F.stepTo(y, route.since - 1);
    push(route, WAITING, F.item("pipe"));
    push(route, WAITING, F.item("tarmac"));
  }
  return save(y, bodies);
}

if (import.meta.main) {
  const [path, s = "1", r = "12", trade] = process.argv.slice(2);
  if (
    !path ||
    (trade !== undefined && (trade !== "town" || r === "0")) ||
    existsSync(path) ||
    !["1", "3"].includes(s) ||
    !["0", "12", "15", "24"].includes(r)
  )
    throw Error("Expected unused file name, scale (1 or 3) and routes (0, 12, 15 or 24)");
  const yard = await stage(Number(s), Number(r), trade === "town");
  await Bun.write(path, JSON.stringify([yard, ...(await neighbours())]));
}

// Loading dock tile, cargo, first seam and number of seams in that line.
// Count seams west to east on horizontal splits and north to south otherwise.
function layout(site: number, n: number): { horizontal: boolean; lines: [number, F.Item, number, number][] } {
  const item = F.item;
  switch (site) {
    case 65:
      return n === 2
        ? {
            horizontal: false,
            lines: [
              [6721, item("salvage"), 0, 16],
              [6624, item("sand"), 0, 16],
            ],
          }
        : {
            horizontal: true,
            lines: [
              [6625, item("sand"), 11, 5],
              [6018, item("salvage"), 0, 2],
              [6723, item("salvage"), 2, 14],
              [6921, item("sand"), 0, 11],
            ],
          };
    case 149:
      return n === 3
        ? {
            horizontal: true,
            lines: [
              [8923, item("resin"), 0, 8],
              [9349, item("deadfall"), 0, 16],
              [8929, item("resin"), 8, 8],
            ],
          }
        : {
            horizontal: false,
            lines: [
              [8999, item("deadfall"), 8, 8],
              [8912, item("deadfall"), 0, 8],
              [9354, item("resin"), 8, 8],
              [8928, item("resin"), 0, 8],
            ],
          };
    case 77:
      return {
        horizontal: false,
        lines: [
          [7295, item("tar"), 8, 8],
          [6505, item("tar"), 0, 8],
          [6629, item("clay"), 0, 8],
          [6904, item("clay"), 8, 8],
        ],
      };
    default:
      throw Error("unexpected outpost");
  }
}
