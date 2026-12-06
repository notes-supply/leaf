/**
 * Serves the country's review page (`country.ts`) on this machine, with the plan's parts it needs.
 * Bake the country's seed's parts (`COUNTRY_SEED`, 14) into a folder outside the repository first,
 * the waters, the base, and the towns and stretches to look at, then serve them:
 *
 *     cd packages/land && bun run bake -- --seed 14 --into <parts> waters base town-0 town-1 stretch-7-8
 *     bun apps/works/review/country-serve.ts <parts> [port]        # then open http://127.0.0.1:<port>/
 *
 * It builds the page (the Works' `index.html` with `review/country.ts` for `src/main.ts`) and gives
 * out each part where Leaf does (`partPath`: `/plan/<mark>/<seed>/<part>`; one it was not given is
 * a 404, which the page asks for no more) and `/places.json`:
 * the places the page jumps to (the capital's square, a river, a lake's shore, a rock face, a bridge,
 * a ford, each end of the bridge and the ford, a marsh, a wood, a town, a hillside, a cliff that turns
 * a corner, a road through a wood)
 * and the path of the scripted pan (across the capital and out
 * along a road), found once on the land and kept beside the parts.
 */
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import { COUNTRY_SEED, partPath } from "@sequoia-leaf/country";
import {
  LAND_CHUNK,
  MORE,
  openRegion,
  readBase,
  readStretch,
  readTown,
  readWaters,
  type Region,
  STARTER,
} from "@sequoia-leaf/land";

import { COVER, coverOf, G } from "../src/art/country/looks.ts";

const SEED = COUNTRY_SEED;
const [partsDir = "", port = "8150"] = process.argv.slice(2);
if (partsDir === "") throw new Error(`Give the folder seed ${SEED}'s parts were baked into.`);

/** A part's name (`base`, `town-3`) to its file in the folder. */
const parts = new Map(
  readdirSync(partsDir)
    .map((f) => [new RegExp(`-${SEED}-(.+)\\.bin$`).exec(f)?.[1] ?? "", f] as const)
    .filter(([name]) => name !== ""),
);
const bytes = (name: string): Uint8Array<ArrayBuffer> =>
  new Uint8Array(readFileSync(join(partsDir, parts.get(name) ?? "")));

function region(): Region {
  const r = openRegion(STARTER, SEED, {
    base: readBase(bytes("base")),
    waters: readWaters(bytes("waters"), SEED),
    works: false,
  });
  for (const name of parts.keys()) if (name.startsWith("town-")) r.layout.addTown(readTown(bytes(name)));
  for (const name of parts.keys()) if (name.startsWith("stretch-")) r.layout.addStretch(readStretch(bytes(name)));
  return r;
}

type Pt = { x: number; y: number };

/**
 * The nearest chunk of the page (8 by 6 tiles) to the capital that has `need[0]` tiles `sort` puts
 * first and `need[1]` it puts second, looked for in rings of land chunks a stride apart; its middle,
 * in the country's pixels.
 */
function nearest(
  r: Region,
  sort: (g: number, kind: number, tree: number) => 0 | 1 | 2,
  need: readonly [number, number],
  stride = 2,
): Pt | null {
  const c = r.layout.town;
  const [ccx, ccy] = [Math.floor(c.x / LAND_CHUNK), Math.floor(c.y / LAND_CHUNK)];
  for (let ring = 0; ring < 600; ring += stride)
    for (let cy = ccy - ring; cy <= ccy + ring; cy += stride)
      for (let cx = ccx - ring; cx <= ccx + ring; cx += stride) {
        if (Math.max(Math.abs(cx - ccx), Math.abs(cy - ccy)) !== ring) continue;
        const [g, m] = [r.land.chunk(cx, cy), r.land.more(cx, cy)];
        for (let wy = 0; wy + 6 <= LAND_CHUNK; wy += 6)
          for (let wx = 0; wx < LAND_CHUNK; wx += 8) {
            const n = { 0: 0, 1: 0, 2: 0 };
            for (let y = wy; y < wy + 6; y++)
              for (let x = wx; x < wx + 8; x++) {
                const k = y * LAND_CHUNK + x;
                n[sort(g[k] ?? 0, m[k * 4 + 2] ?? 0, m[k * 4 + 3] ?? 0)] += 1;
              }
            if (n[1] >= need[0] && n[2] >= need[1])
              return { x: (cx * LAND_CHUNK + wx + 4) * 16, y: (cy * LAND_CHUNK + wy + 3) * 16 };
          }
      }
  return null;
}

/** A tile's height in a land chunk's more. */
const heightOf = (m: Uint8Array, k: number): number => ((m[k * 4] ?? 0) << 8) | (m[k * 4 + 1] ?? 0);

/**
 * The nearest chunk of the page to the capital where a rock face turns a corner: ten face tiles or
 * more whose slopes (the way the land rises, from their heights) point at least a right angle apart.
 */
function corner(r: Region): Pt | null {
  const c = r.layout.town;
  const [ccx, ccy] = [Math.floor(c.x / LAND_CHUNK), Math.floor(c.y / LAND_CHUNK)];
  for (let ring = 0; ring < 600; ring += 8)
    for (let cy = ccy - ring; cy <= ccy + ring; cy += 8)
      for (let cx = ccx - ring; cx <= ccx + ring; cx += 8) {
        if (Math.max(Math.abs(cx - ccx), Math.abs(cy - ccy)) !== ring) continue;
        const [g, m] = [r.land.chunk(cx, cy), r.land.more(cx, cy)];
        for (let wy = 1; wy + 7 <= LAND_CHUNK; wy += 3)
          for (let wx = 1; wx + 9 <= LAND_CHUNK; wx += 4) {
            const ways: number[] = [];
            for (let y = wy; y < wy + 6; y++)
              for (let x = wx; x < wx + 8; x++) {
                const k = y * LAND_CHUNK + x;
                if (g[k] !== G.face) continue;
                const gx = heightOf(m, k + 1) - heightOf(m, k - 1);
                const gy = heightOf(m, k + LAND_CHUNK) - heightOf(m, k - LAND_CHUNK);
                if (gx !== 0 || gy !== 0) ways.push(Math.atan2(gy, gx));
              }
            const apart = ways.some((a) =>
              ways.some((b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b))) >= Math.PI / 2),
            );
            if (ways.length >= 10 && apart)
              return { x: (cx * LAND_CHUNK + wx + 4) * 16, y: (cy * LAND_CHUNK + wy + 3) * 16 };
          }
      }
  return null;
}

/** A tile's middle, in the country's pixels. */
const middle = (t: { x: number; y: number } | undefined): Pt => ({ x: (t?.x ?? 0) * 16 + 8, y: (t?.y ?? 0) * 16 + 8 });

/** The nearest crossing of a kind to the capital, by the roads' own word: its two ends, the nearer the capital first. */
function crossing(r: Region, kind: "bridge" | "ford"): readonly [Pt, Pt] | null {
  const c = r.layout.town;
  const found = r.layout.roads.flatMap((road) =>
    road.crossings
      .filter((x) => x.kind === kind)
      .flatMap((x) => {
        const [a, b] = [road.points[x.from], road.points[x.from + 1]];
        return a && b ? [[middle(a), middle(b)] as const] : [];
      }),
  );
  const far = (p: Pt): number => Math.hypot(p.x / 16 - c.x, p.y / 16 - c.y);
  return found.toSorted(([p], [q]) => far(p) - far(q))[0] ?? null;
}

function places(r: Region): { places: Record<string, Pt>; path: Pt[] } {
  const [t0, t1] = [r.layout.towns[0], r.layout.towns[1]];
  const { river, sea } = MORE.water;
  const ford = crossing(r, "ford");
  const found: Record<string, Pt | null> = {
    square: middle(t0),
    river: nearest(r, (g, k) => (g === G.water && (k & river) !== 0 ? 1 : 0), [30, 0]),
    "lake shore": nearest(r, (g, k) => (g !== G.water ? 2 : (k & (river | sea)) === 0 ? 1 : 0), [16, 16], 4),
    "rock face": nearest(r, (g) => (g === G.face ? 1 : 0), [14, 0], 8),
    bridge: crossing(r, "bridge")?.[0] ?? null,
    "over the bridge": crossing(r, "bridge")?.[1] ?? null,
    ford: ford && { x: (ford[0].x + ford[1].x) / 2 - 8, y: (ford[0].y + ford[1].y) / 2 - 8 },
    "before the ford": ford?.[0] ?? null,
    "over the ford": ford?.[1] ?? null,
    marsh: nearest(r, (g) => (g === G.marsh ? 1 : 0), [30, 0]),
    wood: nearest(r, (g, _k, t) => (g === G.trees && (t & MORE.trunk.here) !== 0 ? 1 : 0), [12, 0], 4),
    town: middle(t1),
    hillside: nearest(
      r,
      (g, k) => (g === G.grass && coverOf(k) >= COVER.high ? 1 : g === G.rock || g === G.face ? 2 : 0),
      [24, 4],
      4,
    ),
    "cliff corner": corner(r),
    "road in a wood": nearest(
      r,
      (g, k) => (g === G.road && (k & (MORE.road.bridge | MORE.road.ford)) === 0 ? 1 : g === G.trees ? 2 : 0),
      [8, 20],
      2,
    ),
  };
  // Across the capital from the west, and out along its first road.
  const road = r.layout.roads.find((x) => x.from === 0 || x.to === 0);
  const out = (road?.from === 0 ? road.points : [...(road?.points ?? [])].toReversed()).map((q) => ({
    x: q.x * 16 + 8,
    y: q.y * 16 + 8,
  }));
  const sq = middle(t0);
  const path = [{ x: sq.x - 600, y: sq.y }, sq, ...out];
  return { places: Object.fromEntries(Object.entries(found).filter((e): e is [string, Pt] => e[1] !== null)), path };
}

const kept = join(partsDir, "places.json");
if (!existsSync(kept)) {
  const began = performance.now();
  writeFileSync(kept, JSON.stringify(places(region())));
  console.log(`found the places in ${((performance.now() - began) / 1000).toFixed(1)} s`);
}

const app = resolve(import.meta.dir, "..");
const site = mkdtempSync(join(process.env.TMPDIR ?? tmpdir(), "works-country-"));
const build = await Bun.build({
  entrypoints: [join(app, "index.html")],
  outdir: site,
  plugins: [
    {
      name: "works-country-page",
      setup(builder) {
        builder.onLoad({ filter: /index\.html$/ }, async ({ path }) => ({
          contents: (await Bun.file(path).text()).replace("./src/main.ts", "./review/country.ts"),
          loader: "html",
        }));
      },
    },
  ],
});
if (!build.success) throw new Error(build.logs.map((entry) => entry.message).join("\n"));
process.on("SIGINT", () => {
  rmSync(site, { recursive: true, force: true });
  process.exit(0);
});

const server = Bun.serve({
  hostname: "127.0.0.1",
  port: Number(port),
  async fetch(req) {
    const path = new URL(req.url).pathname;
    const name = [...parts.keys()].find((n) => partPath(n) === path);
    if (name !== undefined) return new Response(bytes(name));
    if (path.startsWith("/plan/")) return new Response(null, { status: 404 });
    if (path === "/places.json") return new Response(Bun.file(kept));
    const file = Bun.file(join(site, path === "/" ? "index.html" : path));
    return (await file.exists()) ? new Response(file) : new Response(null, { status: 404 });
  },
});
console.log(`the country's review page: ${server.url.href}  (?painter=2d for Canvas 2D)`);
