import { whole } from "@sequoia-leaf/core";

const coins = (n: number) => `${whole(n)} ${n === 1 ? "Coin" : "Coins"}`;

/** The same receipt at both ends of a route. A bonus is a ceiling while more carts can arrive. */
export function townPay(cartPay: number | undefined, share: { now: number; most: number }) {
  return [
    ...(cartPay === undefined
      ? []
      : [
          { label: "On arrival", value: "1 Coin each" },
          { label: "Your carts earned", value: coins(cartPay), receipt: cartPay },
        ]),
    { label: "Bonus if full now", value: share.now ? `up to ${coins(share.now)}` : coins(0) },
    { label: "Your max bonus", value: coins(share.most) },
  ];
}
