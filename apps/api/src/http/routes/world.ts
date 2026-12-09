import type { PlayerId } from "@sequoia-leaf/core";
import * as F from "@sequoia-leaf/factory";
import { Clock, Effect, Option } from "effect";
import { HttpServerRequest } from "effect/http";
import { HttpApiBuilder, HttpApiSchema } from "effect/http-api";

import { Allowances } from "../../allowance.ts";
import { CurrentIdentity, LeafApi } from "../../api/api.ts";
import { ClaimRefused, SlowDown, StateUnreadable, WorldMissing } from "../../api/errors.ts";
import { AppConfig } from "../../config.ts";
import { PlayerNames } from "../../game/names.ts";
import { GAMES } from "../../play/games.ts";
import { Play, Unheld } from "../../play/service.ts";
import { PlayStore } from "../../play/store.ts";
import { WorldClaims } from "../../world/claims.ts";
import { landsOf, placing, settled } from "../../world/land.ts";
import { playingOf } from "./shared.ts";

const shut = new WorldMissing({ code: "world_shut", message: "The world is not open yet" });

/** Yards read a player: a page opening the country cold asks for every yard in view at once (150 at most), then a few a second. */
const YARD_READS = { rate: 4, burst: 160 } as const;
// Each claim makes a site's land in the yard's lane: 20 at once, then one each 3 seconds, far past a member choosing a home.
const CLAIMS = { rate: 1 / 3, burst: 20 } as const;
/** A site as a path names it: a whole number written plainly. */
const SITE = /^(0|[1-9]\d{0,8})$/;
const REFUSALS = ["taken", "gone", "settled", "too_small", "no_room", "not_placed"] as const;
/** Why a claim's placing held no site, as the claim answers it. */
const UNHELD = {
  taken: { code: "taken", why: "Somebody holds that site" },
  gone: { code: "gone", why: "This account was joined to another. Sign in again." },
} as const;
/** A placing's refusal as the claim answers it: `not_placed` for any the answer does not name. */
const refusal = (code: string): (typeof REFUSALS)[number] => REFUSALS.find((r) => r === code) ?? "not_placed";

/** `/v1/game/world`: every claim with its holder's name, the caller's own taken, moved or given up; all `404` while shut. */
export const GameWorldHandlers = HttpApiBuilder.group(LeafApi, "gameWorld", (handlers) =>
  Effect.gen(function* () {
    const { worldOpen } = yield* AppConfig;
    const claims = yield* WorldClaims;
    const names = yield* PlayerNames;
    const store = yield* PlayStore;
    const play = yield* Play;
    const open = worldOpen ? Effect.void : Effect.fail(shut);
    const reads = new Allowances([YARD_READS], 1000);
    const claiming = new Allowances([CLAIMS], 1000);
    /** Whether the player's yard stands on its site's land (`placed`) and holds a plot of that land's own (`settled`). */
    const standing = (player: PlayerId) =>
      Effect.gen(function* () {
        const stored = yield* store.read(player, GAMES.works.id);
        const text = Option.isSome(stored) ? stored.value.state : "";
        const ids = F.landsNamed(text);
        if (ids.length === 0) return { placed: false, settled: false };
        const y = F.decode(text, landsOf(text, yield* store.lands(ids)));
        return { placed: true, settled: y !== null && settled(y) };
      });
    return handlers
      .handle("world", () =>
        Effect.gen(function* () {
          yield* open;
          const { playerId } = yield* CurrentIdentity;
          const all = yield* claims.all;
          const named = yield* names.of(all.map((c) => c.playerId));
          return {
            claims: all.map((c) => ({
              site: c.site,
              player: c.playerId,
              name: named.get(c.playerId) ?? null,
              rev: c.rev,
            })),
            mine: all.find((c) => c.playerId === playerId)?.site ?? null,
            ...(yield* standing(playerId)),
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
          if (!claiming.take(identity.playerId, now, [1]))
            return yield* new SlowDown({
              code: "slow_down",
              message: "Homes are being claimed faster than Leaf makes them",
            });
          const sited = claims.site(payload.site);
          if (sited === undefined || claims.ground === null)
            return yield* new WorldMissing({ code: "no_such_site", message: "The world has no such site" });
          if (sited.site.kind !== "home")
            return yield* new ClaimRefused({ code: "outpost", message: "Outpost sites are not offered yet" });
          // The site already held changes nothing, but for a yard not placed on its land yet (a merge kept an unplaced yard): placed there now.
          if ((yield* claims.mine(identity.playerId)) === sited.site.id && (yield* standing(identity.playerId)).placed)
            return { site: sited.site.id };
          // The yard is set on the site's land in its lane, and the site held in the same transaction as it is written.
          const { ground } = claims;
          const placed = yield* play.place(
            playingOf(identity),
            GAMES.works,
            (text, bodies) => placing(ground, sited.site, sited.place, text, bodies),
            Effect.flatMap(claims.hold(identity.playerId, sited.site.id, now), (is) =>
              is === "held" ? Effect.void : Effect.fail(new Unheld(UNHELD[is])),
            ),
          );
          switch (placed.status) {
            case "placed":
              return { site: sited.site.id };
            case "unreadable":
              return yield* new StateUnreadable({ code: "state_unreadable", message: "Your yard does not read" });
            case "refused":
              return yield* new ClaimRefused({ code: refusal(placed.code), message: placed.why });
          }
        }),
      )
      .handle("yard", ({ params }) =>
        Effect.gen(function* () {
          yield* open;
          const { playerId } = yield* CurrentIdentity;
          if (!reads.take(playerId, yield* Clock.currentTimeMillis, [1]))
            return yield* new SlowDown({
              code: "slow_down",
              message: "Yards are asked for faster than Leaf answers them",
            });
          const yard = yield* claims.yard(SITE.test(params.site) ? Number(params.site) : -1);
          if (yard.is === "no_such_site")
            return yield* new WorldMissing({ code: "no_such_site", message: "The world has no such site" });
          if (yard.is === "not_held")
            return yield* new WorldMissing({ code: "not_held", message: "Nobody holds that site" });
          // The rules, the holder and the revision: another of any of them is another picture.
          const etag = `"${GAMES.works.rules}.${yard.playerId}.${yard.rev}"`;
          const request = yield* HttpServerRequest.HttpServerRequest;
          if (request.headers["if-none-match"] === etag) return undefined;
          // A yard on a land of its own is read with its land record (`works_lands`).
          const bodies =
            yard.state === null ? new Map<string, string>() : yield* store.lands(GAMES.works.needs(yard.state));
          const still = yard.state === null ? { view: null } : GAMES.works.still(yard.state, bodies);
          if (still === null)
            return yield* new StateUnreadable({ code: "state_unreadable", message: "That yard does not read" });
          return HttpApiSchema.withHeaders({
            body: { site: Number(params.site), player: yard.playerId, rev: yard.rev, still: still.view },
            headers: { etag },
          });
        }),
      )
      .handle("giveUp", () =>
        Effect.gen(function* () {
          yield* open;
          const identity = yield* CurrentIdentity;
          // In the yard's lane, so that no take or move comes between the check and the giving up.
          if ((yield* play.inLane(playingOf(identity), GAMES.works, claims.giveUp(identity.playerId))) === "settled")
            return yield* new ClaimRefused({
              code: "settled",
              message: "Your yard stands on its site's land: it stays there",
            });
          return { site: null };
        }),
      );
  }),
);
