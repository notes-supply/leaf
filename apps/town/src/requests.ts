import { type LeRate, leRateText, leTooDear, leTooFew, type RequestKind } from "@sequoia-leaf/core";
import { type Answer, isRecord } from "@sequoia-leaf/kit/net.ts";
import { whole } from "@sequoia-leaf/kit/say.ts";

export const KINDS: readonly RequestKind[] = ["aspect", "tome", "le"];

export const LOST = "Could not tell whether the request went through. Check the queue in Discord before trying again.";
const UNREACHED = "The guild's requests could not be reached. Try again in a moment.";

export type Offer =
  | { readonly sold: true; readonly price: number; readonly minimum: number; readonly whyNot: string | null }
  | { readonly sold: false; readonly why: string };

export type Offers = Partial<Readonly<Record<RequestKind, Offer>>>;

export type Outcome =
  | { readonly is: "made"; readonly text: string }
  | { readonly is: "refused"; readonly text: string }
  | { readonly is: "again"; readonly text: string }
  // No answer that says: it may have been made, and must not be sent again.
  | { readonly is: "lost" };

export interface Line {
  readonly text: string;
  readonly tone: "k-gold" | "k-coral" | "k-dim";
}

export interface Sale {
  readonly price: number;
  readonly minimum: number;
}

export interface Shown {
  readonly hidden: boolean;
  readonly sale: Sale | null;
  readonly rate: string | null;
  readonly said: Line | null;
}

function offerIn(kind: RequestKind, said: unknown, why: string): Offer | undefined {
  const minimum = kind === "le" ? (isRecord(said) ? said.minimum : undefined) : 1;
  if (isRecord(said) && typeof said.price === "number" && typeof minimum === "number") {
    const whyNot = typeof said.why_not === "string" ? said.why_not : null;
    return { sold: true, price: said.price, minimum, whyNot };
  }
  return kind === "le" ? undefined : { sold: false, why };
}

export function offersOf(answer: Answer): Offers {
  const body = answer.status === 200 && isRecord(answer.body) ? answer.body : null;
  const why = isRecord(answer.body) && typeof answer.body.message === "string" ? answer.body.message : UNREACHED;
  const offers: Partial<Record<RequestKind, Offer>> = {};
  for (const kind of KINDS) {
    const offer = offerIn(kind, body?.[kind], why);
    if (offer) offers[kind] = offer;
  }
  return offers;
}

export const named = (kind: RequestKind, amount: number): string => (kind === "le" ? `${whole(amount)} LE` : kind);

export function outcomeOf(answer: Answer, what: string): Outcome {
  const made = answer.status === 200 && isRecord(answer.body) ? answer.body : null;
  const [position, paid, left] = [made?.position, made?.leaf_paid, made?.leaf];
  if (typeof position === "number" && typeof paid === "number" && typeof left === "number") {
    const text = `Added your ${what} request to the queue at position #${position}. ${whole(paid)} Leaf paid; you have ${whole(left)} left.`;
    return { is: "made", text };
  }
  const message = isRecord(answer.body) ? answer.body.message : null;
  if (typeof message !== "string") return { is: "lost" };
  if (answer.status === 503) return { is: "again", text: message };
  return answer.status >= 400 && answer.status < 500 ? { is: "refused", text: message } : { is: "lost" };
}

export const locks = (kind: RequestKind, outcome: Outcome): boolean =>
  outcome.is === "made" || outcome.is === "lost" || (outcome.is === "refused" && kind !== "le");

function lineOf(outcome: Outcome): Line {
  if (outcome.is === "lost") return { text: LOST, tone: "k-coral" };
  return { text: outcome.text, tone: outcome.is === "made" ? "k-gold" : "k-coral" };
}

function reasonOf(offer: Offer): Line | null {
  const why = offer.sold ? offer.whyNot : offer.why;
  return why === null ? null : { text: why, tone: "k-dim" };
}

export function shown(kind: RequestKind, offer: Offer | undefined, outcome: Outcome | undefined): Shown {
  const sold = offer?.sold ? offer : null;
  const open = sold !== null && sold.whyNot === null && (outcome === undefined || !locks(kind, outcome));
  return {
    hidden: kind === "le" && offer === undefined && outcome === undefined,
    sale: open ? { price: sold.price, minimum: sold.minimum } : null,
    rate: kind === "le" && sold ? leRateText({ leafPerLe: sold.price, minimum: sold.minimum }) : null,
    said: outcome ? lineOf(outcome) : offer ? reasonOf(offer) : null,
  };
}

export function leBlocked({ price, minimum }: Sale, amount: number, leaf: number): string | null {
  const rate: LeRate = { leafPerLe: price, minimum };
  if (!Number.isInteger(amount) || amount < minimum) return leTooFew(rate);
  return amount * price > leaf ? leTooDear(amount, rate, leaf) : null;
}
