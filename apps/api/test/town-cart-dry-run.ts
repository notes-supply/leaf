// leaf-dry: play_state works_lands town_orders town_gifts -> yards unread routed routeGains noGift alreadyPaid otherGains same lost oldGoods newGoods coins
// The ordinary gate compares all yard earnings. The only extra ledger entry is the cart receipt.
// On the same hour of play, compare that entry to the previous zero, keeping the bonus separate.
import { Database } from "bun:sqlite";

import * as F from "@sequoia-leaf/factory";

import { anHour, forgetting } from "../../../packages/factory/review/exact.ts";
import { cartReceipt, countsOf } from "../src/world/cart-pay.ts";
import { landsOf } from "../src/world/land.ts";

const path = process.argv[2];
if (!path) throw new Error("Missing snapshot");
const db = new Database(path, { readonly: true });
const land = db.query<{ body: string }, [string]>("SELECT body FROM works_lands WHERE id = ?");
const gifts = db.query<{ given: string; counted: number; cart_pay?: number }, [number, number, string]>(
  "SELECT * FROM town_gifts WHERE town = ? AND n = ? AND player_id = ?",
);
const open = db
  .query<{ town: number; n: number; want: string; givers: number; opened: number }, []>(
    `SELECT o.town,o.n,o.want,o.givers,max(o.posted_at, coalesce(p.filled_at,0)) AS opened
   FROM town_orders o LEFT JOIN town_orders p ON p.town=o.town AND p.n=o.n-1
   WHERE o.filled_at IS NULL AND (o.n=1 OR p.filled_at IS NOT NULL)`,
  )
  .all();
const totals = {
  yards: 0,
  unread: 0,
  routed: 0,
  routeGains: 0,
  noGift: 0,
  alreadyPaid: 0,
  otherGains: 0,
  same: 0,
  lost: 0,
  oldGoods: 0,
  newGoods: 0,
  coins: 0,
};
const rows = db.query<{ state: string; player_id: string }, []>(
  "SELECT state, player_id FROM play_state WHERE game = 'works'",
);
const now = Date.now();
for (const row of rows.iterate()) {
  totals.yards++;
  const lands = landsOf(row.state, new Map(F.landsNamed(row.state).map((id) => [id, land.get(id)?.body ?? ""])));
  const y = F.decode(forgetting(row.state), lands);
  if (!y) {
    totals.unread++;
    continue;
  }
  const routed = y.routes.some((r) => r.town !== null);
  if (routed) totals.routed++;
  let coins = 0;
  let contributed = false;
  if (routed || y.gifts.length) {
    const hour = anHour(y);
    if ("refused" in hour) {
      totals.unread++;
      continue;
    }
    for (const o of open) {
      const gift = hour.y.gifts.find((g) => g.town === o.town && g.n === o.n);
      if (!gift) continue;
      contributed = true;
      const had = gifts.get(o.town, o.n, row.player_id);
      const old = had ? { ...had, cartPay: had.cart_pay ?? 0 } : undefined;
      const want = countsOf(o.want);
      const cap = F.capAt(want, o.givers, o.opened, now + 3_600_000);
      const result = cartReceipt(want, cap, gift.gave.slice(), old);
      const prior = (old?.counted ?? 0) - (old?.cartPay ?? 0);
      if (result.coins < 0 || prior < 0) {
        totals.lost++;
        continue;
      }
      totals.oldGoods += prior;
      totals.newGoods += result.coins - prior;
      coins += result.coins;
    }
  }
  totals.coins += coins;
  if (coins === 0) {
    totals.same++;
    if (routed && !contributed) totals.noGift++;
    if (routed && contributed) totals.alreadyPaid++;
  } else if (routed) totals.routeGains++;
  else totals.otherGains++;
}
db.close();
console.log(JSON.stringify(totals));
if (totals.lost || totals.unread) process.exitCode = 1;
