// leaf-dry: play_state works_lands -> yards unreadable outposts changed ore crystal sand salvage deadfall resin clay tar stone coal mostOne gatherers working unpowered blocked otherState aheadCarries aheadOther aheadNothing stalled
// bun apps/api/test/bed-seams-dry-run.ts <database path>
// An outpost's house's beds read back as seams (13-12, the lead; `Land.rich`), on a database opened read-only: only counts
// leave (no player, no name, no id). For each held outpost: the tiles of its beds that are seams now, by thing, and the
// most of one thing on one outpost. Then the gatherers standing on such a tile, and of those, the ones in trouble after
// ten minutes (6,000 ticks) that were not in trouble on a copy whose beds stay ordinary: what a load would stop. Each
// such gatherer's state as read (working, unpowered, blocked, or another), and what is ahead of it: a piece that carries
// (a belt and its like, which carry a load as any thing), another piece, or nothing.
import { Database } from "bun:sqlite";

import * as F from "@sequoia-leaf/factory";

import { landsOf } from "../src/world/land.ts";

const TICKS = 6000;
const THINGS = ["ore", "crystal", "sand", "salvage", "deadfall", "resin", "clay", "tar", "stone", "coal"] as const;
type Thing = (typeof THINGS)[number];
const NAMED = new Map<number, Thing>(THINGS.map((t) => [F.item(t), t]));

const path = process.argv[2];
if (path === undefined) throw new Error("Usage: bun apps/api/test/bed-seams-dry-run.ts <database path>");
const db = new Database(path, { readonly: true });
const bodyOf = db.query<{ body: string }, [string]>("SELECT body FROM works_lands WHERE id = ?");
const bodies = (text: string): Map<string, string> =>
  new Map(
    F.landsNamed(text).flatMap((id) => {
      const body = bodyOf.get(id)?.body;
      return body === undefined ? [] : [[id, body]];
    }),
  );

/** The tiles of a land that were an ordinary bed in its record and are seams now. */
function bedTiles(land: F.Land): number[] {
  const body = land.id === undefined ? undefined : bodyOf.get(land.id)?.body;
  const raw = body === undefined ? null : F.landPartsOf(body);
  if (raw === null || land.rich === undefined) return [];
  const out: number[] = [];
  for (let i = 0; i < land.deposit.length; i++)
    if ((land.deposit[i] ?? F.NONE) !== F.NONE && (raw.rich?.[i] ?? 0) <= 1 && (land.rich[i] ?? 0) > 1) out.push(i);
  return out;
}

/** The pieces in trouble, by tile, among `tiles` of an outpost. */
const troubled = (p: F.Yard, tiles: readonly number[]): Set<number> =>
  new Set(tiles.filter((i) => F.status(p, i)?.trouble === true));

const n = {
  yards: 0,
  unreadable: 0,
  outposts: 0,
  changed: 0,
  ...(Object.fromEntries(THINGS.map((t) => [t, 0])) as Record<Thing, number>),
  mostOne: 0,
  gatherers: 0,
  working: 0,
  unpowered: 0,
  blocked: 0,
  otherState: 0,
  aheadCarries: 0,
  aheadOther: 0,
  aheadNothing: 0,
  stalled: 0,
};

for (const { state } of db
  .query<{ state: string }, []>("SELECT state FROM play_state WHERE game = 'works' ORDER BY player_id")
  .iterate()) {
  n.yards++;
  const lands = landsOf(state, bodies(state));
  const y = F.decode(state, lands);
  if (y === null) {
    n.unreadable++;
    continue;
  }
  const beds = y.outposts.map((p) => bedTiles(p.land));
  const on = y.outposts.map((p, k) => (beds[k] ?? []).filter((i) => p.kind[i] === F.GATHERER));
  for (const [k, tiles] of beds.entries()) {
    n.outposts++;
    if (tiles.length > 0) n.changed++;
    const by = new Map<Thing, number>();
    for (const i of tiles) {
      const t = NAMED.get(y.outposts[k]?.land.deposit[i] ?? F.NONE);
      if (t !== undefined) by.set(t, (by.get(t) ?? 0) + 1);
    }
    for (const [t, c] of by) {
      n[t] += c;
      n.mostOne = Math.max(n.mostOne, c);
    }
    n.gatherers += on[k]?.length ?? 0;
    for (const i of on[k] ?? []) {
      const state = y.outposts[k] === undefined ? undefined : F.status(y.outposts[k], i)?.state;
      if (state === "working" || state === "unpowered" || state === "blocked") n[state]++;
      else n.otherState++;
      const p = y.outposts[k];
      const next = p === undefined ? -1 : F.ahead(p, i);
      const kind = next < 0 || p === undefined ? F.NONE : (p.kind[next] ?? F.NONE);
      if (kind === F.NONE) n.aheadNothing++;
      else if (F.carries(kind)) n.aheadCarries++;
      else n.aheadOther++;
    }
  }
  if (on.every((tiles) => tiles.length === 0)) continue;
  // A copy whose beds stay ordinary, and this one, ten minutes each: a gatherer the load puts in trouble.
  const before = new Map(
    [...lands].map(([id, land]) => {
      const k = y.outposts.findIndex((p) => p.land.id === id);
      const bed = new Set(beds[k] ?? []);
      return [
        id,
        bed.size === 0 ? land : { ...land, rich: Uint8Array.from(land.rich ?? [], (r, i) => (bed.has(i) ? 0 : r)) },
      ];
    }),
  );
  const old = F.decode(state, before);
  if (old === null) {
    n.unreadable++;
    continue;
  }
  for (let t = 0; t < TICKS; t++) {
    F.step(y);
    F.step(old);
  }
  y.outposts.forEach((p, k) => {
    const tiles = on[k] ?? [];
    const was = old.outposts[k] === undefined ? new Set<number>() : troubled(old.outposts[k], tiles);
    for (const i of troubled(p, tiles)) if (!was.has(i)) n.stalled++;
  });
}

console.log(JSON.stringify(n));
process.exit(n.unreadable === 0 ? 0 : 1);
