import { Clock, Effect } from "effect";
import { HttpApiBuilder } from "effect/http-api";

import { CurrentIdentity, LeafApi } from "../../api/api.ts";
import { ClaimRefused, SlowDown, WorldMissing } from "../../api/errors.ts";
import { AppConfig } from "../../config.ts";
import { PlayerNames } from "../../game/names.ts";
import { WorldClaims } from "../../world/claims.ts";

const shut = new WorldMissing({ code: "world_shut", message: "The world is not open yet" });

/** `/v1/game/world`: every claim with its holder's name, the caller's own taken, moved or given up; all `404` while shut. */
export const GameWorldHandlers = HttpApiBuilder.group(LeafApi, "gameWorld", (handlers) =>
  Effect.gen(function* () {
    const { worldOpen } = yield* AppConfig;
    const claims = yield* WorldClaims;
    const names = yield* PlayerNames;
    const open = worldOpen ? Effect.void : Effect.fail(shut);
    return handlers
      .handle("world", () =>
        Effect.gen(function* () {
          yield* open;
          const { playerId } = yield* CurrentIdentity;
          const all = yield* claims.all;
          const named = yield* names.of(all.map((c) => c.playerId));
          return {
            claims: all.map((c) => ({ site: c.site, player: c.playerId, name: named.get(c.playerId) ?? null })),
            mine: all.find((c) => c.playerId === playerId)?.site ?? null,
          };
        }),
      )
      .handle("claim", ({ payload }) =>
        Effect.gen(function* () {
          yield* open;
          const identity = yield* CurrentIdentity;
          const now = yield* Clock.currentTimeMillis;
          // The holder's plate shows the name the backend vouched for.
          yield* names.remember(identity.playerId, identity.username, now);
          const did = yield* claims.claim(identity.playerId, payload.site, now);
          switch (did.is) {
            case "held":
              return { site: did.site };
            case "taken":
              return yield* new ClaimRefused({ code: "taken", message: "Somebody holds that site" });
            case "outpost":
              return yield* new ClaimRefused({ code: "outpost", message: "Outpost sites are not offered yet" });
            case "no_such_site":
              return yield* new WorldMissing({ code: "no_such_site", message: "The world has no such site" });
            case "too_soon":
              return yield* new SlowDown({
                code: "slow_down",
                message: `One move a minute: move again in ${did.seconds} seconds`,
              });
          }
        }),
      )
      .handle("giveUp", () =>
        Effect.gen(function* () {
          yield* open;
          yield* claims.giveUp((yield* CurrentIdentity).playerId);
          return { site: null };
        }),
      );
  }),
);
