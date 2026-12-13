/**
 * What a command did (`commands.ts`): the Coins it moved, each a change keyed by the yard's count of
 * them, and what it logged; or the rules' refusal, with the code Leaf answers and the page's sentence.
 */
import type { CoinChange, Logged, Refused } from "@sequoia-leaf/core";

import type { Refund, Spent } from "./build.ts";
import { REASON } from "./reasons.ts";
import { NO_RETIRED } from "./retired.ts";
import { MILLI } from "./tables.ts";
import { collect, type Yard } from "./yard.ts";

/** A command the rules turned down: the code Leaf answers, the sentence the page says, and where one is, the tile it is about. */
export type Turned = Refused & { readonly why: string; readonly tile?: number };

/** What a command did: the Coins it moved and what it logged, or the rules' refusal. */
export type Did = { readonly coins: CoinChange[]; readonly log: Logged[] } | Turned;
export const done = (coins: CoinChange[] = [], log: Logged[] = []): Did => ({ coins, log });

export function change(y: Yard, amount: number, reason: string, free: boolean): CoinChange {
  const key = `bank:${y.bank++}`;
  return free ? { amount, reason, key, free: true } : { amount, reason, key };
}
/** The till paid in; and the research gone with smog the yard still names, paid for (`retired.ts`). */
export function payIn(y: Yard): CoinChange[] {
  const coins = collect(y);
  const back = payback(y);
  if (back > 0) y.retired = NO_RETIRED;
  return [
    ...(coins > 0 ? [change(y, coins, REASON.till, true)] : []),
    ...(back > 0 ? [change(y, back, REASON.back, true)] : []),
  ];
}

/**
 * The Coins the research gone with smog comes back as: what it is owed (`Retired.owed`), rounded up to a whole Coin;
 * straight into the ledger, never the till. Once said, the yard names it no more.
 */
export function payback(y: Yard): number {
  return Math.ceil(y.retired.owed / MILLI);
}

/** A price paid: the till paid in first, then the price taken (or, below nothing, given back, free, for `back`). */
export function priced(y: Yard, price: number, reason: string, back: string = REASON.lower): CoinChange[] {
  const paid = payIn(y);
  if (price < 0) return [...paid, change(y, -price, back, true)];
  return price > 0 ? [...paid, change(y, -price, reason, false)] : paid;
}

/** Done, if the rules spent Coins, with what it cost paid as `reason`; else refused with their reason. */
export const spent = (y: Yard, did: Spent, reason: string, no: (why: string) => Turned): Did =>
  did.ok ? done(priced(y, did.cost, reason)) : no(did.why);
/** Done, if the rules took something away, with what came back given free; else refused with their reason. */
export const refunded = (y: Yard, did: Refund, no: (why: string) => Turned): Did =>
  did.ok ? done(did.refund > 0 ? [change(y, did.refund, REASON.remove, true)] : []) : no(did.why);

/** Refused with what the rules said; or where they said null, done, `then` done first. */
export function doneUnless(why: string | null, no: (why: string) => Turned, then?: () => void): Did {
  if (why !== null) return no(why);
  then?.();
  return done();
}
