/**
 * What Leaf's bot is asked on Discord's gateway (`INTERACTION_CREATE`): `/leaf`, or the message's
 * Play button, opens Leaf as an Activity where it was asked (answer type 12, which Discord carries
 * out); the role's buttons go to `LeafRole`. Anything else is let pass.
 */
import { Context, Duration, Effect, Layer, Option, Schema } from "effect";
import { HttpClient, HttpClientRequest } from "effect/http";

import { DISCORD_API } from "../config.ts";
import { BUTTONS, LeafRole } from "./roles.ts";

/** The slash command that opens Leaf (`scripts/leaf-role-message.ts` makes it). */
export const COMMAND = "leaf";
/** The message's button that opens Leaf. */
export const PLAY_BUTTON = "leaf:play";

/** An interaction, of what Leaf reads to route it: its kind and its command's name or button's id. */
const Asked = Schema.Struct({
  id: Schema.String,
  token: Schema.String,
  type: Schema.Number,
  data: Schema.optional(
    Schema.Struct({ name: Schema.optional(Schema.String), custom_id: Schema.optional(Schema.String) }),
  ),
});
const readAsked = Schema.decodeUnknownOption(Asked);

export class Interactions extends Context.Service<
  Interactions,
  { readonly take: (data: unknown) => Effect.Effect<void> }
>()("leaf/Interactions") {
  static readonly layer = Layer.effect(
    Interactions,
    Effect.gen(function* () {
      const client = yield* HttpClient.HttpClient;
      const role = yield* LeafRole;

      /** Answers with Leaf's Activity, opened where it was asked. */
      const launch = (id: string, token: string) =>
        client
          .execute(
            HttpClientRequest.post(`${DISCORD_API}/interactions/${id}/${token}/callback`).pipe(
              HttpClientRequest.bodyJsonUnsafe({ type: 12 }),
            ),
          )
          .pipe(
            Effect.timeout(Duration.seconds(3)),
            Effect.flatMap((response) =>
              Effect.logInfo("discord_launch").pipe(Effect.annotateLogs({ status: response.status })),
            ),
            Effect.catch(() => Effect.logWarning("discord_launch_failed")),
          );

      return Interactions.of({
        take: (data) => {
          const asked = Option.getOrUndefined(readAsked(data));
          if (asked === undefined) return Effect.void;
          const { type, data: what } = asked;
          if ((type === 2 && what?.name === COMMAND) || (type === 3 && what?.custom_id === PLAY_BUTTON))
            return launch(asked.id, asked.token);
          if (type === 3 && (what?.custom_id === BUTTONS.on || what?.custom_id === BUTTONS.off))
            return role.press(data);
          return Effect.void;
        },
      });
    }),
  );
}
