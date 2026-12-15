// leaf-dry: play_state works_lands town_orders town_gifts -> posted contributors counted credited wanted missing missingIngot missingGear missingHamper surplus perGoodFull payingRoutes oldCaps newGoods newUseful goodsOnRoad pooledInHour readyToFill shortened choicesLost creditedNow leftNow lost unread
// Compare the posted orders with the shared targets. Recreate the old limits for an hour
// on each route that was contributing, to distinguish stopped lines from a full good.
// No member, route or yard leaves the gate.
import { Database } from "bun:sqlite";

import * as F from "@sequoia-leaf/factory";

import { anHour, forgetting } from "../../../packages/factory/review/exact.ts";
import { countsOf } from "../src/world/cart-pay.ts";
import { landsOf } from "../src/world/land.ts";

const path = process.argv[2];
if (!path) throw new Error("Missing snapshot");
const db = new Database(path, { readonly: true });
const land = db.query<{ body: string }, [string]>("SELECT body FROM works_lands WHERE id = ?");
const open = db
  .query<{ town: number; n: number; want: string; carried?: number }, []>(
    "SELECT * FROM town_orders WHERE filled_at IS NULL ORDER BY town,n",
  )
  .all();
const gifts = db.query<{ given: string; counted: number }, [number, number]>(
  "SELECT given,counted FROM town_gifts WHERE town = ? AND n = ? AND counted > 0",
);
const totals = {
  posted: open.length,
  contributors: 0,
  counted: 0,
  credited: 0,
  wanted: 0,
  missing: 0,
  missingIngot: 0,
  missingGear: 0,
  missingHamper: 0,
  surplus: 0,
  perGoodFull: 0,
  payingRoutes: 0,
  oldCaps: 0,
  newGoods: 0,
  newUseful: 0,
  goodsOnRoad: 0,
  pooledInHour: 0,
  readyToFill: 0,
  shortened: 0,
  choicesLost: 0,
  creditedNow: 0,
  leftNow: 0,
  lost: 0,
  unread: 0,
};
for (const o of open) {
  const given = gifts.all(o.town, o.n);
  const want = countsOf(o.want);
  const counted = given.reduce((n, g) => n + g.counted, 0);
  const pool = F.poolOf(want, o.carried ?? counted);
  if (pool.target < want.reduce((a, b) => a + b, 0)) totals.shortened++;
  for (const k of F.ALL_ITEMS) if (want[k] && !pool.want[k]) totals.choicesLost++;
  const staple = F.TOWN_ORDERS.staples.find((s) => pool.want[F.item(s)] === pool.target);
  if (staple && pool.target > counted && pool.target <= counted + F.CART_HOLDS) totals.readyToFill++;
  if (!given.length) continue;
  totals.leftNow += Math.max(0, pool.target - counted);
  const left = want.slice();
  for (const g of given) {
    totals.contributors++;
    totals.counted += g.counted;
    const have = countsOf(g.given);
    const credit = F.countedOf(pool.want, pool.want, have);
    totals.creditedNow += credit;
    totals.lost += Math.max(0, g.counted - credit);
    for (const k of F.ALL_ITEMS) left[k] = (left[k] ?? 0) - (have[k] ?? 0);
  }
  for (const k of F.ALL_ITEMS) {
    const n = want[k] ?? 0;
    if (!n) continue;
    const missing = Math.max(0, left[k] ?? 0);
    totals.wanted += n;
    totals.credited += n - missing;
    totals.surplus += Math.max(0, -(left[k] ?? 0));
    if (!missing) totals.perGoodFull++;
    totals.missing += missing;
    if (k === F.item("ingot")) totals.missingIngot += missing;
    if (k === F.item("gear")) totals.missingGear += missing;
    if (k === F.item("hamper")) totals.missingHamper += missing;
  }
  for (const row of db.query<{ state: string }, []>("SELECT state FROM play_state WHERE game = 'works'").iterate()) {
    const lands = landsOf(row.state, new Map(F.landsNamed(row.state).map((id) => [id, land.get(id)?.body ?? ""])));
    const y = F.decode(forgetting(row.state), lands);
    if (!y) {
      totals.unread++;
      continue;
    }
    const routes = y.routes.filter((r) => r.town === o.town);
    if (!routes.length) continue;
    totals.payingRoutes += routes.length;
    for (const r of routes) {
      // The first ring holds the dock's goods. Each following ring holds one cart.
      for (let k = F.WAITING; k <= r.carts; k++) totals.goodsOnRoad += F.ringSize(r, k);
    }
    const saved = y.towns.orders[o.town];
    if (saved && F.ALL_ITEMS.some((k) => (saved.cap[k] ?? 0) < (want[k] ?? 0))) totals.oldCaps++;
    const before = F.gaveTo(y, o.town, o.n).slice();
    const shared = F.decode(forgetting(row.state), lands);
    if (!shared) {
      totals.unread++;
      continue;
    }
    const earlier = before.reduce((a, b) => a + b, 0);
    const limit = earlier + pool.target - counted;
    const pooled = [...shared.towns.orders];
    pooled[o.town] = { n: o.n, want: pool.want, cap: pool.want.map((n) => Math.min(n, limit)), limit, last: [] };
    shared.towns = { ...shared.towns, orders: pooled };
    const again = anHour(shared);
    if ("refused" in again) {
      totals.unread++;
      continue;
    }
    totals.pooledInHour += F.gaveTo(again.y, o.town, o.n).reduce((a, b) => a + b, 0) - earlier;
    const orders = [...y.towns.orders];
    orders[o.town] = { n: o.n, want, cap: want.slice(), last: [] };
    y.towns = { ...y.towns, orders };
    const hour = anHour(y);
    if ("refused" in hour) {
      totals.unread++;
      continue;
    }
    const after = F.gaveTo(hour.y, o.town, o.n);
    for (const k of F.ALL_ITEMS) {
      const n = Math.max(0, (after[k] ?? 0) - (before[k] ?? 0));
      totals.newGoods += n;
      totals.newUseful += Math.min(Math.max(0, left[k] ?? 0), n);
    }
  }
}
db.close();
console.log(JSON.stringify(totals));
if (totals.unread || totals.choicesLost || totals.lost || totals.readyToFill !== totals.posted) process.exitCode = 1;
