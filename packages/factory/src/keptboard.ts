/**
 * The board as a yard keeps it (`codec.ts`), and as Leaf's answer to a batch carries its orders
 * (`page.ts`): each standing order with what it wants and has had by name (`keptOrder`), read back
 * with every field checked (`orderOf`, and `standing` for a kept yard's own board); and how far back
 * its owner has set it (`setBoardBack`), kept only while it is set back at all, so that every other
 * yard is kept as before.
 */
import { tally, untally } from "./counted.ts";
import { isRecord, whole } from "./fields.ts";
import { BOARD_BACK_MOST, counting, ORDER_WAITS } from "./orders.ts";
import { ALL_ITEMS } from "./tables.ts";
import type { Standing, Yard } from "./yard.ts";

/** A standing order as it is kept, and as Leaf's answer to a batch carries it: what it wants and has had, by name. */
export interface KeptOrder extends Omit<Standing, "want" | "filled"> {
  readonly want: Readonly<Record<string, number>>;
  readonly filled: Readonly<Record<string, number>>;
}
export const keptOrder = (o: Standing): KeptOrder => ({ ...o, want: tally(o.want), filled: tally(o.filled) });

/** A whole number up to `most` as kept, or nothing. */
const num = (v: unknown, most: number): number | null => (whole(v, most) ? v : null);
/** Words as kept, up to 200 letters, or nothing. */
const words = (v: unknown): string | null => (typeof v === "string" && v.length <= 200 ? v : null);

/** A standing order read back from what `keptOrder` gives, every field checked, holding no more than it wants; or nothing. */
export function orderOf(v: unknown): Standing | null {
  if (!isRecord(v)) return null;
  const id = num(v.id, 1e9);
  const title = words(v.title);
  const from = words(v.from);
  const line = words(v.line);
  const pay = num(v.pay, 1e8);
  const want = untally(v.want, 1e6);
  const starts = num(v.starts, 1e13);
  const asked = ALL_ITEMS.filter((n) => (want[n] ?? 0) > 0).length;
  if (id === null || title === null || from === null || line === null || pay === null || starts === null) return null;
  if (asked < 1) return null;
  const filled = untally(v.filled, 1e6);
  for (const n of ALL_ITEMS) filled[n] = Math.min(filled[n] ?? 0, want[n] ?? 0);
  return { id, title, from, line, want, pay, filled, starts };
}

/**
 * A kept standing order at a tick: hung no later than an order hung then would count, and holding
 * nothing before it counts. Orders are hung at the end of the board with the next id, so its id is
 * past `after`, the id of the order before it, and below `serial`, the count of orders ever hung.
 */
export function standing(v: unknown, tick: number, after: number, serial: number): Standing | null {
  const order = orderOf(v);
  if (!order || order.id <= after || order.id >= serial || order.starts > tick + ORDER_WAITS) return null;
  if (!counting(order, tick)) order.filled.fill(0);
  return order;
}

/** How far back the yard keeps its board set: nothing while it is at the yard's own tier. */
export const keptBoardBack = (y: Yard): { readonly boardBack?: number } =>
  y.boardBack > 0 ? { boardBack: y.boardBack } : {};

/**
 * How far back a kept yard has its board set: as far back as today's rules go at most
 * (`BOARD_BACK_MOST`), which is their tuning; and for a yard that does not say, or says it in no
 * whole number, none: the board at the yard's own tier, as it was before it could be set back.
 */
export const boardBackOf = (v: unknown): number => (whole(v, 1e3) ? Math.min(v, BOARD_BACK_MOST) : 0);
