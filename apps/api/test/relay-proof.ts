// bun apps/api/test/relay-proof.ts [--sites n]
// The proof of laying a yard of before the world again round what it built (`relaid`, `world/land.ts`), on staged yards
// of every size (`packages/factory/test/yards.ts`; no player's yard) and the large one owning every guild plot out to
// rings 2, 3 and 4 (the whole guild land): each laid on up to `n` home sites of today's world that hold it (`fits`), the
// first site, the last and between, or off the world where none does, as Leaf lays it. For each (`relay-check.ts`): the
// progress lost (must be none: goals, research, Coins, everything held, every kind of piece, owned land and what it
// holds), the pieces given back, the output after ten minutes, the goal in hand's Coins, the cheapest land next and the
// room to grow before and after. Then the box each needs, and the time it took. Exits 1 if any progress is lost.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { fits, yardNeeds } from "@sequoia-leaf/country";
import * as F from "@sequoia-leaf/factory";
import { staged, STAGES } from "@sequoia-leaf/factory/test/yards.ts";
import { readWorld } from "@sequoia-leaf/world";

import { type Home, houseFor, relaid, worldGround } from "../src/world/land.ts";
import { type Relay, relayOf, spread, WATER_SIDE } from "./relay-check.ts";

const at = process.argv.indexOf("--sites");
const most = at >= 0 ? Number(process.argv[at + 1]) : 4;
const world = readWorld(
  readFileSync(fileURLToPath(import.meta.resolve("@sequoia-leaf/world/data/world.json")), "utf8"),
);
const ground = worldGround(world.size);
const homes = world.sites.flatMap((site, place) => (site.kind === "home" ? [{ site, place }] : []));
/** A home site of today's world as its land is made: the world's one region. */
const homeAt = (site: (typeof world.sites)[number]): Home => ({ ground, site, place: world.sites.indexOf(site) });

/** The staged yards past a new yard's, then the large one owning every guild plot out to rings 2, 3 and 4. */
function yards(): [string, F.Yard][] {
  const out: [string, F.Yard][] = STAGES.filter((s) => s !== "new").map((s) => [s, staged(s)]);
  for (const ring of [2, 3, 4]) {
    const y = staged("large");
    for (const p of y.land.plots) if (p.ring <= ring && !y.plots.includes(p.plot)) y.plots.push(p.plot);
    out.push([`ring ${ring}`, y]);
  }
  // Production's yards showed what staged ones did not (12-10): a plan of the whole yard, smog on its plots, redwoods it
  // felled, a while away, and a clearing under way.
  const plans = staged("large");
  const tiles = Array.from(plans.kind.keys()).filter((i) => plans.kind[i] !== F.NONE && plans.kind[i] !== F.DEPOT);
  plans.blueprints[1] = { pieces: F.packPieces(F.piecesAt(plans, tiles)), whole: true };
  out.push(["plan of the whole yard", plans]);
  const smoggy = staged("large");
  for (const p of smoggy.plots) smoggy.smog.level[p] = Math.min(F.mostOn(smoggy.land, p), 900);
  out.push(["smog on its plots", smoggy]);
  const felled = staged("large");
  felled.land.trees.forEach((trunk, t) => {
    const p = felled.land.plot[trunk[0] ?? -1] ?? F.NONE;
    if (F.isPlot(p) && felled.plots.includes(p) && trunk.every((i) => felled.kind[i] === F.NONE)) felled.felled[t] = 1;
  });
  out.push(["redwoods felled", felled]);
  const away = staged("large");
  away.seen = { ...away.seen, tick: Math.max(0, away.tick - 36_000) };
  out.push(["away an hour", away]);
  const clearing = staged("mid");
  const sale = clearing.land.plots.find((p) => F.plotState(clearing, p.plot).state === "for sale");
  if (sale !== undefined) {
    const filled = F.counts();
    filled[F.item("plank")] = 3;
    clearing.clearing = { plot: sale.plot, start: "#1", want: F.counts(), filled };
  }
  out.push(["clearing under way", clearing]);
  // A yard that built nothing but its depot (production's five that lost room by it): its room kept on a new yard's land.
  const idle = staged("new");
  // One that has run a while before the world, as production's had.
  for (let k = 0; k < 600; k++) F.step(idle);
  out.push(["built nothing but its depot", idle]);
  return out;
}

let bad = 0;
const boxes: string[] = [];
/** Each yard laid, as the check measured it. */
const shapes: Relay[] = [];
const tally = { laid: 0, whole: 0, output: 0, goalHarder: 0, dearer: 0, lessRoom: 0 };
const explained: string[] = [];
const returned: number[] = [];
const [goalUp, cheapUp] = [[] as number[], [] as number[]];
const began = performance.now();
for (const [stage, y] of yards()) {
  const need = yardNeeds(y);
  boxes.push(`${stage} ${need.w}x${need.h}`);
  const text = F.encode(y);
  // As the sweep houses it (`houseFor`), then on more home sites that fit it, the first, the last and between.
  const housed = houseFor(world, homeAt, text, new Map(), () => false);
  const sites = homes.filter(({ site }) => fits(site, need) && site.id !== housed?.site.id);
  const more = sites.filter((_, k) => sites.length <= most || k % Math.ceil(sites.length / most) === 0);
  const first = housed === null ? null : homeAt(housed.site);
  for (const home of [first, ...more.map(({ site }) => homeAt(site))]) {
    const laid = relaid(home, text, new Map());
    // A further site with too little room is no failure: the sweep would not pick it.
    if (home !== first && home !== null && "refused" in laid && laid.refused === "no_room") continue;
    const site = home?.site.id ?? "off the world";
    if ("refused" in laid) {
      bad++;
      console.log(JSON.stringify({ stage, site, refused: laid.refused, why: laid.why }));
      continue;
    }
    const land = F.landFromRecord(laid.record.body, laid.record.id);
    const after = land === null ? null : F.decode(laid.text, new Map([[laid.record.id, land]]));
    const before = F.decode(text);
    if (after === null || before === null) {
      bad++;
      console.log(JSON.stringify({ stage, site, read: false }));
      continue;
    }
    tally.laid++;
    const r = relayOf(before, after);
    // The gate: no progress lost, no land and no owned resource less.
    if (r.lost.length > 0) bad++;
    if (r.explain.length > 0) explained.push(`${stage} on ${site}:`, ...r.explain.map((l) => `  ${l}`));
    if (r.returned === 0) tally.whole++;
    else returned.push(r.returned);
    if (r.output.machines > 0 || r.output.depot) tally.output++;
    if (r.goal[1] > r.goal[0]) {
      tally.goalHarder++;
      goalUp.push(r.goal[1] - r.goal[0]);
    }
    if (r.cheapest[0] >= 0 && (r.cheapest[1] < 0 || r.cheapest[1] > r.cheapest[0])) {
      tally.dearer++;
      cheapUp.push(r.cheapest[1] < 0 ? Infinity : r.cheapest[1] - r.cheapest[0]);
    }
    if (r.room[1] < r.room[0]) tally.lessRoom++;
    shapes.push(r);
    console.log(JSON.stringify({ stage, site, ...r }));
  }
}
const seconds = (performance.now() - began) / 1000;
console.log(`boxes needed: ${boxes.join(", ")}`);
console.log(
  `laid ${tally.laid} in ${seconds.toFixed(1)} s (${(seconds / Math.max(1, tally.laid)).toFixed(2)} s a yard)`,
);
console.log(`whole layout kept: ${tally.whole}; pieces given back: ${returned.length} yards, ${spread(returned)}`);
console.log(`output after ten minutes otherwise: ${tally.output}`);
console.log(`goal in hand harder: ${tally.goalHarder}, by Coins ${spread(goalUp)}`);
console.log(`cheapest land next dearer: ${tally.dearer}, by Coins ${spread(cheapUp)}`);
console.log(`less free owned land next to what it built: ${tally.lessRoom}`);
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
for (const l of explained) console.log(l);
console.log(JSON.stringify({ bad }));
process.exit(bad > 0 ? 1 : 0);
