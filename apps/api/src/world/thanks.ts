import type { PlayerId } from "@sequoia-leaf/core";
import { Schema } from "effect";

import { PlayerUuid } from "../wire.ts";

/**
 * The board in Guild Town's hall, as staff write it (`PUT /v1/game/admin/tuning/thanks`): its title, who it is from,
 * and a plaque for each person thanked, their name and their message, and the member it names (`player`) where the
 * plaque should lead to their yard. Kept only here, never in the repository: the plaques name real members.
 */
export interface ThanksData {
  readonly title: string;
  readonly from: string;
  readonly plaques: readonly { readonly name: string; readonly text: string; readonly player?: PlayerId }[];
}

/** No plaques: the hall stands, and nothing opens. */
export const THANKS_DEFAULT: ThanksData = { title: "Thank you", from: "", plaques: [] };

const Text = (minimum: number, maximum: number) => Schema.String.check(Schema.isBetweenLength(minimum, maximum));

export const ThanksSchema = Schema.Struct({
  title: Text(1, 60),
  from: Text(0, 120),
  plaques: Schema.Array(
    Schema.Struct({ name: Text(1, 32), text: Text(1, 600), player: Schema.optionalKey(PlayerUuid) }),
  ).check(Schema.isMaxLength(40)),
});
