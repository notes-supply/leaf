import { helpLeft, MILLI, STUDY, type Yard } from "@sequoia-leaf/factory";
import { type Description, mentions } from "@sequoia-leaf/kit/card.ts";
import { el } from "@sequoia-leaf/kit/dom.ts";
import { whole } from "@sequoia-leaf/kit/say.ts";

import { paid } from "../sends/prices.ts";
import { machineRef } from "./refs.ts";

export const coins = (n: number) => `${whole(n)} ${n === 1 ? "Coin" : "Coins"}`;
export const orderRate = { label: "On arrival", value: `${paid(MILLI)} each` };
/** Board receipts and the simulated yard arrive independently. Only the yard knows how much has been used. */
export function helpBalance(home: Yard, awarded: number) {
  const pending = awarded - home.townHelp.earned;
  return pending > 0 ? { pending: true, worth: pending } : { pending: false, worth: helpLeft(home) };
}

/** All help on a receipt is stored in tenths. Keep even a part unit visible without rounding it up. */
export const helpWorth = (n: number) => (n > 0 && n < 10 ? "<1" : whole(Math.floor(n / 10)));
export const helpLine = "Town help doubles goods for a Study or plot clearing. 10 help turns 10 worth into 20.";
const helpRef = "town-help:worth";
export const helpNames = [
  { name: "help", ref: helpRef },
  { name: "Help", ref: helpRef },
];
export const helpLinks = (text: string) => mentions(text, helpNames);
export const helpCard = (): Description => ({
  name: "Town help",
  blocks: [{ body: helpLine }],
  mentions: [{ name: "Study", ref: machineRef(STUDY) }],
});
export const matching = (n: number) =>
  el("span", "", {}, ...helpLinks(`Town help doubles goods here. ${helpWorth(n)} worth left.`));
// On a narrow card, break after Coins so the amount and its link stay together.
const withHelp = (n: number, amount: string) => coins(n) + " " + `+ ${amount} help`.replaceAll(" ", "\u00a0");
export const bonus = (n: number, help?: number) => (help ? withHelp(n, helpWorth(help)) : coins(n));

/** A more valuable choice may earn a whole unit even when the cheapest mix cannot guarantee one. */
export const finishBonus = (n: number, help?: number) =>
  help ? withHelp(n, help < 10 ? "some" : `at least ${helpWorth(help)}`) : coins(n);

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
    { label: "When full", value: bonus(share.now, share.help), mentions: helpNames },
    { label: "If you finish it", value: finishBonus(share.most, share.possible), mentions: helpNames },
  ];
}
