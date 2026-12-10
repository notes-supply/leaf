import { Schema } from "effect";

/**
 * How much of Leaf's pulls Discord may ask for (`/pull`), as staff tune it (`PUT /v1/game/admin/tuning/discord`):
 * rolls a player may make a minute; videos a channel (or a DM) is sent a minute, past which a roll is answered with a
 * picture of what came out; and how many rolls may wait for a video, past which a roll is answered in words.
 */
export interface DiscordData {
  readonly rolls_per_minute: number;
  readonly videos_per_minute: number;
  readonly waiting: number;
}

/** A 10-pull's video runs about 20 s: six rolls a minute is more than anyone watches, and thirty waiting is two minutes of a cold renderer. */
export const DISCORD_DEFAULT: DiscordData = { rolls_per_minute: 6, videos_per_minute: 8, waiting: 30 };

const Count = (minimum: number, maximum: number) => Schema.Int.check(Schema.isBetween({ minimum, maximum }));

export const DiscordSchema: Schema.Codec<DiscordData> = Schema.Struct({
  rolls_per_minute: Count(1, 600),
  videos_per_minute: Count(0, 600),
  waiting: Count(0, 1000),
});
