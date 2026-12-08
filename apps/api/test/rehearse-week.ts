/**
 * The week after opening day, rehearsed on a folder of real yards (`rehearsal.ts`: read, never copied;
 * each yard named by 8 characters of its owner's id; only counts are said). The opening's first minutes
 * (`arrive`: homes taken, every seventh member none), a restart, then `--days` days, each begun only once
 * its go is given (`--gate`: a file `<gate>-<day>`, so each day is read before the next).
 *
 * Each day Leaf's clock moves on a day. First the members' wait is timed, at most as many at once as
 * Leaf has workers and nothing else asked of it: the smallest, median and largest yards (by pieces),
 * the members with an outpost, and the copy with three (below) open the Works, which is how long a
 * member looks at "catching up" before their yard is theirs. Then Leaf's own sweep catches the rest up on its workers, as
 * production's minute job does (`tendAll`, each state's catch-up timed), and every member, twin and
 * carting member's twin comes back: puts the letter away, studies the first research its yard can,
 * hands over a filled order where there is one, each from its own yard at its own tick. The day's events:
 *
 * - day 1: of the members whose tier lets them take an outpost (`OUTPOST_TIERS`), all but one take an
 *   outpost each in the town nearest the capital that takes them, build a gatherer on a bed there and a
 *   loading dock beside it, and a cart dock at home, join the two by a route and buy a cart, each at
 *   the price shown; each then gets a twin of its own (an exact copy of its state as a player of its
 *   own), run the same way from day 2. The last takes an outpost and builds nothing. A member short of
 *   an outpost's price is given the Coins (said, never hidden). And a copy of the largest yard, as a
 *   player of no member's, is given three outposts on that town's own lands by the rules' hand
 *   (`addOutpost`: its tier would not let it take them), for the timing with three alone;
 * - day 2 and day 4: a member moves home to another free site that holds the yard;
 * - day 3: the member with a bare outpost gives it up.
 *
 * Each night a snapshot is taken as production takes it (`src/backup/vacuum.ts`, in a process of its
 * own beside the running Leaf), checked against what Leaf keeps, Leaf stopped, the snapshot put in the
 * database's place (its `-wal` and `-shm` gone, as the README's restore says) and Leaf started on it.
 *
 * Each day: every member without an outpost against its twin (`memberLine`, and Coins); the one who
 * gave an outpost up against its twin from that day, its Coins apart by what it paid less what it was
 * given and no more; each carting member against its own twin; the carts' accounts (each route's rings
 * hold no more than they hold and only what its outpost's gatherer makes; it has the carts bought);
 * and each Coin paid for an outpost or a cart one price shown, paid once. Sizes: the database, the land
 * records, the largest state. Every difference beyond what is apart by design is a finding, said the
 * day it is found.
 *
 *     bun apps/api/test/rehearse-week.ts <yards folder> --plans <folder> --db <file> [--days 7]
 *       [--workers 1] [--gate <path>]
 */
import { Database } from "bun:sqlite";
import { copyFileSync, existsSync, mkdirSync, rmSync, statSync } from "node:fs";
import { dirname, join } from "node:path";

import * as F from "@sequoia-leaf/factory";
import { ORDER } from "@sequoia-leaf/factory/kinds/rings.ts";
import { REASON } from "@sequoia-leaf/factory/reasons.ts";
import { fieldsApart } from "@sequoia-leaf/factory/review/exact.ts";
import { memberLine } from "@sequoia-leaf/factory/review/keeps.ts";

import { Coins } from "../src/play/coins.ts";
import { arrive, BY_DESIGN, json, piecesIn, type Rehearsal, rehearsal } from "./rehearsal.ts";
import { capitalIn } from "./stage-site.ts";

const [folder = "", ...flags] = process.argv.slice(2);
const flag = (name: string, fallback: string): string => {
  const at = flags.indexOf(`--${name}`);
  return at >= 0 ? (flags[at + 1] ?? fallback) : fallback;
};
const [plans, db] = [flag("plans", ""), flag("db", "")];
if (folder === "" || plans === "" || db === "") {
  console.error(
    "bun apps/api/test/rehearse-week.ts <yards folder> --plans <folder> --db <file> [--days 7] [--workers 1] [--gate <path>]",
  );
  process.exit(2);
}
const DAYS = Number(flag("days", "7"));
const DAY = 24 * 60 * 60_000;
const GATE = flag("gate", "");
/** How long a day waits for its go before the rehearsal stops. */
const GATE_MOST_MS = 60 * 60_000;
/** The most members with an outpost the rules let the folder's yards have, and the copy with three: players of the rehearsal's own past the twins. */
const OWN_TWINS = 4;
const workers = Number(flag("workers", "1"));
const r: Rehearsal = rehearsal({ folder, plans, db, extra: OWN_TWINS + 1, workers });
const { yards, N, findings, say } = r;
/** The copy of the largest yard with three outposts, a player of no member's. */
const THREE = 2 * N + OWN_TWINS;

/** The town nearest the capital that takes outposts, from the plan's base. */
const OUTPOST_TOWN = (() => {
  const { towns } = capitalIn(plans).layout;
  const capital = towns[0] ?? { x: 0, y: 0 };
  const far = (t: { x: number; y: number }): number => Math.hypot(t.x - capital.x, t.y - capital.y);
  return towns.filter((t) => t.id > 0).toSorted((a, b) => far(a) - far(b))[0]?.id ?? 1;
})();

// ---- the opening day's first minutes, then a restart: each day begins with Leaf holding no copy ----
const { took } = await arrive(r, { none: 7, suggest: "drawn" });
const homed = [...took.keys()];
await r.stop();
say(`night 0: restarted in ${await r.start(true)} ms`);

/** Each member with an outpost and a route: its outpost's site, its route, the item its gatherer makes, the carts bought, and its own twin's player. */
interface Carting {
  readonly k: number;
  readonly site: number;
  readonly route: number;
  readonly item: number;
  readonly carts: number;
  readonly twin: number;
}
const carting: Carting[] = [];
/** The member who takes an outpost and gives it up, its site, and what it paid. */
const givingUp = { k: -1, site: -1, paid: 0, given: false };
/** The two members who move home, and on which day. */
const movers = new Map<number, number>();
/** Each Coin the members paid for an outpost or a cart, as the price shown, and the Coins given them to afford one: by member. */
const paidFor = new Map<number, number[]>();
const given = new Map<number, number>();
const outposted = (k: number): boolean => carting.some((c) => c.k === k) || givingUp.k === k;
/** Whether the copy with three outposts is kept yet. */
const three = { kept: false };

/** The members by size, and those the rules let take an outpost (tier past the first outpost's), the largest first. */
const bySize = homed.toSorted((a, b) => (yards[a]?.pieces ?? 0) - (yards[b]?.pieces ?? 0));
const mayTake = bySize.filter((k) => (yards[k]?.tier ?? 0) > (F.OUTPOST_TIERS[0] ?? 99)).toReversed();
const sized = {
  smallest: bySize[0] ?? -1,
  median: bySize[bySize.length >> 1] ?? -1,
  largest: bySize.at(-1) ?? -1,
};

/** A yard's daily commands, from its own state at its own tick: the letter put away, the first research it can study, a filled order handed over. */
function daily(y: F.Yard, tick: number, tag: string): unknown[] {
  const acts: F.Act[] = [{ do: "collect" }];
  const research = F.ALL_GOALS.find((g) => F.studyRefusal(y, g) === null);
  if (research !== undefined) acts.push({ do: "study", research });
  const order = y.board.find((o) => F.isFilled(o.want, o.filled));
  if (order) acts.push({ do: "handOver", order: order.id });
  return acts.map((act, j) => F.writeCommand({ ...act, tick, id: `${tag}-${j}` }));
}

/** Player `p`'s visit of day `d`: its yard opened and its daily commands sent, named for what its page plays on. Whether it was done. */
async function visit(p: number, d: number): Promise<boolean> {
  const v = await r.opened(p);
  if (v === null) return false;
  const res = await r.batch(p, daily(v.yard, v.clock, `d${d}-${p}`), v.on);
  const body = await json(res);
  const refused = (Array.isArray(body["results"]) ? body["results"] : []).filter(
    (x: unknown) => Reflect.get(Object(x), "refused") !== undefined,
  );
  if (res.status === 200 && refused.length === 0) return true;
  findings.push(`day ${d} player ${p}: the visit's commands ${res.status} ${JSON.stringify(refused)}`);
  return false;
}

/** Runs `jobs` at most `width` at once. */
async function inStep<T>(jobs: readonly (() => Promise<T>)[], width: number): Promise<T[]> {
  const out: T[] = [];
  const next = { j: 0 };
  const lane = async (): Promise<void> => {
    for (let j = next.j++; j < jobs.length; j = next.j++) {
      // oxlint-disable-next-line no-await-in-loop -- a lane does its jobs one after another
      out[j] = await (jobs[j] ?? (() => Promise.reject(new Error("no job"))))();
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, width) }, lane));
  return out;
}

/** Every player's visit of day `d`: each member, its twin, each carting member's own twin, and the copy with three outposts. How many were done, of how many. */
async function visitAll(d: number) {
  // The copy with three outposts comes back as a member does, so that its away limit runs from each visit.
  const everyone = [
    ...yards.keys(),
    ...[...yards.keys()].map((k) => N + k),
    ...carting.map((c) => c.twin),
    ...(three.kept ? [THREE] : []),
  ];
  const done = await inStep(
    everyone.map((p) => () => visit(p, d)),
    workers,
  );
  return { done: done.filter(Boolean).length, of: everyone.length };
}

/** The members' wait coming back after a day, each alone: how long Leaf took to give their yard (catching it up), by who they are. */
async function waits(): Promise<string> {
  const timed: [string, number][] = [
    ["smallest", sized.smallest],
    ["median", sized.median],
    ["largest", sized.largest],
    ...carting.map((c): [string, number] => ["one outpost", c.k]),
    ...(three.kept ? [["three outposts", THREE] as [string, number]] : []),
  ];
  // At most as many at once as Leaf has workers, so that none waits behind another's catch-up.
  const said = await inStep(
    timed.map(([who, p]) => async () => {
      const v = await r.opened(p);
      const pieces = v === null ? 0 : piecesIn(v.yard);
      const also = !who.includes("outpost") && outposted(p) ? ", an outpost" : "";
      return `${who} (${pieces} pieces${also}) ${v === null ? "did not open" : `${(v.ms / 1000).toFixed(1)} s`}`;
    }),
    workers,
  );
  return said.join("; ");
}

/**
 * Player `k`'s Coins to spend in the Works, as the rules count them: the purse's and the till's whole
 * Coins (a price is paid by paying the till in first, `priced`).
 */
async function coins(k: number): Promise<number> {
  const v = await r.opened(k);
  return (await r.balance(k)) + Math.floor((v?.yard.till ?? 0) / F.MILLI);
}

/** Gives member `k` the Coins they lack for `price`, said: the rehearsal's, never the rules'. */
async function afford(k: number, price: number): Promise<void> {
  const short = price - (await coins(k));
  const player = r.players[k];
  if (short <= 0 || player === undefined) return;
  const n = (given.get(k) ?? 0) + short;
  const entry = {
    amount: short,
    reason: "Rehearsal: Coins to afford an outpost",
    game: null,
    key: `rehearsal:${player}:${n}`,
    free: true,
  };
  await r.leaf().run(Coins.use((c) => c.post(player, entry, r.clock.now)));
  given.set(k, n);
  say(`day 1: ${yards[k]?.yard} given ${short} Coins to afford ${price}`);
}

/** A free outpost site of the town, and the next outpost's price, as the list says. */
async function outpostOffer(k: number): Promise<{ site: number; price: number } | null> {
  const list = await json(await r.settled(k, "GET", `/v1/game/country/towns/${OUTPOST_TOWN}/outposts`));
  const sites = Array.isArray(list["sites"]) ? list["sites"] : [];
  const free = sites.find((s: unknown) => Reflect.get(Object(s), "free") === true);
  const price = list["price"];
  if (free === undefined || typeof price !== "number") {
    findings.push(`day 1 ${yards[k]?.yard}: no outpost offered (${JSON.stringify(list["refused"])})`);
    return null;
  }
  return { site: Number(Reflect.get(Object(free), "site")), price };
}

/** Takes an outpost for member `k` at the price shown, given the Coins if short; its site, land record and price, or null. */
async function takeOutpost(k: number): Promise<{ site: number; land: F.Land; price: number } | null> {
  const offer = await outpostOffer(k);
  if (offer === null) return null;
  await afford(k, offer.price + (F.cartPrice(F.CARTS_FIRST) ?? 0));
  const before = await coins(k);
  const res = await r.settled(k, "POST", "/v1/game/country/outposts", offer);
  const body = await json(res);
  if (res.status !== 200) {
    findings.push(`day 1 ${yards[k]?.yard}: outpost refused ${res.status} ${String(body["code"])}`);
    return null;
  }
  const paid = before - (await coins(k));
  if (paid !== offer.price) findings.push(`day 1 ${yards[k]?.yard}: an outpost cost ${paid}, shown ${offer.price}`);
  paidFor.set(k, [...(paidFor.get(k) ?? []), offer.price]);
  const id = String(body["land"]);
  const land = (await r.landsFor(JSON.stringify({ land: id }))).get(id);
  return land === undefined ? null : { site: offer.site, land, price: offer.price };
}

/** On an outpost's land, a bed within its house's power with a free tile east of it: where a gatherer and its loading dock go. */
function bedOf(land: F.Land): { x: number; y: number } | null {
  const [hx, hy] = land.depot;
  const reach = F.squared(F.REACH.depot);
  const near = (i: number) => {
    const [dx, dy] = [(i % land.w) - hx, Math.floor(i / land.w) - hy];
    return land.plot[i] === 0 && dx * dx + dy * dy <= reach;
  };
  const bare = (i: number) => land.deposit[i] === F.NONE && land.water[i] === 0 && (land.tree[i] ?? -1) < 0;
  for (let i = 0; i < land.w * land.h; i++)
    if (near(i) && land.deposit[i] !== F.NONE && near(i + 1) && bare(i + 1))
      return { x: i % land.w, y: Math.floor(i / land.w) };
  return null;
}

/** The free tile of a yard nearest its depot where a cart dock could stand. */
function dockTile(y: F.Yard): { x: number; y: number } | null {
  const [dx, dz] = y.land.depot;
  let best: { x: number; y: number; far: number } | null = null;
  for (let i = 0; i < y.land.w * y.land.h; i++) {
    const [x, z] = [i % y.land.w, Math.floor(i / y.land.w)];
    const far = Math.max(Math.abs(x - dx), Math.abs(z - dz));
    if ((best === null || far < best.far) && F.refusal(y, F.CARTDOCK, x, z, 1e12) === null) best = { x, y: z, far };
  }
  return best === null ? null : { x: best.x, y: best.y };
}

/** Keeps `state` as player `p`'s own, written now. */
async function keepAs(p: number, state: string): Promise<void> {
  await r
    .leaf()
    .query(
      (sql) =>
        sql`INSERT INTO play_state (player_id, game, rev, state, updated_at) VALUES (${r.players[p]}, 'works', 1, ${state}, ${r.clock.now})`,
    );
}
/** Player `k`'s state as Leaf keeps it. */
async function stateOf(k: number): Promise<string> {
  const [row] = await r
    .leaf()
    .query<{ state: string }>(
      (sql) => sql`SELECT state FROM play_state WHERE player_id = ${r.players[k]} AND game = 'works'`,
    );
  if (row === undefined) throw new Error(`no state for player ${k}`);
  return row.state;
}

/** Member `k`'s outpost, gatherer, loading dock, cart dock, route and a cart bought, on day 1. What it made, or null with a finding. */
async function setUp(k: number, j: number): Promise<Carting | null> {
  const out = await takeOutpost(k);
  if (out === null) return null;
  const bed = bedOf(out.land);
  const home = await r.opened(k);
  const drop = home === null ? null : dockTile(home.yard);
  if (bed === null || home === null || drop === null) {
    findings.push(`day 1 ${yards[k]?.yard}: nowhere to build the route's ends`);
    return null;
  }
  const { site } = out;
  const tick = home.clock;
  const built = await json(
    await r.batch(
      k,
      [
        { id: `g-${k}`, do: "build", kind: "gatherer", ...bed, dir: 0, tick, site },
        { id: `l-${k}`, do: "build", kind: "loading", x: bed.x + 1, y: bed.y, dir: 0, tick, site },
        { id: `d-${k}`, do: "build", kind: "cartdock", ...drop, dir: 0, tick },
      ],
      home.on,
    ),
  );
  if (JSON.stringify(built["results"]).includes("refused")) {
    findings.push(`day 1 ${yards[k]?.yard}: the route's ends refused ${JSON.stringify(built["results"])}`);
    return null;
  }
  const joined = await r.settled(k, "POST", "/v1/game/country/routes", {
    from: site,
    load: { x: bed.x + 1, y: bed.y },
    to: null,
    drop,
  });
  const route = (await json(joined))["route"];
  if (joined.status !== 200 || typeof route !== "number") {
    findings.push(`day 1 ${yards[k]?.yard}: the route not joined ${joined.status}`);
    return null;
  }
  const price = F.cartPrice(F.CARTS_FIRST) ?? 0;
  const before = await coins(k);
  const bought = await r.call(k, "POST", "/v1/game/country/routes/carts", { route, price });
  const paid = before - (await coins(k));
  if (bought.status !== 200 || paid !== price)
    findings.push(`day 1 ${yards[k]?.yard}: a cart ${bought.status}, cost ${paid}, shown ${price}`);
  else paidFor.set(k, [...(paidFor.get(k) ?? []), price]);
  // A bed's deposit is the thing its gatherer makes.
  const item = out.land.deposit[bed.y * out.land.w + bed.x] ?? -1;
  return { k, site, route, item, carts: F.CARTS_FIRST + (bought.status === 200 ? 1 : 0), twin: 2 * N + j };
}

/** The copy of the largest yard with three outposts on the town's own lands, by the rules' hand (`addOutpost`), kept as a player of no member's: for the timing alone. */
async function keepThree(): Promise<void> {
  await r.warmed(OUTPOST_TOWN);
  const lands = await json(await r.settled(0, "GET", `/v1/game/country/towns/${OUTPOST_TOWN}/lands`));
  const free = (Array.isArray(lands["sites"]) ? lands["sites"] : []).flatMap((s: unknown) => {
    const [site, land, taken] = ["site", "land", "taken"].map((f) => Reflect.get(Object(s), f));
    return taken === false && typeof land === "string" ? [{ site: Number(site), land }] : [];
  });
  const text = await stateOf(sized.largest);
  const home = F.FACTORY.decode(text, await r.landsFor(text));
  const records = await r.landsFor(JSON.stringify({ outposts: free.slice(0, 3).map((f) => ({ land: f.land })) }));
  if (home === null || free.length < 3) return void findings.push("day 1: the copy with three outposts not made");
  for (const f of free.slice(0, 3)) {
    const land = records.get(f.land);
    if (land !== undefined) F.addOutpost(home, land, f.site);
  }
  await keepAs(THREE, F.FACTORY.encode(home));
  three.kept = home.outposts.length === 3;
}

/** Day 1's events: all but one of those who may take an outpost set up a route, each given its own twin; the last takes a bare outpost; the copy with three is kept. */
async function firstDay(): Promise<void> {
  const routed = mayTake.length > 1 ? mayTake.slice(0, -1) : mayTake;
  const bare = mayTake.length > 1 ? mayTake.at(-1) : undefined;
  for (const k of routed) {
    // oxlint-disable-next-line no-await-in-loop -- one member after another, as each takes a site
    const set = await setUp(k, carting.length);
    if (set !== null) carting.push(set);
  }
  for (const c of carting)
    // oxlint-disable-next-line no-await-in-loop -- each copied once its setup is kept
    await keepAs(c.twin, await stateOf(c.k));
  if (bare !== undefined) {
    const out = await takeOutpost(bare);
    if (out !== null) Object.assign(givingUp, { k: bare, site: out.site, paid: out.price });
  }
  await keepThree();
  say(
    `day 1: ${mayTake.length} members may take an outpost (tier past ${F.OUTPOST_TIERS[0]}); ${carting.length} with an outpost, a route and a cart in town ${OUTPOST_TOWN}; one with a bare outpost: ${givingUp.k >= 0 ? "yes" : "NO"}; the copy with three outposts: ${three.kept ? "kept" : "NOT KEPT"}`,
  );
}

/** A member not otherwise busy moves home to another free site that holds its yard. */
async function moveHome(d: number): Promise<void> {
  const k = homed.find((m) => !outposted(m) && !movers.has(m) && !Object.values(sized).includes(m));
  if (k === undefined) return void findings.push(`day ${d}: nobody to move home`);
  const choices = await json(await r.settled(k, "GET", "/v1/game/country/towns/0/homes"));
  const sites = Array.isArray(choices["sites"]) ? choices["sites"] : [];
  const to = sites.find(
    (s: unknown) => Reflect.get(Object(s), "free") === true && Reflect.get(Object(s), "holds") === true,
  );
  const moved =
    to === undefined
      ? null
      : await r.settled(k, "POST", "/v1/game/country/homes", { site: Reflect.get(Object(to), "site") });
  if (moved?.status !== 200)
    return void findings.push(`day ${d} ${yards[k]?.yard}: the move ${moved?.status ?? "had no site"}`);
  movers.set(k, d);
  say(`day ${d}: ${yards[k]?.yard} moved home`);
}

/** The member with a bare outpost gives it up, for no Coins back. */
async function giveUp(d: number): Promise<void> {
  if (givingUp.k < 0) return;
  const before = await coins(givingUp.k);
  const res = await r.call(givingUp.k, "DELETE", `/v1/game/country/outposts/${givingUp.site}`);
  const back = (await coins(givingUp.k)) - before;
  if (res.status !== 200 || back !== 0)
    findings.push(`day ${d}: the outpost given up ${res.status}, Coins back ${back}`);
  else givingUp.given = true;
  say(`day ${d}: ${yards[givingUp.k]?.yard} gave its outpost up (${res.status})`);
}

/** Each carting member against its own twin, and its carts' accounts. How many were apart from their twins. */
async function accounts(d: number): Promise<number> {
  let apart = 0;
  for (const c of carting) {
    // oxlint-disable-next-line no-await-in-loop -- one member at a time
    const [mine, twin] = [await r.opened(c.k), await r.opened(c.twin)];
    const name = yards[c.k]?.yard ?? "?";
    if (mine === null || twin === null) {
      findings.push(`day ${d} ${name}: a carting member or its twin did not open`);
      continue;
    }
    if (d > 1) {
      const ds = fieldsApart(memberLine(name, twin.yard), memberLine(name, mine.yard)).filter(
        (x) => !BY_DESIGN.has(x.field),
      );
      for (const x of ds) findings.push(`day ${d} ${name}: ${x.field} apart from its own twin (outposts and carts)`);
      if (ds.length > 0) apart++;
    }
    const route = mine.yard.routes.find((x) => x.id === c.route);
    if (route === undefined) {
      findings.push(`day ${d} ${name}: its route is gone`);
      continue;
    }
    if (route.carts !== c.carts) findings.push(`day ${d} ${name}: ${route.carts} carts, bought to ${c.carts}`);
    for (let q = 0; q < route.sizes.length; q++) {
      const size = route.sizes[q] ?? 0;
      if (size > F.CART_HOLDS) findings.push(`day ${d} ${name}: a ring holds ${size}`);
      for (let n = 0; n < size; n++) {
        const held = route.rings[q * F.CART_HOLDS + (((route.heads[q] ?? 0) + n) % F.CART_HOLDS)] ?? 0;
        // The order ring holds carts by their number, in the order their loads were taken; every other, things.
        if (q === ORDER && held >= route.carts)
          findings.push(`day ${d} ${name}: the order ring names cart ${held} of ${route.carts}`);
        if (q !== ORDER && held !== c.item)
          findings.push(`day ${d} ${name}: a ring holds ${held}, its outpost makes ${c.item}`);
      }
    }
  }
  return apart;
}

/** Every Coin paid for an outpost or a cart, as the ledger keeps it, against the prices shown and paid. */
async function coinsPaid(d: number): Promise<void> {
  for (const [k, prices] of paidFor) {
    // oxlint-disable-next-line no-await-in-loop -- one member at a time
    const rows = await r
      .leaf()
      .query<{ amount: number }>(
        (sql) =>
          sql`SELECT amount FROM coin_entries WHERE player_id = ${r.players[k]} AND reason IN (${REASON.outpost}, ${REASON.cart}) ORDER BY id`,
      );
    const kept = rows.map((x) => -x.amount);
    if (JSON.stringify(kept) !== JSON.stringify(prices))
      findings.push(
        `day ${d} ${yards[k]?.yard}: Coins for outposts and carts ${JSON.stringify(kept)}, shown and paid ${JSON.stringify(prices)}`,
      );
  }
}

/** The member who gave an outpost up against its twin from then: equal, its Coins apart by what it paid less what it was given. */
async function givenUpAgainstTwin(d: number): Promise<void> {
  if (!givingUp.given) return;
  const { k } = givingUp;
  const [mine, twin] = [await r.opened(k), await r.opened(N + k)];
  const name = yards[k]?.yard ?? "?";
  if (mine === null || twin === null) return void findings.push(`day ${d} ${name}: it or its twin did not open`);
  // Its count of Coin changes (`bank`, each change's key) is ahead by the outpost's: the till paid in, the price.
  const ds = fieldsApart(memberLine(name, twin.yard), memberLine(name, mine.yard)).filter(
    (f) => !BY_DESIGN.has(f.field) && f.field !== "bank",
  );
  for (const x of ds) findings.push(`day ${d} ${name}: ${x.field} apart from its twin after its outpost was given up`);
  const apart = (await coins(N + k)) - (await coins(k));
  const meant = givingUp.paid - (given.get(k) ?? 0);
  if (apart !== meant) findings.push(`day ${d} ${name}: Coins apart by ${apart}, paid less given ${meant}`);
}

/** What Leaf keeps, row by row, as one hash: every state's rev and text, every claim, every land record's id, every player's Coins. */
function digestOf(path: string): string {
  const base = new Database(path, { readonly: true });
  try {
    const states = base.query("SELECT player_id, game, rev, state FROM play_state ORDER BY player_id, game").all();
    const claims = base.query("SELECT * FROM world_claims ORDER BY site").all();
    const lands = base.query("SELECT id FROM works_lands ORDER BY id").all();
    const purses = base
      .query("SELECT player_id, sum(amount) AS c FROM coin_entries GROUP BY player_id ORDER BY player_id")
      .all();
    return String(Bun.hash(JSON.stringify([states, claims, lands, purses])));
  } finally {
    base.close();
  }
}

/** The night: a snapshot as production takes it beside the running Leaf, checked, Leaf stopped, the snapshot restored and Leaf started on it. How long Leaf took to start. */
async function night(d: number): Promise<number> {
  const dir = join(dirname(db), "backups");
  mkdirSync(dir, { recursive: true });
  const into = join(dir, `night-${d}.db`);
  rmSync(into, { force: true });
  const before = digestOf(db);
  const vacuum = Bun.spawn(["bun", join(import.meta.dir, "../src/backup/vacuum.ts"), db, into], {
    stdout: "ignore",
    stderr: "pipe",
  });
  if ((await vacuum.exited) !== 0)
    findings.push(`night ${d}: the snapshot failed: ${await new Response(vacuum.stderr).text()}`);
  if (digestOf(into) !== before) findings.push(`night ${d}: the snapshot is not what Leaf kept`);
  await r.stop();
  copyFileSync(into, db);
  for (const side of ["-wal", "-shm"]) rmSync(`${db}${side}`, { force: true });
  const ms = await r.start(true);
  if (digestOf(db) !== before) findings.push(`night ${d}: Leaf started on the snapshot keeps other than it kept`);
  return ms;
}

/** A file's size, 0 for none. */
const sizeOf = (path: string): number => (existsSync(path) ? statSync(path).size : 0);

/** The sizes the week is watched for: the database (and its log), the land records, the largest state. */
async function sizes() {
  const [lands] = await r
    .leaf()
    .query<{ n: number; bytes: number }>(
      (sql) => sql`SELECT count(*) AS n, coalesce(sum(length(body)), 0) AS bytes FROM works_lands`,
    );
  const [largest] = await r
    .leaf()
    .query<{ bytes: number }>((sql) => sql`SELECT max(length(state)) AS bytes FROM play_state`);
  return {
    db: sizeOf(db) + sizeOf(`${db}-wal`),
    lands: lands?.n ?? 0,
    landBytes: lands?.bytes ?? 0,
    largest: largest?.bytes ?? 0,
  };
}

/** Until the day's go is given (`--gate`), or the rehearsal stops. */
async function goFor(d: number): Promise<void> {
  if (GATE === "" || d === 1) return;
  const by = performance.now() + GATE_MOST_MS;
  while (!existsSync(`${GATE}-${d}`)) {
    if (performance.now() > by) throw new Error(`no go for day ${d}`);
    // oxlint-disable-next-line no-await-in-loop -- until the go is given
    await Bun.sleep(2000);
  }
}

const mb = (n: number): string => `${(n / 1_048_576).toFixed(1)} MB`;
const why = (k: number): string =>
  movers.has(k) ? `moved home on day ${movers.get(k)}` : took.has(k) ? "a home" : "no home";
// How many findings have been said so far, day by day.
const saidUpTo = { n: 0 };
for (let d = 1; d <= DAYS; d++) {
  // oxlint-disable-next-line no-await-in-loop -- each day only once it is let go
  await goFor(d);
  r.clock.now += DAY;
  // oxlint-disable-next-line no-await-in-loop -- the waits first, each alone
  const waited = await waits();
  say(`day ${d} waits: ${waited}`);
  // The rest caught up as production's minute sweep catches them up, on the workers, before they come back.
  // oxlint-disable-next-line no-await-in-loop -- one day after another
  const swept = await r.tendAll();
  const slowest = Math.round(Math.max(0, ...swept.tends.map((t) => t.worked)));
  // oxlint-disable-next-line no-await-in-loop -- the visits after the sweep
  const v = await visitAll(d);
  // oxlint-disable-next-line no-await-in-loop -- the day's events, in order
  if (d === 1) await firstDay();
  // oxlint-disable-next-line no-await-in-loop -- the day's events, in order
  if (d === 2 || d === 4) await moveHome(d);
  // oxlint-disable-next-line no-await-in-loop -- the day's events, in order
  if (d === 3) await giveUp(d);
  // oxlint-disable-next-line no-await-in-loop -- each day's checks, after its events
  const homesApart = await r.againstTwins(`day ${d}`, why, (k) => outposted(k));
  // oxlint-disable-next-line no-await-in-loop -- each day's checks
  const ownApart = await accounts(d);
  // oxlint-disable-next-line no-await-in-loop -- each day's checks
  await coinsPaid(d);
  // oxlint-disable-next-line no-await-in-loop -- each day's checks
  await givenUpAgainstTwin(d);
  // oxlint-disable-next-line no-await-in-loop -- the day's sizes, before the night
  const size = await sizes();
  // The day's findings said now, so that a night that goes wrong cannot hide them.
  for (const f of findings.slice(saidUpTo.n)) say(`finding: ${f}`);
  saidUpTo.n = findings.length;
  // oxlint-disable-next-line no-await-in-loop -- the night, then the next day
  const restart = await night(d);
  say(
    `day ${d}: swept ${swept.tends.length} states in ${(swept.ms / 1000).toFixed(0)} s, slowest ${(slowest / 1000).toFixed(1)} s; ${v.done} of ${v.of} visits done; ${homesApart} homes apart from their twins, ${ownApart} carting members apart from their own; db ${mb(size.db)}, ${size.lands} land records ${mb(size.landBytes)}, largest state ${(size.largest / 1024).toFixed(0)} KiB; restarted on the night's snapshot in ${restart} ms`,
  );
}

console.log(`\n${findings.length} findings`);
for (const f of findings) console.log(`  ${f}`);
await r.stop();
process.exit(0);
