/** The Works picture plans share the play server, its staging route and the choice of a home. */
/* oxlint-disable no-await-in-loop -- site attempts are ordered */
import { fits, yardNeeds } from "@sequoia-leaf/country";
import { OUTPOST_FLAT, outpostPrice, type Yard } from "@sequoia-leaf/factory";
import type { Site, World } from "@sequoia-leaf/world";

import { freePort } from "../../../packages/kit/tools/browser.ts";

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

/** Stages on the play server at `base`: the game's ops, as Tester or as a member of the crowd named `as`. */
export async function stage(base: string, game: string, ops: unknown[], as?: string): Promise<unknown> {
  const res = await fetch(`${base}/test/play/${game}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin: base,
      ...(as === undefined ? {} : { cookie: `seq_session=as-${as.toLowerCase()}` }),
    },
    body: JSON.stringify({ stage: ops }),
  });
  if (!res.ok) throw new Error(`staging ${game}: ${res.status}`);
  const body: unknown = await res.json();
  return typeof body === "object" && body !== null && "made" in body ? body.made : null;
}

/** Tester's home taken (or the crowd member `as`'s): the first home site, town by town, whose box holds the yard, as `pair.ts` takes it. */
export async function placeHome(base: string, world: World, yard: Yard, as?: string): Promise<Site> {
  const need = yardNeeds(yard);
  const order = world.towns.flatMap((t) => world.sites.filter((s) => s.kind === "home" && s.town === t.id));
  let said: unknown = null;
  for (const site of order.filter((s) => fits(s, need)).slice(0, 40)) {
    said = await stage(base, "world", [{ home: site.id }], as);
    if (isRecord(said) && said.is === "held" && typeof said.site === "number") {
      const at = said.site;
      const taken = world.sites.find((s) => s.id === at);
      if (taken !== undefined) return taken;
    }
  }
  throw new Error("No suitable home was available");
}

export { freePort };

/** Buy the earlier gates through the server, leaving Green Field for the mouse to take at the first flat price. */
export async function beforeTenth(base: string, world: World): Promise<Site> {
  const gates = world.sites.filter((s) => s.kind === "outpost");
  const target = gates.find((s) => s.name === "Green Field");
  if (!target) throw new Error("Missing Green Field");
  const buys = gates
    .filter((s) => s !== target)
    .slice(0, OUTPOST_FLAT - 1)
    .map((s, held) => ({ outpost: s.id, price: outpostPrice(held) }));
  const coins = buys.reduce((sum, buy) => sum + buy.price, outpostPrice(buys.length));
  await stage(base, "town", [{ coins }]);
  const result = await stage(base, "world", buys);
  if (!isRecord(result) || result.is !== "done") throw new Error("Could not take the first nine gates");
  return target;
}

/** A play server on `site`'s pages; stopped by the returned function. */
export async function serve(
  repo: string,
  site: string,
  page: string,
  flags: string[] = [],
  outposts = false,
  writer?: { port: number; database: string },
): Promise<{ base: string; stop: () => Promise<void> }> {
  const port = writer?.port ?? freePort();
  const base = `http://127.0.0.1:${port}`;
  const server = Bun.spawn(["bun", "apps/api/test/play.ts", String(port), site, "--world", "14", ...flags], {
    cwd: repo,
    env: {
      ...process.env,
      BUN_RUNTIME_TRANSPILER_CACHE_PATH: "0",
      WORLD_OUTPOSTS: outposts ? "1" : "0",
      ...(writer ? { LEAF_JOURNEY_DB: writer.database, BUN_JSC_useStochasticMutatorScheduler: "0" } : {}),
    },
    stdout: "ignore",
    stderr: writer ? "inherit" : "ignore",
  });
  const up = Date.now();
  while (
    !(await fetch(base + page).then(
      (r) => r.ok,
      () => false,
    ))
  ) {
    if (server.exitCode !== null || Date.now() - up > 60_000) {
      server.kill();
      await server.exited;
      throw new Error("The play server did not come up");
    }
    await Bun.sleep(300);
  }
  return { base, stop: async () => void (server.kill(), await server.exited) };
}
