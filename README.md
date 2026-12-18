# sequoia-leaf

The service behind Leaf, the Sequoia guild's currency, and the browser game built on it. One Bun
process with a SQLite database, in TypeScript on [Effect](https://effect.website). Live at
`https://leaf.seqwawa.com`.

## Run and check

```sh
mise install     # the pinned bun
bun install
bun run dev      # the server at http://localhost:3000, restarting on changes
./leaf check     # before a PR, check format, types, imports and the page build
bun run changed  # format, lint, typecheck, imports, the tests the change reaches, the pages
bun run verify   # the same with every workspace's tests
bun run ci       # CI's workflow on this machine, under act (needs Docker or podman, and a plain clone)
bun fmt          # format everything
```

For a PR, run `./leaf check` and any focused tests or pictures you need. CI runs lint and tests on
the proposed merge. If a change reaches game tests, CI runs all workspaces, checking the world from seed
whenever the world files or toolchain change. Only that one comparison can reuse a previous
pass on identical inputs. Wait for the combined `ci` result.
For a full local run, use `bun run verify` once.
Both `changed` and `verify` see untracked tests. Changes to the local operator commands alone reach
no game tests. `verify` still runs them all.

Tests count work, never time: a budget that is a time is a pin (`test/time.pins.ts`, `bun run pins`
in its workspace), which CI runs on a machine of its own. Tests run with Bun's transpiler cache off
(`BUN_RUNTIME_TRANSPILER_CACHE_PATH=0`): Bun 1.4.5 serves a file transpiled with macros off to later runs.

## What is where

| Path                                | What it is                                                                                    |
| ----------------------------------- | --------------------------------------------------------------------------------------------- |
| `apps/api`                          | The server: HTTP API, database, feed syncs, the play service, live rooms.                     |
| `apps/api/migrations`               | The database schema, as Effect migrations applied in order at start.                          |
| `apps/town`                         | Guild Town, the game's home screen.                                                           |
| `apps/works`                        | The Works, a game in the town.                                                                |
| `apps/battler`                      | The Little Raid, a game in the town.                                                          |
| `packages/core`                     | Rules shared by everything, as pure functions and types; no I/O.                              |
| `packages/raid`                     | The Little Raid's rules.                                                                      |
| `packages/factory`                  | The Works' rules, on flat data.                                                               |
| `packages/town`                     | The town's and the camp's rules and catalogue, and the town's map.                            |
| `packages/pulls`                    | The pulls' rules: prizes, banners, odds and Seeds.                                            |
| `packages/critters`                 | Critters' rules: critters, walks that play out over time, catching, growing.                  |
| `packages/world`                    | The country's map as data: the road graph and the towns, made once by a tool.                 |
| `packages/kit`                      | What the pages share: look, sound, cards, and talking to Leaf; the repo's checks in `tools/`. |
| `packages/figures`                  | The raid's figures as pictures.                                                               |
| `packages/land`, `packages/country` | The old country, read only by the Works page's unopened country; going.                       |
| `infra/`                            | The DNS record `leaf.seqwawa.com`, as OpenTofu.                                               |
| `Dockerfile`                        | The production image, with the pages built into it.                                           |

A game's rules are a package Leaf and its page both run; Leaf's play service holds each player's
state and does their commands, and the page sends commands and draws. Each package and app has a
README of its own.

## Rules the code is built on

1. Leaf moves only through the ledger: one row in `ledger_entries` per change, written with
   `postEntry`; a trigger keeps `accounts` equal to the sum of the entries.
2. The ledger is append-only: a mistake is corrected with a reversal entry (`undo:<key>`).
3. Every write names the fact it records, so a retry or a repeated report never pays twice.
4. Leaf is a whole number (`Leaf`). Coins are a ledger of their own, which only the games' commands
   pay into and take from.
5. A player is a `PlayerId`; a Minecraft UUID from outside is a `MinecraftId`, which `Logins` maps
   to a player. Names are attributes, never keys.
6. Rates, prices and odds are data in one place, not literals. Change the rates with a line in
   `RULE_CHANGES` (`packages/core/src/rules.ts`), which the posted rate card shows.
7. Errors are `{ "code", "message" }`; JSON fields are `snake_case`.
8. Trust comes from the server: never credit Leaf on a game client's word.
9. Rules live in packages, I/O in `apps/api`; its tests run on a real in-memory SQLite with the
   production migrations, never a mock.
10. Writes that belong together share one transaction.
11. A rules version hashes the raw text of every module a game's rules run, comments included: a
    change to one moves the version, and every open page of that game reloads at the deploy.

## Player events

While the world is open, `/v1/game/world/companies` lists a player's companies and invitations.
An invitation opens the headquarters only once the player accepts. Each room edit names the
revision the player saw, so an older floor cannot replace a colleague's work.

| Event             | Recipient       | Data                 |
| ----------------- | --------------- | -------------------- |
| `accolade_earned` | Award holder    | `id`                 |
| `company_invited` | Invited player  | `company`, `founder` |
| `company_joined`  | Company founder | `company`, `player`  |

## Production

- Leaf runs on thasus, Notes' Kubernetes cluster, in the box `apps/leaf` of notes-supply/thasus-gitops
  (its `docs/apps.md`). Each push to `main` runs `.github/workflows/release.yml` once, even when
  [ship](docs/shipping.md) merges several PRs together. It compares with the last promoted commit
  so changes only to docs, reviews, tests or operator tools can leave the game running.
  If the baseline is unknown it publishes as usual. It builds the
  `Dockerfile`, publishes `deploy/` pinned to that image and signed keyless, and pings the cluster,
  which runs it about a minute after the merge. A newer main overtaking the build takes its place.
  Settings that are not secret are in `deploy/leaf.yaml`;
  secrets are in Infisical project `leaf`. `infra/` holds only `leaf.seqwawa.com`, the name players
  reach it by.
- The backend calls Leaf's internal routes through the tunnel, with the internal token, and Leaf takes
  them only from the addresses in `LEAF_INTERNAL_FROM` (the Sequoia server), as Cloudflare names the
  caller in `CF-Connecting-IP`.
- Migrations apply at start, before requests. A migration is `apps/api/migrations/NNNN_name.ts`, one
  `sql` call per statement: the SQLite client runs one statement per call and cuts a script short
  silently.
- Every six hours a snapshot of the database goes to `/data/backups` (the newest 28 are kept), and
  off the server when the `BACKUP_S3_*` variables are set. To restore: stop the app, copy the
  snapshot over `/data/leaf.db`, delete `leaf.db-wal` and `leaf.db-shm`, start the app.
- Metrics are at `GET /metrics` on `LEAF_METRICS_BIND`. On thasus, Leaf's own Alloy sends its logs to
  thasus-logs (30 days) and its metrics to thasus-metrics; slow frames:
  `{cluster="thasus", service="leaf"} |= "page_slow" | json`.
- Two hand corrections of 2026-11-19 (#18, #23) are in the ledger as reversal entries with memos.
- The staff's tools are `apps/api/scripts/`: each says at its top how to run it and what makes it safe.
- The world's home sites are held in `world_homes` (`apps/api/src/world/claims.ts`) and served at
  `/v1/game/world` only while `WORLD_OPEN` is `true`; it is off, and shut every route is `404`.
  Opening it, what to watch in the first hour, and closing it again: `docs/opening-the-world.md`
  (`apps/api/scripts/world-watch.sh` prints the world's counters).
  `/v1/game/world/yard/{site}` is the yard on a held site, a home or an outpost, as kept (the rules' still, its `rev` as
  the `ETag`): one row read, never caught up and never written, unlike a visit, which catches the
  yard up and writes it back.
  `/v1/game/world/thanks` is the board in Guild Town's hall, from the `thanks` data: each plaque's name, message and
  the site its member holds now (never the member's id), with an `ETag`.
- A home's land is kept as a record in `works_lands`, named by its SHA-256; no record is ever deleted, even one no yard stands on any more.
- Runtime data (`apps/api/src/tuning/tuning.ts`): numbers and lists staff change with no deploy or
  restart. `GET /v1/game/admin/tuning` lists each name's default and the value that replaces it;
  `PUT /v1/game/admin/tuning/{name}` replaces it whole, checked by the name's Schema (a bad body is
  `400 invalid_tuning`, naming the field); `DELETE` goes back to the default. Staff only; each write
  is logged with who made it. The names are `talk`, `items`, `discord`, `trade` and `thanks`. Every page in a live room (version 5)
  is told `{ "t": "data", "name", "rev" }` when one changes, and reads it again.
- Talk in the live rooms (rules in `packages/core/src/talk.ts`, gates and queue in
  `apps/api/src/live/talk.ts`, the moderator and what is kept in `apps/api/src/talk/`). A line passes
  shape, pace, links and barred words, then the moderator Worker; nobody else sees a line the Worker
  did not pass, and one it could not judge (down, slow past 2 s, or the day's calls spent) is held as
  `resting`. Talk is closed until staff set `open` in the `talk` data and both `MODERATOR_URL` (the
  Worker's `/judge` address) and `MODERATOR_TOKEN` are set. `talk.day` caps the Worker's calls a UTC
  day, for everyone and for one player; the count is in `talk_days`, so a restart does not reset it.
  Lines are kept by player id in `talk_lines` for `keep_days` and never logged with a name. Staff
  read them at `GET /v1/game/admin/talk?player=` and mute at `PUT|DELETE
/v1/game/admin/mutes/{player}` (`{ "minutes", "why" }`); players report a line at
  `POST /v1/game/talk/reports` (`{ "n" }`). Watch `leaf_talk_lines_total{outcome}`,
  `leaf_talk_judged_total{how}` and `leaf_talk_tokens_total`. Pages read `GET /v1/game/talk`
  (`open`, `who`, `most`) to know whether to show the talk box: `open` is false while no moderator is set.
- "Tell us what broke" (`apps/api/src/feedback/`, the box in `packages/kit/src/tell.ts`): a tab of every
  page's settings menu, and a question to the Works' cat. A guild member signed in sends `POST /v1/game/feedback`
  (`{ "text", "page", "version", "browser" }`, 1,000 characters at most), kept in `feedback`; five an hour and
  twenty a day at most (`429` `hour_full`, `day_full`), guests `403` `members_only`. The text is never logged.
  Staff read them newest first at `GET /v1/game/admin/feedback?before=<id>`. Where `FEEDBACK_WEBHOOK` is set (a
  Discord webhook), each is also posted there with the name and page, pinging nobody and unfurling no link; its
  failing never fails the send.
- Items players buy with Leaf (rules in `packages/core/src/items.ts`, the use in
  `apps/api/src/live/items.ts`, holdings in `apps/api/src/items/`). An item is a row of the `items`
  data of a kind; a kind (`KINDS`) is worn in a slot (`plate`, `bubble`, `trail`) or used in a room
  (`draw`, `burst`). Staff add or reprice one with a `PUT` of the `items` data: an item somebody holds
  cannot leave it or change its kind, only go `"sold": null`. `GET /v1/game/items` lists those on sale
  and held, `on_sale`, `held` (`count` is the charges left, 1 for an item kept for good; `bought` the
  purchases made) and `worn`, with an `ETag`. `POST /v1/game/items/buy` (`{ "item", "n" }`, `n` being
  `bought + 1`) is one transaction: a ledger spend to `shop` keyed `item:<player>:<item>:<n>` and the
  holding; the same `n` again answers that purchase and changes nothing. `PUT /v1/game/items/worn`
  (`{ "slot", "item" | null }`) wears or takes off; staff give one at `POST
/v1/game/admin/items/grants` (`{ "player", "item" }`). In a room a page sends
  `{ "t": "use", "c", "item", "text"? }`: the item held, its `wait` since the last use, the room's pace
  (`items.room`), and a question through talk's gates and moderator. A question that cannot be judged
  (talk closed, members only, the Worker resting) is left out and the item answers anyway. The room is
  told `used` with what Leaf's dice drew; a charge is spent only then.
- Critters trades (rules in `packages/critters/src/trade.ts`, offers and trades in `apps/api/src/trade/`).
  An offer names what its maker gives and takes, each thing a critter by number or a count of glass,
  amber, sap or honey; never Leaf, Coins, pulled figures, clay or town items. It is checked against both
  players' critters when made and never changes; it waits `hours` (48), then runs out. Accepting it is
  the trade: the play service changes both states as one (`Play.between`, under both lanes, the lower
  player id's first) and keeps the trade in the same transaction, or does nothing and the offer is void,
  saying what a side no longer held. Nothing is set aside while an offer waits. Shut until staff set
  `open` in the `trade` data, which also holds `waiting`, `things` and `daily`. Anyone who has started
  Critters trades, guests as members.
  `GET /v1/game/trades` lists the caller's offers waiting each way, those ended lately and their trades;
  `GET /v1/game/trades/with/{player}` what another player could trade now (each critter, those on a walk
  named in `walking`, and each item they hold), read and never written;
  `POST /v1/game/trades` (`{ "id", "with", "gives", "takes" }`, `id` the maker's own, so a retry names the
  same offer) makes one; `POST /v1/game/trades/{offer}/accept|decline|withdraw` ends it. An accept
  retried is answered with the trade it made. Every trade is kept for good in `trades` and
  `trade_moves`, each critter by who caught it and their number for it then, with its offer. An offer
  that ended without a trade (declined, withdrawn, void or run out) is deleted 30 days after it ended,
  as offers are read and made, at most once an hour.

### Check a release from this checkout

`./leaf ship --stats` shows the last 24 hours of verified PRs across this clone's worktrees,
with queue, CI and rollout times in seconds.

Run `./leaf status` with Python 3 and kubectl access to thasus. It reads Flux and both deployments,
then leads with the writer's memory since the pod started. The peak time is the first reading at
that peak. Surge and stalled heap counts include previous boots of the same pod. If capped or
rotated logs leave gaps, status also asks Loki on Apollo and marks incomplete history as partial.

The separate fault summary covers up to 15 minutes or 2 MiB per boot, with the previous boot
shown separately. Each kind has a count and the pod that logged the worst case. Slow pages are
grouped by screen and browser. The longest stall wins for slow pages and requests. For faults of
equal severity it shows the latest example. Fixed server warnings come from this checkout's log
calls. Browser messages keep only recognised diagnostic words. Missing logs mean unknown.
No exec, raw log lines or cluster writes.

After a runtime change, `git fetch origin main` and run `./leaf status <merge-sha> --wait 180`.
If Release kept the existing image, use the retained revision printed by `./leaf ship`. Exit 0 requires
the signed source and applied artifact to agree, one ready pod running the pinned image and the requested
commit or a descendant verified in local Git. A later commit can contain a revert. Omit the wait for a
single read. To roll back, revert by PR after checking save and migration compatibility.

## License

GNU Affero General Public License, version 3 only (`AGPL-3.0-only`). See [LICENSE](LICENSE).
