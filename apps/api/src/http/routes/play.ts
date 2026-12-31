import { CATCHING_UP, parsePlayerId, type PlayerId, SAVED_YARD } from "@sequoia-leaf/core";
import { Clock, Effect, Option } from "effect";
import { HttpServerRequest } from "effect/http";
import { HttpApiBuilder, HttpApiSchema } from "effect/http-api";

import { Visits } from "../../activity/visits.ts";
import { CurrentIdentity, LeafApi } from "../../api/api.ts";
import { Invalid, Missing, Moved, NoYard, SlowDown } from "../../api/errors.ts";
import { PlayerNames } from "../../game/names.ts";
import type { Behind } from "../../play/catching.ts";
import { GAMES, type Played } from "../../play/games.ts";
import { type Opening, Play, type Playing, type Shown } from "../../play/service.ts";
import { PlayStore } from "../../play/store.ts";
import { during } from "../../play/timing.ts";
import { Tallies } from "../../tally/store.ts";
import { landRefund } from "../../world/land-refund.ts";
import { Relays } from "../../world/relay.ts";
import { iso, notYou, playedGame, playingOf, unreadable } from "./shared.ts";

/** Leaf's answer to a batch: the state as it now shows (`Shown`), what each command came to, and Leaf's rules. */
const answerOf = <R>(shown: Shown, played: Played, results: readonly R[]) => ({
  rev: shown.rev,
  now: iso(shown.now),
  results,
  state: shown.view,
  purse: shown.purse,
  rules: played.rules,
  on: shown.on,
});

/** Leaf's answer to a read of a state, the player's own or a visit: as a batch's, with no results. */
const shownOf = (shown: Shown, played: Played) => ({
  rev: shown.rev,
  now: iso(shown.now),
  state: shown.view,
  purse: shown.purse,
  rules: played.rules,
  on: shown.on,
});

/** How long a page waits before it asks again for a state catching up, in seconds. */
const ASK_AGAIN = 2;

/** Whether a command off the wire buys a plot (`{ do: "buyPlot" }`). */
const buysPlot = (command: unknown): boolean =>
  typeof command === "object" && command !== null && "do" in command && command.do === "buyPlot";

/** A Works yard asked for before its home is taken, while the world is open (`Played.homed`): the page shows the Map. */
const noYard = new NoYard({
  code: "no_yard",
  message: "You have no yard yet. Take a home on the Map and your yard is made there.",
});

/** Whether the read being answered says its page takes `catching_up` and asks again (`CATCHING_UP`): only such a read is told so. */
const takesCatchingUp = Effect.map(
  HttpServerRequest.HttpServerRequest,
  (request) => request.headers[CATCHING_UP.header] === CATCHING_UP.value,
);

/** The player's own state for their page: told how far along a long catch-up is, for a page that takes it (`takesCatchingUp`); any other read held until answered. */
const readOrOpen = (play: Play["Service"], playing: Playing, played: Played, differs: number | undefined) =>
  Effect.gen(function* () {
    if (!(yield* takesCatchingUp)) return yield* play.open(playing, played, differs);
    const { headers } = yield* HttpServerRequest.HttpServerRequest;
    return yield* play.read(playing, played, differs, headers[SAVED_YARD.header] === SAVED_YARD.value);
  });

/** Somebody's state for a visitor's page, told as the player's own is (`readOrOpen`). */
const visitFor = (play: Play["Service"], player: PlayerId, played: Played, caller: Playing) =>
  Effect.flatMap(takesCatchingUp, (tells) => play.visit(player, played, caller, tells));

/** A read of a state still catching up (`Behind`): how far along it is, and when to ask again. */
const catchingUp = ({ done, of, ahead }: Behind) =>
  HttpApiSchema.withHeaders({
    body: {
      code: "catching_up" as const,
      message: `This yard is catching up. Ask again in ${ASK_AGAIN} seconds.`,
      catchingUp: { done, of, ahead },
    },
    headers: { "retry-after": String(ASK_AGAIN) },
  });

/**
 * A batch from a page playing by other rules than Leaf's, answered as a read is: none of it done,
 * with Leaf's rules, on which the page loads again, as any page does on seeing them.
 */
const asRead = (shown: Opening, played: Played) =>
  shown.status === "unreadable"
    ? Effect.fail(unreadable)
    : shown.status === "homeless"
      ? Effect.fail(noYard)
      : Effect.succeed(answerOf(shown, played, []));

export const GamePlayHandlers = HttpApiBuilder.group(LeafApi, "gamePlay", (handlers) =>
  Effect.gen(function* () {
    const names = yield* PlayerNames;
    const visits = yield* Visits;
    const play = yield* Play;
    const store = yield* PlayStore;
    const tallies = yield* Tallies;
    const relays = yield* Relays;

    return (
      handlers
        .handle("play", ({ params, query }) =>
          Effect.gen(function* () {
            const played = yield* playedGame(params.game);
            const identity = yield* CurrentIdentity;
            // A page whose copy turned out not to be Leaf's says at which tick as it asks for the state.
            const differs = /^\d{1,13}$/.test(query.differs ?? "") ? Number(query.differs) : undefined;
            // A Works yard of before the world opened before the sweep reached it is laid again first: a page that
            // takes `catching_up` is told so meanwhile, any other read held until it is done.
            if (played.id === GAMES.works.id) {
              const relaying = yield* during(
                "relay",
                (yield* takesCatchingUp)
                  ? relays.opening(playingOf(identity))
                  : Effect.as(relays.due(playingOf(identity)), null),
              );
              if (relaying !== null) return catchingUp(relaying);
            }
            const shown = yield* readOrOpen(play, playingOf(identity), played, differs);
            if (shown.status === "unreadable") {
              return yield* unreadable;
            }
            if (shown.status === "homeless") {
              return yield* noYard;
            }
            return shown.status === "catching"
              ? catchingUp(shown)
              : { ...shownOf(shown, played), player: identity.playerId };
          }),
        )
        // Commands, done in order in one transaction. A command whose id was seen before answers as
        // it did then, so a page that sends a batch again after losing the answer changes nothing.
        .handle("command", ({ params, payload }) =>
          Effect.gen(function* () {
            const played = yield* playedGame(params.game);
            const identity = yield* CurrentIdentity;
            if (payload.player !== identity.playerId) {
              return yield* notYou;
            }
            // A page playing by other rules than Leaf's names places and things as those rules have
            // them: none of its commands is done (`asRead`). A page from before pages said their rules
            // says none and is done as before: answered with Leaf's rules, it loads again if they are
            // not its own, and a page of a game whose rules have not changed has nothing to load.
            if (payload.rules !== undefined && payload.rules !== played.rules) {
              return yield* asRead(yield* play.open(playingOf(identity), played, undefined), played);
            }
            // A batch that buys a plot buys at today's price: the land refund is settled first (`landRefund`).
            if (played.id === GAMES.works.id && payload.commands.some(buysPlot)) yield* landRefund(identity.playerId);
            const batch = yield* play.send(playingOf(identity), played, payload.commands, payload.on);
            if (batch.status === "moved") {
              return yield* new Moved({
                code: "moved",
                message: "Your yard moved to another site: none of this batch was done",
              });
            }
            if (batch.status === "invalid") {
              return yield* new Invalid({ code: "invalid_command", message: batch.why });
            }
            if (batch.status === "unreadable") {
              return yield* unreadable;
            }
            if (batch.status === "homeless") {
              return yield* noYard;
            }
            if (batch.status === "slow") {
              return yield* new SlowDown({
                code: "slow_down",
                message: "Commands are coming faster than Leaf takes them. Send them again in a moment",
              });
            }
            // In a batch Leaf took, anything but what the page sends by itself is the player at the keys, done or refused.
            if (payload.commands.some((command) => !played.chore(command))) {
              yield* visits.acted(identity.playerId, yield* Clock.currentTimeMillis);
            }
            return answerOf(batch, played, batch.results);
          }),
        )
        // A game's board, its players named as the guild's news names them.
        .handle("standings", ({ params }) =>
          Effect.gen(function* () {
            const played = yield* playedGame(params.game);
            const { playerId } = yield* CurrentIdentity;
            const board = yield* store.board(played.id, playerId);
            const named = yield* names.of(board.top.map((row) => row.playerId));
            return {
              top: board.top.map((row) => ({
                place: row.place,
                id: row.playerId,
                name: named.get(row.playerId) ?? "Someone",
                guest: row.guest,
                score: row.score,
                also: row.also,
                you: row.playerId === playerId,
              })),
              you: Option.getOrNull(board.you),
            };
          }),
        )
        // Somebody's state as a visitor is given it: brought to now, and kept so as any job keeps a
        // state it ran on; nothing of the visitor's is written.
        .handle("visit", ({ params }) =>
          Effect.gen(function* () {
            const played = yield* playedGame(params.game);
            const identity = yield* CurrentIdentity;
            const player = parsePlayerId(params.player);
            const shown = player === undefined ? null : yield* visitFor(play, player, played, playingOf(identity));
            // A camp read again while the visitor stays in it counts toward the Tally's visits.
            if (player !== undefined && played.id === "town" && shown?.status === "open") {
              yield* tallies.visited(identity.playerId, player, yield* Clock.currentTimeMillis);
            }
            if (shown === null || shown.status === "nothing") {
              return yield* new Missing({
                code: "nothing_to_visit",
                message: "There is nothing of theirs to visit there",
              });
            }
            if (shown.status === "unreadable") {
              return yield* unreadable;
            }
            if (shown.status === "slow") {
              return yield* new SlowDown({
                code: "slow_down",
                message: "Visits are coming faster than Leaf takes them. Ask again in a moment",
              });
            }
            return shown.status === "catching" ? catchingUp(shown) : shownOf(shown, played);
          }),
        )
    );
  }),
);
