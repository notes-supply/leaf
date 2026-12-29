/** The Works picture plans share the play server, its staging route and the choice of a home. */
/* oxlint-disable no-await-in-loop -- site attempts are ordered */
import { fits, yardNeeds } from "@sequoia-leaf/country";
import { OUTPOST_FLAT, outpostPrice, type Yard } from "@sequoia-leaf/factory";
import type { Site, World } from "@sequoia-leaf/world";

import { freePort } from "../../../packages/kit/tools/browser.ts";
import { starting } from "../../../packages/kit/tools/journey.ts";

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

export async function stageDockQueue(base: string, world: World) {
  const gate = world.sites.find((s) => s.kind === "outpost");
  if (!gate) throw Error("No outpost");
  await stage(base, "town", [{ coins: 1_000_000 }]);
  await stage(base, "world", [{ outpost: gate.id }, { olderRoute: true }]);
}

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

/** play.ts announces its own address after seeding the world and connecting
 * the walkers. This works with old revisions too. Never relay its sign-in output. */
export async function waitForPlay(output: ReadableStream<Uint8Array>, base: string, page: string, signal: AbortSignal) {
  const ready = `Leaf is playing at ${base}/`;
  const reader = output.getReader();
  const decoder = new TextDecoder();
  const abort = () => void reader.cancel();
  signal.addEventListener("abort", abort, { once: true });
  try {
    let tail = "";
    for (;;) {
      signal.throwIfAborted();
      const { done, value } = await reader.read();
      if (done) throw Error("The play server stopped before it was ready");
      tail += decoder.decode(value, { stream: true });
      if (tail.includes(ready)) break;
      tail = tail.slice(1 - ready.length);
    }
  } finally {
    signal.removeEventListener("abort", abort);
    reader.releaseLock();
  }
  starting("checking the page on the play server");
  const response = await fetch(base + page, { method: "HEAD", signal });
  if (!response.ok) throw Error(`The play server answered ${response.status} for ${page}`);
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
      ...(writer ? { LEAF_JOURNEY_DB: writer.database } : {}),
    },
    stdout: "pipe",
    stderr: writer ? "inherit" : "ignore",
  });
  const stop = async () => void (server.kill(), await server.exited);
  const signal = AbortSignal.timeout(60_000);
  try {
    await waitForPlay(server.stdout, base, page, signal);
    return { base, stop };
  } catch (error) {
    const code = error instanceof Error && "code" in error ? String(error.code) : "";
    starting(`stopping after play server startup failed${/^[A-Z_]+$/.test(code) ? " (" + code + ")" : ""}`);
    await stop();
    if (signal.aborted) throw Error("The play server did not come up in 60 seconds", { cause: error });
    throw error;
  }
}

export async function stageThanks(base: string, long = false) {
  if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(base)) throw Error("The staged sign needs its local play server");
  const seen: unknown = await (
    await fetch(`${base}/v1/game/world`, { headers: { cookie: "seq_session=tester" } })
  ).json();
  const claims =
    typeof seen === "object" && seen !== null && "claims" in seen && Array.isArray(seen.claims) ? seen.claims : [];
  const mine = typeof seen === "object" && seen !== null && "mine" in seen ? seen.mine : null;
  const others = claims.flatMap((c: unknown) =>
    isRecord(c) && typeof c.player === "string" && typeof c.site === "number" && c.site !== mine
      ? [{ player: c.player, site: c.site }]
      : [],
  );
  const title = "Thanks for testing Leaf",
    from = "Poppy";
  const plaques = (
    [
      ["Ash", "That drawing of the backwards belt finally helped me work out what was going on."],
      ["Birchwood", "You found the missing carts. All of them. In one shed."],
      [
        "Clover",
        long
          ? `Thanks for trying the map on your phone on the train. I still have the drawing you folded into your ticket. You marked each bend in blue and put a little cross by the tree where your cart got stuck.
The first time I took your route it was almost dark. I could see the wharf lights down below before the track turned, exactly where you said. Someone had left a basket of apples on the bench.
I took the long road back with a bell tied under the seat. Every time I crossed a bridge I counted. Four bridges out and five back! I found the one you missed behind the sawmill, just before the turn for home.`
          : "Thanks for trying the map on your old phone on the train.",
      ],
      ["Ember", "You drew me a much better furnace on the back of a receipt."],
      ["Moss", "The windmill in the corner of your yard was the first one I ever saw running."],
      ["Fern", "Thanks for sitting with the new players until everyone got a belt moving."],
      ["Rowan", "I still have your sketch of the bridge over the river."],
      ["Willow", "You found a way to get a whole train into a one-cart siding."],
      ["Pip", "The cat got a basket because you asked where he slept."],
    ] as const
  ).map(([name, text], i) => ({ name, text, player: i % 3 ? others[(i % 3) - 1]?.player : undefined }));
  const res = await fetch(`${base}/v1/game/admin/tuning/thanks`, {
    method: "PUT",
    headers: { authorization: "Bearer staff", "content-type": "application/json", origin: base },
    body: JSON.stringify({
      title,
      from,
      plaques,
    }),
  });
  if (!res.ok) throw Error(`Could not stage the sign: ${res.status}`);
  return { title, from, plaques, secondSite: others[0]?.site };
}
