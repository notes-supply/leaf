/**
 * An outpost gate's card on the map, as data (the calls of 12-13): a row each for its two things' seams, its load, its
 * road and first load from your home, its full rate, its price, and what stops a take; its one button takes it at that
 * price, unless something stops it, it is being taken, or somebody took it meanwhile (then the next free gate of its
 * kind). The finder (`find.ts`) keeps what is being taken and who took what.
 */
import type { DepositName } from "@sequoia-leaf/country";
import { item, ITEM_INFO } from "@sequoia-leaf/factory";
import { aMinute, tilesText, timeText, whole } from "@sequoia-leaf/kit/say.ts";

import type { Card, Fact } from "../country/card.ts";
import type { Gate } from "./gates.ts";

/** What the finder holds of a gate as its card is drawn: the gate being taken (any), and who took this one meanwhile. */
export interface Finding {
  readonly taking: number | null;
  readonly holder: string | undefined;
}

/** A thing's name as the rules say it. */
const thingName = (d: DepositName): string => ITEM_INFO[item(d)]?.name ?? d;

/** A thing's seam tiles as a card says them: those to work now, and with every plot cleared ("4 now, 16 with its plots cleared"). */
export const seamWords = (now: number, all: number): string =>
  now >= all ? `${whole(all)} seam tiles` : `${whole(now)} now, ${whole(all)} with its plots cleared`;

/**
 * A gate's rows: each thing's seam tiles (those on the house's plot, which comes with it, and with every plot cleared),
 * its load, its road and first load from your home, each thing's rate with every plot cleared, its price, and what stops it.
 */
export function gateFacts(g: Gate): readonly Fact[] {
  return [
    ...g.seams.map((x): Fact => [thingName(x.thing), seamWords(x.first, x.tiles)]),
    ["A load holds", g.things.map((d) => `${whole(g.load)} ${thingName(d).toLowerCase()}`).join(" or ")],
    ["Road from home", g.road === null ? "no road" : tilesText(g.road)],
    ...(g.first === null ? [] : [["First load home", timeText(g.first)] as const]),
    ...g.seams.map((x): Fact => [
      `${thingName(x.thing)} worked full`,
      x.first >= x.tiles ? aMinute(Math.floor(x.rate)) : `${aMinute(Math.floor(x.rate))}, every plot cleared`,
    ]),
    ["Price", `${whole(g.price)} Coins`],
    ...(g.stops === null ? [] : [["Stops it", g.stops.why] as const]),
  ];
}

/** The two things a gate's seams hold, as its card's line says them: "ore and star crystal". */
export const holds = (g: Gate): string => g.things.map((d) => thingName(d).toLowerCase()).join(" and ");

/** A gate's card in the picker: its rows; its take, unless something stops it, it is being taken, or somebody took it. */
export function gateCard(g: Gate, said: string | null, now: Finding = { taking: null, holder: undefined }): Card {
  const { holder, taking } = now;
  const buttons: Card["buttons"] =
    holder !== undefined
      ? [{ label: "Next free gate", does: { nextGate: g.site.id }, tone: "go" }]
      : g.stops !== null || taking !== null
        ? []
        : [{ label: `Take for ${whole(g.price)} Coins`, does: { take: g.site.id }, tone: "yes" }];
  const taken = holder === undefined ? null : `Somebody took this gate a moment ago: it is ${holder}'s now.`;
  return {
    title: g.site.name,
    under: `Outpost gate in ${g.town}`,
    // What each of its things is for at your tier, before you take it.
    lines: g.seams.map((x) => x.for),
    facts: gateFacts(g),
    said: taken ?? (taking === g.site.id ? "Taking it…" : said),
    question: null,
    buttons,
  };
}
