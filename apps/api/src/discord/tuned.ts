import { Schema } from "effect";

/**
 * How much Discord may ask of Leaf, as staff tune it (`PUT /v1/game/admin/tuning/discord`): rolls a player may make a
 * minute (`/pull`); videos a channel (or a DM) is sent a minute, past which a roll is answered with a picture of what
 * came out; how many asks may wait for the renderer, past which one is answered in words; and how many commands and
 * presses of Critters (`/walk`, `/catch`, `/party`, `/critter`, `/dex`) a player may make a minute.
 */
export interface DiscordData {
  readonly rolls_per_minute: number;
  readonly videos_per_minute: number;
  readonly waiting: number;
  readonly critters_per_minute: number;
}

/**
 * A 10-pull's video runs about 20 s: six rolls a minute is more than anyone watches, and thirty waiting is two minutes
 * of a cold renderer. A throw takes about four presses (a sighting, a jar, honey, throw): forty a minute is ten throws.
 */
export const DISCORD_DEFAULT: DiscordData = {
  rolls_per_minute: 6,
  videos_per_minute: 8,
  waiting: 30,
  critters_per_minute: 40,
};

const Count = (minimum: number, maximum: number) => Schema.Int.check(Schema.isBetween({ minimum, maximum }));

export const DiscordSchema: Schema.Codec<DiscordData> = Schema.Struct({
  rolls_per_minute: Count(1, 600),
  videos_per_minute: Count(0, 600),
  waiting: Count(0, 1000),
  critters_per_minute: Count(1, 600),
});
