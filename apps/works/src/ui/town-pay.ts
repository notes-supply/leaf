import { MILLI } from "@sequoia-leaf/factory";
import { whole } from "@sequoia-leaf/kit/say.ts";

import { paid } from "../sends/prices.ts";

const coins = (n: number) => `${whole(n)} ${n === 1 ? "Coin" : "Coins"}`;
export const orderRate = { label: "On arrival", value: `${paid(MILLI)} each` };
const maxBonus = (most: number) => ({ label: "Your max bonus", value: coins(most) });

/** Before choosing a town, compare its rate, your possible bonus and the guild's whole pot. */
export function townOffer(pays: { cartPay?: number; most: number; all: number }) {
  return [
    ...(pays.cartPay === undefined ? [] : [orderRate]),
    { label: "Guild bonus when full", value: coins(pays.all) },
    maxBonus(pays.most),
  ];
}

/** The same receipt at both ends of a route. A bonus is a ceiling while more carts can arrive. */
export function townReceipt(
  cartPay: number | undefined,
  share: { now: number; most: number },
): { label: string; value: string; receipt?: number }[] {
  return [
    ...(cartPay === undefined ? [] : [{ label: "Your carts earned", value: coins(cartPay), receipt: cartPay }]),
    { label: "Bonus if full now", value: share.now ? `up to ${coins(share.now)}` : coins(0) },
    maxBonus(share.most),
  ];
}

/** At the dock, one arrival price serves the whole order. Towns put that price beside each good. */
export function townPay(cartPay: number | undefined, share: { now: number; most: number }) {
  return [...(cartPay === undefined ? [] : [orderRate]), ...townReceipt(cartPay, share)];
}
