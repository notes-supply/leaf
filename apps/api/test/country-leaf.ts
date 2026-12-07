/**
 * A Leaf with the country open on the test country (`country-sites.ts`) for the homes' tests
 * (`country-homes.test.ts`, `country-moves.test.ts`): its routes for alice, bob and carol, their
 * yards kept and read, and somebody in the country's room to hear its marks.
 */
import { afterEach } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { encodeCountryMove, Flag, type PlayerId, playerId, SERVER_HZ, TILE_UNITS } from "@sequoia-leaf/core";
import { FACTORY, LAND, type Yard } from "@sequoia-leaf/factory";
import { staged } from "@sequoia-leaf/factory/test/yards.ts";
import { Effect } from "effect";

import type { Mojang } from "../src/game/mojang.ts";
import type { CountryRoom } from "../src/live/country.ts";
import { testSites } from "./country-sites.ts";
import { fakeBackend, type Fakes, sessionOf, testLeaf } from "./support.ts";
import { WITHIN } from "./waits.ts";

/** Wednesday 25 November 2026, noon UTC. */
export const T0 = Date.UTC(2026, 10, 25, 12);
export const alice = playerId("10000000-0000-0000-0000-00000000000a");
export const bob = playerId("10000000-0000-0000-0000-00000000000b");
export const carol = playerId("10000000-0000-0000-0000-00000000000c");

/** The Leafs a test file opens, let go after each test, and a folder of its own for a database on file. */
export function countryLeaves() {
  const leaves: { dispose: () => Promise<void> }[] = [];
  const folders: string[] = [];
  afterEach(async () => {
    await Promise.all(leaves.splice(0).map((leaf) => leaf.dispose()));
    for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true });
  });
  const folder = (): string => {
    const made = mkdtempSync(join(process.env.TMPDIR ?? tmpdir(), "homes-"));
    folders.push(made);
    return made;
  };
  /** A Leaf with the country open (or shut) on the test country, and its routes, for alice, bob and carol; with stand-ins of its play service (`more`). */
  function leafWith(
    countryOpen = true,
    databasePath = ":memory:",
    mojang?: Mojang["Service"],
    more: Pick<Fakes, "playing" | "sites" | "catchup" | "play" | "logged" | "logLevel" | "warm"> = {},
    workers = 0,
  ) {
    const clock = { now: T0 };
    const fake = fakeBackend({
      "alice-token": () => Response.json(sessionOf(alice, "Alice")),
      "bob-token": () => Response.json(sessionOf(bob, "Bob")),
      "carol-token": () => Response.json(sessionOf(carol, "Carol")),
    });
    const leaf = testLeaf(
      clock,
      fake.fetcher,
      { countryOpen, databasePath, playWorkers: workers },
      { sites: testSites, ...more, ...(mojang === undefined ? {} : { mojang }) },
    );
    const app = leaf.app();
    leaves.push(app, leaf);
    const call = (who: string, method: string, path: string, body?: unknown) =>
      app.request(path, {
        method,
        headers: { Authorization: `Bearer ${who}-token`, "Content-Type": "application/json" },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
    /** A call answered once what it waits for is worked out: asked again while it is `202`, for at most `WITHIN`. */
    const settled = async (
      who: string,
      method: string,
      path: string,
      body?: unknown,
      by = performance.now() + WITHIN,
    ): Promise<Response> => {
      const res = await call(who, method, path, body);
      if (res.status !== 202) return res;
      if (performance.now() > by) throw new Error(`${method} ${path} was never more than coming`);
      // The thread works meanwhile.
      await Bun.sleep(5);
      return settled(who, method, path, body, by);
    };
    return { clock, leaf, app, call, settled };
  }
  /** Lets go of every Leaf opened so far, as a deploy stops one. */
  const stopAll = () => Promise.all(leaves.splice(0).map((leaf) => leaf.dispose()));
  return { leafWith, folder, stopAll };
}

/** An answer's JSON, as a record. */
export const jsonOf = async (res: Response): Promise<Record<string, unknown>> => {
  const v: unknown = await res.json();
  return typeof v === "object" && v !== null && !Array.isArray(v) ? Object.fromEntries(Object.entries(v)) : {};
};

/** Keeps a yard as a player's, written now. */
export const keep = (leaf: ReturnType<typeof testLeaf>, player: PlayerId, yard: Yard) =>
  leaf.query(
    (sql) => sql`
      INSERT INTO play_state (player_id, game, rev, state, updated_at) VALUES (${player}, 'works', 1, ${FACTORY.encode(yard)}, ${T0})
    `,
  );
/**
 * What a page that read the player's yard now names with each batch (`on`, as Leaf answers it:
 * `playsOn`): the home's land record and the `rev` it was placed at; null on the guild land, never
 * placed. Read off what is stored, so asking runs no job (`country-stale-page.test.ts` holds it to
 * Leaf's answer).
 */
export async function onNow(leaf: ReturnType<typeof testLeaf>, player: PlayerId): Promise<string | null> {
  const [row] = await leaf.query<{ state: string; placed: number }>(
    (sql) => sql`SELECT state, placed FROM play_state WHERE player_id = ${player} AND game = 'works'`,
  );
  if (row === undefined) return null;
  const land: unknown = Reflect.get(Object(JSON.parse(row.state)), "land");
  const home = typeof land === "string" ? land : null;
  return home === null && row.placed === 0 ? null : `${home ?? "guild"}@${row.placed}`;
}
export const stateOf = async (leaf: ReturnType<typeof testLeaf>, player: PlayerId) =>
  (await leaf.query<{ state: string }>((sql) => sql`SELECT state FROM play_state WHERE player_id = ${player}`))[0]
    ?.state;
export const counts = (leaf: ReturnType<typeof testLeaf>) =>
  leaf.query(
    (sql) => sql`SELECT (SELECT count(*) FROM world_claims) AS claims, (SELECT count(*) FROM works_lands) AS lands`,
  );

/** The gate goes, a town over: a ring-2 plot of the guild land, owned, so the yard has reached the second ring. */
export function reachingRing2(): { yard: Yard; plot: { id: string; name: string } } {
  const y = staged("gate");
  const plot = LAND.plots.find((p) => p.ring === 2);
  if (!plot) throw new Error("the guild land has no second ring");
  y.plots.push(plot.plot);
  return { yard: y, plot };
}

/** Somebody in the country's room standing at a tile, and what they are sent. */
export function listener(room: CountryRoom["Service"], at: { x: number; y: number }, n: number) {
  const said: Record<string, unknown>[] = [];
  const outbox = {
    send: (frame: string | Uint8Array) => {
      if (typeof frame === "string") said.push(JSON.parse(frame));
      return true;
    },
    connection: () => ({ writeIf: () => Effect.void }),
    close: () => undefined,
  };
  const who = { player: `00000000-0000-4000-8000-0000000000${n}0`, name: `Near${n}`, rank: null, guest: false };
  const d = room.join(who, outbox, 0, SERVER_HZ, 3);
  const going = {
    x: at.x * TILE_UNITS,
    y: at.y * TILE_UNITS,
    vx: 0,
    vy: 0,
    facing: 0,
    pose: 0,
    flags: Flag.Moving,
    jump: 0,
    mode: "foot" as const,
  };
  const move = room.read(encodeCountryMove(1, going));
  if (!move) throw new Error("the move did not read");
  room.move(d.member.id, move.seq, move.motion, 0);
  return said;
}
export const marksIn = (said: Record<string, unknown>[]) => said.filter((m) => m["t"] === "marks");

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** Whether somebody has heard a mark of this key put. */
export const heardPut = (said: Record<string, unknown>[], key: string): boolean =>
  marksIn(said).some((m) => Array.isArray(m["put"]) && m["put"].some((put) => isRecord(put) && put["key"] === key));

/** A mark's last word in what somebody heard: its owner as last put, or `gone`; undefined for none heard. */
export function lastWord(said: Record<string, unknown>[], key: string): unknown {
  let word: unknown;
  for (const m of marksIn(said)) {
    for (const put of Array.isArray(m["put"]) ? m["put"] : [])
      if (isRecord(put) && put["key"] === key) word = isRecord(put["body"]) ? put["body"]["owner"] : undefined;
    if (Array.isArray(m["gone"]) && m["gone"].includes(key)) word = "gone";
  }
  return word;
}
