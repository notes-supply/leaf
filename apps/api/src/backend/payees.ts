import type { MinecraftId } from "@sequoia-leaf/core";
import { Effect, Schema } from "effect";

import { type FeedConfig, readFeed } from "../feeds.ts";
import { MinecraftUuid } from "../wire.ts";

const AltList = Schema.Struct({ alts: Schema.Array(Schema.Struct({ alt: MinecraftUuid, primary: MinecraftUuid })) });

export const paidToPrimary = <T extends { readonly account: MinecraftId }, E, R>(
  backend: FeedConfig,
  earned: Effect.Effect<readonly T[], E, R>,
) =>
  Effect.all([earned, readFeed("alts", backend, "/internal/leaf/alts", AltList)], { concurrency: 2 }).pipe(
    Effect.map(([items, { alts }]) => {
      const primaries = new Map(alts.map(({ alt, primary }) => [alt, primary]));
      return items.map((item) => ({ ...item, account: primaries.get(item.account) ?? item.account }));
    }),
  );
