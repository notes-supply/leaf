/**
 * The land kept round the capital (`land-<k>`, `country/plan-work.ts`), asked for first on a Leaf that
 * has kept nothing but the plan's base: the route answers it coming, then the piece, with the
 * capital's part made on the way by the plan's own maker (a piece is the land as a page has it with
 * the towns there laid), and the piece is that land, tile for tile.
 */
import { afterAll, describe, expect, it } from "bun:test";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { BunServices } from "@effect/platform-bun";
import { PARTS } from "@sequoia-leaf/country";
import {
  baseBytes,
  KEPT_SIDE,
  keptKey,
  keptOf,
  keptPiece,
  openRegion,
  readBase,
  readKeptPiece,
  readTown,
  STARTER,
  workKeptPiece,
} from "@sequoia-leaf/land";
import { codeMark, keptName } from "@sequoia-leaf/land/cache";
import { Effect, Exit, Layer } from "effect";
import { HttpRouter, HttpServer } from "effect/http";

import { HEAD } from "../src/country/line.ts";
import { PlanWork } from "../src/country/plan-work.ts";
import { type Planner, planPartsIn } from "../src/country/plan.ts";
import { PlanRoute } from "../src/country/route.ts";
import { testRegion } from "./country-sites.ts";

/** The test country's seed (`testRegion`). */
const SEED = 15;
/** The capital's own piece, in the middle of the kept square. */
const MIDDLE = (KEPT_SIDE / 2) * KEPT_SIDE + KEPT_SIDE / 2;

const dirs: string[] = [];
afterAll(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
});

/** The parts the plan's own maker works out here: the rest are kept as nothing. */
const real = (part: string): boolean => part === "base" || part === "town-0" || part === keptKey(MIDDLE);

/** What the plan's line asked its maker for, in order, and whether each was worked out then. */
const asked: { part: string; made: boolean }[] = [];

/**
 * The plan's own maker for the base, the capital's part and the capital's own piece (`PlanWork`), on
 * this thread; every other part kept as nothing at once, so the plan's line passes it by in a moment.
 */
const planner = (dir: string, seed: number): Effect.Effect<Planner> =>
  Effect.sync(() => {
    const work = new PlanWork({ dir, seed });
    return {
      make: (part) =>
        Effect.sync(() => {
          const kept = real(part)
            ? work.make(part)
            : (writeFileSync(join(dir, keptName(STARTER, seed, part, codeMark())), new Uint8Array(0)),
              { made: true, ms: 0, heap: 0 });
          asked.push({ part, made: kept.made });
          return kept;
        }),
      order: (keys) => Effect.succeed(keys),
    };
  });

describe("the plan's line", () => {
  it("puts the land kept round the capital after every town and stretch: nothing a page needs to open near the capital waits behind a kept piece", () => {
    const dir = mkdtempSync(join(tmpdir(), "leaf-kept-"));
    dirs.push(dir);
    writeFileSync(join(dir, keptName(STARTER, SEED, "base", codeMark())), baseBytes(testRegion().layout));
    const order = new PlanWork({ dir, seed: SEED }).order(PARTS.filter((p) => !HEAD.includes(p)));
    const firstKept = order.findIndex((p) => keptOf(p) !== null);
    const lastOther = order.findLastIndex((p) => p.startsWith("town-") || p.startsWith("stretch-"));
    expect(firstKept).toBeGreaterThan(lastOther);
    // Nearest the capital first among them.
    expect(order[firstKept]).toBe(keptKey(MIDDLE));
  }, 120_000);
});

describe("a kept piece of the land asked for first", () => {
  it("is coming, then the piece, the capital's part made on the way: the land with it laid, tile for tile", async () => {
    const dir = mkdtempSync(join(tmpdir(), "leaf-kept-"));
    dirs.push(dir);
    // Nothing kept but the test country's base: its towns placed and its road laid.
    const region = testRegion();
    writeFileSync(join(dir, keptName(STARTER, SEED, "base", codeMark())), baseBytes(region.layout));
    const plan = planPartsIn({ dir, seed: SEED, planner });
    const { handler, dispose } = HttpRouter.toWebHandler(
      PlanRoute.pipe(Layer.provide(plan), Layer.provide(BunServices.layer), Layer.provide(HttpServer.layerServices)),
      { disableLogger: true },
    );
    const path = `/plan/${STARTER.planMark}/${SEED}/${keptKey(MIDDLE)}`;
    const ask = () => handler(new Request(`http://leaf.test${path}`));
    const first = await ask();
    expect([first.status, first.headers.get("retry-after") !== null]).toEqual([202, true]);
    const town = join(dir, keptName(STARTER, SEED, "town-0", codeMark()));
    const answered = async (tries = 3000): Promise<Response> => {
      const res = await ask();
      if (res.status === 200 || tries === 0) return res;
      await Bun.sleep(20);
      return answered(tries - 1);
    };
    const piece = await answered();
    expect(piece.status).toBe(200);
    expect(existsSync(town)).toBe(true);
    // The piece was made before the line came to the capital's part: which was made on the piece's way, and found kept after.
    const order = asked.map((a) => a.part);
    expect(order.indexOf(keptKey(MIDDLE))).toBeLessThan(order.indexOf("town-0"));
    expect(asked.find((a) => a.part === "town-0")?.made).toBe(false);
    // The piece is the land with the capital's part laid (as a page has it), tile for tile.
    const laid = openRegion(STARTER, SEED, { base: readBase(baseBytes(region.layout)), works: false });
    laid.layout.addTown(readTown(new Uint8Array(await Bun.file(town).arrayBuffer())));
    const capital = laid.layout.towns[0] ?? { x: 0, y: 0 };
    const { x0, y0 } = keptPiece(capital, MIDDLE);
    const got = readKeptPiece(new Uint8Array(await piece.arrayBuffer()));
    expect([got?.x0, got?.y0]).toEqual([x0, y0]);
    expect(new Uint8Array(await new Response(await ask().then((r) => r.arrayBuffer())).arrayBuffer())).toEqual(
      workKeptPiece(laid.land, x0, y0),
    );
    await dispose();
  }, 300_000);
});

describe("a plan that must be baked (COUNTRY_PLAN_BAKED)", () => {
  it("not whole in the folder: Leaf does not start, says how many parts are kept and what to do, and lets nothing go", async () => {
    const dir = mkdtempSync(join(tmpdir(), "leaf-kept-"));
    dirs.push(dir);
    // This build's base alone, and a part another build kept: a folder copied from an older release.
    writeFileSync(join(dir, keptName(STARTER, SEED, "base", codeMark())), baseBytes(testRegion().layout));
    const other = join(dir, keptName(STARTER, SEED, "town-0", "00000000"));
    writeFileSync(other, new Uint8Array([1]));
    const built = await Effect.runPromiseExit(
      Effect.scoped(Layer.build(planPartsIn({ dir, seed: SEED, planner, baked: true }))).pipe(
        Effect.provide(BunServices.layer),
      ),
    );
    expect(Exit.isFailure(built)).toBe(true);
    expect(String(Exit.isFailure(built) ? built.cause : "")).toContain(
      `keeps 1 of the ${PARTS.length} parts of this build's plan (code ${codeMark()}); files another build kept there: 1`,
    );
    expect(existsSync(other)).toBe(true);
  });

  it("whole in the folder: Leaf starts", async () => {
    const dir = mkdtempSync(join(tmpdir(), "leaf-kept-"));
    dirs.push(dir);
    for (const part of PARTS) writeFileSync(join(dir, keptName(STARTER, SEED, part, codeMark())), new Uint8Array([1]));
    const built = await Effect.runPromiseExit(
      Effect.scoped(Layer.build(planPartsIn({ dir, seed: SEED, planner, baked: true }))).pipe(
        Effect.provide(BunServices.layer),
      ),
    );
    expect(Exit.isSuccess(built)).toBe(true);
  }, 30_000);
});
