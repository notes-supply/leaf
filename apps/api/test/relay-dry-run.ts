// bun apps/api/test/relay-dry-run.ts <database path> [--explain]
// What laying every Works yard of before the world again round what it built (`relaid`, `world/land.ts`) would do, on a
// database opened read-only, in memory only: nothing is written, nothing kept, and only numbers are said (no player, no
// name, no id). Each yard is laid where Leaf would lay it: on its home site (`world_homes`); else on the home Leaf would
// pick for it (`houseFor`, each picked one taken for the next), counted by town; else, where no free home takes it, off
// the world. It says
// how many yards there are, how many are of before the world, how many the sweep would house and where; the yards
// refused, by reason; the gate (`relay-check.ts`: yards with any progress lost, by what, must be 0); the layout (yards
// kept whole, pieces given back, output after ten minutes otherwise); what gets worse that the lead weighs (the goal in
// hand, the cheapest land next, room to grow); each box a yard needs (w x h), sorted; and how long it took. Exits 1 if
// the gate fails.
import { Database } from "bun:sqlite";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { yardNeeds } from "@sequoia-leaf/country";
import * as F from "@sequoia-leaf/factory";
import { readWorld } from "@sequoia-leaf/world";

import { type Home, houseFor, landsOf, preWorld, relaid, worldGround } from "../src/world/land.ts";
import { gateIn, lostOf, sweepHolds } from "../src/world/relay-gate.ts";
import { forSale, lookTally, type Relay, relayOf, SHAPES, spread, WATER_SIDE } from "./relay-check.ts";

const path = process.argv[2];
// `--explain`: each yard that fails a line, what failed, in counts and kinds only.
const explain = process.argv.includes("--explain");
if (path === undefined) throw new Error("Usage: bun apps/api/test/relay-dry-run.ts <database path>");
const db = new Database(path, { readonly: true });
const world = readWorld(
  readFileSync(fileURLToPath(import.meta.resolve("@sequoia-leaf/world/data/world.json")), "utf8"),
);
const ground = worldGround(world.size);
const places = new Map(world.sites.map((site, place) => [site.id, { site, place }]));
/** A home site as its land is made: the world's first region, which holds every home taken while it does not grow. */
const homeAt = (site: (typeof world.sites)[number]): Home => ({ ground, site, place: world.sites.indexOf(site) });
const homeOf = new Map(
  db
    .query<{ player: string; site: number }, []>("SELECT player_id AS player, site FROM world_homes")
    .all()
    .map((r) => [r.player, r.site]),
);
const rows = db
  .query<{ player: string; state: string }, []>(
    "SELECT player_id AS player, state FROM play_state WHERE game = 'works'",
  )
  .all();
const bodyOf = db.query<{ body: string }, [string]>("SELECT body FROM works_lands WHERE id = ?");
const bodies = (text: string): Map<string, string> =>
  new Map(
    F.landsNamed(text).flatMap((id) => (bodyOf.get(id)?.body === undefined ? [] : [[id, bodyOf.get(id)?.body ?? ""]])),
  );

const refused = new Map<string, number>();
/** Each yard laid, as the check measured it. */
const shapes: Relay[] = [];
const tally = { yards: rows.length, old: 0, unreadable: 0, laid: 0, offWorld: 0, housed: 0 };
/** Yards failing each shape check, by its name. */
const shapeFails = new Map<string, number>();
/** The look of each yard laid (`lookOf`). */
const looks: Relay["look"][] = [];
const gate = { lost: 0, held: 0 };
/** What the sweep would hold yards for, by kind. */
const heldBy = new Map<string, number>();
/** Plots it could buy laid smaller after, and with less in them, all told. */
let smaller = 0;
let fewer = 0;
/** Yards clearing a plot, with a plot cleared and not bought, whose plans of the whole yard hold a tunnel, at tick 0. */
const exposed = { clearing: 0, cleared: 0, planTunnel: 0, tickZero: 0 };
/** Each plot a yard could buy, after the re-lay: how many, gone, dearer, cheaper. */
const prices = { plots: 0, gone: 0, dearer: 0, cheaper: 0 };
const lostBy = new Map<string, number>();
const layout = { whole: 0, returned: [] as number[], output: 0, machines: [] as number[] };
const seen = { cheaper: 0, goalHarder: 0, dearer: 0, lessRoom: 0 };
const [goalUp, cheapUp, ownedChange] = [[] as number[], [] as number[], [] as number[]];
const boxes: string[] = [];
const taken = new Set(homeOf.values());
const housedIn = new Map<string, number>();
const began = performance.now();
const said = { yards: 0 };
for (const { player, state } of rows) {
  const have = bodies(state);
  const before = F.decode(state, landsOf(state, have));
  if (before === null) {
    tally.unreadable++;
    continue;
  }
  if (!preWorld(before)) continue;
  tally.old++;
  // How exposed the yards are (12-11, the lead): to the cases the adversary found.
  if (before.clearing !== null) exposed.clearing++;
  if (before.cleared.some((p) => !before.plots.includes(p))) exposed.cleared++;
  if (before.blueprints.some((b) => b?.whole === true && F.piecesOf(b.pieces).some((p) => F.SPANS[p.kind] === 1)))
    exposed.planTunnel++;
  if (before.tick === 0) exposed.tickZero++;
  const need = yardNeeds(before);
  boxes.push(`${need.w}x${need.h}`);
  const held = homeOf.get(player);
  const tried: string[] = [];
  const pick =
    held === undefined
      ? houseFor(
          world,
          homeAt,
          state,
          have,
          (s) => taken.has(s.id),
          tried,
          (h, laid) => lostOf(state, have, laid, true, { after: gateIn(h.site) }),
        )?.site
      : undefined;
  if (pick !== undefined) {
    taken.add(pick.id);
    tally.housed++;
    const town = world.towns.find((t) => t.id === pick.town)?.name ?? "a town";
    housedIn.set(town, (housedIn.get(town) ?? 0) + 1);
  }
  const site = held ?? pick?.id;
  const at = site === undefined ? undefined : places.get(site);
  const home = at === undefined ? null : homeAt(at.site);
  // What the yard needs, where it was tried, and what refused it: said for a yard laid off the world or refused.
  const why = (also: string): void => {
    if (!explain) return;
    said.yards++;
    console.log(`yard ${said.yards}:`);
    console.log(`  needs a ${need.w}x${need.h} yard box; ${also}`);
    for (const t of tried) console.log(`  tried ${t}`);
  };
  if (home === null) {
    tally.offWorld++;
    why(`no free home took it (${tried.length} tried), laid off the world`);
  }
  const laid = relaid(home, state, have);
  if ("refused" in laid) {
    refused.set(laid.refused, (refused.get(laid.refused) ?? 0) + 1);
    why(
      `${home === null ? "off the world" : `on ${held === undefined ? "the home picked" : "its own home"}, a ${home.site.yard.w}x${home.site.yard.h} yard box`}: ${laid.refused}, ${laid.why}`,
    );
    continue;
  }
  const land = F.landFromRecord(laid.record.body, laid.record.id);
  const after = land === null ? null : F.decode(laid.text, new Map([[laid.record.id, land]]));
  if (after === null) {
    refused.set("does not read again", (refused.get("does not read again") ?? 0) + 1);
    continue;
  }
  tally.laid++;
  const r = relayOf(before, after, home === null ? {} : { after: gateIn(home.site) });
  looks.push(r.look);
  for (const [kind] of SHAPES) if (r.lost.includes(kind)) shapeFails.set(kind, (shapeFails.get(kind) ?? 0) + 1);
  if (explain && r.explain.length > 0) {
    said.yards++;
    console.log(`yard ${said.yards}:`);
    for (const line of r.explain) console.log(`  ${line}`);
  }
  // What the sweep would hold it for: the gate, then its look and ten minutes of output (the sweep's own, `lostOf`).
  const holds = r.lost.length > 0 ? r.lost : sweepHolds(before, after);
  if (holds.length > 0) gate.held++;
  for (const f of holds) heldBy.set(f, (heldBy.get(f) ?? 0) + 1);
  smaller += r.offers.smaller;
  fewer += r.offers.fewer;
  if (r.lost.length > 0) gate.lost++;
  const sold = forSale(before, after);
  prices.plots += sold.plots;
  prices.gone += sold.gone;
  prices.dearer += sold.dearer;
  prices.cheaper += sold.cheaper;
  for (const f of r.lost) lostBy.set(f, (lostBy.get(f) ?? 0) + 1);
  if (r.returned === 0) layout.whole++;
  else layout.returned.push(r.returned);
  if (r.output.machines > 0 || r.output.depot) {
    layout.output++;
    layout.machines.push(r.output.machines);
  }
  ownedChange.push(r.owned[1] - r.owned[0]);
  if (r.goal[1] > r.goal[0]) {
    seen.goalHarder++;
    goalUp.push(r.goal[1] - r.goal[0]);
  }
  // Cheaper after: land given away beside it (12-12, the lead: a natural field priced as the ring's cheapest).
  if (r.cheapest[0] >= 0 && r.cheapest[1] >= 0 && r.cheapest[1] < r.cheapest[0]) seen.cheaper++;
  if (r.cheapest[0] >= 0 && (r.cheapest[1] < 0 || r.cheapest[1] > r.cheapest[0])) {
    seen.dearer++;
    cheapUp.push(r.cheapest[1] < 0 ? Infinity : r.cheapest[1] - r.cheapest[0]);
  }
  if (r.room[1] < r.room[0]) seen.lessRoom++;
  shapes.push(r);
}
const seconds = (performance.now() - began) / 1000;
const area = (s: string): number => s.split("x").reduce((a, n) => a * Number(n), 1);
console.log(
  `yards: ${tally.yards}; of before the world: ${tally.old}; unreadable: ${tally.unreadable}; laid again: ${tally.laid}`,
);
console.log(
  `housed by the sweep: ${tally.housed}${
    housedIn.size === 0
      ? ""
      : ` (${[...housedIn]
          .toSorted((a, b) => b[1] - a[1])
          .map(([t, n]) => `${t} ${n}`)
          .join(", ")})`
  }; no free home fits, laid on grass off the world: ${tally.offWorld}`,
);
console.log(`refused: ${refused.size === 0 ? "none" : [...refused].map(([why, n]) => `${why} ${n}`).join(", ")}`);
console.log(
  `gate, progress lost: ${gate.lost} yards${lostBy.size === 0 ? "" : ` (${[...lostBy].map(([f, n]) => `${f} ${n}`).join(", ")})`} (must be 0)`,
);
// The sweep gates each yard the same way (`gateOf` in its worker): these it would hold, nothing written.
console.log(
  `the sweep would hold: ${gate.held} yards${heldBy.size === 0 ? "" : `, for ${[...heldBy].map(([f, n]) => `${f} ${n}`).join(", ")}`}`,
);
for (const [kind, said] of SHAPES) console.log(`${said}: ${shapeFails.get(kind) ?? 0} (must be 0)`);
// The look, aimed at and counted, never held for (12-12, the lead).
for (const line of lookTally(looks)) console.log(line);
console.log(`plots it could buy laid smaller after: ${smaller}; with less in them after: ${fewer} (must be 0 each)`);
console.log(
  `exposed: ${exposed.clearing} clearing a plot, ${exposed.cleared} with a plot cleared and not bought, ${exposed.planTunnel} whose plans hold a tunnel, ${exposed.tickZero} at tick 0`,
);
console.log(
  `each plot it could buy, after the re-lay: ${prices.plots} plots, gone ${prices.gone}, dearer ${prices.dearer}, cheaper ${prices.cheaper} (must be 0 each)`,
);
console.log(
  `whole layout kept: ${layout.whole} yards; pieces given back: ${layout.returned.length} yards, ${spread(layout.returned)}`,
);
console.log(`output after ten minutes otherwise: ${layout.output} yards (machines apart: ${spread(layout.machines)})`);
console.log(`goal in hand harder: ${seen.goalHarder} yards, by Coins ${spread(goalUp)}`);
console.log(`cheapest land next dearer: ${seen.dearer} yards, by Coins ${spread(cheapUp)} (must be 0)`);
console.log(`yards whose cheapest plot for sale is cheaper after than before: ${seen.cheaper} (must be 0)`);
console.log(`less free owned land next to what it built: ${seen.lessRoom} yards (must be 0)`);
// Each yard's carried water and owned land, in the order laid (12-11, the lead): its longest straight shore, its pools and the largest.
// What the owned land that rises was worth, after less before, each yard: 0 for every one (12-11, the lead).
const worthMoved = shapes.map((r) => r.worth[1] - r.worth[0]).toSorted((a, b) => a - b);
console.log(
  `worth of owned land that rises, after less before (Coins): least ${worthMoved[0] ?? 0}, middle ${worthMoved[worthMoved.length >> 1] ?? 0}, most ${worthMoved.at(-1) ?? 0}; ${worthMoved.filter((n) => n !== 0).length} yards not 0 (must be 0)`,
);
console.log(
  `carried water, longest straight shore / pools / largest pool's tiles, each yard: ${shapes.map((r) => `${r.water.side}/${r.water.pools}/${r.water.largest}`).join(" ")}`,
);
console.log(
  `carried water most: straight shore ${Math.max(0, ...shapes.map((r) => r.water.side))} (fails over ${WATER_SIDE}), largest pool ${Math.max(0, ...shapes.map((r) => r.water.largest))} tiles`,
);
console.log(
  `water kept beside what it built: longest straight shore ${Math.max(0, ...shapes.map((r) => r.water.kept))} (the player's, never failed)`,
);
console.log(
  `owned land's longest straight side, before and after, each yard: ${shapes.map((r) => `${r.outline[0]}>${r.outline[1]}`).join(" ")}`,
);
console.log(`owned tiles, after less before: ${spread(ownedChange)}`);
console.log(`boxes needed (w x h), smallest first: ${boxes.toSorted((a, b) => area(a) - area(b)).join(", ")}`);
console.log(
  `took ${seconds.toFixed(1)} s (${(seconds / Math.max(1, tally.old)).toFixed(2)} s a yard of before the world)`,
);
process.exit(gate.lost > 0 ? 1 : 0);
