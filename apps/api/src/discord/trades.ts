/**
 * Critters' trades from Discord: `/trade` builds an offer on a private card and sends it, `/trades` lists a player's
 * offers and trades. Making, accepting, declining and withdrawing are the trade server's own (`apps/api/src/trade/`),
 * with its refusals in its own words; nothing here decides a trade. While trading is shut (`trade` tuning) an offer
 * is answered "Trading is not open yet." and the list still shows.
 *
 * An offer being built is held here, in memory, until it is sent or cancelled: a card's selects change it, and it is
 * lost if Leaf restarts first (the player starts again). Its taker is told in the channel it was made in only when
 * Discord says they can see that channel, and sees what it is only when they press View. A finished trade is shown
 * in a channel only when one of its two players presses Show.
 */
import { type PlayerId } from "@sequoia-leaf/core";
import { CRITTERS } from "@sequoia-leaf/critters";
import { type Thing, TRADED_ITEMS, type TradedItem } from "@sequoia-leaf/critters/trade.ts";
import { TRADE_REFUSALS } from "@sequoia-leaf/critters/words.ts";
import { Clock, Context, Effect, Layer, Option, Schema } from "effect";

import { ctxOf, GAMES, NOTHING_GIVEN } from "../play/games.ts";
import { Play, type Playing } from "../play/service.ts";
import { PlayStore } from "../play/store.ts";
import { trading } from "../trade/trades.ts";
import { Tuning } from "../tuning/tuning.ts";
import { DiscordId } from "../wire.ts";
import { type Asked, discordOf, nameOf, pace, readAsked, userOf, withFile } from "./answering.ts";
import { payloadOf, readView, refusedLine } from "./critter-cards.ts";
import { type Look, NO_LOOK, pageOf, repicked } from "./picker.ts";
import { type Reply, replying } from "./replies.ts";
import {
  builderCard,
  cancelledCard,
  type Draft,
  type Holding,
  noticeCard,
  offerCard,
  sentCard,
  shownCard,
  TRADE_PREFIX,
  tradedCard,
  tradesCard,
} from "./trade-cards.ts";

const BOTH = { type: 1, integration_types: [0, 1], contexts: [0, 1, 2] } as const;

/** Trades' commands, as Discord registers them (`COMMANDS` in `pulls.ts`). */
export const TRADE_COMMANDS = [
  {
    ...BOTH,
    name: "trade",
    description: "Offer another player a trade of critters, jars, sap and honey",
    options: [{ type: 6, name: "with", description: "Who to trade with", required: true }],
  },
  { ...BOTH, name: "trades", description: "Your trade offers waiting, and your last trades" },
];
export const TRADE_NAMES = ["trade", "trades"] as const;
/** The custom ids of trades' cards start so. */
export const TRADE_PRESS = `${TRADE_PREFIX}:`;

/** Offers being built, at most, the oldest let go first. */
const MOST_DRAFTS = 500;
/** May view the channel: Discord's permission bit. */
const VIEW_CHANNEL = 1n << 10n;
const SHUT = "Trading is not open yet.";
const GONE = "That offer is no longer being made. Start again with `/trade`.";
const NEVER = "They have never played Critters.";

const numberOf = (v: string | undefined): number | undefined => {
  const n = Number(v);
  return v !== undefined && v !== "" && Number.isInteger(n) ? n : undefined;
};
const isItem = (v: unknown): v is TradedItem => TRADED_ITEMS.some((i) => i === v);
/** What a select of bag things picked: each item once, at the most picked of it. */
function itemsOf(values: readonly string[]): Thing[] {
  const most = new Map<TradedItem, number>();
  for (const value of values) {
    const [item, count] = value.split(":");
    const n = numberOf(count);
    if (isItem(item) && n !== undefined && n > (most.get(item) ?? 0)) most.set(item, n);
  }
  return [...most].map(([item, count]) => ({ kind: "item", item, count }));
}
const crittersOf = (values: readonly string[]): Thing[] =>
  values.flatMap((v) => {
    const n = numberOf(v);
    return n === undefined ? [] : [{ kind: "critter" as const, n }];
  });
const only = (things: readonly Thing[], kind: Thing["kind"]) => things.filter((t) => t.kind === kind);
/** A draft with one side's picker showing `look`. */
const looked =
  (side: "gives" | "takes", look: Look) =>
  (d: Draft): Draft => ({ ...d, look: { ...d.look, [side]: look } });
/** A trade server's answer, or its refusal in its own words. */
const said = <A>(done: Effect.Effect<A, { readonly message: string }>, then: (a: A) => Reply) =>
  done.pipe(
    Effect.map(then),
    Effect.catch((e) => Effect.succeed<Reply>({ told: e.message })),
  );

/** Whether a user a command names can see the channel it was asked in: only Discord's word for a server's member counts. */
function canSee(asked: Asked, user: string): boolean {
  const permissions = asked.data?.resolved?.members?.[user]?.permissions;
  if (asked.guild_id === undefined || permissions === undefined || !/^\d+$/.test(permissions)) return false;
  return (BigInt(permissions) & VIEW_CHANNEL) !== 0n;
}

export class DiscordTrades extends Context.Service<
  DiscordTrades,
  {
    /** `/trade` and `/trades`. */
    readonly command: (data: unknown) => Effect.Effect<void>;
    /** A press of a trade card's button or select. */
    readonly press: (data: unknown) => Effect.Effect<void>;
  }
>()("leaf/DiscordTrades") {
  static readonly layer = Layer.effect(
    DiscordTrades,
    Effect.gen(function* () {
      const play = yield* Play;
      const store = yield* PlayStore;
      const tuning = yield* Tuning;
      const trades = yield* trading;
      const { talk, answer, refuse } = yield* replying("trades", refusedLine);
      const paced = pace();
      const drafts = new Map<string, Draft>();
      const keep = (d: Draft) => {
        drafts.delete(d.id);
        drafts.set(d.id, d);
        for (const old of drafts.keys()) {
          if (drafts.size <= MOST_DRAFTS) break;
          drafts.delete(old);
        }
      };

      /** The player's own holdings, as their critters view shows them (their own nicknames with them). */
      const ours = (playing: Playing) =>
        Effect.map(play.open(playing, GAMES.critters), (opened) => {
          const view = opened.status === "open" ? Option.getOrUndefined(readView(opened.view)) : undefined;
          if (view === undefined || view.starters.length > 0) return null;
          return {
            hollow: view.hollow.map((c) => ({
              n: c.n,
              species: c.species,
              form: c.form,
              level: c.level,
              moonlit: c.moonlit,
              ...(c.name === undefined ? {} : { name: c.name.text }),
            })),
            bag: view.bag,
          } satisfies Holding;
        });
      /** Another player's holdings as their state stands now, read as the trade server reads them; never a nickname. */
      const theirs = (player: PlayerId) =>
        Effect.flatMap(store.read(player, "critters"), (found) =>
          Effect.flatMap(Clock.currentTimeMillis, (now) => {
            const decoded = Option.isSome(found) ? CRITTERS.decode(found.value.state) : null;
            if (Option.isNone(found) || decoded === null) return Effect.succeed(null);
            const ctx = ctxOf({ playerId: player, guest: found.value.guest }, now, 0, 0, NOTHING_GIVEN);
            const view = CRITTERS.view(CRITTERS.advance(decoded, ctx), ctx);
            if (view.starters.length > 0) return Effect.succeed(null);
            const hollow = view.hollow.map((c) => ({
              n: c.n,
              species: c.species,
              form: c.form,
              level: c.level,
              moonlit: c.moonlit,
            }));
            return Effect.succeed({ hollow, bag: view.bag } satisfies Holding);
          }),
        );
      const builder = (d: Draft, playing: Playing, head: string | null = null) =>
        Effect.gen(function* () {
          const mine = yield* ours(playing);
          if (mine === null) return { told: TRADE_REFUSALS.not_started.you } satisfies Reply;
          const them = yield* theirs(d.them.player);
          if (them === null) return { told: TRADE_REFUSALS.not_started.they } satisfies Reply;
          return { card: builderCard(d, mine, them, tuning.trade().things, head) } satisfies Reply;
        });

      /** `/trade with:`: a new offer's card, to the Discord user named, if Leaf knows whom they play as. */
      const begin = (asked: Asked, owner: string, playing: Playing) =>
        Effect.gen(function* () {
          if (!tuning.trade().open) return { told: SHUT } satisfies Reply;
          const named = optionUser(asked);
          const who =
            named === undefined ? undefined : Option.getOrUndefined(Schema.decodeUnknownOption(DiscordId)(named));
          const them = who === undefined ? Option.none() : yield* talk.playerFound(who);
          if (who === undefined || Option.isNone(them)) return { told: NEVER } satisfies Reply;
          if (them.value === playing.playerId) return { told: "You cannot trade with yourself." } satisfies Reply;
          const user = asked.data?.resolved?.users?.[who];
          const d: Draft = {
            id: asked.id,
            owner,
            them: { discord: who, player: them.value, name: user === undefined ? "Them" : nameOf(user) },
            gives: [],
            takes: [],
            theySee: canSee(asked, who),
            look: { gives: NO_LOOK, takes: NO_LOOK },
          };
          keep(d);
          return yield* builder(d, playing);
        });

      const command = (data: unknown) =>
        Effect.gen(function* () {
          const asked = Option.getOrUndefined(readAsked(data));
          const name = asked?.data?.name;
          const user = asked === undefined ? undefined : userOf(asked);
          const discord = asked === undefined ? undefined : discordOf(asked);
          if (asked === undefined || user === undefined || discord === undefined) return;
          if (name !== "trade" && name !== "trades") return;
          const now = yield* Clock.currentTimeMillis;
          if (!paced(tuning.discord().critters_per_minute, discord, now)) return yield* refuse(asked, "slow");
          const playing = yield* talk.playerOf(discord, nameOf(user));
          const work =
            name === "trade"
              ? begin(asked, user.id, playing)
              : said(trades.mine(playing.playerId), (all) => ({ card: tradesCard(user.id, playing.playerId, all) }));
          yield* answer(asked, false, true, work);
        }).pipe(Effect.catchCause((cause) => Effect.logWarning("discord_trades_failed", cause)));

      const press = (data: unknown) =>
        Effect.gen(function* () {
          const asked = Option.getOrUndefined(readAsked(data));
          const [prefix, owner, what = "", arg = "", more = ""] = asked?.data?.custom_id?.split(":") ?? [];
          const user = asked === undefined ? undefined : userOf(asked);
          const discord = asked === undefined ? undefined : discordOf(asked);
          if (asked === undefined || prefix !== TRADE_PREFIX || user === undefined || discord === undefined) return;
          if (user.id !== owner) return yield* refuse(asked, "not_yours");
          const now = yield* Clock.currentTimeMillis;
          if (!paced(tuning.discord().critters_per_minute, discord, now)) return yield* refuse(asked, "slow");
          const playing = yield* talk.playerOf(discord, nameOf(user));
          const values = asked.data?.values ?? [];
          const offer = numberOf(arg);
          // The line telling the taker, sent after the answer to Send.
          const after: { notice: Effect.Effect<void> | null } = { notice: null };
          /** The offer being built, changed by `edit` with both sides' holdings as they are now, and its card again. */
          const change = (edit: (d: Draft, mine: Holding, them: Holding) => Draft) =>
            Effect.gen(function* () {
              const d = drafts.get(arg);
              if (d === undefined) return { told: GONE } satisfies Reply;
              const mine = yield* ours(playing);
              const them = yield* theirs(d.them.player);
              if (mine === null) return { told: TRADE_REFUSALS.not_started.you } satisfies Reply;
              if (them === null) return { told: TRADE_REFUSALS.not_started.they } satisfies Reply;
              const changed = edit(d, mine, them);
              keep(changed);
              return { card: builderCard(changed, mine, them, tuning.trade().things) } satisfies Reply;
            });
          /** A side's critters once its picker's page is sent: those picked off the page kept, then the page's. */
          const picked = (things: readonly Thing[], from: Holding, look: Look): Thing[] => [
            ...repicked(
              things.flatMap((t) => (t.kind === "critter" ? [t.n] : [])),
              pageOf(from.hollow, look).shown,
              crittersOf(values).flatMap((t) => (t.kind === "critter" ? [t.n] : [])),
            ).map((n) => ({ kind: "critter" as const, n })),
            ...only(things, "item"),
          ];
          const find = (id: number | undefined) =>
            Effect.map(trades.mine(playing.playerId), (all) => {
              const o = [...all.waiting_in, ...all.waiting_out, ...all.ended].find((x) => x.id === id);
              return { all, o };
            });
          const work = ((): Effect.Effect<Reply> => {
            switch (what) {
              case "gk":
                return change(looked("gives", { kind: values[0] ?? null, page: 0 }));
              case "tk":
                return change(looked("takes", { kind: values[0] ?? null, page: 0 }));
              case "gp":
                return change((d) => looked("gives", { ...d.look.gives, page: numberOf(more) ?? 0 })(d));
              case "tp":
                return change((d) => looked("takes", { ...d.look.takes, page: numberOf(more) ?? 0 })(d));
              case "gc":
                return change((d, mine) => ({ ...d, gives: picked(d.gives, mine, d.look.gives) }));
              case "gi":
                return change((d) => ({ ...d, gives: [...only(d.gives, "critter"), ...itemsOf(values)] }));
              case "tc":
                return change((d, _, them) => ({ ...d, takes: picked(d.takes, them, d.look.takes) }));
              case "ti":
                return change((d) => ({ ...d, takes: [...only(d.takes, "critter"), ...itemsOf(values)] }));
              case "x":
                drafts.delete(arg);
                return Effect.succeed({ card: cancelledCard() });
              case "go": {
                const d = drafts.get(arg);
                if (d === undefined) return Effect.succeed({ told: GONE });
                const body = { id: `discord:${d.id}`, with: d.them.player, gives: d.gives, takes: d.takes };
                return said(trades.make(playing, body), (made) => {
                  drafts.delete(d.id);
                  const notice = noticeCard(owner, d.them.discord, made.id);
                  if (d.theySee) after.notice = talk.followUp(asked, withFile(payloadOf(notice, null, true), null));
                  return { card: sentCard(owner, made, d.them.discord) };
                });
              }
              case "v":
                return Effect.map(find(offer), ({ o }): Reply => {
                  if (o === undefined) return { told: "There is no such offer." };
                  const you = o.taker.id === playing.playerId ? "taker" : "maker";
                  return { card: offerCard(owner, o, you, true) };
                });
              case "a":
                return offer === undefined
                  ? Effect.succeed({ told: "There is no such offer." })
                  : said(trades.accept(playing, offer), (t) => ({ card: tradedCard(owner, t) }));
              case "d":
                return offer === undefined
                  ? Effect.succeed({ told: "There is no such offer." })
                  : said(trades.decline(playing.playerId, offer), (o) => ({
                      card: offerCard(owner, o, "taker", false),
                    }));
              case "w":
                return offer === undefined
                  ? Effect.succeed({ told: "There is no such offer." })
                  : said(trades.withdraw(playing.playerId, offer), (o) => ({
                      card: offerCard(owner, o, "maker", false),
                    }));
              case "s":
                return Effect.map(trades.mine(playing.playerId), ({ trades: done }): Reply => {
                  const t = done.find((x) => x.offer === offer);
                  return t === undefined ? { told: "There is no such trade of yours." } : { card: shownCard(t) };
                });
              default:
                return Effect.succeed({ refused: "unreadable" });
            }
          })();
          yield* answer(asked, true, true, work);
          if (after.notice !== null) yield* after.notice;
        }).pipe(Effect.catchCause((cause) => Effect.logWarning("discord_trades_failed", cause)));

      return DiscordTrades.of({ command, press });
    }),
  );
}

/** The user `/trade` names, by its Discord id. */
const optionUser = (asked: Asked): string | undefined => {
  const v = asked.data?.options?.find((o) => o.name === "with")?.value;
  return typeof v === "string" ? v : undefined;
};
