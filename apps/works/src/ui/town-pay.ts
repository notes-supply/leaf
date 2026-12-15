import { MILLI } from "@sequoia-leaf/factory";
import { whole } from "@sequoia-leaf/kit/say.ts";

import { paid } from "../sends/prices.ts";

export const coins = (n: number) => `${whole(n)} ${n === 1 ? "Coin" : "Coins"}`;
export const orderRate = { label: "On arrival", value: `${paid(MILLI)} each` };
/** A small delivery can earn a fraction of a unit. The Study counts tenths too. */
export const helpWorth = (n: number) => whole(Math.floor(n / 10)) + (n % 10 ? `.${n % 10}` : "");
export const matching = (n: number) => `Town help doubles goods here. ${helpWorth(n)} worth left.`;
export const bonus = (n: number, help?: number) => coins(n) + (help ? ` + ${helpWorth(help)} help` : "");

/** A more valuable mix can only raise this quote. */
export const finishBonus = (n: number, help?: number) => (help ? `${coins(n)} · ${helpWorth(help)}+ help` : coins(n));

type Share = { now: number; most: number; help?: number; possible?: number };

/** The part of an order still available to the member about to send a cart. */
export function townOffer(pays: { most: number; all: number; possible?: number }) {
  return [
    { label: "Guild bonus when full", value: coins(pays.all) },
    { label: "If you finish it", value: finishBonus(pays.most, pays.possible) },
  ];
}

/** The same receipt at both ends of a route. */
export function townPay(cartPay: number | undefined, share: Share) {
  return [
    ...(cartPay === undefined ? [] : [orderRate, { label: "Paid so far", value: coins(cartPay), receipt: cartPay }]),
    { label: "When full", value: bonus(share.now, share.help) },
    { label: "If you finish it", value: finishBonus(share.most, share.possible) },
  ];
}
