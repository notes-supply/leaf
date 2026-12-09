// bun apps/api/test/land-proof.ts <yards folder> [--part k/n]
// The real-yard proof of homes on the world, through Leaf's own calls: each yard of a folder (read, never copied; named
// by 8 characters; only counts said) is kept for a member and again for their twin, who never takes a home. The member
// takes a home site of their own, the first no member has used whose outline holds it (`POST /v1/game/world/claim`),
// both are run an hour by Leaf (`GET /v1/game/play/works`), the member moves once to the next such site while they can
// (settled, they cannot: said so), both are read again, and the two are held alike by the placed check's line
// (`sameLine`): ticks run, till, goals, orders, each guild plot's state and every piece and plan, tile for tile from
// the yard plot's corner. Exits 1 on any difference.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { type PlayerId, playerId } from "@sequoia-leaf/core";
import { holds, yardRule } from "@sequoia-leaf/country";
import { worldSiteGround } from "@sequoia-leaf/country/world";
import * as F from "@sequoia-leaf/factory";
import { fieldsApart, forgetting, landsBeside, yardsIn, yardText } from "@sequoia-leaf/factory/review/exact.ts";
import { sameLine } from "@sequoia-leaf/factory/review/placed.ts";
import { readWorld } from "@sequoia-leaf/world";

import { worldGround } from "../src/world/land.ts";
import { fakeBackend, HOUR, sessionOf, testLeaf } from "./support.ts";

const folder = process.argv[2] ?? "";
// `--part k/n`: every nth yard from the kth, for runs side by side.
const cut = /--part (\d+)\/(\d+)/.exec(process.argv.slice(3).join(" "));
const [part, parts] = [Number(cut?.[1] ?? 0), Number(cut?.[2] ?? 1)];
const world = readWorld(
  readFileSync(fileURLToPath(import.meta.resolve("@sequoia-leaf/world/data/world.json")), "utf8"),
);
const homes = world.sites.flatMap((s, place) => (s.kind === "home" ? [{ s, place }] : []));
const ground = worldGround(world.size);
/** Home sites taken or moved to, each by one member only. */
const used = new Set<number>();
/** The next home site no member has used whose outline holds the yard (as the page offers it), marked used. */
const siteFor = (y: F.Yard): number | undefined => {
  const home = homes.find(({ s, place }) => !used.has(s.id) && holds(worldSiteGround(ground, s, place), yardRule(y)));
  if (home !== undefined) used.add(home.s.id);
  return home?.s.id;
};
const yards = yardsIn(folder).filter((_, n) => n % parts === part);
const T0 = Date.UTC(2026, 11, 9, 12);
const players = Array.from({ length: yards.length * 2 }, (_, k) =>
  playerId(`30000000-0000-4000-8000-${(k + 1).toString(16).padStart(12, "0")}`),
);
const token = (p: PlayerId) => `t-${p}`;
const clock = { now: T0 };
const { fetcher } = fakeBackend(
  Object.fromEntries(players.map((p, k) => [token(p), () => Response.json(sessionOf(p, `P${k}`, "CAPTAIN"))])),
);
const leaf = testLeaf(clock, fetcher, { worldOpen: true });
const app = leaf.app();
const call = async (player: PlayerId, method: string, path: string, body?: unknown) => {
  const res = await app.request(path, {
    method,
    headers: {
      Cookie: `seq_session=${token(player)}`,
      Origin: "https://leaf.seqwawa.com",
      "Content-Type": "application/json",
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const json: unknown = await res.json();
  return {
    status: res.status,
    code: typeof json === "object" && json !== null ? Reflect.get(json, "code") : undefined,
  };
};
const stored = async (p: PlayerId) =>
  (
    await leaf.query<{ state: string }>(
      (sql) => sql`SELECT state FROM play_state WHERE player_id = ${p} AND game = 'works'`,
    )
  )[0]?.state ?? "";
const read = async (text: string): Promise<F.Yard | null> => {
  const ids = F.landsNamed(text);
  const rows = await Promise.all(
    ids.map((id) => leaf.query<{ body: string }>((sql) => sql`SELECT body FROM works_lands WHERE id = ${id}`)),
  );
  const lands: F.Lands = new Map(
    ids.flatMap((id, k) => {
      const land = F.landFromRecord(rows[k]?.[0]?.body ?? "", id);
      return land === null ? [] : [[id, land] as const];
    }),
  );
  return F.decode(text, lands);
};

let [apart, moved, settled, refused] = [0, 0, 0, 0];
for (const [k, { yard, file }] of yards.entries()) {
  const [member, twin] = [players[2 * k], players[2 * k + 1]];
  if (member === undefined || twin === undefined) continue;
  const y = F.decode(forgetting(yardText(file)), landsBeside(file));
  if (y === null) continue;
  y.at = T0;
  y.seen = F.here(y);
  const text = F.encode(y);
  for (const p of [member, twin])
    // oxlint-disable-next-line no-await-in-loop -- one row after another
    await leaf.query(
      (sql) =>
        sql`INSERT INTO play_state (player_id, game, rev, state, updated_at) VALUES (${p}, 'works', 1, ${text}, ${T0})`,
    );
  clock.now = T0;
  // oxlint-disable-next-line no-await-in-loop -- one member at a time
  const took = await call(member, "POST", "/v1/game/world/claim", { site: siteFor(y) });
  if (took.status !== 200) {
    refused++;
    console.log(JSON.stringify({ yard: yard.slice(0, 8), took: took.code }));
    continue;
  }
  // oxlint-disable-next-line no-await-in-loop -- one member at a time
  await call(twin, "GET", "/v1/game/play/works");
  clock.now = T0 + HOUR;
  for (const p of [member, twin])
    // oxlint-disable-next-line no-await-in-loop -- one read after another
    await call(p, "GET", "/v1/game/play/works");
  // The move to the next site that holds the yard as it is after the hour.
  // oxlint-disable-next-line no-await-in-loop -- one member at a time
  const after = (await read(await stored(member))) ?? y;
  // oxlint-disable-next-line no-await-in-loop -- one member at a time
  const move = await call(member, "POST", "/v1/game/world/claim", { site: siteFor(after) });
  if (move.status === 200) moved++;
  else if (move.code === "settled") settled++;
  else refused++;
  // oxlint-disable-next-line no-await-in-loop -- one member at a time
  await call(twin, "GET", "/v1/game/play/works");
  // oxlint-disable-next-line no-await-in-loop -- one member at a time
  const [a, b] = [await read(await stored(member)), await read(await stored(twin))];
  if (a === null || b === null) {
    apart++;
    console.log(JSON.stringify({ yard: yard.slice(0, 8), read: [a !== null, b !== null] }));
    continue;
  }
  const ids = a.land.plots.filter((p) => F.LAND.plots.some((g) => g.id === p.id)).map((p) => p.id);
  const hour = { ran: a.tick - y.tick, coins: [] };
  const differences = fieldsApart(sameLine(yard.slice(0, 8), a, ids, hour), sameLine(yard.slice(0, 8), b, ids, hour));
  apart += differences.length;
  console.log(
    JSON.stringify({
      yard: yard.slice(0, 8),
      move: move.status === 200 ? "moved" : (move.code ?? move.status),
      ticks: a.tick - y.tick,
      differences: differences.length,
      ...(differences.length > 0 ? { first: differences.slice(0, 3).map((d) => d.field) } : {}),
    }),
  );
}
console.log(JSON.stringify({ yards: yards.length, apart, moved, settled, refused }));
await app.dispose();
await leaf.dispose();
process.exit(apart > 0 || refused > 0 ? 1 : 0);
