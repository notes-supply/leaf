import { Effect } from "effect";
import { HttpApiBuilder } from "effect/http-api";

import { CurrentIdentity, LeafApi } from "../../api/api.ts";
import { Missing } from "../../api/errors.ts";
import { trading } from "../../trade/trades.ts";
import { playingOf } from "./shared.ts";

const noSuchOffer = new Missing({ code: "no_such_offer", message: "There is no such offer" });
/** An offer's id as a path names it. */
const offerOf = (text: string) =>
  /^[1-9]\d{0,14}$/.test(text) ? Effect.succeed(Number(text)) : Effect.fail(noSuchOffer);

export const GameTradesHandlers = HttpApiBuilder.group(LeafApi, "gameTrades", (handlers) =>
  Effect.gen(function* () {
    const trades = yield* trading;
    return handlers
      .handle("trades", () => Effect.flatMap(CurrentIdentity, (identity) => trades.mine(identity.playerId)))
      .handle("tradeable", ({ params }) =>
        Effect.flatMap(CurrentIdentity, (identity) => trades.tradeable(identity.playerId, params.player)),
      )
      .handle("offer", ({ payload }) =>
        Effect.flatMap(CurrentIdentity, (identity) => trades.make(playingOf(identity), payload)),
      )
      .handle("accept", ({ params }) =>
        Effect.gen(function* () {
          const identity = yield* CurrentIdentity;
          return yield* trades.accept(playingOf(identity), yield* offerOf(params.offer));
        }),
      )
      .handle("decline", ({ params }) =>
        Effect.gen(function* () {
          const { playerId } = yield* CurrentIdentity;
          return yield* trades.decline(playerId, yield* offerOf(params.offer));
        }),
      )
      .handle("withdraw", ({ params }) =>
        Effect.gen(function* () {
          const { playerId } = yield* CurrentIdentity;
          return yield* trades.withdraw(playerId, yield* offerOf(params.offer));
        }),
      );
  }),
);
