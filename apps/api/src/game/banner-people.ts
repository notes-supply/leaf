import { parsePlayerId } from "@sequoia-leaf/core";
import type { BannerPerson } from "@sequoia-leaf/pulls/wire.ts";
import { BANNERS } from "@sequoia-leaf/raid/content/banners.ts";
import { Effect, Schema } from "effect";
import type { SqlClient } from "effect/sql";

import type { PlayerNames } from "./names.ts";

const Headlining = Schema.Struct({ banner: Schema.String, playerId: Schema.String });
const Seated = Schema.Struct({ banner: Schema.String, seat: Schema.Number, playerId: Schema.String });
const Cast = Schema.Struct({ figure: Schema.String, playerId: Schema.String });

const known = <Row extends { readonly playerId: string }>(rows: readonly Row[]) =>
  rows.flatMap((row) => {
    const id = parsePlayerId(row.playerId);
    return id === undefined ? [] : [{ ...row, id }];
  });

export const bannerPeople = (sql: SqlClient.SqlClient, names: PlayerNames["Service"], now: number) =>
  Effect.gen(function* () {
    const open = BANNERS.filter(({ from }) => from <= now);
    const headliners = known(
      yield* sql`SELECT banner, player_id AS playerId FROM banner_people`.pipe(
        Effect.flatMap(Schema.decodeUnknownEffect(Schema.Array(Headlining))),
      ),
    );
    const seats = known(
      yield* sql`SELECT banner, seat, player_id AS playerId FROM banner_called ORDER BY banner, seat`.pipe(
        Effect.flatMap(Schema.decodeUnknownEffect(Schema.Array(Seated))),
      ),
    );
    const cast = known(
      yield* sql`SELECT figure, player_id AS playerId FROM figure_people`.pipe(
        Effect.flatMap(Schema.decodeUnknownEffect(Schema.Array(Cast))),
      ),
    ).filter(({ figure }) => open.some((b) => b.featured.some((id) => id === figure)));
    const named = yield* names.of([...headliners, ...seats, ...cast].map(({ id }) => id));
    return open.map((banner): BannerPerson => {
      const rows = (of: { readonly banner: string }): boolean =>
        of.banner === banner.id || (banner.again !== undefined && of.banner === banner.again);
      const headliner = headliners.find(rows);
      return {
        id: banner.id,
        from: banner.from,
        until: banner.until,
        headliner: headliner === undefined ? null : { id: headliner.id, name: named.get(headliner.id) ?? "Someone" },
        called: seats.filter(rows).map(({ seat, id }) => ({ seat, id, name: named.get(id) ?? "Someone" })),
        cast: banner.featured.flatMap((figure) => {
          const row = cast.find((c) => c.figure === figure);
          return row === undefined ? [] : [{ figure, id: row.id, name: named.get(row.id) ?? "Someone" }];
        }),
      };
    });
  }).pipe(Effect.orDie);
