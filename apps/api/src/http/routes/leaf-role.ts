import { Effect } from "effect";
import { HttpApiBuilder } from "effect/http-api";

import { CurrentIdentity, LeafApi } from "../../api/api.ts";
import { Refused } from "../../api/errors.ts";
import { LeafRole } from "../../discord/roles.ts";

/** `PUT` and `DELETE /v1/game/me/leaf-role`: the player's say on the Leaf role, carried out at once where Discord lets it. */
const leafRoleSwitch = (role: LeafRole["Service"], wants: boolean) =>
  Effect.gen(function* () {
    const { discord } = yield* CurrentIdentity;
    if (discord === null)
      return yield* new Refused({ code: "no_discord", message: "Sign in with Discord for the Leaf role" });
    yield* role.choose(discord, wants);
    return { leaf_role: wants ? ("on" as const) : ("off" as const) };
  });

export const GameLeafRoleHandlers = HttpApiBuilder.group(LeafApi, "gameLeafRole", (handlers) =>
  Effect.gen(function* () {
    const role = yield* LeafRole;
    return handlers
      .handle("leafRoleOn", () => leafRoleSwitch(role, true))
      .handle("leafRoleOff", () => leafRoleSwitch(role, false));
  }),
);
