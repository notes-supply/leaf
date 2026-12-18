// The guild's ledger has already paid the Leaf the member's news shows, and the letter only shows it.
import type { Arrival } from "@sequoia-leaf/town";
import { LOST_CRAB } from "@sequoia-leaf/town/catalogue.ts";
import { capital, FOLK } from "@sequoia-leaf/town/folk.ts";

import type { AwayLine } from "./guild.ts";

export interface Letter {
  show: boolean;
  title: string;
  sub: string;
  lines: readonly AwayLine[];
}

export const notLinked = (me: { readonly askLink: boolean } | null): AwayLine | null =>
  me?.askLink === true
    ? {
        art: "leaf",
        text: "Your Wynncraft account isn't linked, so you play as a guest with no skin. Any Leaf it earned waits until you link it.",
      }
    : null;

export function span(minutes: number): string {
  if (minutes < 1) return "a moment";
  if (minutes < 60) return `${Math.floor(minutes)} minute${Math.floor(minutes) === 1 ? "" : "s"}`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return hours === 1 ? "an hour" : `${hours} hours`;
  return `${Math.floor(hours / 24)} days`;
}

export function compose(arrival: Arrival, news: readonly AwayLine[], extra: readonly (AwayLine | null)[]): Letter {
  const townsfolk = arrival.said.map((text): AwayLine => {
    const who = FOLK.find((f) => text.startsWith(capital(f.name)));
    return who ? { art: "folk", text, who: [who.name] } : { art: "folk", text };
  });
  const crab: AwayLine = { art: "crab", text: `Crab No. ${LOST_CRAB} is still missing.` };
  const lines = [...news, ...townsfolk, ...extra.filter((l) => l !== null), crab];
  return {
    show: arrival.first || arrival.newDay || news.some((l) => l.got !== undefined || l.art === "banner"),
    title: arrival.first ? "Welcome to Guild Town" : "Welcome back",
    sub: arrival.first
      ? "The redwoods let you through. Here is what waited for you:"
      : `Gone ${span(arrival.away / 60_000)}. Meanwhile:`,
    lines,
  };
}
