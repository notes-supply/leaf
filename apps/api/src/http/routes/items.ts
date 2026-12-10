import { createHash } from "node:crypto";

import { holds, onSale, parsePlayerId } from "@sequoia-leaf/core";
import { Clock, Effect } from "effect";
import { HttpServerRequest } from "effect/http";
import { HttpApiBuilder, HttpApiSchema } from "effect/http-api";

import { CurrentIdentity, isGuest, LeafApi } from "../../api/api.ts";
import { Invalid, ItemRefused, MembersOnly, Missing } from "../../api/errors.ts";
import { PlayerNames } from "../../game/names.ts";
import { Items, type NotBuying, type NotWorn } from "../../items/store.ts";
import { Ledger } from "../../ledger/store.ts";
import { Live } from "../../live/live.ts";
import { Tuning } from "../../tuning/tuning.ts";
import { staffOnly } from "./admin.ts";

const noSuchItem = new Missing({ code: "no_such_item", message: "There is no such item on sale" });

/** A purchase not made, as its answer. */
function notBought(no: NotBuying) {
  switch (no) {
    case "no_such_item":
      return noSuchItem;
    case "leaf_closed":
      return new ItemRefused({ code: "leaf_closed", message: "Leaf cannot be spent in the game just now" });
    case "members_only":
      return new MembersOnly({ code: "members_only", message: "Only the guild's members may buy this" });
    case "already_held":
      return new ItemRefused({ code: "already_held", message: "You have this already, for good" });
    case "not_enough_leaf":
      return new ItemRefused({ code: "not_enough_leaf", message: "You do not have enough Leaf for this" });
    case "not_next":
      return new ItemRefused({ code: "not_next", message: "n is the purchase's number: one more than bought" });
  }
}

const notWorn = (no: NotWorn) =>
  no === "not_held"
    ? new ItemRefused({ code: "not_held", message: "You do not hold that item" })
    : new Invalid({ code: "invalid_item", message: "That item is not worn in that slot" });

export const GameItemsHandlers = HttpApiBuilder.group(LeafApi, "gameItems", (handlers) =>
  Effect.gen(function* () {
    const items = yield* Items;
    const tuning = yield* Tuning;
    const ledger = yield* Ledger;
    const live = yield* Live;
    const names = yield* PlayerNames;
    return handlers
      .handle("items", () =>
        Effect.gen(function* () {
          const { playerId } = yield* CurrentIdentity;
          const now = yield* Clock.currentTimeMillis;
          const rev = tuning.rev("items");
          const held = yield* items.holdings(playerId);
          const holding = new Set(held.filter((h) => holds(h.count)).map((h) => h.item));
          const shown = tuning.items().items.filter((i) => onSale(i, now) || holding.has(i.id));
          const body = {
            rev,
            items: shown,
            on_sale: shown.filter((i) => onSale(i, now)).map((i) => i.id),
            held,
            worn: [...items.wornOf(playerId)],
          };
          const etag = `"${createHash("sha1").update(JSON.stringify(body)).digest("base64url")}"`;
          const request = yield* HttpServerRequest.HttpServerRequest;
          if (request.headers["if-none-match"] === etag) return undefined;
          return HttpApiSchema.withHeaders({ body, headers: { etag } });
        }),
      )
      .handle("buy", ({ payload }) =>
        Effect.gen(function* () {
          const identity = yield* CurrentIdentity;
          const bought = yield* items
            .buy(identity.playerId, isGuest(identity), payload.item, payload.n)
            .pipe(Effect.mapError(notBought));
          const { balance } = yield* ledger.account(identity.playerId);
          return { item: payload.item, n: bought.n, paid: bought.paid, held: bought.holding, leaf: balance };
        }),
      )
      .handle("wear", ({ payload }) =>
        Effect.gen(function* () {
          const { playerId } = yield* CurrentIdentity;
          const worn = yield* items.wear(playerId, payload.slot, payload.item).pipe(Effect.mapError(notWorn));
          yield* live.wore(playerId, worn);
          return { worn: [...worn] };
        }),
      )
      .handle("grantItem", ({ payload }) =>
        Effect.gen(function* () {
          const identity = yield* CurrentIdentity;
          if (!identity.admin) return yield* staffOnly;
          const player = parsePlayerId(payload.player);
          if (player === undefined) return yield* new Invalid({ code: "invalid_item", message: "player is a Leaf id" });
          const held = yield* items.grant(player, payload.item).pipe(Effect.mapError(() => noSuchItem));
          yield* Effect.logInfo("item_granted").pipe(
            Effect.annotateLogs({ player, item: payload.item, by: identity.playerId }),
          );
          const name = (yield* names.of([player])).get(player) ?? "Someone";
          const by = { id: identity.playerId, name: identity.username };
          return { player: { id: player, name }, item: payload.item, held, by };
        }),
      );
  }),
);
