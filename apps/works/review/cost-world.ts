/** Synthetic Works population on play.ts. Overlay apps/api/test/stage-world.ts on the ref being measured. */
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

import { roomy } from "@sequoia-leaf/country";
import { create, encode } from "@sequoia-leaf/factory";
import { supplied } from "@sequoia-leaf/factory/test/goals.ts";
import { ESTATE_YARD, readWorld, type Site } from "@sequoia-leaf/world";
import { readRegion } from "@sequoia-leaf/world/regions";

import { stageEstate } from "./estate.ts";
import { placeHome } from "./stage.ts";

const YARDS = 46;
const FIELD = { regions: 6, homes: 48 };
export type Population = 1 | 10 | "stress" | "field";
const capacity = (sites: readonly Site[]) => sites.filter((s) => s.kind === "home").length;

/**
 * The first region has 174 home sites. At 10x keep the same density, using the first prefix of
 * real regions with at least ten times the home sites. Reuse scratch/regions across measured refs.
 * To prepare separately, bun packages/world/tools/grow.ts <n> <scratch>/regions resumes where it left off.
 */
export async function prepareWorld(tree: string, scratch: string, scale: Population): Promise<string[] | null> {
  if (scale === 1) return ["--world", "0"];
  const dir = resolve(scratch, "regions");
  let count = capacity(readWorld(readFileSync(join(tree, "packages/world/data/world.json"), "utf8")).sites);
  const want = scale === "stress" ? 215 : scale === "field" ? FIELD.homes : count * scale;
  const extra = scale === "field" ? FIELD.regions - 1 : 0;
  let n = 0;
  while (n < extra || count < want) {
    const file = join(dir, String(++n), "world.json");
    if (!existsSync(file)) {
      // About 7s a region. Grow in batches of at most 10, counting actual sites (a town plans up to 22).
      const last = Math.max(extra, n - 1 + Math.min(10, Math.ceil((want - count) / 22)));
      const grow = Bun.spawn(["bun", "packages/world/tools/grow.ts", String(last), dir], {
        cwd: tree,
        stdout: "ignore",
        stderr: "inherit",
      });
      // oxlint-disable-next-line no-await-in-loop -- each region grows from those before it
      if ((await grow.exited) !== 0) throw new Error(`Growth failed after ${count} of ${want} home sites`);
      return null;
    }
    count += capacity(readRegion(readFileSync(file, "utf8")).sites);
  }
  return ["--world", "0", "--regions", `${dir}:${n}`];
}

async function ask(base: string, path: string, op?: unknown): Promise<Response> {
  const res = await fetch(base + path, {
    headers: { cookie: "seq_session=tester", origin: base, "content-type": "application/json" },
    ...(op === undefined ? {} : { method: "POST", body: JSON.stringify({ stage: [op] }) }),
  });
  if (!res.ok) throw new Error(`${path} answered ${res.status}: ${await res.text()}`);
  return res;
}

async function hold(base: string, op: unknown): Promise<void> {
  const { made }: { made: { is: string } | null } = await (await ask(base, "/test/play/world", op)).json();
  if (made?.is !== "held") throw new Error(`Could not stage ${JSON.stringify(op)}: ${JSON.stringify(made)}`);
}

/** Keep Tester on the same capital estate across both yard sizes. */
async function own(base: string, yard: "small" | "large" | "buggy"): Promise<void> {
  const world = readWorld(await (await ask(base, "/v1/game/world/regions/0/world.json")).text());
  if (yard === "buggy") {
    const driver = create({ tier: 8, seed: 3 });
    supplied(driver, "buggy");
    await (await ask(base, "/test/play/works", { text: encode(driver) })).text();
    await placeHome(base, world, driver);
    return;
  }
  const home = world.sites.find((s) => s.kind === "home" && s.town === 0 && roomy(s, ESTATE_YARD));
  if (!home) throw new Error("No capital estate fits the largest yard");
  await (await ask(base, "/test/play/works", { yard })).text();
  await hold(base, { home: home.id });
}

export async function stageWorld(
  base: string,
  scale: Population,
  buggy = false,
  estate = false,
): Promise<{ yards: number; homes: number; visit: string }> {
  if (estate)
    await stageEstate(base, readWorld(await (await ask(base, "/v1/game/world/regions/0/world.json")).text()), buggy);
  else await own(base, buggy ? "buggy" : "small");
  const total = scale === "stress" ? 215 : scale === "field" ? FIELD.homes : YARDS * scale;
  // One population at a time to stay within the server's request timeout. The first includes Tester.
  for (let n = 1; n < total; n += YARDS) {
    const neighbours = Math.min(YARDS, total - n);
    // oxlint-disable-next-line no-await-in-loop -- the next batch takes the homes this one left free
    await hold(base, { neighbours, total });
  }
  const world: {
    mine: number | null;
    placed: boolean;
    claims: { site: number; player: string; rev: number }[];
  } = await (await ask(base, "/v1/game/world")).json();
  const yards = world.claims.filter((c) => c.rev > 0);
  const visit = yards.find((c) => c.site !== world.mine);
  if (!world.placed || !visit || yards.length !== total || world.claims.length !== total)
    throw new Error(
      `Staged ${yards.length}/${total} yards and ${world.claims.length}/${total} homes, Tester on ${world.mine}`,
    );
  return { yards: yards.length, homes: world.claims.length, visit: visit.player };
}

export async function largeYard(base: string): Promise<void> {
  await own(base, "large");
}
