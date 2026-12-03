import { Effect } from "effect";
import { SqlClient } from "effect/sql";

// Until a linked player's Leaf session went by their Minecraft account's name, `/v1/game/me` kept
// the Discord username they signed in with as their name (`player_names`), over the one Mojang gave.
// Each name a player with a Minecraft account has that is the name one of their sessions signed in
// with is let go, so Leaf asks Mojang for it again (`PlayerNames`): one that was their Minecraft
// name all along comes back the same. Only of a player Leaf knows for good (`knownAmong`), by an
// account in the ledger or a place on a game's board: Leaf asks Mojang only of those it knows, and
// one it knew only by a recent visit would be left with no name, should they not come back today.
export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    DELETE FROM player_names
    WHERE EXISTS (
        SELECT 1 FROM sign_ins AS s WHERE s.player_id = player_names.player_id AND s.name = player_names.username
      )
      AND (
        NOT EXISTS (SELECT 1 FROM leaf_ids AS l WHERE l.player_id = player_names.player_id)
        OR EXISTS (SELECT 1 FROM logins AS m WHERE m.kind = 'minecraft' AND m.player_id = player_names.player_id)
      )
      AND (
        EXISTS (SELECT 1 FROM accounts AS a WHERE a.player_id = player_names.player_id)
        OR EXISTS (SELECT 1 FROM standings AS b WHERE b.player_id = player_names.player_id)
      )
  `;
});
