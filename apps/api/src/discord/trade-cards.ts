/**
 * Critters' trades as Discord shows them: an offer built on a private card, the line that tells the other player where
 * it was made, an offer seen by either side, the list of a player's offers and trades, and a finished trade shown by
 * one of its two players. Every critter is said as its form and level, never its nickname, except a player's own on a
 * card only they see. Nothing here decides a trade: the server (`apps/api/src/trade/`) makes, accepts and refuses them.
 */
import type { PlayerId } from "@sequoia-leaf/core";
import { levelOf } from "@sequoia-leaf/critters/grow.ts";
import { type Thing, TRADED_ITEMS, type TradedItem } from "@sequoia-leaf/critters/trade.ts";
import { TRADE_REFUSALS } from "@sequoia-leaf/critters/words.ts";

import type { OfferShown, ThingShown, TradeShown, TradesShown } from "../trade/wire.ts";
import { type Card, card, drawn, formAt, GREEN, ITEMS, type Picture, row, text } from "./critter-cards.ts";
import { type Look, pickerRows } from "./picker.ts";

export const TRADE_PREFIX = "td";
const idOf = (owner: string, ...what: readonly (string | number)[]): string => [TRADE_PREFIX, owner, ...what].join(":");
const button = (owner: string, label: string, what: readonly (string | number)[], style = 2, disabled = false) => ({
  type: 2,
  style,
  label,
  custom_id: idOf(owner, ...what),
  ...(disabled ? { disabled } : {}),
});
const GOLD = "#f5b95e";
/** Counts of a bag thing an offer may name from a select, as far as the bag holds them. */
const COUNTS = [1, 2, 3, 5, 10, 20] as const;

type Offer = typeof OfferShown.Type;
type Shown = typeof ThingShown.Type;
type Trade = typeof TradeShown.Type;

/** One critter a side may offer, as its holder's view shows it; `name` only for the player's own. */
export interface Held {
  readonly n: number;
  readonly species: string;
  readonly form: string;
  readonly level: number;
  readonly moonlit: boolean;
  readonly name?: string;
}
/** What one side holds to trade: its critters and its bag. */
export interface Holding {
  readonly hollow: readonly Held[];
  readonly bag: Readonly<Record<TradedItem, number>>;
}

/** An offer being built: whom it is to, what it gives and takes. Its `id` is the offer's own once it is sent. */
export interface Draft {
  readonly id: string;
  readonly owner: string;
  readonly them: { readonly discord: string; readonly player: PlayerId; readonly name: string };
  readonly gives: readonly Thing[];
  readonly takes: readonly Thing[];
  /** Whether the other player can see the channel the offer is made in: if so, they are told there. */
  readonly theySee: boolean;
  /** Which kind of critter, and which page of it, each side's picker shows. */
  readonly look: { readonly gives: Look; readonly takes: Look };
}

const itemWords = (item: TradedItem, count: number): string =>
  `${count} ${count === 1 ? ITEMS[item].one.replace(/^an? /, "") : ITEMS[item].many}`;
const critterWords = (c: { readonly form: string; readonly level: number; readonly moonlit: boolean }) =>
  `${c.moonlit ? "moonlit " : ""}${c.form} (level ${c.level})`;
const listed = (words: readonly string[]): string =>
  words.length === 0
    ? "nothing"
    : words.length === 1
      ? (words[0] ?? "")
      : `${words.slice(0, -1).join(", ")} and ${words.at(-1) ?? ""}`;

/** A side's things in words, from what its holder holds. */
const heldWords = (things: readonly Thing[], from: Holding): string =>
  listed(
    things.flatMap((t) => {
      if (t.kind === "item") return [itemWords(t.item, t.count)];
      const c = from.hollow.find((h) => h.n === t.n);
      return c ? [critterWords(c)] : [];
    }),
  );
const shownWords = (things: readonly Shown[]): string =>
  listed(things.map((t) => (t.kind === "item" ? itemWords(t.item, t.count) : critterWords(t.critter))));

/** A side of a trade's picture: whose, the critters it gives at their levels, and its bag things in words. */
function side(
  name: string,
  critters: readonly { species: string; level: number; moonlit: boolean }[],
  items: string[],
) {
  return {
    name,
    panels: critters.map((c) => ({
      critter: drawn(c.species, c.level, c.moonlit),
      title: formAt(c.species, c.level).name,
      line: `level ${c.level}`,
    })),
    also: items.length === 0 ? "" : `+ ${items.join(", ")}`,
  };
}
const picturedSides = (sides: ReturnType<typeof side>[]): Picture | null =>
  sides.every((s) => s.panels.length === 0 && s.also === "") ? null : { kind: "sides", sides };
const sideOfShown = (name: string, things: readonly Shown[]) =>
  side(
    name,
    things.flatMap((t) => (t.kind === "critter" ? [t.critter] : [])),
    things.flatMap((t) => (t.kind === "item" ? [itemWords(t.item, t.count)] : [])),
  );

// ---------- making an offer ----------

const itemsOf = (things: readonly Thing[]) =>
  things.flatMap((t) => (t.kind === "item" ? [itemWords(t.item, t.count)] : []));

/** A critter as a picker says it: its form, level, moonlit or not, and its number; a nickname on the player's own side only. */
const critterLabel = (own: boolean) => (c: Held) =>
  `${own && c.name !== undefined ? `${c.name} (${c.form})` : c.form} · level ${c.level}${c.moonlit ? " · moonlit" : ""} · #${c.n}`;
const pickedOf = (things: readonly Thing[]) => things.flatMap((t) => (t.kind === "critter" ? [t.n] : []));
const itemOptions = (from: Holding, picked: readonly Thing[]) =>
  TRADED_ITEMS.flatMap((item) =>
    COUNTS.filter((n) => n <= from.bag[item]).map((n) => ({
      label: itemWords(item, n),
      value: `${item}:${n}`,
      default: picked.some((t) => t.kind === "item" && t.item === item && t.count === n),
    })),
  ).slice(0, 25);
const select = (
  custom_id: string,
  placeholder: string,
  options: readonly { readonly value: string }[],
  most: number,
) =>
  options.length === 0
    ? []
    : [row({ type: 3, custom_id, placeholder, options, min_values: 0, max_values: Math.min(most, options.length) })];

/** The offer being built, on its maker's private card: what each side gives, a select for each, Send and Cancel. */
export function builderCard(d: Draft, mine: Holding, theirs: Holding, most: number, head: string | null = null): Card {
  const critters = (things: readonly Thing[], from: Holding) =>
    things.flatMap((t) => (t.kind === "critter" ? (from.hollow.find((h) => h.n === t.n) ?? []) : []));
  const empty = d.gives.length === 0 && d.takes.length === 0;
  return card({
    alone: true,
    colour: GOLD,
    picture: picturedSides([
      side("You give", critters(d.gives, mine), itemsOf(d.gives)),
      side(`${d.them.name} gives`, critters(d.takes, theirs), itemsOf(d.takes)),
    ]),
    parts: [
      text(
        ...(head === null ? [] : [head]),
        `### A trade with <@${d.them.discord}>`,
        `**You give:** ${heldWords(d.gives, mine)}`,
        `**You take:** ${heldWords(d.takes, theirs)}`,
        "-# Pick below, then Send. An offer never changes once it is sent: to change your mind, withdraw it and make another.",
      ),
      ...pickerRows({
        hollow: mine.hollow,
        look: d.look.gives,
        picked: pickedOf(d.gives),
        most: most - (d.gives.length - pickedOf(d.gives).length),
        what: "you give",
        ids: {
          kind: idOf(d.owner, "gk", d.id),
          critters: idOf(d.owner, "gc", d.id),
          page: (to) => idOf(d.owner, "gp", d.id, to),
        },
        label: critterLabel(true),
      }),
      ...select(
        idOf(d.owner, "gi", d.id),
        "Jars, sap and honey you give",
        itemOptions(mine, d.gives),
        TRADED_ITEMS.length,
      ),
      ...pickerRows({
        hollow: theirs.hollow,
        look: d.look.takes,
        picked: pickedOf(d.takes),
        most: most - (d.takes.length - pickedOf(d.takes).length),
        what: "you take",
        ids: {
          kind: idOf(d.owner, "tk", d.id),
          critters: idOf(d.owner, "tc", d.id),
          page: (to) => idOf(d.owner, "tp", d.id, to),
        },
        label: critterLabel(false),
      }),
      ...select(
        idOf(d.owner, "ti", d.id),
        "Jars, sap and honey you take",
        itemOptions(theirs, d.takes),
        TRADED_ITEMS.length,
      ),
      row(button(d.owner, "Send", ["go", d.id], 1, empty), button(d.owner, "Cancel", ["x", d.id])),
    ],
  });
}

export const cancelledCard = (): Card =>
  card({ alone: true, colour: GOLD, picture: null, parts: [text("Nothing was sent.")] });

/** An offer sent, on its maker's card. */
export const sentCard = (owner: string, offer: Offer, them: string): Card =>
  card({
    alone: true,
    colour: GOLD,
    picture: offerPicture(offer),
    parts: [
      text(
        `### Offer sent to <@${them}>`,
        `**You give:** ${shownWords(offer.gives)}`,
        `**You take:** ${shownWords(offer.takes)}`,
        `It waits until ${when(offer.until)}. See your offers with \`/trades\`.`,
      ),
      row(button(owner, "Withdraw", ["w", offer.id], 4)),
    ],
  });

/**
 * The line in the channel an offer was made in, when its taker can see it: who offers whom, nothing of what. Both are
 * named and nobody is notified, so making and withdrawing offers is never a way to ping someone.
 */
export const noticeCard = (maker: string, taker: string, offer: number): Card =>
  card({
    alone: false,
    fresh: true,
    colour: GOLD,
    picture: null,
    parts: [text(`<@${maker}> offers <@${taker}> a trade.`), row(button(taker, "View", ["v", offer], 1))],
  });

// ---------- an offer seen ----------

/** A time as Discord shows it to each reader, in their own time: the date and time of day, and how long is left. */
const when = (iso: string): string => {
  const at = Math.floor(Date.parse(iso) / 1000);
  return `<t:${at}:f> (<t:${at}:R>)`;
};
const offerPicture = (o: Offer): Picture | null =>
  picturedSides([sideOfShown(`${o.maker.name} gives`, o.gives), sideOfShown(`${o.taker.name} gives`, o.takes)]);

/** How an offer stands, to one of its sides. */
function standing(o: Offer, you: "maker" | "taker"): string {
  switch (o.status) {
    case "waiting":
      return `It waits until ${when(o.until)}.`;
    case "traded":
      return "It was traded.";
    case "declined":
      return "It was declined.";
    case "withdrawn":
      return "It was withdrawn.";
    case "expired":
      return "It ran out.";
    case "void":
      return o.void === null
        ? "It is void."
        : `It is void. ${TRADE_REFUSALS[o.void.code][o.void.by === you ? "you" : "they"]}`;
  }
}

/** An offer as one of its two players sees it, privately: both sides, and Accept and Decline, or Withdraw. */
export function offerCard(owner: string, o: Offer, you: "maker" | "taker", fresh: boolean): Card {
  const waiting = o.status === "waiting";
  return card({
    alone: true,
    fresh,
    colour: GOLD,
    picture: offerPicture(o),
    parts: [
      text(
        `### ${you === "taker" ? `${o.maker.name} offers you a trade` : `Your offer to ${o.taker.name}`}`,
        `**${you === "maker" ? "You give" : `${o.maker.name} gives`}:** ${shownWords(o.gives)}`,
        `**${you === "taker" ? "You give" : `${o.taker.name} gives`}:** ${shownWords(o.takes)}`,
        standing(o, you),
      ),
      ...(waiting
        ? [
            you === "taker"
              ? row(button(owner, "Accept", ["a", o.id], 3), button(owner, "Decline", ["d", o.id], 4))
              : row(button(owner, "Withdraw", ["w", o.id], 4)),
          ]
        : []),
    ],
  });
}

// ---------- a trade made ----------

const tradePicture = (t: Trade): Picture | null => {
  const of = (from: "maker" | "taker") => {
    const moved = t.moved.filter((m) => m.from === from);
    return side(
      `${t[from].name} gave`,
      moved.flatMap((m) =>
        m.kind === "critter" ? [{ species: m.species, level: levelOf(m.xp), moonlit: m.moonlit }] : [],
      ),
      moved.flatMap((m) => (m.kind === "item" ? [itemWords(m.item, m.count)] : [])),
    );
  };
  return picturedSides([of("maker"), of("taker")]);
};
const movedWords = (t: Trade, from: "maker" | "taker") =>
  listed(
    t.moved
      .filter((m) => m.from === from)
      .map((m) =>
        m.kind === "item"
          ? itemWords(m.item, m.count)
          : critterWords({ form: formAt(m.species, levelOf(m.xp)).name, level: levelOf(m.xp), moonlit: m.moonlit }),
      ),
  );

/** A trade done, to the player who accepted it: what moved, and Show to put it in the channel. */
export const tradedCard = (owner: string, t: Trade): Card =>
  card({
    alone: true,
    colour: GREEN,
    picture: tradePicture(t),
    parts: [
      text(
        `### Traded with ${t.maker.name}`,
        `**You got:** ${movedWords(t, "maker")}`,
        `**You gave:** ${movedWords(t, "taker")}`,
      ),
      row(button(owner, "Show", ["s", t.offer], 1)),
    ],
  });

/** A trade shown in the channel by one of its two players: both sides, for everyone there. */
export const shownCard = (t: Trade): Card =>
  card({
    alone: false,
    fresh: true,
    colour: GREEN,
    picture: tradePicture(t),
    parts: [
      text(
        `### ${t.maker.name} and ${t.taker.name} traded`,
        `**${t.maker.name} gave:** ${movedWords(t, "maker")}`,
        `**${t.taker.name} gave:** ${movedWords(t, "taker")}`,
      ),
    ],
  });

// ---------- a player's trades ----------

/** Offers shown each way, and trades: past these the list says how many more. Ten each way is what a player may have. */
const WAITING_SHOWN = 10;
const TRADES_SHOWN = 5;
const counted = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
/** A side of an offer in a few words: how many critters (and how many of them moonlit), how many bag things. */
function countWords(things: readonly Shown[]): string {
  const critters = things.flatMap((t) => (t.kind === "critter" ? [t.critter] : []));
  const moonlit = critters.filter((c) => c.moonlit).length;
  const items = things.reduce((sum, t) => sum + (t.kind === "item" ? t.count : 0), 0);
  const said = [
    ...(critters.length === 0
      ? []
      : [`${counted(critters.length, "critter", "critters")}${moonlit > 0 ? ` (${moonlit} moonlit)` : ""}`]),
    ...(items === 0 ? [] : [counted(items, "item", "items")]),
  ];
  return said.length === 0 ? "nothing" : said.join(" and ");
}
/** An offer in one short line: who, how much each way, and when it ends. Its detail is for View. */
const offerLine = (o: Offer, you: "maker" | "taker") => {
  const ends = `ends <t:${Math.floor(Date.parse(o.until) / 1000)}:R>`;
  return you === "taker"
    ? `#${o.id} from ${o.maker.name}: get ${countWords(o.gives)}, give ${countWords(o.takes)}; ${ends}.`
    : `#${o.id} to ${o.taker.name}: give ${countWords(o.gives)}, get ${countWords(o.takes)}; ${ends}.`;
};
const more = (all: number, shown: number) => (all > shown ? [`-# And ${all - shown} more.`] : []);
/** Buttons, five to a row as Discord allows. */
const rows = (buttons: readonly unknown[]) =>
  Array.from({ length: Math.ceil(buttons.length / 5) }, (_, k) => row(...buttons.slice(k * 5, k * 5 + 5)));

/** A player's offers waiting each way and their last trades, privately, a line each, with View, Withdraw and Show. */
export function tradesCard(owner: string, me: string, all: typeof TradesShown.Type): Card {
  const into = all.waiting_in.slice(0, WAITING_SHOWN);
  const out = all.waiting_out.slice(0, WAITING_SHOWN);
  const done = all.trades.slice(0, TRADES_SHOWN);
  const theirs = (t: Trade) => (t.maker.id === me ? t.taker.name : t.maker.name);
  return card({
    alone: true,
    colour: GOLD,
    picture: null,
    parts: [
      text(
        "### Your trades",
        ...(all.open ? [] : ["Trading is not open yet."]),
        `**Waiting for you:** ${into.length === 0 ? "none." : ""}`,
        ...into.map((o) => offerLine(o, "taker")),
        ...more(all.waiting_in.length, into.length),
        `**Waiting on others:** ${out.length === 0 ? "none." : ""}`,
        ...out.map((o) => offerLine(o, "maker")),
        ...more(all.waiting_out.length, out.length),
        `**Your last trades:** ${done.length === 0 ? "none." : ""}`,
        ...done.map((t) => `#${t.offer} with ${theirs(t)}.`),
        `-# ${all.today} of ${all.limits.daily} trades today. An offer waits ${all.limits.hours} hours.`,
      ),
      ...rows(into.map((o) => button(owner, `View #${o.id}`, ["v", o.id], 1))),
      ...rows(out.map((o) => button(owner, `Withdraw #${o.id}`, ["w", o.id], 4))),
      ...rows(done.map((t) => button(owner, `Show #${t.offer}`, ["s", t.offer]))),
    ],
  });
}
