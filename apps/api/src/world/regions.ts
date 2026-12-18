/**
 * The world as it grows (`@sequoia-leaf/world/regions`): the first region, the world package's files, and each region
 * grown after it (`world/growth.ts`), kept in `world_regions`. Read as Leaf starts while the world is open, and again
 * as each region is added; a region is never changed once made, so each of its files is the same for good.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import type { WorldGround } from "@sequoia-leaf/country/world";
import type { Site } from "@sequoia-leaf/world";
import { layTown } from "@sequoia-leaf/world/city";
import { marketStreet } from "@sequoia-leaf/world/market";
import { readGrey } from "@sequoia-leaf/world/png";
import { firstRegion, type Grown, joinCountry, readRegion, type RegionFile } from "@sequoia-leaf/world/regions";
import { Context, Effect, Layer, Metric, Schema, type Scope } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

import { AppConfig } from "../config.ts";
import { worldRegions } from "../metrics.ts";
import { siteIn } from "./land.ts";

/** Where the first region's world.json is: the world package's, unless a test gives another. */
export const WorldFile = Context.Reference<string>("leaf/WorldFile", {
  defaultValue: () => fileURLToPath(import.meta.resolve("@sequoia-leaf/world/data/world.json")),
});

/** A region's files as kept and served: its text and its pictures, each a PNG. */
export interface RegionFiles {
  readonly text: string;
  readonly ground: Uint8Array;
  readonly sites: Uint8Array;
  readonly height: Uint8Array;
}
/** A region as Leaf holds it: its files, its file read, and the tag its files are served under (they never change). */
export interface Region extends RegionFiles {
  readonly file: RegionFile;
  readonly etag: string;
}
/** A site of the world: the site, the region it lies in, and its place in that region's sites (sites.png names it so). */
export interface Sited {
  readonly site: Site;
  readonly region: number;
  readonly place: number;
}
/** The world grown so far: its regions in the order they were made, and the world they make (`joinCountry`). */
export interface Country {
  readonly regions: readonly Region[];
  readonly world: Grown;
}

const Row = Schema.Struct({
  region: Schema.Int,
  file: Schema.String,
  ground: Schema.Uint8Array,
  sites: Schema.Uint8Array,
  height: Schema.Uint8Array,
});

const dataFile = (f: string): Uint8Array =>
  readFileSync(fileURLToPath(import.meta.resolve(`@sequoia-leaf/world/data/${f}`)));
const tagOf = (r: RegionFiles): string =>
  `"${new Bun.CryptoHasher("sha256").update(r.text).update(r.ground).update(r.sites).update(r.height).digest("hex").slice(0, 32)}"`;
const held = (files: RegionFiles, source: RegionFile): Region => {
  if (!source.region || !source.towns.length) return { ...files, file: source, etag: tagOf(files) };
  const ground = readGrey(files.ground).bytes;
  const sites = readGrey(files.sites).bytes;
  const towns = source.towns.map((town) => ({ ...town, district: layTown(town, source, ground, sites) }));
  const file = { ...source, towns };
  const page = { ...files, text: JSON.stringify(file) };
  return { ...page, file, etag: tagOf(page) };
};

/** The world as the regions make it, with each site's region and place. */
function countryOf(regions: readonly Region[]): Country & { readonly sited: ReadonlyMap<number, Sited> } {
  const world = joinCountry(regions.map((r) => r.file));
  const sited = new Map<number, Sited>();
  regions.forEach((r, region) => r.file.sites.forEach((site, place) => sited.set(site.id, { site, region, place })));
  return { regions, world, sited };
}

/** Decoded regions kept for making a site's land: the first, and the few last asked for. */
const KEPT_GROUNDS = 4;

export class WorldRegions extends Context.Service<
  WorldRegions,
  {
    /** The world grown so far, while it is open; null while shut. */
    readonly now: () => Country | null;
    readonly onGrowth: (tell: (world: Grown) => void) => Effect.Effect<void, never, Scope.Scope>;
    /** Drawing and footing share the already decoded ground. Treat these arrays as immutable. */
    readonly terrain: (region: number) => WorldGround | undefined;
    /** A site of the world, while it is open. */
    readonly site: (id: number) => Sited | undefined;
    /** Number of shop plots on a town's own ground, unchanged as regions grow. */
    readonly marketPlots: (town: number) => number;
    /**
     * The ground a site's land is made from (`worldSiteGround`): its region's ground, heights and sites, and the site
     * set in that region's own tiles. Decoded when first asked; the first region's and the last few others' are kept.
     */
    readonly ground: (sited: Sited) => { readonly ground: WorldGround; readonly site: Site };
    /**
     * Adds the next region, grown from those made (its number the next, its lists numbered on from theirs), in one
     * transaction; the world is read again with it. A region out of its place is a defect: nothing is written.
     */
    readonly add: (files: RegionFiles, now: number) => Effect.Effect<Region>;
  }
>()("leaf/WorldRegions") {
  static readonly layer = Layer.effect(
    WorldRegions,
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const open = (yield* AppConfig).worldOpen;
      const worldFile = yield* WorldFile;
      const stored = SqlSchema.findAll({
        Request: Schema.Void,
        Result: Row,
        execute: () => sql`SELECT region, file, ground, sites, height FROM world_regions ORDER BY region`,
      })(undefined).pipe(Effect.orDie);
      // Read as Leaf starts only while open: a shut world never stops it starting, an open one with no file does.
      let country: ReturnType<typeof countryOf> | null = null;
      if (open) {
        const text = readFileSync(worldFile, "utf8");
        const first = held(
          { text, ground: dataFile("ground.png"), sites: dataFile("sites.png"), height: dataFile("height.png") },
          firstRegion(text),
        );
        const grown = (yield* stored).map((row) => held({ ...row, text: row.file }, readRegion(row.file)));
        country = countryOf([first, ...grown]);
        yield* Metric.update(worldRegions, country.regions.length);
      }
      const grounds = new Map<number, WorldGround>();
      const groundOf = (region: Region, n: number): WorldGround => {
        const had = grounds.get(n);
        if (had !== undefined) {
          // Last asked, last out.
          grounds.delete(n);
          grounds.set(n, had);
          return had;
        }
        const made: WorldGround = {
          size: region.file.size,
          ground: readGrey(region.ground).bytes,
          height: readGrey(region.height).bytes,
          sites: readGrey(region.sites).bytes,
        };
        grounds.set(n, made);
        for (const k of grounds.keys()) if (grounds.size > KEPT_GROUNDS && k !== 0) grounds.delete(k);
        return made;
      };
      const streets = new Map<number, number>();
      const marketPlots = (town: number): number => {
        const kept = streets.get(town);
        if (kept !== undefined) return kept;
        const region = country?.regions.find(
          ({ file: f }) => town >= f.from.towns && town < f.from.towns + f.towns.length,
        );
        if (!country || !region) return 0;
        const {
          at: [x0, y0],
          size,
        } = region.file;
        const { ground } = groundOf(region, region.file.region);
        const n = marketStreet(country.world, town, (x, y) => ground[(y - y0) * size + x - x0]).length;
        streets.set(town, n);
        return n;
      };
      const listeners = new Set<(world: Grown) => void>();
      return WorldRegions.of({
        onGrowth: (tell) =>
          Effect.acquireRelease(
            Effect.sync(() => {
              listeners.add(tell);
            }),
            () =>
              Effect.sync(() => {
                listeners.delete(tell);
              }),
          ),
        marketPlots,
        terrain: (n) => {
          const region = country?.regions[n];
          return region && groundOf(region, n);
        },
        now: () => country,
        site: (id) => country?.sited.get(id),
        ground: ({ site, region: n }) => {
          const region = country?.regions[n];
          if (region === undefined) throw new Error(`no region ${n}`);
          return { ground: groundOf(region, n), site: siteIn(site, region.file.at) };
        },
        add: (files, now) =>
          Effect.gen(function* () {
            if (country === null) return yield* Effect.die(new Error("A region grown while the world is shut"));
            const region = held(files, readRegion(files.text));
            // The world read with it first: a region out of its place throws here, and nothing is written.
            const next = countryOf([...country.regions, region]);
            yield* sql`
              INSERT INTO world_regions (region, cell_x, cell_y, file, ground, sites, height, made_at)
              VALUES (${region.file.region}, ${region.file.cell[0]}, ${region.file.cell[1]}, ${files.text},
                      ${files.ground}, ${files.sites}, ${files.height}, ${now})
            `.pipe(sql.withTransaction, Effect.orDie);
            country = next;
            for (const tell of listeners) tell(next.world);
            yield* Metric.update(worldRegions, next.regions.length);
            return region;
          }),
      });
    }),
  );
}
