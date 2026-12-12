import type { FeedbackFull as FeedbackFullOf } from "@sequoia-leaf/core";
import { Clock, Effect } from "effect";
import { HttpApiBuilder } from "effect/http-api";

import { CurrentIdentity, isGuest, LeafApi } from "../../api/api.ts";
import { FeedbackFull, Invalid, MembersOnly } from "../../api/errors.ts";
import { Feedback } from "../../feedback/feedback.ts";
import { PlayerNames } from "../../game/names.ts";
import { staffOnly } from "./admin.ts";
import { iso } from "./shared.ts";

const empty = new Invalid({ code: "invalid_feedback", message: "Say what broke: the text is empty" });
const badBefore = new Invalid({ code: "invalid_feedback", message: "before is a message's id" });
const guests = new MembersOnly({ code: "members_only", message: "Sign in as a guild member to send" });
const full: Record<FeedbackFullOf, FeedbackFull> = {
  hour: new FeedbackFull({ code: "hour_full", message: "You can send 5 an hour." }),
  day: new FeedbackFull({ code: "day_full", message: "You can send 20 a day." }),
};

export const GameFeedbackHandlers = HttpApiBuilder.group(LeafApi, "gameFeedback", (handlers) =>
  Effect.gen(function* () {
    const feedback = yield* Feedback;
    const names = yield* PlayerNames;
    return (
      handlers
        // The text is kept and forwarded, never logged.
        .handle("feedback", ({ payload }) =>
          Effect.gen(function* () {
            const identity = yield* CurrentIdentity;
            if (isGuest(identity)) return yield* guests;
            const text = payload.text.trim();
            if (text === "") return yield* empty;
            const kept = yield* feedback.send({
              playerId: identity.playerId,
              name: identity.username,
              text,
              page: payload.page,
              version: payload.version,
              browser: payload.browser,
            });
            if (typeof kept === "string") return yield* full[kept];
            // The name staff read it under is the one it was sent with.
            yield* names.remember(identity.playerId, identity.username, yield* Clock.currentTimeMillis);
            return { id: kept.id, at: iso(kept.at) };
          }),
        )
        .handle("feedbackRead", ({ query }) =>
          Effect.gen(function* () {
            const identity = yield* CurrentIdentity;
            if (!identity.admin) return yield* staffOnly;
            const before = query.before === undefined ? null : Number(query.before);
            if (before !== null && !Number.isSafeInteger(before)) return yield* badBefore;
            const kept = yield* feedback.read(before);
            const named = yield* names.of([...new Set(kept.map((k) => k.playerId))]);
            return {
              feedback: kept.map((k) => ({
                id: k.id,
                at: iso(k.at),
                player: { id: k.playerId, name: named.get(k.playerId) ?? "Someone" },
                page: k.page,
                version: k.version,
                browser: k.browser,
                text: k.text,
              })),
            };
          }),
        )
    );
  }),
);
