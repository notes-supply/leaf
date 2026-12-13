import { whole } from "@sequoia-leaf/core";

const coins = (n: number) => `${whole(n)} ${n === 1 ? "Coin" : "Coins"}`;
const rate = { label: "On arrival", value: "1 Coin each" };
const maxBonus = (most: number) => ({ label: "Your max bonus", value: coins(most) });

/** Before choosing a town, compare its rate, your possible bonus and the guild's whole pot. */
export function townOffer(pays: { cartPay?: number; most: number; all: number }) {
  return [
    ...(pays.cartPay === undefined ? [] : [rate]),
    { label: "Guild bonus when full", value: coins(pays.all) },
    maxBonus(pays.most),
  ];
}

/** The same receipt at both ends of a route. A bonus is a ceiling while more carts can arrive. */
export function townPay(
  cartPay: number | undefined,
  share: { now: number; most: number },
): { label: string; value: string; receipt?: number }[] {
  return [
    ...(cartPay === undefined ? [] : [rate, { label: "Your carts earned", value: coins(cartPay), receipt: cartPay }]),
    { label: "Bonus if full now", value: share.now ? `up to ${coins(share.now)}` : coins(0) },
    maxBonus(share.most),
  ];
}
