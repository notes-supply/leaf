import { parsePlayerId, type PlayerId } from "@sequoia-leaf/core";
import { Clock, Effect } from "effect";
import { HttpApiBuilder } from "effect/http-api";

import { CurrentIdentity, LeafApi } from "../../api/api.ts";
import { Invalid, Missing } from "../../api/errors.ts";
import { AppConfig } from "../../config.ts";
import { PlayerNames } from "../../game/names.ts";
import { type Mute, Talk } from "../../talk/talk.ts";
import { Tuning } from "../../tuning/tuning.ts";
import { staffOnly } from "./admin.ts";
import { iso } from "./shared.ts";

const notAPlayer = new Invalid({ code: "invalid_uuid", message: "A player is their Leaf id" });

const staff = Effect.gen(function* () {
  const identity = yield* CurrentIdentity;
  if (!identity.admin) return yield* staffOnly;
  return identity.playerId;
});

const playerOf = (text: string) => {
  const player = parsePlayerId(text);
  return player === undefined ? Effect.fail(notAPlayer) : Effect.succeed(player);
};

const muteShown = (player: PlayerId, mute: Mute | null, now: number) => ({
  player,
  muted: mute !== null && mute.until > now,
  until: mute === null || mute.until <= now ? null : iso(mute.until),
  why: mute?.why ?? null,
  by: mute?.by ?? null,
});

export const GameTalkHandlers = HttpApiBuilder.group(LeafApi, "gameTalk", (handlers) =>
  Effect.gen(function* () {
    const talk = yield* Talk;
    const names = yield* PlayerNames;
    const tuning = yield* Tuning;
    const { moderator } = yield* AppConfig;
    return (
      handlers
        // What a page needs to show the talk box: closed whatever the data says while no moderator is set.
        .handle("talkShown", () =>
          Effect.sync(() => {
            const { open, who, most } = tuning.talk();
            return { open: open && moderator !== undefined, who, most };
          }),
        )
        .handle("report", ({ payload }) =>
          Effect.gen(function* () {
            const identity = yield* CurrentIdentity;
            if (!(yield* talk.report(payload.n, identity.playerId)))
              return yield* new Missing({ code: "no_such_line", message: "No such line was said" });
            return { n: payload.n, reported: true };
          }),
        )
        // Lines are read here only, never logged with a name: `talk_lines` holds player ids.
        .handle("talkRead", ({ query }) =>
          Effect.gen(function* () {
            yield* staff;
            const player = query.player === undefined ? null : yield* playerOf(query.player);
            const lines = yield* talk.lines(player);
            const named = yield* names.of([...new Set(lines.map((l) => l.playerId))]);
            const now = yield* Clock.currentTimeMillis;
            return {
              lines: lines.map((l) => ({
                n: l.n,
                at: iso(l.at),
                player: { id: l.playerId, name: named.get(l.playerId) ?? "Someone" },
                room: l.room,
                text: l.text,
                outcome: l.outcome,
                unsafe: l.unsafe,
                label: l.label,
                reports: l.reports,
              })),
              mute: player === null ? null : muteShown(player, talk.muteOf(player), now),
            };
          }),
        )
        .handle("mute", ({ params, payload }) =>
          Effect.gen(function* () {
            const by = yield* staff;
            const player = yield* playerOf(params.player);
            const mute = yield* talk.mute(player, payload.minutes, payload.why ?? "staff", by);
            return muteShown(player, mute, yield* Clock.currentTimeMillis);
          }),
        )
        .handle("unmute", ({ params }) =>
          Effect.gen(function* () {
            const by = yield* staff;
            const player = yield* playerOf(params.player);
            const mute = yield* talk.unmute(player, by);
            return muteShown(player, mute, yield* Clock.currentTimeMillis);
          }),
        )
    );
  }),
);
