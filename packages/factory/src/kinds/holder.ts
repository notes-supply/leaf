/**
 * The holders' way of playing, shared by every kind with a row in `holders` (a gatherer, the
 * machines, a crate, a boiler, a Study): taking a thing into its row, handing on what it has finished
 * to the tile ahead, and putting back, as the rules let it now, what a kept one held.
 */
import type { KeptPiece } from "../cells.ts";
import { INLINE, mixedStock } from "../stock.ts";
import type { Wire, Yard } from "../yard.ts";
import type { Kit } from "./kit.ts";

/** A holder takes a thing into its row: a tile beside it may now have room, for a thing given may make room for another. */
export function keep(k: Kit, y: Yard, i: number, n: number, _side: number, _over: number, wire: Wire): void {
  k.put(y.holders, k.holderOf(y, i), n);
  k.roomBeside(y, i, wire.waiting);
}

/** A gatherer or a machine hands on its finished piece(s), when it has any, to the tile ahead. */
export function handOut(k: Kit, y: Yard, i: number, wire: Wire): void {
  const r = k.holderOf(y, i);
  if (y.holders.out[r] === k.NONE) return;
  const to = k.ahead(y, i);
  const maxSend = to >= 0 && k.carries(y.kind[to] ?? k.NONE) ? 8 : 1;
  for (let sent = 0; sent < maxSend && y.holders.out[r] !== k.NONE; sent++) {
    if (!k.sendOut(y, i, r, wire)) break;
  }
}

/** Whether a holder has its finished piece out for the tile `to`, the one it hands to: a shut one lets nothing out (a crate). */
export function readyOut(k: Kit, y: Yard, i: number, to: number): boolean {
  if (k.nextOf(y, i) !== to) return false;
  const r = k.holderOf(y, i);
  return y.holders.out[r] !== k.NONE && y.holders.open[r] === 1;
}

/**
 * Puts back what a kept holder held into its row `r`: no more of each thing than it may hold now
 * (`Hooks.most`), and no more in all than `room`. It looks again at what it holds.
 */
export function stockOnto(k: Kit, y: Yard, i: number, r: number, o: KeptPiece, room: number): void {
  const h = y.holders;
  h.idle[r] = 0;
  if (!o.held?.length) return;
  // Older machines can have inputs left from more than one recipe.
  if (o.held.length > INLINE) h.mixed[r] ??= mixedStock(y.open.crate);
  const put = (n: number, amount: number): void => {
    const count = Math.min(amount, k.mostHeld(y, i, n), room - (h.count[r] ?? 0));
    if (count > 0) k.put(h, r, n, count);
  };
  // Saves list stock once per item in item order. Only an unordered or repeated row needs sorting.
  let previous = -1;
  for (const [n] of o.held) {
    if (n <= previous) {
      const has = k.counts();
      for (const [item, c] of o.held) if (k.isItem(item) && (k.whole(c, 1e6) ?? 0) > 0) has[item] = c;
      for (const item of k.ALL_ITEMS) if (has[item]) put(item, has[item] ?? 0);
      return;
    }
    previous = n;
  }
  for (const [n, c] of o.held) if (k.isItem(n) && (k.whole(c, 1e6) ?? 0) > 0) put(n, c);
}

/** The work toward what a kept holder makes, put back below what that takes (`below`). */
export function workOnto(k: Kit, y: Yard, r: number, o: KeptPiece, below: number): void {
  y.holders.work[r] = k.whole(o.work, below - 1) ?? 0;
}
