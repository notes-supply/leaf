# sequoia-leaf

The service behind Leaf, the Sequoia guild currency, and the game built on it.
Members earn Leaf from guild activity such as raids and wars, and spend it.

It is one Bun process with a SQLite database file, written in TypeScript with
[Effect](https://effect.website). Bun is the whole toolchain: runtime, package
manager, formatter (`bun fmt`), type checker (`bun check`), test runner and the
SQLite driver, which the code reaches through Effect's SQL client
(`@effect/sql-sqlite-bun`). Linting is oxlint with type-aware rules.

## Status

Live at `https://leaf.seqwawa.com` since 16 November 2026, on the Sequoia
server. It reads sequoia-backend's player credit feed every minute, pays Leaf
and XP for raids and wars, runs quests on top of them, and pays Leaf for each
level a member reaches: a tenth of the XP the level took. Signed-in members
can read their balance, level and quests. There is no way to spend Leaf yet.
The staff's routes are the record of who played the game
([below](#who-played-the-staffs-view)) and a pull prize given by hand
([a staff grant](#a-staff-grant-of-a-pull-prize)).

It also serves the guild's browser game, Guild Town, at `/play/town/`, and the
routes only the game uses. Anyone signed in may play it: members, and guests
who are not in the guild. The game shows a member's Leaf; no route lets it
spend or pay any, and a guest has none. The Little Raid, the Works and the
town with its camp are played on Leaf's play service, which owns their state.
Coins are a ledger of their own, the only Coins there are: the games' commands
pay into it and take from it.

## Getting started

```sh
mise install     # install the pinned bun
bun install
bun run verify   # format check, lint, typecheck, test, the import and copy checks, the read set, and the pages built as the image builds them
bun run changed  # the same checks of the whole repository, and only the tests the change can reach (below)
bun run ci       # CI's workflow, on this machine (see below)
bun fmt          # format everything
bun run dev      # run the server at http://localhost:3000, restarting on changes
```

`bun run ci` runs `.github/workflows/ci.yml` under [act](https://github.com/nektos/act), every
check in it. It needs `act` (pinned in `mise.toml`) and Docker or podman: it uses `DOCKER_HOST`
when set, else Docker's socket when you may write to it, else podman's (`systemctl --user enable
--now podman.socket`). It needs a plain clone: in a git worktree its containers cannot read `.git`.
On GitHub the workflow runs for pull requests, and for main after each merge, in jobs side by side
(the checks of the whole repository, each large workspace's tests, the rest of the tests, the
image, the land's pins when the land changes, and the rules' times when the factory or the town
does). In a pull request each is skipped when the change cannot break it, and the tests run are
those `bun run changed` would run; on main all of it runs. The check `ci` waits for them all and
passes only when each passed or was not needed.

A test counts work (ticks, turns of the thread, numbers read, slices, rows looked at); it does not
time it, for every test runs beside whatever else the machine is doing. A budget that is a time
is a pin (`test/time.pins.ts`, `bun run pins` in its workspace), which CI runs on a machine of its
own (`times`). A test whose work is long is cut so that each part is short (a tenth of a habit's
runs, a seed's sitting, a kind of yard), not given a longer limit. The limits kept long are for
what cannot be cut: making a shared yard once, before a file's tests (`beforeAll`), and starting a
worker thread, which Bun takes its time over on a busy machine.

The test runner and the pins run with Bun's transpiler cache off (`BUN_RUNTIME_TRANSPILER_CACHE_PATH=0`,
`UNCACHED` in `packages/kit/tools/tests.ts`). The cache is one folder for every process on the
machine, keyed by a file's text alone, and a file transpiled with macros off (Bun 1.4.5 turns them off
under a runtime plugin) would be served without its macro's answer to every later run, in any
checkout; off, the tests run no slower. A macro's call goes through `fromMacro` (core), which says
plainly that the macro did not run, where the call would otherwise fail as a name never defined.

### What a change reaches

`bun run changed` runs what `verify` runs of the whole repository (format, lint, typecheck, the
import and copy checks, and the pages built as the image builds them) and the tests of only the
workspaces the change can reach. The change
is what the working tree changes from where the branch left origin/main, files not yet tracked
too. `bun packages/kit/tools/reach.ts` prints what it would test and why; CI runs the same tests.
What a changed file reaches (`reach.ts`):

- its own workspace, always;
- a TypeScript file changed in place: every workspace with a file that imports it, through any
  number of files, types too, as `bun check --explainFiles` and `Bun.build` read them (the graph
  `bun run imports` checks);
- any other file of a workspace (data, a style, a manifest), and a file added or removed, which
  changes what its folder lists: its workspace and every workspace that depends on it;
- a file outside the workspaces: every workspace (the lockfile, a root config), but docs, infra,
  CI's workflows, Markdown, the contracts and the Dockerfile, which reach only what reads them;
- a file that a test reads by its path from another workspace or from outside them: that test's
  workspace (`READS` in `reach.ts`).

Where the graph cannot be made (a project that does not typecheck, as when an imported file is
gone), everything is tested. `bun packages/kit/tools/reach-audit.ts` (Linux, `inotifywait`) is how
`READS` is known to be whole: it runs each workspace's tests with every file and folder they open
recorded, and fails one the rule would not have sent those tests for. Run it after adding a test
that reads files by their paths. Main is checked whole after every merge, so a test a pull request
left out that its change did reach fails there.

The server is configured with environment variables:

| Variable                      | Default                    | What it is                                               |
| ----------------------------- | -------------------------- | -------------------------------------------------------- |
| `PORT`                        | `3000`                     | The port to listen on.                                   |
| `DATABASE_PATH`               | `data/leaf.db`             | The SQLite file. It is created when missing.             |
| `BACKUP_DIR`                  | `backups` beside the file  | Where snapshots of the database are written.             |
| `BACKEND_URL`                 | `https://api.seqwawa.com`  | sequoia-backend, for the credit feed and session check.  |
| `BACKEND_INTERNAL_TOKEN`      | none                       | sequoia-backend's `APP_INTERNAL_API_TOKEN`.              |
| `SIERRA_URL`                  | none                       | Sierra's internal API, for the awards feed.              |
| `LEAF_RATES_WEBHOOK_URL`      | none                       | A Discord webhook where Leaf keeps its rate card.        |
| `BACKUP_S3_ENDPOINT`          | none                       | The S3 endpoint snapshots are copied to.                 |
| `BACKUP_S3_BUCKET`            | none                       | The bucket there.                                        |
| `BACKUP_S3_ACCESS_KEY_ID`     | none                       | A key that may write to that bucket.                     |
| `BACKUP_S3_SECRET_ACCESS_KEY` | none                       | Its secret.                                              |
| `PUBLIC_ORIGIN`               | `https://leaf.seqwawa.com` | The origin Leaf's own pages are served from.             |
| `PUBLIC_DIR`                  | none                       | The built game pages to serve under `/play`.             |
| `GAME_SIGN_IN_URL`            | see below                  | Where the game sends a member to sign in.                |
| `GAME_LEAF_SPENDING`          | `false`                    | Whether a game's command may spend Leaf.                 |
| `LIVE_MOST_PLAYERS`           | `2000`                     | The most players Live holds at once (read at start).     |
| `COUNTRY_OPEN`                | `false`                    | Whether the country is open: its room, its plan (start). |
| `PLANS_DIR`                   | `plans` beside the file    | Where the country's plan is kept while it is open.       |
| `COUNTRY_PLAN_BAKED`          | `true`                     | Open, Leaf starts only with the whole plan baked in.     |

Without `BACKEND_INTERNAL_TOKEN` the server answers requests but does not read
the credit feed, which is what local development wants. Without `SIERRA_URL` it
does not read the awards feed, and achievement milestones pay nothing. Without
`LEAF_RATES_WEBHOOK_URL` it keeps no rate card in Discord. Without all four
`BACKUP_S3_*` variables, snapshots stay on the machine. Without `PUBLIC_DIR`
there is no `/play` and nothing at `/`; the image sets it.

`PUBLIC_ORIGIN` must be an `http` or `https` origin with nothing after the
host and port, such as `https://leaf.seqwawa.com`; anything else stops the
server at start with an error that names the variable but not its value.

`GAME_SIGN_IN_URL` defaults to the website's sign-in,
`https://api.seqwawa.com/auth/web/start?return_to=`; the game adds its own
address after `return_to=`. `GAME_LEAF_SPENDING` is said by `GET /v1/game/hello`
and lets a game's command take Leaf (see the play service).

## Layout

| Path                  | What it is                                                                    |
| --------------------- | ----------------------------------------------------------------------------- |
| `packages/core`       | The rules of the game as pure functions and types. No I/O.                    |
| `packages/raid`       | The Little Raid's rules, which Leaf and the battler's page share.             |
| `packages/factory`    | The Works' rules on flat data, no screen in them; Leaf and the page use them. |
| `packages/town`       | The town's and the camp's rules and catalogue, and the town's map, as data.   |
| `packages/pulls`      | The pulls' rules: prizes, banners, odds and Seeds.                            |
| `packages/land`       | The country's seeded land and plan, from Outworks.                            |
| `packages/country`    | What joins the land to the Works: the seed, its plan's parts by name.         |
| `apps/api`            | The server, on Effect: the HTTP API, database and feed syncs.                 |
| `apps/api/migrations` | The database schema, as Effect migrations applied in order at start.          |
| `apps/town`           | Guild Town, the browser game's home screen.                                   |
| `apps/works`          | The Works, a game in the town.                                                |
| `apps/battler`        | The Little Raid, a game in the town.                                          |
| `packages/kit`        | What the town and its games share: look, sound and plumbing.                  |
| `packages/figures`    | The raid's figures as pictures, for the raid's page and the town's.           |
| `Dockerfile`          | The production image, with the game's pages built into it.                    |

## How Leaf is earned

sequoia-backend records raids and wars. Its `/internal/player-credits` endpoint
lists who took part in each one. The server reads it on a schedule:

- Every minute it reads the events since its last run, once they are 30 seconds
  old, and records each player's part as an activity together with the Leaf it
  pays. The rates are in `packages/core/src/rules.ts`.
- At minute 17 of every hour it re-reads the last week instead, to pick up
  credits that appear late, such as a war scored afterwards or a name matched
  to a player afterwards.

Each credit carries the backend's event id and the player's UUID, so reading
the same events again pays nothing twice. Nothing that happened before the
first run is ever credited.

A raid pays each member for their share of the party's season rating, which
the backend works out: the rating the guild message reports, divided by the
number of members it names, rounded down. Until 2026-11-19 it gave every member
the whole party's rating; see [Correcting raid shares](#correcting-raid-shares-2026-11-19).

### Achievement milestones

Sierra, in sequoia-backend, runs the guild's achievement ladders and records an
award when a member reaches a milestone. Its `/internal/v1/achievements/awards`
lists them, and the server reads it on the same schedule as the credit feed.

Only what members do for the guild pays: the raid ladders, which count guild
raids, and the guild war ladder. Each tier pays its own amount, from 250 Leaf
for Bronze to 20,000 for Mythril, set in `packages/core/src/rules.ts`.
Profession, role and badge ladders pay nothing. Each award pays once, keyed by
Sierra's award id, and milestones reached before the feed's first run pay
nothing.

## Quests

Every member has three quest slots. The templates and rewards are in
`packages/core/src/rules.ts`.

- **Daily.** One becomes available each UTC day, and up to three bank up, so
  playing every third day loses nothing. Finishing one starts the next banked
  one at once. There are no streaks.
- **Weekly.** One per week, Monday to Monday in UTC. It expires with the week.
- **Timed.** The same quest for the whole guild, open for two hours from 00:00,
  04:00, 08:00, 12:00, 16:00 and 20:00 UTC, so there is a two-hour gap between
  them. It pays more than a daily for less time to do it in. The timed
  templates take turns in a fixed order, so two windows in a row never share one.
  The first window opened at 04:00 UTC on 19 November 2026; none comes before it,
  even for an activity reported late.
- **Repeatable.** Finishing one unlocks the next. Off for now: the default rules
  have no repeatable templates, and the ones open when timed quests began were
  dropped. Nothing counts toward them, even an activity reported late.

A member can **reroll** their daily or weekly: swap the quest in progress for a
different one from the same slot. Each slot's first reroll of the UTC day is
free and each one after costs 100 Leaf (`reroll` in `rules.ts`). The new quest
counts from the moment of the reroll and ends when the old one would have; the
old one's progress is lost, and a raid or war from before the reroll that is
counted late counts toward neither. A rerolled daily is the same banked daily.
Finished quests and timed quests, which the whole guild shares, can't be rerolled.

A quest asks for one or two of these. Most ask for two, raids or wars, as in
"Complete 3 NOL raids or 9 wars", so raiders and warrers can both finish them.
Each keeps its own progress, and whichever is met first finishes the quest. A
war goal asks three wars for each raid the quest is worth, because a war takes
about a third of a raid's time.

| Objective       | Example                    | What counts                                                  |
| --------------- | -------------------------- | ------------------------------------------------------------ |
| `raids`         | "Complete 2 raids"         | Every raid, or only one named raid ("Complete 3 NOL raids"). |
| `wars`          | "Take part in 2 wars"      | Every war the member took part in.                           |
| `season_rating` | "Earn 1,000 season rating" | Each war's season rating, and their share of each raid's.    |

A quest counts the activities the credit sync records, in the same database
transaction that records them, and a finished quest pays its Leaf and XP in
that transaction too. Between activities and rerolls nothing is written: what a
member sees is calculated from their last stored state.

## API

Responses are JSON with `snake_case` fields. Errors are `{ "code", "message" }`,
including 404 `not_found` for a route that does not exist and 500
`internal_error` for a failure nothing expected, which is logged with its
cause. The one exception is a body sent with a `Content-Type` other than JSON,
which gets a plain 415.

A route reads at most 16 KiB of a request's body, and answers a longer one
with 413 `body_too_large` without reading it. The server itself takes no body
over 1 MiB.

Every answer carries `X-Content-Type-Options: nosniff`, so browsers never take
it for another type than the one it was sent as. Every answer but the game's
pages, the JSON, the skins and the streams, also carries
`Content-Security-Policy: default-src 'none'; frame-ancestors 'none'`: a
browser that opens one loads and runs nothing with it, and no page may frame
it (`API_POLICY` in `apps/api/src/http/headers.ts`).

The routes are declared once, as an Effect `HttpApi` in
`apps/api/src/api/api.ts`, with the shape of every answer and error in
`schemas.ts` and `errors.ts` beside it. The server implements that declaration,
and `GET /openapi.json` serves the OpenAPI document generated from it.

| Route                            | What it returns                                            |
| -------------------------------- | ---------------------------------------------------------- |
| `GET /healthz`                   | `{ "status": "ok" }`                                       |
| `GET /v1/rates`                  | What Leaf pays and costs now. Needs no session.            |
| `GET /v1/me`                     | The signed-in member's Leaf, XP and level.                 |
| `GET /v1/me/quests`              | Their quests, banked dailies and recently finished quests. |
| `POST /v1/me/quests/{id}/reroll` | Swaps one of their quests for another.                     |
| `GET /v1/me/events`              | What happened to them recently, oldest first.              |
| `GET /v1/me/events/stream`       | The same events as they happen, as server-sent events.     |
| `GET /openapi.json`              | This API as an OpenAPI document.                           |

The game has routes of its own under `/v1/game/`; see [The game's routes](#the-games-routes).

`GET /v1/rates` is the rate card Leaf keeps in Discord, in the same words, for
seqwawa.com's guide to Leaf: `{ "title", "description", "sections": [{ "name",
"text" }], "changed_at" }`, one section a kind of earning or spending, its
`text` keeping the rate card's Discord `**` bold markers. It is made from the rules
Leaf runs with, so it changes only with a deploy, and may be kept five minutes.

`/v1/me` and `/v1/game` routes take a Sequoia session, the token
sequoia-backend issued, in one of two ways:

- **`Authorization: Bearer`**, as the mod sends the one it already holds for the backend.
- **The website's cookie, `seq_session`**, as a browser sends it. The website
  sets it for the whole `seqwawa.com` domain when a member signs in, so it
  reaches Leaf's own pages too. A request with the cookie whose method is not
  `GET` or `HEAD` must carry an `Origin` header equal to `PUBLIC_ORIGIN`, or it
  gets 403 `bad_origin` and changes nothing: another site can make a browser
  send the cookie, but not with Leaf's origin. Leaf sends no CORS headers, so
  only its own pages can read its answers.

A request with both is let in by its Bearer header when that would let it in on
its own, and is otherwise judged by the cookie alone. Either way, the server
asks sequoia-backend who the session belongs to, and remembers a confirmed
session for a minute (up to 2,000 sessions). `/v1/me` lets in only current
guild members (and website admins), and refuses anyone else with 403
`not_a_member`. `/v1/game` lets in anyone signed in: whoever is neither a
member nor an admin plays as a guest (see [The game's routes](#the-games-routes)).

A request that carries the `seq_session` cookie more than once gets 401
`unauthorized`, Bearer header or not, and the backend is not asked about it. A
browser sends two when another `seqwawa.com` site has set a cookie of that
name beside the website's, which could sign the game in as someone else;
signing in on the website again sets things right.

Each quest in `/v1/me/quests` lists its `goals`, every way to finish it, each
with its own `type`, `raid`, `title`, `progress` and `target`. Its `objective`,
`progress` and `target` repeat the goal nearest to being met, for clients that
show one bar.

Each quest in its `quests` also has `reroll_leaf`: what rerolling it costs now,
0 when it is free, or null when it can't be rerolled.

`POST /v1/me/quests/{id}/reroll`, with the quest's `id` such as `daily:4` and
the body `{ "leaf": n }`, the `reroll_leaf` the member was shown and agreed to
pay, first counts what was just played, as `?sync=1` does, so a quest just
finished is paid rather than swapped. A sync already reading the feed is waited
for, and none writes in between. A raid or war the feed lists only later (the
backend holds a raid back about 100 seconds, and the sync lets it settle 30) still
counts toward the quest that was open when it happened: for 10 minutes after a
reroll (`RerollRules.heldMs`), the quest it replaced takes activities from its own
time, while nothing in its slot has finished since. One that finishes it pays it,
once (`quest:<player>:<slot>:<sequence>`), and undoes the reroll: what the slot's
rerolls from that quest on cost is given back, and the quest the reroll gave
stays only as the next daily while another is banked; otherwise it is withdrawn,
and a weekly finished so keeps its week. Nothing from before a quest began counts
toward it. It answers `{ "leaf", "spent", "quest" }`:
the balance after it, what it cost, and the new quest in the shape `quests`
uses; and beside it, in the header `Leaf-Purse`, Leaf's word on the player's
purse after it, `{ "coins", "leaf", "version" }` as `/v1/game/me` gives them,
for the game's purse to take as newer than anything asked before. A body without a whole `leaf` of 0 or more gets 400 `invalid_cost`. It
refuses with 409 and one of these codes, changing nothing:

- `not_current`: that quest is no longer in its slot. It was finished or
  swapped since, or the same request was sent twice.
- `not_rerollable`: a finished or timed quest.
- `cost_changed`: rerolling it costs something other than `leaf` now, such as
  after another reroll of the slot today. Leaf never charges more, or less,
  than the member agreed to.
- `insufficient_leaf`: the balance doesn't cover the cost.

Its `timed` says when the open timed quest ends (`ends_at`, null between
windows) and when the next one opens (`next_at`).

`GET /v1/me/quests?sync=1` reads the credit feed first, at most once every 15
seconds, so a raid that just finished shows up without waiting for the next
scheduled run. Asked while a sync is reading the feed, it waits for that one.

### The contract clients test against

`contracts/leaf-api-v1.json` holds what the routes above answer for one member
after a day of play: raids, a defence, a war, a milestone, a level, finished
quests and a reroll. `apps/api/test/contract.test.ts` makes those calls on the
real routes and fails when the answers differ from the file, so the file is
always what Leaf sends, including the order of each list.

Clients test against a copy of the file instead of answers written by hand,
which is how the mod once read `GET /v1/me/events`, oldest first, as newest
first. After changing what a route sends:

1. `cd apps/api && WRITE_CONTRACTS=1 bun test test/contract.test.ts` writes it again.
2. Copy it to the mod's `src/test/resources/contracts/leaf-api-v1.json` and run
   the mod's tests, which read it.

CI compares the file with the copy on Sequoia-mod's `main` when a pull request
changes it, and fails while they differ, so merge the mod's copy with or before
the change here.

The game's routes have their own files, `contracts/game/<group>.json`, written
by `apps/api/test/game-contract.test.ts` from one member's day of play with
another member, the same way, a file for each group of routes: the route's
first part after `/v1/game/` (`presence`, `sittings`), and a game's own for
`/v1/game/play/{game}` (`play-raid`, `play-works`), so two changes to different
routes change different files. The game's tests read them as one record
(`contracts/game.ts`). No other repository keeps a copy, so changing them needs
no change elsewhere first: `cd apps/api && WRITE_CONTRACTS=1 bun test
test/game-contract.test.ts` writes them again. They have every answer except
the skin, which is a picture.

sequoia-backend's routes (below) have `contracts/leaf-internal-v1.json`, written
by `apps/api/test/purchases.test.ts` the same way; the backend's tests read its
copy, `src/test/resources/contracts/leaf-internal-v1.json`, so copy it there
when it changes.

### sequoia-backend's routes: tome, aspect and LE requests

Members buy tome and aspect requests, and LE (liquid emeralds, which the staff
pay out by hand in game), with Leaf in the guild's request channel (and on the
website and at the town's Treasury). sequoia-backend runs those queues and sets
their price; Leaf keeps the Leaf. These routes, under `/internal/v1`, are for the backend
alone: they take the internal token the two already share
(`BACKEND_INTERNAL_TOKEN`, the backend's `APP_INTERNAL_API_TOKEN`) as
`Authorization: Bearer`, and only from the server's private network
(`http://sequoia-leaf:3000`): a request that came through the public proxy, which
always adds `X-Forwarded-For`, gets 401 `unauthorized`, token or not.

| Route                                    | What it does                                                   |
| ---------------------------------------- | -------------------------------------------------------------- |
| `GET /internal/v1/players/{player}/leaf` | `{ "player_id", "balance" }`: a member's Leaf, 0 for none yet. |
| `PUT /internal/v1/purchases/{key}`       | Buys a request: `{ "player_id", "kind", "leaf" }`.             |
| `DELETE /internal/v1/purchases/{key}`    | Cancels one: refunds it if paid, and keeps it from being paid. |

- **Buying** takes `kind` `tome`, `aspect` or `le` and its price in Leaf (for
  LE, the backend works it out from how many), and answers
  `{ "key", "status": "paid", "balance" }` with the balance after it. The key is
  the backend's own (1 to 100 letters, digits and `_ . : -`), one per request,
  and makes the purchase happen once: sent again, it answers as before and
  charges nothing. It is one `request` spend in the ledger, keyed
  `purchase:<key>`, with "Tome request", "Aspect request" or "LE payout" as its memo. 409
  `insufficient_leaf` when the balance does not cover it, `key_in_use` when the
  key was used for another purchase (another player, kind or price), and
  `purchase_cancelled` when it was cancelled; 400 `invalid_purchase` or
  `invalid_key`. Nothing is charged with any of them.
- **Cancelling** a paid purchase reverses its spend (`refunded`), as an entry
  keyed `purchase-refund:<key>`, which no purchase's key can take: staff denied
  the request, or the backend could not record it. A key never paid is kept
  from ever being paid (`cancelled`, in `cancelled_purchases`): the backend
  cancels a purchase whose answer it did not hear, so one that reaches Leaf late
  is refused, not charged. Cancelling again changes nothing.

### Events

An event is something a client would want to show when it happens. Each one is
written in the same transaction as the change it reports, and has an id that
only grows.

| Type               | When                                       | `data`                                                                                       |
| ------------------ | ------------------------------------------ | -------------------------------------------------------------------------------------------- |
| `leaf_earned`      | A raid or war paid Leaf.                   | `source`, `leaf`, `xp`, `detail`, `occurred_at`, and for a war `in_claim`                    |
| `quest_completed`  | A quest finished and paid.                 | `quest`, in the shape `/v1/me/quests` uses                                                   |
| `quest_rerolled`   | The member swapped a quest.                | `replaced` and `quest`, the old and the new, and `leaf`, what it cost                        |
| `level_up`         | XP reached a new level.                    | `level`, and `leaf`, what the levels reached paid                                            |
| `achievement_paid` | A milestone paid Leaf.                     | `award_id`, `ladder`, `milestone`, `tier`, `threshold`, `label`, `leaf`, `xp`, `earned_at`   |
| `camp_liked`       | Somebody liked their camp.                 | `by`, `{ "id", "username" }`, the first time that person ever liked it                       |
| `held_taken`       | Somebody took a place they held this week. | `game`, `slot` (the raid's `deep:<room>`, counting from 0), and `by`, `{ "id", "username" }` |

`detail` is the raid's name or the territory fought over. `occurred_at` is when
the raid or war was played, which can be well before the event: a credit that
appears late is paid, and reported, when it appears. `in_claim` is `true` for a
war over a territory in Sequoia's claim, a defence, which pays twice as much per
war point; `false` for an FFA war or a snipe; and left out when the backend
could not tell.

`GET /v1/me/events` answers `{ "events": [{ "id", "type", "created_at", "data" }] }`,
oldest first. With `?after=<id>` it lists up to 100 events after that id; without,
the newest 50. Ids only grow, so a client that orders events itself should order
them by id.

`GET /v1/me/events/stream` is a server-sent event stream. Every message has
the event's id as `id`, its type as `event`, and the same JSON object as above
as `data`. To show a pop-up when a quest completes, keep this stream open and
react to `quest_completed`.

- A client that sends no position gets only what happens from then on.
- The stream opens with a frame that has only an `id`, the position it starts
  from, so a client whose stream ends before any event arrives still knows
  where to resume.
- A client that reconnects sends the last id it saw as the `Last-Event-ID`
  header, or as `?after=<id>`, and first gets everything it missed. Browsers'
  `EventSource` does this by itself.
- The server closes a stream after 15 minutes. Reconnect the same way; this is
  when the session is checked again.
- A member may have six streams open at once, this one and the guild's
  (below) together. Opening a seventh closes their oldest.
- A stream carries a comment line every 20 seconds to keep the connection
  open. Ignore lines that start with `:`.

Every open stream is fed by a look at the events table every two seconds while
any is open, not one each: one look for members' own events, and one for the
guild's, which names whom each is of before its streams hear it, so a member's
own event never waits on a name. Each new event is read once and its frame made
once, and sent to the streams it belongs to. A stream with 32 looks' events
waiting to be sent, its client reading too slowly, is ended once it has sent
them; it reconnects, and reads the rest from where it got to. A look that fails
is logged and made again from where the last one ended. A stream ends as soon as
its events end or fail, so its client reconnects at once. A reconnecting stream
reads what it missed itself, then joins the look, and sends each event once.

### The game's routes

| Route                                   | What it returns                                                        |
| --------------------------------------- | ---------------------------------------------------------------------- |
| `GET /v1/game/hello`                    | Where to sign in, and whether Leaf may be spent. Needs no session.     |
| `GET /v1/game/me`                       | The player, their rank, Leaf, XP, level, newest event's id and Coins.  |
| `GET /v1/game/skins/{uuid}`             | A player's skin sheet, as a PNG.                                       |
| `GET /v1/game/guild/events`             | What happened across the guild, oldest first.                          |
| `GET /v1/game/guild/events/stream`      | The same as it happens, as server-sent events.                         |
| `PUT /v1/game/presence`                 | Says where in the game the player is; lists who is there and resting.  |
| `GET /v1/game/presence`                 | The same lists, saying nothing: for a page in a live room.             |
| `GET /v1/game/admin/activity`           | For the staff alone: who played, when, where and for how long.         |
| `POST /v1/game/admin/grants`            | For the staff alone: gives a player a pull prize, as a pull would.     |
| `GET /v1/game/play/{game}`              | The player's state in a game Leaf plays, as their page is shown it.    |
| `POST /v1/game/play/{game}`             | Does a batch of commands in that game, and answers what each did.      |
| `GET /v1/game/play/{game}/standings`    | The game's board: the twenty highest, and the player's own place.      |
| `GET /v1/game/raid/depths/{way}/{span}` | An endless raid board: the twenty deepest, and the player's own place. |
| `GET /v1/game/raid/held`                | The rooms of the Deep Woods the player holds this week.                |
| `GET /v1/game/tally/{board}/{period}`   | A board of the Tally: its top ten, and the player's own place.         |
| `GET /v1/game/camps`                    | Every camp: whose, the things set out, its likes, the player's own.    |
| `GET /v1/game/camps/visitors`           | Who likes the player's camp, and who stayed in it this week.           |
| `PUT /v1/game/camps/{player}/like`      | Likes their camp; `DELETE` takes the like back.                        |
| `GET /v1/game/banners`                  | Every pull banner, its dates, and its headliner's id and name.         |
| `GET /v1/game/requests`                 | The Treasury's aspect and tome requests: their price, or why not.      |
| `POST /v1/game/requests`                | Buys one with Leaf, through the backend.                               |

| Route                                 | What it returns                                                       |
| ------------------------------------- | --------------------------------------------------------------------- |
| `GET /v1/game/hello`                  | Where to sign in, and whether Leaf may be spent. Needs no session.    |
| `GET /v1/game/me`                     | The player, their rank, Leaf, XP, level, newest event's id and Coins. |
| `PUT /v1/game/me/leaf-role`           | Gives the player the Leaf role in Sequoia's Discord.                  |
| `DELETE /v1/game/me/leaf-role`        | Takes the Leaf role away, and Leaf does not give it back.             |
| `GET /v1/game/skins/{uuid}`           | A player's skin sheet, as a PNG.                                      |
| `GET /v1/game/guild/events`           | What happened across the guild, oldest first.                         |
| `GET /v1/game/guild/events/stream`    | The same as it happens, as server-sent events.                        |
| `PUT /v1/game/presence`               | Says where in the game the player is; lists who is there and resting. |
| `GET /v1/game/presence`               | The same lists, saying nothing: for a page in a live room.            |
| `GET /v1/game/admin/activity`         | For the staff alone: who played, when, where and for how long.        |
| `POST /v1/game/admin/grants`          | For the staff alone: gives a player a pull prize, as a pull would.    |
| `GET /v1/game/play/{game}`            | The player's state in a game Leaf plays, as their page is shown it.   |
| `POST /v1/game/play/{game}`           | Does a batch of commands in that game, and answers what each did.     |
| `GET /v1/game/play/{game}/standings`  | The game's board: the twenty highest, and the player's own place.     |
| `GET /v1/game/sittings`               | The raid's tables open to sit at, and the player's own.               |
| `POST /v1/game/sittings`              | Opens a table of the raid, with the player sat at it.                 |
| `GET /v1/game/sittings/{id}`          | A table as the player is shown it, or unchanged since their `rev`.    |
| `POST /v1/game/sittings/{id}`         | Does a batch of commands at a table, and answers what each did.       |
| `GET /v1/game/sittings/record`        | The player's tables finished, won, and finished in the first four.    |
| `GET /v1/game/tally/{board}/{period}` | A board of the Tally: its top ten, and the player's own place.        |
| `GET /v1/game/camps`                  | Every camp: whose, the things set out, its likes, the player's own.   |
| `GET /v1/game/camps/visitors`         | Who likes the player's camp, and who stayed in it this week.          |
| `PUT /v1/game/camps/{player}/like`    | Likes their camp; `DELETE` takes the like back.                       |
| `GET /v1/game/banners`                | Every pull banner, its dates, and its headliner's id and name.        |
| `GET /v1/game/requests`               | The Treasury's aspect and tome requests: their price, or why not.     |
| `POST /v1/game/requests`              | Buys one with Leaf, through the backend.                              |

Every one but `hello` takes a session, as above, and lets in anyone signed in,
member of the guild or not. Someone who is neither a member nor a website admin
plays as a **guest**: they have games and presence like a member, and their Leaf
(what they earned as a member, or the staff gave them) to spend on anything that
is for everyone, but no XP, quests or news, and the guild's events (and their
stream) refuse them with 403 `members_only`. A guest with a Minecraft account
has its skin, as a member does; one who came with Discord alone has no Minecraft
account, so no skin (see Skins). The mod's routes, `/v1/me` and those under it,
still let in only members.

**Signed in with Discord alone.** Leaf signs a Discord account in itself, with a
session of its own (`__Host-leaf_session`): on the website when the backend has
no Minecraft account linked to it (`/v1/game/sign-in`), and in a Discord call,
where there is no website session (`/v1/activity/sign-in`). It plays as the
player the Discord account signs in as (`Logins`). One Leaf does not know yet,
whose member has no Minecraft account Leaf knows, gets a player of its own: a
guest, with no rank to ask for and no skin. So Leaf asks the backend which
Minecraft account the Discord account's member plays on,
`GET /internal/leaf/discord-accounts/{discord_id}` with its internal token: at
each sign-in in a call, and, at most once a minute, for a session whose player
has no Minecraft account. It answers `{ "minecraft_uuid", "minecraft_username",
"guild_rank", "website_admin", "sequoia_member" }` for the member's primary
account, or 404 for none. When it names one, the Discord account signs in as
that account's player from then on, linked or taken in as a website session of
the account would make it (see One person, two players), with its name, rank and
skin. A 404, a backend from before the route, or no answer changes nothing: they
play on as a guest of their own. `/v1/game/me`'s `ask_link` is true for any
player signed in so with no Minecraft account linked, member of the guild or
not, and the game asks them to link one and says why. In a call, its button
opens the guild's sign-in in their browser, outside Discord.

The Treasury's routes ask sequoia-backend's reward queue (`/api/reward-queue`) as
the member, with their own session and the website's mod version. A guest gets
403 `members_only` and the backend is not asked. `GET /v1/game/requests` answers
`{ "aspect": { "price", "why_not" }, "tome": { ... }, "le": { "price", "minimum", "why_not" } }`,
`why_not` null when the member may buy it now. `le` is there only when the
backend sells LE (a backend from before LE does not say): its `price` is Leaf for
1 LE and `minimum` the fewest LE it sells, and its `why_not` says so when the
member's Leaf does not cover the minimum. The backend refusing them answers 409
`request_refused`, and the backend not answering 503 `requests_unavailable`.
`POST /v1/game/requests` takes `{ "type": "aspect" }`, `{ "type": "tome", "reason" }`
(1 to 1,000 characters) or `{ "type": "le", "amount" }` (whole LE, 1 or more;
the backend refuses fewer than its minimum, in its words) and answers
`{ "type", "position", "leaf_paid", "leaf" }`, with
Leaf's word on the purse beside it in the header `Leaf-Purse`, as a reroll's;
the backend charges the member through `PUT /internal/v1/purchases/{key}` before it
answers. Refused, it answers 409 `request_refused` with the backend's reason and
nothing taken. With no answer that says, 504 `request_unknown`: it may have been
made, and is not to be sent again. Leaf waits 30 seconds for it.

`GET /v1/game/hello` answers `{ "sign_in", "leaf_spending", "country" }`:
`GAME_SIGN_IN_URL`, `GAME_LEAF_SPENDING` and `COUNTRY_OPEN`. A page that gets it
knows it is on a live server, and whether the country is open: every page asks
it once as it opens, so the Works offers a home without asking anything more of
anybody while the country is shut.

`GET /v1/game/me` answers `{ "player": { "id", "username" }, "rank", "guest",
"leaf", "xp", "level", "event_cursor", "coins", "version" }`. `rank` is the member's guild rank as
the guild writes it, such as `Captain`, or null for a guest or a website admin
who is not in the guild. `level` is as `/v1/me` has it. `event_cursor` is the id
of the member's newest event, 0 when they have none, from which to read
`/v1/me/events?after=` on their next visit. For a guest, `guest` is true,
`xp` is 0, `level` is a new member's and `event_cursor` is 0, and nothing is
read from their events. `coins` is the player's Coins, guest or member (see
[The play service](#the-play-service)): the welcome, 300, for a player with no
account yet. `coins`, `leaf` and `version` are read in one statement, and the
route writes nothing: `version` is the player's newest entry in each ledger,
added, so of two answers the one with the higher version is the newer. Every
answer of the play service carries the same three as `purse`.

**The Leaf role.** Leaf's Discord bot (`LEAF_ACTIVITY_BOT_TOKEN`) gives every Leaf
player, anyone with a Discord account Leaf signs in, the role `LEAF_ROLE_ID` in
the server `LEAF_ROLE_GUILD_ID` (Sequoia's, by default), unless they said no.
`/v1/game/me` has their switch as `leaf_role`, `on` or `off`, or null when Leaf
knows no Discord account of theirs; `PUT` and `DELETE /v1/game/me/leaf-role` set
it. The sign-in card's switch says no with `role=0` on `/v1/game/sign-in`. A
job each minute gives or takes the role wherever Discord is not yet as chosen,
and changes nothing Leaf already did, so a role taken away by hand stays away.
The bot's message (`apps/api/scripts/leaf-role-message.ts`) has Play Leaf, Get
the role and Remove the role buttons, and `/leaf` opens Leaf's Activity where it
is used; Leaf hears both on the bot's gateway session. `/leaf` is a slash
command of its own: the Activity's entry point command (`launch`) shows only in
Discord's App Launcher, never in the `/` menu. Each launch is logged
(`discord_launch`: Discord's answer, where it was asked, through which install);
should Discord refuse to open Leaf there, the player is told so. After `/leaf`, Leaf
posts an invitation in the channel (Leaf's icon, "<who> is playing Leaf.", a
mention that pings nobody) with Play, which opens Leaf for whoever presses it.
Discord posts its own invitation only for its entry point command, which shows
in `/` only for players who added Leaf to their own apps.

**The old saves.** Before the games were Leaf's, each page kept its game in
the browser and copied it to a save per slot (`saves`, with earlier copies in
`save_history`). No route reads or writes them any more; the tables stay for
bringing the last of them over (see [Moving over](#moving-over)), and a later
migration drops them.

**Skins.** `GET /v1/game/skins/{uuid}` takes a player's id with or without
dashes, or gets 400 `invalid_uuid`, and serves the skin of the Minecraft account
their name and skin come from (`Logins`). It serves only the skins of players Leaf
knows: the player asking, anyone with an account in the ledger, and anyone
whose game said where they were in the last day, guests too (see Presence). Any other
player gets 404 `no_skin`, and Mojang is not asked about them. So does a player
who came with Discord alone and has no Minecraft account linked: Mojang has no
skin of theirs.

Leaf asks Mojang's session server for the player's profile and fetches the
skin it names, but only from `textures.minecraft.net/texture/<hex>`, over HTTPS
(Mojang writes these addresses with `http:`). Each request to Mojang has five
seconds. A skin must be a PNG of at most 64 KiB whose header says it is 64 by
64 pixels, or 64 by 32 as older skins are; Leaf keeps and serves its bytes up
to the end of its last chunk, and nothing after them. Requests for one player
that arrive together share one fetch.

Leaf keeps the skin in the database for a day; when Mojang can't be reached,
it serves the one it kept, however old. A player in a default skin, one Mojang
does not know, or one whose skin Leaf has never been able to get gets 404
`no_skin`. After Mojang had no skin for a player, or could not be asked, Leaf
does not ask about them again for an hour. Each time Leaf keeps a new skin, it
removes those nobody asked for in 30 days. A skin is sent with
`Cache-Control: private, max-age=86400`.

**The guild's events** are the events above of every member, read from the
same table, of three types only, with what they paid cut out:

| Type               | `data`                                                     |
| ------------------ | ---------------------------------------------------------- |
| `leaf_earned`      | `source`, `detail`, `occurred_at`, and `in_claim` if known |
| `level_up`         | `level`                                                    |
| `achievement_paid` | `label`, `tier`                                            |

Each is `{ "id", "type", "created_at", "player": { "id", "username" }, "data" }`.
`GET /v1/game/guild/events` lists the newest 50, or with `?after=<id>` up to 200
after that id. With the newest 50 come two things the town shows that no list of
events can say, as of the same moment: `today`, `{ "from", "raids", "wars" }`,
how many raids and wars the guild finished in the UTC day that began at `from`,
by when each happened, each once however many members it paid; and `last_war`,
`{ "territory", "occurred_at" }`, the last territory fought at by when the war
happened (of two at one moment, the one whose name sorts later), or null. Both
count only what Leaf paid for, which is what the events tell of. The stream behaves exactly as the member's own does, from where
it starts to when it closes, and counts toward the same six, and is fed by the
guild's look at the database.
Raid party members' events share a `detail` and an `occurred_at`.

A member's name is the one the backend gave when they last opened
`/v1/game/me` as a member, or else the one Mojang gives. Leaf asks Mojang only about
players it knows, as for skins. It keeps the names it learns, and each time it
learns a new one, removes those nobody asked for in 30 days. An event whose
member no one can name yet, because Mojang can't be reached, is left out.

**Presence.** `PUT /v1/game/presence` takes `{ "place", "stay", "device" }`:
`place` is one of `town`, `camp`, `works`, `table` and `grove`; `stay`, true or false and
optional, says whether the player's character may stay in town, dozing, for a
day after they go (the town's page says it, from its own state; left out, it is
as it was, and on for a player Leaf has never been told about); and `device`, `phone` or `desktop` and
optional, is what the page is on, by its window's width when it signed in
(under 700 CSS pixels is a phone), for the staff's record of who played.
Anything else gets 400 `invalid_place`. It is a
visit's call (see [Who played](#who-played-the-staffs-view)): where a player is
is their newest visit, one record, and nothing else. `stay` is kept with the
player (`players_seen.stay`). It answers `{ "at", "present": [...], "resting":
[...], "gone": [...] }`, `at` Leaf's clock as the lists were made (of two, the
later is newer), each entry `{ "id", "username", "place", "guest", "seen_at" }`:
`present` is the 50 heard of most recently of everyone whose newest visit is
open and was heard of in the last 90 seconds (`VISIT_RULES.silentMs`), the
player included, in name order, each with `since` (when their visit there
began), `live` (whether a live room of the place has them, the town's or a
camp's, where the others in it see them and Leaf hears what they do; false
where only their page says they are there) and `acted_at` (when they last did
something, which only ever moves forward, whichever Leaf writes it; null for
not since Leaf began hearing); `resting` is the rest of
those whose newest visit was heard of in the last day (closed, or silent),
whose `stay` is true, newest first, at most 24, and `gone`
the same of those whose `stay` is false: of each, `seen_at` is when they left.
Each list says what Leaf knows and a page shows it as it is: nobody is in two
lists, and a page works nothing out from who is in its own room and who is not. All of it is read in one statement,
from each player's newest visit, which the database keeps, one row a player
(`last_visits`), as visits are written. The lists are read at most once a second
for everybody who asks, and again at once after this Leaf writes a change to
them (somebody comes, goes, moves, comes into a live room or is no longer in one,
says otherwise about staying, goes silent, or is back from being away); so a time that changes without a change, when
somebody here was last heard of or last did something, may be a second old. A
player in one of Live's rooms of the game's places (the town) is there by Live
itself, as if their game had said so (below). Word of a player older than the
last Leaf heard of them, such as a room's written late, moves them nowhere, and
opens no visit after they left.
`GET /v1/game/presence` answers the same lists and writes nothing, for a page in
one of Live's rooms, which is told the lists whenever they change (`about`,
below) and asks only when it comes into the room.

### The play service

Leaf owns the state of the games played on it (`apps/api/src/play`): a
player's page holds a copy to draw from and sends commands, and Leaf checks
each with the game's own rules, applies it, stores the result and answers with
what happened. A game's rules are a pure package that Leaf and the page both
import, and hand Leaf one `Game` (`packages/core/src/play.ts`): a new
player's state, the state brought to Leaf's clock, one command done or
refused, what the page is shown of a state (nothing that tells the future),
and the state as stored text. Time is Leaf's, and so are the dice: each call
gets a fresh number from the machine's secure randomness (`Ctx.seed`), which
the game stirs into the stream its state keeps; the stream is never shown.
The games on it now: `raid`, The Little Raid (`packages/raid`), `works`, the Works (`packages/factory`), and
`pulls` (`packages/pulls`).

- `GET /v1/game/play/{game}` answers `{ "rev", "now", "state", "purse", "rules", "on" }`:
  how many batches have changed the state, Leaf's clock, the game's view of it,
  the caller's `{ "coins", "leaf", "version" }` as `/v1/game/me` has them (a
  batch's, as its transaction left them), so a page never asks for them again
  after a command, and the version of the game's rules Leaf plays it by (core's
  `rulesVersion`: a hash of each module the game's `Game` runs, followed by
  the names it needs through core's index to the modules that make them, made
  by a macro, `packages/core/build/rules.ts`, as Leaf starts and as a page is
  built; a change to a module no game runs, such as the live wire, changes no
  version). A page built with other rules loads again rather than show what
  Leaf does not do. `on` is what the page plays on: the land the state stands
  on and the `rev` it was set on it at (a Works yard on a site: its land
  record's id and the `rev` of the home's take or move, `play_state.placed`),
  or null for nothing in particular (every state of the other games, a yard
  on the guild land, and in a visit).
  Every answer below has the same six, a batch's `results` beside them. A
  player with no state yet gets a new one (and, if they have no Coins account
  yet, the welcome). Nothing is ever read from the old saves. `?differs=<tick>`
  is from a page that found its own copy not to be Leaf's state at that tick;
  Leaf logs it, with whose and which game.
- `POST /v1/game/play/{game}` takes `{ "player", "on", "commands": [{ "id", ... }] }`:
  `player` is the id the page believes it is (409 `not_you`, nothing done, when
  it is not the session's player, as for a page left open after someone else
  signed in; the kit's play client then sends nothing more and loads the page
  again); `on` is what the page played on as it sent them, as Leaf's last
  answer read to it said (409 `moved`, none of the batch done, when it is not
  what the state stands on now: a page from before a home was taken or moved
  from another, whose tiles are other ground; the kit answers everything it
  holds `moved`, sends none of it again, and the page reads the state again).
  A page from before pages named it sends no `on`: its batch is done as before
  while the state stands on nothing in particular, and once it stands on a
  site none of it is done, answered as a read, on which the page takes the
  state and, on another land, loads again. The commands are at most 128 (a page puts at most 32 in a batch;
  going away, it sends everything Leaf has not answered in one request, since
  two could arrive in either order), each with an id the page made (up to 64
  letters, digits and `_ . : -`),
  unique in the batch, and answers `{ "rev", "now", "results", "state" }`:
  for each command in order `{ "id", "notes" }` (the game's own notes of what
  happened) or `{ "id", "refused": "<code>" }`, and the state after them all;
  or, for a game whose page keeps a copy with the same rules (the Works),
  the game's short answer instead (`Game.answer`: for the Works, Leaf's tick,
  and the yard's tick, check and the orders hung that do not count yet after
  the batch).
  One refused does not stop the rest. The whole batch is kept in one
  transaction: the state brought to now with each command done, the Coins each
  paid or took, what each logged and each command's answer, written together;
  a failure anywhere leaves nothing of it. A command whose id is
  among the player's newest 256 to the game answers what it answered then
  (its notes or its refusal, with the state, or short answer, as it stands now) and changes
  nothing, so a page that lost an answer sends the batch again safely. `rev`
  goes up by one with each batch that changed anything, Leaf's own tending
  (below) among them.
- 404 `no_such_game` for a game Leaf does not play; 400 `invalid_command` for a
  body that is not commands, more than 128, a missing or repeated id, or a
  command that is not one of the game's (nothing is done); 413 as elsewhere;
  429 `slow_down` for a batch that would take one player past 10 batches a
  second (bursts of 20) or 10 commands a second (bursts of 40), across all
  games: it is refused whole, and nothing is done. A command answered before
  counts for nothing of that.
- A command's Coins are worked out in order, starting from the balance: each
  change it pays or takes is added in turn, and if the balance would go below
  nothing at any point the command is refused with `not_enough_coins` and
  nothing of it is kept. So a command may pay something in and then take a
  price from it (the Works pays its till in before taking a price).
- Play pays a player at most 5,000 Coins in any hour and 20,000 in a UTC day
  (`EARNINGS` in core), whatever the games, the pages' route below included.
  Past that a command that pays is done all the same and pays only what is
  left, so nobody is stopped mid-game and playing faster than a person can
  earns nothing more. The welcome and Coins brought over do not count, and
  neither does a change a game marks `free` (`CoinChange.free`): Coins given
  back for something paid for, or paid by Leaf's own clock, such as the Works'
  till. Such a change is paid whole and uses none of what may still be earned;
  its entry has `earned` 0.
- A command may take Leaf (`Done.leaf`: a whole number above 0, what it was
  for, and a key unique among the game's spends for the player); no game pays
  Leaf in. Each spend says who may make it (`LeafSpend.for`): `everyone`, or
  `members` only. While `GAME_LEAF_SPENDING` is off, such a command is refused
  with `leaf_closed`; for a guest when one of its spends is for `members`, with
  `members_only`; when its spends come to more than the ledger's balance, with
  `not_enough_leaf`. Otherwise each spend is posted to the ledger
  in the batch's transaction, as a `spend` on the `shop` sink keyed
  `play:<game>:<player>:<born>:<key>` (`<born>`, below) with what it was for
  as its memo, and logged as
  `leaf_spent` for the staff's report. A key the ledger has seen is not taken
  again, and the command stands. A spend earns no XP and uses none of the
  Coins' room. The raid's `buyLook` and the pulls' `pull` take Leaf, both for
  everyone.
- A command may leave pieces of the player's for other players to meet
  (`Done.keep`: a slot and its data), such as the board a member fought a
  sparring room of the raid with (`board:<trail>:<room>`). Each is kept in the
  batch's transaction if the command is done, one for each player, game and
  slot, the newest over the older (`play_kept`). A slot is up to 64 small
  letters, digits and `_ . : -` (core's `SLOT`), and a piece at most 16 KiB of
  JSON (`KEPT_BYTES`): one past either is not kept, Leaf logs a warning with
  the game and the slot, and the command and the batch stand. No route serves
  a piece: it reaches another player only as what their game makes of it, but
  for the raid's endless boards (below).
- A piece may hold its slot (`Kept.held`): the slot then has one piece, its
  holder's, the player who left one there last. Keeping it lets go of everybody
  else's there, and a player whose piece was left this week (from Monday 00:00
  UTC) gets a `held_taken` event, once. A command that meets a held slot
  (`Meeting.held`) is given its holder this week, the caller too, and nothing
  when nobody left one there this week. The raid's Deep Woods hold their
  sparring rooms from the sixteenth so (`deep:<room>`).
- Before a command is tried, Leaf asks the game what slot it meets
  (`Game.meets`), and gives it one piece another player left there
  (`Ctx.met`): of those not the caller's own, in the order of their players'
  ids, the one at the command's dice, counted round; with whose it is, their
  name as the boards show it, and how many there are (`of`). With none,
  nothing is given. The raid's `take` into a sparring room meets the boards
  other members fought it with.
- A stored state that does not read (a rules change that forgot an older
  version, say) answers both routes 409 `state_unreadable`: nothing is done,
  the state is kept as it is, and Leaf logs the player and the game. The page
  shows the kit's card for it and sends nothing more.
- A game may have a board (`Game.standing`: a whole number players are listed
  by, and a few more shown beside it; the Works' is the Coins a yard has ever
  earned, and its story orders done; the Little Raid's, the different bosses
  beaten, every trail together, reached as the last of their trophies was
  first won). A batch that changed the state writes where
  it stands in the same transaction. `GET /v1/game/play/{game}/standings`
  answers `{ "top": [{ "place", "id", "name", "guest", "score", "also", "you" }], "you" }`:
  the twenty highest scores above 0, a tie going to whoever reached it first;
  `place` is how many score higher, and one; names as the guild's news has
  them ("Someone" for one Leaf has none for); the outer `you` is the caller's
  own `{ "place", "score", "also" }`, or null before they score. Empty for a
  game with no board.
- The Little Raid's endless runs leave each member's deepest room won in a way
  for its boards (`depth:<way>:ever` and `depth:<way>:week`, `{ "room" }`, the
  room counting from 1, when it is won deeper). `GET
/v1/game/raid/depths/{way}/{span}` (`way` `wilds` or `deep`, `span` `ever` or
  `week`, the week from Monday 00:00 UTC) answers `{ "top": [{ "place", "id",
"name", "room", "at", "you" }], "you" }`: the twenty deepest, a tie going to
  whoever won it first (`at`); `place` is how many won deeper or as deep sooner,
  and one; the outer `you` is the caller's own `{ "place", "room", "at" }`, or
  null. `GET /v1/game/raid/held` answers `{ "rooms" }`: the rooms of the Deep
  Woods the caller holds this week, counting from 1. A guest leaves nothing.
- `GET /v1/game/play/{game}/of/{player}` answers `{ "rev", "now", "state" }`
  as the owner's own read does, with what a visitor is given of somebody's
  state (`Game.visit`; the Works gives a visitor the yard as its owner's page
  is given it; the town, what stands in the camp and who lives there, worked
  out from the whole camp, and none of the owner's own). 404 `nothing_to_visit`
  for a game that cannot be visited or a player with nothing there; it takes one of the visitor's batches of the
  allowance. Nothing of the visitor's is written, and the state run on is kept
  as after any job. The Works gives a visitor no name its owner gave a blueprint: each is called by
  its place, in the yard and in each command the visitor is told. A visitor sends no commands: a batch is always the
  caller's own state.
- For a game whose visitor's page runs the same rules on a copy (`Game.echo`:
  the Works), everybody in the state's visit room (Live's `visit:<game>:<player>`,
  below) is told each batch once it is kept, as the live wire's `did`: each
  command done, in order, as the game echoes it (the Works: as its page writes
  it, with the tick Leaf did it at), the stored `rev` after the batch, and the
  batch's short answer. A command refused, or answered from before, is not
  told. A copy that does each at its tick is the state Leaf has, and the
  answer's check says so. With nobody in the room nothing is made for it.
- A batch with a command that is not a chore (`Game.chore`: one the page
  sends by itself, the town's `here`, the Works' `collect`, and a Works
  hand-over its page marks as its own, `auto`, which the rules refuse
  `locked` on a yard that has not studied the order clerk, tier 8 research)
  is the player doing something, done or refused, for their time (below).
  `GET /v1/game/people/{player}` answers `{ "id", "name", "games", "played",
"afk" }`: for each game they stand in or have been in a second, `played`
  and `afk` in whole seconds (from their visits, below), `spent` (the Coins
  its commands have taken from them, from the Coins ledger) and, with a
  standing, its `place`, `score` and `also`; and `played` and `afk` for all
  games together.

Tables (migration 17): `play_state` (a player's state in a game, with its
`rev`; 0 is a state nothing has been done to), `play_commands` (each command's
id, the `rev` it led to and its notes or refusal, never the state; only each
player's newest 256 to a game are kept, the older removed once a batch),
`coins` and `coin_entries`, and `command_days` (each
player's commands done and refused, by the UTC day). What commands log goes to
`activity`, which migration 16 made for the staff's report. Migration 18 gave
`coin_entries` `earned`, 1 for an entry weighed against what a player may earn
and 0 for one that is not. Migration 19 made `standings`, where each player's
state in a game with a board stands; its `updated_at` is when the score was
last reached. Migration 42 gave `play_state` `stood`, the `rev` its standing
was worked out from, which a batch writes with the state. Every minute, from
a minute after it starts, Leaf works out again where each state stands whose
`stood` is not its `rev` (`restand.ts`): a game's standing that came to count
differently (migration 42 has every Little Raid table written so, since its
standing summed each trail's bosses), a state a tool wrote, or one a Leaf from
before, beside it in a deploy, wrote without it; a batch that changes such a
state first does the same, and then writes its own. Only a standing that is
there is put right: a state that stands nowhere (one nothing was done to, moved
to another player as it was made) stays so. Put right, a standing was reached
no later than its `updated_at` says, and for a score that counts awards
(`Standing.counts`: the Little Raid's trophies), when the last of them was
first won (`awards.at`), if Leaf kept that of each since the state was made
(`born`). Awards are kept from migration 21 (22 November 2026): one won before
was kept at its state's next change, later than it was won, which the stored
time bounds; a state not changed since may have one with no time, and keeps the
time stored. Moving a player's state to another (linking an account) keeps
`stood` as it was, at the new `rev`. Migration 23 made `played`: each
player's time in each game, in milliseconds, and when Leaf last heard from them
there (`seen_at`). Migration 24 gave `play_state` `guest`, whether the player was a guest when it was last
written (a state from before took it from where it stands, or else from the
player as last seen), which whatever Leaf writes of it while they are away says
too. Migration 26 made `play_kept` (a piece in each `player_id`, `game` and
`slot`, its `data` as JSON) and gave each member who had pulled their `have`,
from their stored pulls; migration 43 let those go again, since nothing read
them, and indexed `play_kept` by `game` and `slot`, for meeting. Migration 27 gave `played` time AFK, as pages said
it; migration 28 put `time_in` in its place, counted from visits (below), and
removed it.

**Coins** are a ledger like Leaf: a balance per player, changed only by an
entry, each keyed by the fact it records (`<game>:<player>:<born>:<key>` for a
game's, such as `raid:<player>:1795608000000:run:7`) so that it is never made
twice. A game's key often counts something kept in its state, which starts
again in a state made again (the staff taking away one that will not read), so
`<born>`, when the state's row was made (`play_state.born`), goes before it; a
state made before Leaf kept that (`born` 0) keeps its keys as they were,
`<game>:<player>:<key>`. A
trigger applies each entry to its balance, which can never go below zero, and
entries are never changed or removed. A new player's account opens with 300,
as one entry keyed `welcome:<player>`, as their first state is made. The
welcome is theirs from the first moment: a player with no account yet (a state
written in by a tool, or kept before Leaf opened accounts with states) holds
300, both on the page and when a command is weighed, and their first entry,
whether it takes Coins or pays them in, opens the account with the welcome
before it (`Coins.balance` is the one reading). They are the only Coins there
are: every page shows the ledger's number, and the browser keeps none.

**Activity.** What a game's commands log (a raid begun, a room won or lost, a
raid ended and what it paid) is written to `activity` (`player_id`, `at`,
`game`, `kind`, `data` as JSON) in the same transaction: up to 1,000 of a
player's a UTC day (past that they are not logged, and the play goes on), and
kept 180 days, older rows being removed as new ones are written. So is the
count of the batch's commands done and refused, in `command_days`. Both are
for the staff's report (see [Who played](#who-played-the-staffs-view)).

**Raid fights.** Each fight The Little Raid decides is logged as a `raid_fight`
(the raid's `FightRecord`, `packages/raid/src/fought.ts`), which goes to
`raid_fights` instead of `activity`, in the same transaction: who and when, the
raid's rules version (`Played.rules`), and the record's run, way, trail, room,
kind, who was across, result, margin, seconds, resolve after, level and acorns
as columns, with the party as it fought and the party against it as JSON. Up to
1,000 of a player's a UTC day, kept a year, older rows removed as new ones are
written; a row is about 830 bytes with its index. Nothing reads it but
`bun apps/api/scripts/raid-stats.ts <database copy | fights.jsonl>`, which reports
win rates by comp, figure, figure at its stars, item, item on each figure and
boon, each beside the same rooms, and can write the rows out as JSON lines
(`export=`). It opens the file read-only; give it a snapshot from
`/data/backups` (see [Backups](#backups)), not `/data/leaf.db`.

**Awards.** A game may say what a state shows was won for good
(`Game.awards`): The Little Raid a carved figure of each boss its almanac has
beaten (`trophy-<boss>`), the Works a model of each capstone its depot has
taken in (`model-<capstone>`), the pulls each prize held (`pull:<prize>`) and
each further copy of it up to the seventh (`copies:<prize>:<n>`). In the transaction of a batch that changed such
a game's state, each one the player does not hold yet is written to `awards`
(`player_id`, `id`, `at`); none is ever taken away. Every call of every game
is told all the player holds (`Ctx.awards`), so that the town can send each to
the camp as a trophy, and The Little Raid can read the figures a member has
pulled and their levels.

**Tending.** A game may say that its states go on by themselves for hours
(`Game.tend`): the Works' yards work while their owners are away. Everything
Leaf does with one player's state in a game is a job in that state's lane: an
open, a visit, a batch, or Leaf's own tend. A job takes its place in the
lane's line as it arrives, with the moment it arrived, and the lane does its
jobs one at a time in that order, each at its own moment: a batch is done at the
moment it arrived, however long it waited. A lane holds at most one copy of the
state in memory. For each job it reads the stored `rev` alone, and the stored
state only if it has no copy or the `rev` is no longer its copy's (a staging
step or another Leaf wrote it; whatever writes a state raises its `rev`), brings the copy to the job's moment, and then shows it; or does each of
the batch's commands to it in order, once the copy is run on to the tick the
command is done at, weighing each against the balances as they stood before any
was kept, and keeps it. A state that tends is run on 2 ms of work at a time,
with one turn of the thread after each, so that whatever waits for it (a request,
a room's tick) goes first, and with nothing waiting the next slice comes at once;
one slice runs at a time for every state and every job together. Players' slices
go round the states asking for one, in the order they asked (a tend with a
player's job behind it in its line runs as that one's), so a yard catching up
eight hours holds up another yard's command for one slice, not for all of its
catching up; but a tend that has waited through seven of those has the next, the
tend that came first: a yard somebody has open gets seven slices for each of
Leaf's own, a player's job waits behind at most one slice of Leaf's own tending,
and the tending goes on however busy the players are. No transaction runs a state on or does a command: a
batch's transaction only checks and writes, the stored `rev` first, whether or
not the state changed, then the balances its commands were weighed against
(Coins, what may still be earned, and Leaf if any was taken), then the state,
the answers, the Coins and the log. The copy is written by a batch, and when a
job leaves the line empty with the copy run on past what is stored, as a batch
of no commands keeps a state (where it stands and what it has won with it, and
`rev` up by one); nothing else writes it, and the job is answered after. When
what is stored has moved on (another Leaf wrote it, as for about twenty seconds
of every deploy, or a tool did), nothing is written, and the job is done again
from what is stored at its own moment, three times at most before it fails: so
between two Leafs the row decides, and no command is lost or done twice. A new
player's state is made in memory, their Coins opened with the welcome as it is,
and stored by the first of those. Anything going wrong in a job drops the copy,
and the next job reads what is stored. The same commands sent again, as a page
whose wait ran out sends them, while their batch is still in its line, wait for
that batch's answer rather than join the line again. A batch is done whatever
becomes of its request; an open, a visit or a tend whose caller has gone while it waited is
never done. A lane with nothing in its line and nothing unsaved is let go, and its copy
held for the state's next job: up to 4 MiB of stored text in all, the copy used
least lately let go first. That bounds their stored text, not their memory: a
Works yard held so takes about 0.65 MB however little it holds, since its tile
arrays cover the whole land, so a thousand of them come to about 650 MB (the
heap a hundred new yards read back add, as `packages/factory/bench.ts` measures
a yard's heap).
Each state of a game that goes on by itself is stored with when it is next
due a tend (`due_at`): two minutes after a batch wrote it (`TEND_AFTER`; an open
page sends something more often), or never while it stands still (a yard eight
hours after its owner was last there) until a command moves it; a state Leaf
reads that stands still is marked so too, and one written some other way is due
at once. Every minute, from a minute after it starts (so that a Leaf starting
beside one stopping does not tend against it), Leaf reads the states due from an
index and puts a tend in the line of each, but those with a tend in their line
already; it waits for none of them, and each reads nothing until the slices give it its first turn. A tend
that fails is logged (`Tending the <game> state of <player> failed`), and the
others are tended all the same. Leaf stopped with jobs waiting has written
nothing of them: every state is as last stored, only behind, and the next Leaf
runs it on from there. A sweep whose tends have all ended logs `tended`: how
many states, and how long they took. On the development machine, running the
largest staged yard (516 pieces) on takes 59 ms of work for each hour of its
time (`bun packages/factory/bench.ts --hours`): about 2.5 ms two and a half
minutes behind and 0.5 s eight hours behind, so half a core of running on keeps
about 30,000 such yards up; its owner opening it eight hours behind, on a Leaf
just started, waits about 0.8 s. The load test (`apps/api/test/load/`, under Live) ran Leaf
limited to four cores and 16 GB, as the server is, with 300 players walking
about the town and twenty owners' pages each sending a batch of one to eight
commands a second: the batches took 3.3 ms at the median, 14 ms at the 95th
percentile and 22 ms at the 99th, and fifty visits to one of those yards at once
were answered within 24 ms. Run again without the limit, tending fifty of the
largest yards eight hours behind took 34 s at one core, 0.54 s of work each;
meanwhile fifty visits to one of them waited 0.77 s for it to be brought up, and
the owners' commands were answered within 27 ms at the 99th percentile.

**The town and the camp** keep the camp (what stands where, each thing by an
id of its own, the tray of things not set out, the letters, the pets),
the caller waiting at it and when the next sets out, the chest's and the
welcome's UTC days, when the member was last here, how far their news has been
told and whether their character stays. Its commands, what happens by itself
and what its page is shown are in `packages/town/README.md`. Buying at a stall
takes the price; the chest pays 3 Coins once a UTC day, free of the cap; where
a camp stands (things set out, callers greeted, the crab's sightings) is shown
on a person's card. Each trophy the player holds (an award) goes into the
camp's tray.

**The pulls** keep what each player has won, their counters, Seeds and free
pulls; the rules and odds are in `packages/pulls/README.md`. Pulls paid with
Leaf take it as one spend per command, keyed `pull:<pulls before it>`. Who a
banner's headliner is, is the `banner_people` table (`banner`, `player_id`),
put in by hand; Leaf counts them as known, so their name and skin are looked up.

**The Little Raid** keeps the run in hand, the almanac, the looks and the trail
picked. Its commands, notes, refusals and what its page is shown are in
`packages/raid/src/README.md`. A run that ends pays its Coins as one entry
keyed by the run's number.

**The Works** keeps the yard, its clock and its till; its commands, what its
page is shown and answered and how the page runs the yard ahead of Leaf are in
`packages/factory/README.md` and `apps/works/README.md`. Time is Leaf's: a yard holds the ticks it has run
and the moment of Leaf's clock its last tick stands for, ten ticks a second.
Leaf runs every yard tick for tick, looked at or not (tending, above), for
eight hours after its owner's last command; then it stands still until their
next. Opening or sending brings a yard to three seconds short of Leaf's clock,
and each command is done at the tick the page's copy stood at when it was
made. What the yard did since its owner's last command (or since they took or
moved their home, which is them there) is counted from what it remembers of
that moment, and shown to the page for its letter once that was five minutes
ago or more, unless it would say nothing of a yard with nothing built. Its Coins are
keyed `works:<player>:<born>:bank:<n>` by the yard's own count, and every one it pays
in is `free`: the till paid in before any price is taken and when the page
collects it, and what a piece cost given back when it is taken away. A plot
bought, a standing order handed over and each lesson, project and commission
finished are logged. A yard kept by the first design's rules (version 3) is
brought over as it is read (`fromFirst` in `packages/factory/src/codec.ts`):
a new yard at the tier its story had reached, its plots and the pieces that
tier allows standing where they stood, what cannot stand yet paid back into
its till, and its totals kept, so its place on the board holds.

### The raid's tables (sittings)

A sitting is The Little Raid played by up to eight at once, on Leaf's clock: what a
sitting is, its stages and their clocks, its commands and what a page is shown of it
are in "A sitting" in `packages/raid/src/README.md`. Leaf keeps them
(`apps/api/src/sittings`) beside the play service, not in it: a sitting is
nobody's state, so it has no lane of a player's.

**What Leaf keeps.** Each sitting (`raid_sittings`): its id, its state as the rules
encode it, its `rev` (how many writes have changed it), who opened it and when,
its stage, when it is next due (its stage's `until`) and when it ended. Who is
seated where (`raid_sitting_seats`, one row a player): everyone sat at an open
sitting and each member still in at a started one. The player is the key, so the
database holds that nobody is at two sittings at once, whatever two requests do
together. Each member's place at a sitting (`raid_sitting_places`: the sitting,
the player, the place, of how many seats, and when it was kept). A sitting is let
go of a day after it ended; its places are kept for good.

**The clock.** Every read and every command brings the sitting to Leaf's clock
first, one job at a time for each sitting, and writes it only if that changed
it, in one transaction with everything that follows: seats taken and freed,
places kept, Coins paid, what it logs, and the answers to the commands. The
write checks the `rev` it read; another Leaf having written meanwhile, nothing
is kept and the job is done again from what is stored. No timer has to fire for
a sitting to be right: once a minute (with the tending, `tend_sweep`) Leaf brings
every sitting whose due moment has passed to the clock, so that Coins are paid,
seats freed and tables nobody started closed even when nobody looks. Each
command gets fresh dice from the machine's secure randomness, never shown.

**Who sits.** Anyone signed in, guests too. A player seated at a sitting that is
not over may not open or sit at another (`seated_elsewhere`); a solo run of the
raid does not count. A member out of a started sitting (by resolve, or by
leaving) is no longer seated and may sit elsewhere, and may still watch the one
they were at. Before a player opens or sits, the sitting they are seated at is
brought to the clock, so one over by then frees them.

**The routes.** `now` is Leaf's clock as ISO time; inside `state`, the rules'
moments (`stage.until`, `stage.ended`) are Leaf's milliseconds.

- `GET /v1/game/sittings` answers `{ "now", "open": [{ "id", "by": { "id",
"name" }, "sat", "closes" }], "yours" }`: the sittings open to sit at, not yet
  closed, the longest open first, at most 50; who opened each (their Leaf id and
  name), how many sat, when it closes; and the id of the sitting the caller is
  seated at, or null.
- `POST /v1/game/sittings` takes `{ "player" }` (the caller, as their page
  believes: another gets 409 `not_you`) and opens a sitting with the caller sat
  at it, answered as below. Refused: 409 `seated_elsewhere`; 409 `sittings_full`
  when 500 are not over; 429 `slow_down` for a player who opened one in the last
  minute, or is past their allowance; nothing is opened.
- `GET /v1/game/sittings/{id}` answers `{ "id", "rev", "now", "state", "purse" }`:
  the sitting brought to the clock, `state` as the caller is shown it
  (`sittingView`: they need not be seated), and their Coins and Leaf as
  `/v1/game/me` has them. With `?rev=<n>`, the `rev` the page has, and nothing
  changed since, it answers `{ "id", "rev", "now", "unchanged": true }` and
  reads no more than the `rev` and the due moment. 404 `no_such_sitting` for
  none (or one let go of); 409 `state_unreadable` for one stored that does not
  read, which is logged, has its seats freed and is over.
- `POST /v1/game/sittings/{id}` takes `{ "player", "commands": [{ "id", "do",
... }] }`, as a game's batch does (at most 128 commands, each with an id of
  its own), and answers the same as a read with `results` beside it: for each
  command, `{ "id", "notes" }` or `{ "id", "refused", "why" }`, the rules' code
  and sentence (`seated_elsewhere`, "You are at another table.", is Leaf's).
  The commands are `sit`, `leave`, `start`, `pick`, `ready` (`"on"`: true or
  false, and the `"room"` it is for), `watched` (done with that `"room"`'s fight,
  watched or skipped; either for another room is turned down, `moved_on`) and the
  run's planning commands (`readCommand` in
  `packages/raid/src/sitting/commands.ts`). A stage ends the moment nobody in it
  has anything left to do: the carousel's turn once everyone let in has taken
  (the carousel itself a take's length after its last take, so that it is seen),
  planning once every member still in is ready, the fights once every member
  still in has watched; its `until` is the most it can last. A command
  whose id the caller used before at a sitting (Leaf keeps their newest 256)
  answers as it did then and is not done again. Commands take from the player's
  allowance, the one the play service's take from too (429 `slow_down`). 400
  `invalid_command` for a batch that is not one.
- `GET /v1/game/sittings/record` answers `{ "played", "won", "top_four" }`: the
  caller's sittings finished, won (first place), and finished in the first four.

**Being told.** Whenever a write moves on what a member at a sitting is shown,
Leaf tells them its new `rev` on their live connection (`told.ts`), and their
page reads it then; it also reads at its stage's `until`, and every 5 seconds
while it has no live connection. It sends the `rev` it has, and is mostly
answered unchanged.

**Coins and places.** When a member's seat goes out, or the sitting ends, the
member is paid the run's own payout (16 Coins a room won, 50 a boss beaten, 120
for winning: `payout` in `packages/raid/src/outside.ts`) once, under
`sitting:<id>:seat:<n>`, in the transaction that brings the sitting to that
moment. It is cut to what they may still earn as it is paid (the same hour's and
day's caps every game's Coins count against), as a solo run's payout is; the
rest is not paid later. A regular is paid nothing. A member's place is kept in
the same transaction as they go out (the order of going out decides it), and the
last one in, first, as the sitting ends; a sitting that closed without starting
has none. The record counts places. At most 500 sittings are not over: that is
counted in the transaction that keeps a new one, so two openings at once cannot
both pass it.

**One person, two players.** When a player who came with Discord alone links a
Wynncraft account and is taken into its player (`apps/api/src/players/merge.ts`),
that waits while either player is seated at a sitting that is not over ("Finish
or leave your live table first.", logged): nothing moves and nothing is
linked, the Discord account plays on as its own player, and the next sign-in
tries again. A running sitting is never rewritten. Then their places move to the
kept player, the better place where both finished the same sitting, and the
answers to their commands at sittings move, but one whose id both used, which is
let go.

**Logs.** In `activity`, under the raid and whoever opened the sitting:
`raid_table_opened` (`sitting`), `raid_table_started` (`sitting`, `members`)
and `raid_table_ended` (`sitting`, `rooms` fought, and the members' `places`,
each `{ "player", "place" }`).

On the local play server (`apps/api/test/play.ts`), `POST /test/play/sittings`
with `{ "stage": [{ "later": <ms> }] }` moves Leaf's clock on, and
`bun apps/api/test/sittings-play.ts <port>` plays a whole sitting as Tester and
seven regulars with it. `bun apps/api/test/load/sittings.ts` times reads,
commands and the sweep.

### Camps

Every player's town state is a camp. `GET /v1/game/camps` answers `{ "camps": [{ "id", "name",
"guest", "set_out", "likes", "liked" }] }`: the first 1,000 by things set out (`CAMPS_LISTED`),
named as the boards name players, with how many like each and whether the caller does.

A like is one row a person and camp (`camp_likes`, migration 35: when it was first given, when it
was last given, and whether it stands), kept when it is taken back; the rule is `liking` in
`packages/town/src/likes.ts`. `PUT /v1/game/camps/{player}/like` gives one and `DELETE` takes it
back; both answer `{ "likes", "liked" }`, the camp's count and whether the caller likes it now.
Giving one that stands, or taking back one that does not, changes nothing. One's own camp is 409
`own_camp`, a player with no camp 404 `nothing_to_visit`, and an id that is not a UUID 400
`invalid_uuid`. A player gives at most one a second, in bursts of five (429 `slow_down`). A like
pays nothing. The first time a person ever likes a camp, its owner gets a `camp_liked` event in the
same transaction; taking it back and giving it again tells nobody again.

`GET /v1/game/camps/visitors` answers the caller's own camp's `{ "likes", "stays" }`, each
`[{ "id", "name", "guest", "at" }]`: who likes it, by when they last gave it, newest first, and who
stayed in it this UTC week (`camp_visits`, below), by their last stay; a hundred of each at most.

### The Tally

The town's leaderboards. Each board ranks players by one number Leaf counts itself, for all time
and, for most, for the UTC week as the weekly quests count it (from Monday 00:00 UTC). The boards,
their groups and the line each says of what it counts are `TALLY_BOARDS` in
`packages/core/src/tally.ts`; where each one's numbers come from is `SOURCES` in
`apps/api/src/tally/store.ts`. Nothing Leaf or Coins can buy has a board, and nothing counts days
in a row.

- **The guild's** come from what the credit feed recorded (`activities`: guild raids, each raid,
  wars, defences, season rating), the quests finished, the ledger (Leaf earned: every earning but
  the staff's grants, reversals taking back, spending not lowering it; and milestones) and each
  member's XP (SEQ level, a tie at a level going to more XP).
- **Where the games stand** (`standings`): the Works' Top yards and highest tier, and the bosses
  beaten in The Little Raid.
- **Leaf's own counters** (`tallies`, migration 30: one row a player and counter, its count for all
  time and for the week, and when it was last counted), each written in the transaction of what
  it counts: what the games log (`raid_room`, a `raid_ended` that was won, `works_order`,
  `town_crab`, `town_greeted`), however much of it the activity log keeps; the time in each game,
  played and in town AFK, as `time_in` counts it from visits; and what players do in the town's
  live room, at most once each `ACT_EVERY_MS` for a player and counter (a wave every 30 seconds, a
  touch, a log on the fire every 5, the crabs' roll every 10), so a script gains a handful a
  minute. A count from a week before the one a counter is on (a visit closed late) adds to all
  time only. The counters began from what Leaf had: the activity log's rooms, wins and orders (since
  the games moved onto Leaf, on 22 November 2026), where camps stood, and `time_in`; this week's
  time began at the migration.
- **Camps visited, and visitors** (`camp_visits`: one row a visitor and camp, when they first and
  last stayed): a stay is the visitor's page reading the same camp again 30 seconds or more after
  it first did (`STAY_MS`; a camp's page reads it every half minute), with no other camp between
  and no gap of 90 seconds; a player's own camp never counts.
- **Camp likes** (`camp_likes`, above): the likes standing on each camp, for all time.

`GET /v1/game/tally/{board}/{period}`, `period` being `week` or `all`, answers `{ "board",
"period", "from", "top": [{ "place", "id", "name", "guest", "score", "you" }], "you" }`: `from` is
the week's Monday 00:00 UTC (null for all time); `top` the ten highest scores above 0, `place`
being how many score higher, and one, so a tie shares a place, and within a tie whoever reached it
first goes first; names as the guild's news has them ("Someone" for one Leaf cannot name), and
`guest` as the player was last seen; `score` a count, whole seconds of a time, Leaf, Coins or a
level. The outer `you` is the caller's own `{ "place", "score" }`, or null when they are not on
it. A board Leaf does not keep, or `week` for one kept for all time only, answers 404
`no_such_board`. Each board is worked out by one query the first time it is asked for in a week
and span, and kept a minute (`TALLY_KEPT_MS`).

### Live: players in the same place, as it happens

`GET /v1/game/live?v=3&room=<kind>` (`livePath` in core) is a WebSocket into a
room; the game adds `&device=phone` or `desktop`, what the page is on, for the
player's visits (anything else there is taken as nothing said). Players in the same room see each other move as it happens, and see who
comes, goes and does what. Anyone the game's
routes let in may open it, members and guests alike. The wire is
`packages/core/src/live.ts`, shared by Leaf and the game; the server is
`apps/api/src/live`; the game's side is `packages/kit/src/realtime.ts`.

**Players, not connections.** Leaf keeps who is in which room by player, in one
place (`Live`), and a connection is only the way through to them. A player's
second connection (another tab, another device) takes over their place and
closes the first; nobody else sees them go. A player whose connection drops
stands still where they were for ten seconds, and keeps their place if they come
back in that time; otherwise they leave. Their allowances are the player's too,
and Leaf keeps them until they have filled up again, so neither reconnecting
nor leaving refills them. Moves come only from the player's present connection,
in the order it sent them.

**Opening it.** The session comes as the cookie or a Bearer header, checked as
for the game's routes. With the cookie, the request must carry `Origin` equal to
`PUBLIC_ORIGIN`, though it is a `GET`: a page on another site can open a
WebSocket to Leaf, and the browser would send the cookie with it. Before the
upgrade it is refused as the API refuses: 401 `unauthorized`, 403 `bad_origin`,
503 `identity_unavailable`, 400 `unsupported_version` (no `v`, or one Leaf does
not speak: it speaks 3, and 2 for pages loaded before 3 was),
`unknown_room` (no `room`, or not one of `ROOMS`) or `not_websocket`; 429 `slow_down` for a player who opens connections too often
(ten at once, then one every ten seconds, each counted); and 503 `live_full` past
`LIVE_MOST_PLAYERS` players (2,000 by default: what one Leaf carries with room
to spare, by the load test below). An opening that hands the player over between their own pages is
counted apart (ten at once, then one every two seconds, and past that as any
other): one that takes over a connection of theirs that is open, or the first
within five seconds of one their page closed itself (1000, 1001 or 1005), as the
town closing its connection for a game's page, or a game's page put away. A drop
(1006), a refused opening or one that never opened hands nothing over. A player's place among them is taken, and held, before the socket
is opened, so that no two can take the last one. Once it is open, it becomes the
player's connection and puts them in the room in one step: Leaf's `welcome` is
the first thing it says, and nothing of any room reaches it before. A connection lasts only as long as its session: Leaf asks about it
again every 30 seconds (as every request does, through the minute it remembers
a confirmed session), and closes it as signed out once it has ended.

**Frames.** Binary frames carry motion, little-endian:

| Frame    | From | Bytes               | Holds                                                                                                                 |
| -------- | ---- | ------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Move     | game | 23                  | `1`, `seq` u16 (counting up, wrapping), then a motion: `x`, `y`, `vx`, `vy` f32, `facing`, `pose`, `flags`, `jump` u8 |
| Snapshot | Leaf | 15, and 24 a player | `2`, `tick` u32, `time` f64 (Leaf's clock, ms), `count` u16, then per player `id` u16, `seq` u16, a motion            |

Motion is state: each frame is all of where a player is, and only the newest
counts. Positions are in the room's units and kept inside it; speeds are kept
below 1024 a second. Each kind of room has a pace (`speed` in `ROOMS`: the
town's is 160 a second, its walk 64): a move further from the player's last
place than the pace allows in the time since, half as far again and 8 units
more, is shown to everybody else as a jump, though the game's count did not
change, so a page that says its player is anywhere it likes only has them jump
there. `flags` bit 0 says the player is moving. `jump` counts the
times they did not walk where they are, so that the game draws them there at
once, not on the way, whenever it changes: the game counts its own player's
(a door, being set down), and Leaf counts what everybody else is shown, one up
whenever the game's count changes and at the first move of each new connection
(which may count from anywhere). The other bits of
`flags`, `facing` and `pose` are the game's, passed on as they come. Leaf sends
a room's snapshot once a tick (every 33 ms, `TICK`), only when somebody's motion
changed, with only those who changed, made once and sent to everyone in the room.
A tick goes through only the rooms with work: one where motion changed since the
last, or where somebody is shown walking (who is stood still once their game has
sent nothing for 300 ms). It writes each room's snapshot to the sockets itself,
behind anything still waiting to go to one, so that frames keep their order.

Text frames are JSON with a `t`:

| From | `t`            | Holds                                                                                                                   |
| ---- | -------------- | ----------------------------------------------------------------------------------------------------------------------- |
| game | `join`         | `room`: moves to a room of that kind on the open connection, leaving the other; in one of that kind, greets again.      |
| game | `leave`        |                                                                                                                         |
| game | `act`          | `kind` and `arg`, one of `ACTS` in core (an emote: `wave`, ...; a touch on a thing in town: `post:174,100`).            |
| game | `ping`         | `c`: the game's clock.                                                                                                  |
| game | `about`        | Asks for all of who is about again (a change did not follow the lists the page has).                                    |
| Leaf | `welcome`      | `v`, `you` (the player's number in the room), `room` (with its copy: `town/1`), `hz`, `time`, `roster`                  |
| Leaf | `joined`       | `member`: `{ id, player, name, rank, guest }`                                                                           |
| Leaf | `left`         | `id`                                                                                                                    |
| Leaf | `act`          | `id`, `kind`, `arg`                                                                                                     |
| Leaf | `pong`         | `c` as it came, and `s`: Leaf's clock                                                                                   |
| Leaf | `about`        | `who`: all of who is about, as the presence routes answer; and `v`, its number                                          |
| Leaf | `aboutChanged` | `v`, one more than the last; `at`; `lists`: of `present`, `resting` and `gone`, each that changed: `drop`, `add`, `put` |
| Leaf | `error`        | `code`: `unknown_room`, `not_in_room` or `bad_act`                                                                      |

A `welcome` is followed at once by a snapshot of everybody's motion, so a
newcomer sees where everyone already is. A player whose name or rank changed
since they came in (their new connection says so) leaves and comes back, so that
everybody sees them as they are. Actions come only from a list so that
nothing a player types, not even a word spelt out, reaches anybody else.

**Rooms.** `ROOMS` in `packages/core/src/live.ts` lists the kinds, each with its
size, how many fit in one copy and its pace (the town: 512 by 352, 32, 160). A player is put in
the first copy with space, or a new one (`town/2`); a copy closes when its last
player leaves. Rooms live in memory, in the one process. Besides these, every
player's camp is a kind of its own (`campRoom` in core: `camp:<player>`, 432 by
320, 32, the town's pace), which anybody signed in may join, its owner too: a
camp's room is made by the first to come in and goes with the last to leave.

**Limits.** No frame over 4 KiB (Bun closes the connection, 1009). Text frames
over 512 UTF-16 code units are not read. A player may send 30 moves a second (bursts of 40),
8 texts a second (20), and 3 actions a second (6); more is dropped, as is
anything that cannot be read, and a player who keeps it up (200 such frames,
forgiven at one a second) has the connection closed. A client a megabyte behind
is cut off by Bun; Bun pings every connection, and one silent for a minute is
closed. Nothing is compressed.

**Closing.** Why a connection closed is its close code, and nothing else
(`CLOSE` in core):

| Code | Why                                                         | The game                   |
| ---- | ----------------------------------------------------------- | -------------------------- |
| 1000 | The game closed it.                                         |                            |
| 1008 | It sent too much Leaf could not read, or too much too fast. | Reconnects.                |
| 1009 | A frame over 4 KiB.                                         | Reconnects.                |
| 1012 | Leaf is stopping, as in a deploy.                           | Reconnects in a moment.    |
| 4001 | The player opened the game live somewhere else.             | Does not reconnect.        |
| 4003 | The player's session ended.                                 | Does not, until signed in. |

When Leaf stops, every open visit is handed over to the next Leaf, open, and then every connection is closed with
1012, and every event stream ends, before the HTTP server stops: production and the tests both serve Leaf with `serveLeaf` in `app.ts`,
which puts Leaf's farewell on top of the server (see [Deploying](#deploying)). The game tries again
half a second later, and then every second or so until Leaf is back (`retryAfter`
in the kit's `realtime.ts`), at once when the page comes back to the front or the
network returns; then it joins its room again, and says where its player is again,
as a jump. `bun apps/town/review/reconnect.ts` measures it: stopped as a deploy
stops it and started again 15 seconds later, `play.ts` answered `/healthz` and the
town's page was back in its room 0.02 to 1.17 seconds after, in five rounds.

Once a minute while anybody is about, or anything was refused, Leaf logs a `live`
line: players, how many are connected, who is in which room, how many connections
opened and closed, how many frames came in and were dropped, and `refused`, how
many openings were turned away before the upgrade, by code (`unauthorized: 3`).

**A visit's room** (`visitRoom` in core: `visit:<game>:<player>`, one copy for
everybody visiting that player's state) is still: nobody's motion or actions
there reach anybody, and it is no place, so nobody's presence is written for
it. Whoever is in it hears what the play service tells it (`Watchers`): each
batch Leaf keeps of that state, as above. A camp's room moves as the town's
does, and is no place either (each page there says where it is); whoever is in
it hears `{ "t": "changed", "rev" }` once Leaf keeps a batch of the owner's that
changes what a visitor is shown of the camp (where things stand, their state,
who lives there), and nothing of any other; a visitor's page then reads the camp. What was done while a page was not in
the room is never told, so the Works' visit reads the yard each time the room
welcomes it. **One yard's room** (`yardRoom` in core: `yard:works:<player>:home`, or
`:<site>` for an outpost) is heard only through a watch, never stood in: it is told the commands
of each batch that name that yard (a command's `site`), and nothing done to the player's other
yards. Going into a game, the town leaves its own room at once, before
the game's page is made, since that page may go into a visit's room on the same
connection. The `live` line counts `told`, the batches told to visits' rooms.

**Where they are, for everybody else.** A player in the town's room, the
country's, or a camp's (`camp:<owner>`), is there as `PUT /v1/game/presence` would have them,
by Live, and `live`: their visit there opens when they come into the room
(keeping what they last said about staying, and staying if they never said), is
heard of again every 30 seconds while they are in it, and closes when they leave
it (their connection's grace run out, a `leave`, or another room), last seen
there then and gone from then on. One place a player, the one their live
connection is in: a page of theirs with no room (another tab, another device)
that calls from somewhere else does not move them out of it, so everybody reads
the same place of them; what it said in the last 90 seconds is where they are
once they leave the room, so a page that says where it is going before its room
hears it has left loses nothing by the order. A room's word always moves them.
So pages count them right, and they rest in town after they go, though
their page never says where it is. Every change to who is about, once it is
written (somebody comes into a room or leaves it, a page says its player is
somewhere else, or says otherwise about staying, a visit goes silent, somebody
away does something), is told to everybody in every room of the game's places
(not a visit's room), read once 200 ms after the first change of a burst; a
write that only says again what was said is not a change. With no change told
for 30 seconds the lists are read and told again all the same (`ABOUT_EVERY`):
a change another Leaf wrote beside this one in a deploy is told to nobody here,
so this is how every page has what the records say within a minute, whichever
Leaf it is on, and why a page in a room never asks. A page of version 3
is given all of the lists as it comes into such a room, `{ "t": "about", "v",
"who" }` (`who` the presence routes' answer), and then each change to them,
`{ "t": "aboutChanged", "v", "at", "lists" }`, numbered one more than the last
(`packages/core/src/about.ts`): of each list that changed, who left it (`drop`,
by id), who joined it at which place (`add`), and of those who stayed, the
fields that changed (`put`). The page makes the next lists from the last it has,
the same people, fields and order as Leaf's; a change that does not follow them
(a number missed) it lets go, and asks for all of them again (`{ "t": "about"
}`), once. A page of version 2 is told all of the lists at every change, as it
was before; a page from before `who` was sent asks for the lists when told, and
a page that does not know `about` at all asks every 30 seconds.

**The country** (`COUNTRY_ROOM` in core: `country`; the wire is
`packages/core/src/country.ts`, the room `apps/api/src/live/country.ts` and the
tick's frames `hearing.ts`). One room with no copies, for thousands in one land
65,536 tiles each way (`docs/COUNTRY.md`), up to `LIVE_MOST_PLAYERS`. While
`COUNTRY_OPEN` is not `true` there is no such room: opening it is refused,
`unknown_room`, and a `join` of it is answered `unknown_room` and moves nobody.
Sign-in, `Origin`, the session's recheck, the allowances and the close codes are
every room's. A place is two whole numbers, in sixteenths of an art pixel from
the country's corner, so 24 bits each way. Its own frames (other rooms' do not
change, and every version Leaf speaks may open it):

| Frame | From | Bytes              | Holds                                                                                                                                     |
| ----- | ---- | ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Move  | game | 18                 | `3`, `seq` u16, then a going: `x`, `y` u24, `vx`, `vy` i16 (units a second), `facing`, `pose`, `flags`, `jump` u8, `mode` u8              |
| Frame | Leaf | 15, and 19 a mover | `4`, `tick` u32 (0 after a welcome or a meeting), `time` f64 (Leaf's clock, ms), `count` u16, then per mover `id` u16, `seq` u16, a going |

| From | `t`        | Holds                                                                                                                                                               |
| ---- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Leaf | `met`      | `people`: who came into hearing, each as a roster has them; a frame of their motion follows at once                                                                 |
| Leaf | `parted`   | `ids`: who left hearing, or the room                                                                                                                                |
| Leaf | `marks`    | `put`: marks that came into hearing or changed, each `key`, `x`, `y`, `body`; `gone`: keys dropped or out of hearing                                                |
| game | `watch`    | `room`: a visit's room (`visit:<game>:<player>`), or one yard's (`yard:<game>:<player>:<home or site>`), to be told what it is told, beside the country; null stops |
| Leaf | `watching` | `room`: the room now watched, or null; what that room is told comes after it                                                                                        |

`mode` is 0 on foot and 1 in a trap; a move goes with its mode. A move further
than the pace of the faster of its mode and the one before allows (on foot 128
art pixels a second, in a trap 832), half as far again and a quarter of a
second's going more, is shown as a jump. The country is cut into cells of 128
tiles, and a player hears the people in their own cell and the eight round it,
and nobody else. Until their first move says where they are they are in no
cell: their welcome's roster is themselves alone, and nobody hears of them (a
page's move goes again at once after every welcome). A welcome's roster is
whoever they hear, then a frame of where those are, then the marks they hear.
A move into another cell is met by whoever comes into hearing, both ways (`met`
and a frame of motion), and parted from by whoever is left behind, both ways.
Leaving the room is parting from whoever heard them; an `act` goes to whoever
hears them. Nobody is ever sent the whole room. At each tick, the movers that
changed in a cell go to everybody who hears that cell: where a cell's hearing
holds 64 others or fewer (`NEAREST`), its people all hear the same, and their
frame is made once and shared. Where it holds more, each of its people hears the
64 nearest that changed (chosen again each second, and at once in a new cell),
and of the rest, each whose motion changed in the last second once that second,
at their turn (one in thirty of them at each tick). Everybody whose motion
changed is told once more at their turn to every cell that hears them, so
nobody is left shown where they were when a crowd forms, thins or is chosen
again. A mark is a thing with a
fixed place Leaf puts in the room (`CountryRoom` in `country.ts`: `mark(key, x,
y, body)`, again to change it, `unmark(key)`); a player is told it as its cell
comes into their hearing and whenever it changes, and that it is gone as it
leaves their hearing or is dropped. The room knows nothing of what a mark means.

**A watch** (`apps/api/src/live/watch.ts`). A player in the country may also be
told what one visit's room is told (`did` and `changed`, the play service's
frames for that yard) without being in it, counted in it or seen by it: its
visitors' roster, its census and its copies are as they were. One watch a
player; another `watch` changes it in one message, `watch` with null ends it,
and leaving the country (a `join` of another room, `leave`, or the connection
ending for good) ends it. Every `watch` is answered `watching`; outside the
country it is `not_in_room`, and a room that is not a visit's `unknown_room`. A
connection that drops and comes back within the grace keeps it, and the kit
says again after every welcome what it would watch, nothing too, once a watch
was ever asked for, so one ended while the connection was down is ended. A watch lacks what a visit's room has of
its people: the owner's figure moving in their yard is told in that room alone
(`ownerMovesOnly`), so a page watching from the country sees the owner move
only through the country's own frames, while the owner is in the country and
in hearing. The wire only gains: nothing any room says or hears changes, and a
page that never sends `watch` is sent nothing new.

**What it is not, yet.** Positions are the game's to say, inside the room and
at its pace: right for walking about together, never for anything that pays or
wins. Fights
and rewards will need commands Leaf checks and outcomes Leaf decides. A room is
found by its kind; tables will need copies addressed by who they
belong to, as a camp's is, and a moment the whole town sees (a pull at the
tree) will need to reach every copy of the town. One process holds every room; a second would need
each copy owned by one of them. A change to the wire goes with a new
`LIVE_VERSION`. A page cannot be told by Live to load again, so Leaf goes on
speaking the version before (`LIVE_OLDEST`) to pages loaded before the change,
until they load again of their own accord.

**How long it takes.** From a player moving to another player seeing it: up to
50 ms waiting for the game's next send (starting, stopping and jumping go at
once), the network there, up to 33 ms waiting for Leaf's tick, the network back
(the slowest but a tenth of the latest snapshots), and then 100 ms more: the game
draws others that far behind the newest snapshots as they reach it, so that it
always has two to go between and never guesses past the newest. A player whose
game sends no move for 300 ms (a hidden tab) is stood still where they are. `apps/api/test/load/`
loads the real app from a process of its own: `leaf.ts` serves it (started in a
scope limited as the server is, `systemd-run --user --scope -p CPUQuota=400% -p
MemoryMax=16G`), and `drive.ts` walks players about the town at the game's pace,
has one in thirty join anew each second, has owners' pages send commands, visits
yards in bursts and has Leaf tend fifty yards eight hours behind. It times every
move from its sender to each other player in the room receiving it (not to the
screen), every command and every visit; Leaf says how long its event loop was
held, where the play service's time went, its CPU and its memory, and what
the players were sent a second each. `drive.ts` can also have walkers leave the
room and come back (`churn`), and several drivers can share the walkers (`from`)
when one is too slow to time them all. On the development machine, walking
about the town once all are in, with twenty owners' pages sending commands,
timed by drivers of at most 1,000 walkers each:

| Players | Leaf's CPU, of one core | Moves seen, median and 99th percentile | Event loop held, 99th percentile |  Memory |
| ------: | ----------------------: | -------------------------------------: | -------------------------------: | ------: |
|     300 |                     14% |                           19 and 35 ms |                           1.8 ms | 208 MiB |
|   1,000 |                     25% |                           22 and 38 ms |                           3.3 ms | 287 MiB |
|   2,000 |                     50% |                           25 and 45 ms |                           3.9 ms | 390 MiB |
|   3,000 |                     86% |                          40 and 137 ms |                            16 ms | 538 MiB |

Each player is sent about 14 KB a second, nearly all of it motion. Of who is
about, with 40 players and one leaving the room and coming back each second,
1.2 KB a second each (all of the lists at each change came to 6.5 KB); with
1,000, who outnumber the 50 the lists hold, and ten coming and going a second,
4.4 KB (8.7 KB). Two thousand is where `LIVE_MOST_PLAYERS` stops by default:
a little over half a core, which leaves the rest of the one Leaf process (the
play service, the routes) room. When everybody comes in at once, as after a
deploy (2,000 over five seconds), the slowest moves of those seconds take longer:
68 to 77 ms at the 99th percentile and 78 to 124 ms at worst (when each
connection's own fiber wrote its frames, 57 to 81 and 70 to 101). A tick writes everybody's snapshots itself, about 10 ms of writes at
2,000, and while players come in it lets their connections take turns between
its writes, so that a tick's writes take up to 47 ms at the 99th percentile
then. The load test's `join` phase measures it, with what each tick took
(`LiveMeter`) and the driver's own lag. Of the CPU at 1,000, a third is Bun
writing the frames to the sockets, one write a player a tick, and a quarter
Effect's runtime, mostly the fiber that reads each connection; Live's own code
is a tenth. Measured on the screen, with `play.ts --crowd 6` and two pages as
two members on the same machine, one walking about the town and the other read
every 100 ms for 24 seconds: the second draws the first where the first said it
was 125 to 135 ms before, and so at most 10 of the town's pixels behind it at
the town's walk.

`country.ts` loads the country's room of the same Leaf (`leaf.ts` opens it):
its walkers come in over five seconds and walk at the pace on foot, straight on
for two to six seconds at a time and back at the edges, anywhere on a square of
4,000 by 4,000 tiles at the country's middle (`spread`), or on one of 60 by 60
(`square`); it times each move from its sender to each other walker told it, and
counts what each was sent. Measured on the development machine on 5 December
2026, while other work held most of its cores, each run beside one of the town's
in the same few minutes (walking the town with 2,000 players took 92 to 102% of
one core then, behind its ticks, against 50% in the table above; with 1,000, 40
to 62%, against 25%), drivers of at most 1,000 walkers each:

|               Ground | Players | Leaf's CPU, of one core | Sent to each a second | Moves seen, median and 99th percentile |
| -------------------: | ------: | ----------------------: | --------------------: | -------------------------------------: |
| 4,000 by 4,000 tiles |   1,000 |               43 to 69% |         3.7 to 4.1 KB |              28 to 40 and 59 to 165 ms |
| 4,000 by 4,000 tiles |   2,000 |               87 to 93% |         5.5 to 6.6 KB |             41 to 60 and 161 to 229 ms |
|       60 by 60 tiles |     400 |               22 to 41% |           28 to 30 KB |              24 to 34 and 54 to 152 ms |

With 2,000 spread, Leaf was behind its ticks (16 to 22 a second, not 30), as the
town's walk was beside it: what each was sent is less than it would be on time,
about 7.1 KB a second by the 1,000's, who each hear half as many. A player in the
country costs what one in the town does, and for the same things: writing their
frame once a tick, and reading their connection's moves; in a profile, the
room's own work (hearing, meeting, choosing in a crowd) was about a tenth. In a
crowd each hears 64 at 20 moves a second and the rest once a second.

## The game's pages

When `PUBLIC_DIR` is set, the server serves its contents under `/play`, with
`index.html` for a directory, and `GET /` sends the browser to `/play/town/`.
The town frames its games from `/play/works/` and `/play/battler/`, beside it.
A path that is not a file there gets the JSON 404 like any other.

Every page and file there is sent with a `Content-Security-Policy` that lets it
load and frame only what Leaf serves, talk only to Leaf, and be framed only by
Leaf's own pages; it allows the pages' inline styles, pictures drawn in the
page, and the font built into their styles. A `<base>` may point only at Leaf,
a form may be sent only to Leaf, and no plugin content loads (`PAGE_POLICY` in
`apps/api/src/http/pages.ts`). The pages themselves are sent with
`Cache-Control: no-cache`, and their scripts and styles, whose names carry a
hash of what they hold (`index-<hash>.js`), are kept for a year. Which of the
two a file gets is decided by its path alone, never by the query.

The `Dockerfile` builds the three apps with `bun build index.html --minify`,
each into `/app/public/<app>`, in a stage of its own, and the image sets
`PUBLIC_DIR=/app/public`.

### The country's plan

While `COUNTRY_OPEN` is `true`, Leaf keeps the 558 parts of the country's plan
(`packages/country`: the waters, the base, three far maps, 41 towns, 256
pieces of the land kept round the capital and 256 stretches of seed 14) as
files in `PLANS_DIR`, `/data/plans` in the image (`apps/api/src/country`). At
start it looks which are there and works the rest out one at a time on a worker
thread of its own, started only when a part is missing and let go once none is:
the waters, the base, the maps and the capital first, then outward from the
capital, the kept land last. Nothing of the plan is worked out on the thread
that serves. A part is named by the land's code too (its mark: a hash of
`packages/land/src` and `packages/core/src/plane.ts`, the same in the image as
in a checkout of the same commit), so a release that changes either works it
all out again. Leaf says so at start when the folder holds another build's
parts ("The plans kept here are for another build: N parts will be made"),
never reads them, and lets them go at start. That is only where
`COUNTRY_PLAN_BAKED` is `false` (a play server, a test): by default, a part of
this build's plan missing at start stops Leaf from starting (below), so it never
works the plan out while players wait.

#### Opening the country

The first page of every player meets the plan, so it is baked before the
switch is turned, not by the players' first start. And the release whose pages
name what they play on (`on`, below) is live before it, the country still shut:
a page from before it, open on a yard already on a site, names nothing and has
every press answered "That could not be done after all" until it loads again;
deployed first, there is no such page, as no yard stands on a site yet.

1. At the commit that will run (the image's), bake the whole plan into a
   folder: `cd packages/land && bun tools/bake.ts --seed 14 --into <folder>`.
   It takes about four minutes and up to eight processes (251 s on a busy
   32-core machine on 7 December) and makes about 170 MB.
2. Check it from the same commit: `bun tools/bake.ts check --seed 14 <folder>`
   says how many of the 558 parts it keeps for this build and how many files
   are another's, and fails unless it keeps them all. A release that changed
   `packages/land/src` since the bake fails here.
3. Copy the plan in and turn the country on, each a line to tick:
   - [ ] The folder's files are in production's `PLANS_DIR` (`/data/plans`:
         the `plans` folder of the app's `/data` volume, `leaf-data`, on the
         Sequoia server). Another build's parts already there may stay: with
         this build's all there, Leaf lets them go at start.
   - [ ] They belong to the user the image runs as (`bun`, uid 1000), so Leaf
         can let another build's parts go: on the Sequoia server,
         `sudo find /var/lib/docker/volumes/*-leaf-data/_data/plans ! -uid 1000 | head`
         prints nothing.
   - [ ] `COUNTRY_OPEN` is `true` in the app's environment in Coolify, set by
         hand: it is not in `infra/leaf.tofu`.
   - [ ] Deployed, and the app's logs in Coolify say `plan_parts` with
         `missing: 0` (step 4).
4. Leaf's log at start (the app's logs in Coolify) says `plan_parts` with
   `missing: 0`. If any part of this
   build's plan is missing (the folder was not baked at this commit, or not
   copied), Leaf does not start: it logs `plan_not_baked` with how many of the
   558 it keeps and how many files are another build's, says what to do, and
   exits; nothing in the folder is let go. The new container never becomes
   healthy (the image's `HEALTHCHECK`), so Coolify's rolling update rolls back:
   it fails the deployment, stops the new container, and the release before
   keeps serving (Coolify 4.7.10, read from its deploy job on 7 December). That
   holds while the app maps no host port and sets no fixed or custom container
   name, any of which makes Coolify stop the old container first. Bake and copy again, or set
   `COUNTRY_PLAN_BAKED=false` for Leaf to work the missing parts out itself
   (one at a time, while players are told "coming").
5. Nothing to do for the natural lands: Leaf makes the country ahead from its
   start (`apps/api/src/country/warm.ts`), the capital first. The log says
   `country_warm` with `town: 0` once the capital's 425 natural lands and its
   map are made (about a minute; `country_natural_lands` with `made: 425`), then
   each outpost town's, nearest first (about 20 s each; all 40 in about a quarter
   of an hour). Deploy at least that long before opening. The lands are kept in
   the database (`country_natural_lands`), so a later start makes none again
   (`made: 0`) until a release changes the land's code or a rule's version; a
   restart costs a member asking in its first seconds one "coming". To measure a
   start as production has it, before the day:
   `bun apps/api/test/cold-country.ts --plans <folder> --members 40 --after 120`.
   On a quiet machine (load 5 to 8 of 32 cores, 7 December) its table said:
   the capital made in 51 s and each outpost town in 18 to 19 s; the 40 members
   asking at once two minutes in were never told "coming", a home was taken in
   0.7 s at most and an outpost in 0.6 s; the longest everyday answer meanwhile
   (hello, the town, a Works yard) was 11 ms, and the serving thread was late by
   50 ms or more twice, by 85 ms at most.
6. To rehearse the day on a copy of production's yards (outside the
   repository; counts only): `bun apps/api/test/rehearse.ts <yards folder>
--plans <folder> --db <file>` (`docs/COUNTRY.md` 9).

A rollback while the country is open loses one case: a home moved away and back
under the release before notes no new placing (`play_state.placed`), so a page
from before that move names what the yard stands on again and plays on, on the
ground it drew. Accept it: turning the country off and on again for it shuts
every member out of the country for a case smaller than that.

`GET /plan/<mark>/<seed>/<part>` (no sign-in) answers a kept part's bytes,
`application/octet-stream`, `Cache-Control: public, max-age=31536000,
immutable`, gzipped for a browser that takes gzip (`Vary: Accept-Encoding`;
each part zipped once, off the serving thread, and kept so: the country's far
map is 16.8 MB as it is and 0.9 MB so). A part not kept yet is put
at the front of the line and answered `202` with `Retry-After` (1 to 30
seconds) and `{"code": "plan_part_coming"}`, kept by nobody; the Works' page
asks again then (`apps/works/src/country.ts`). Another mark, seed or part is
`404`. While the country is shut there is no folder, no thread and no route.

### Land records

A Works yard placed on a land of its own (a site's) names the land's record:
one canonical text the rules write (`landText`), named by its SHA-256 in hex
(`docs/COUNTRY.md` 7.4). Leaf keeps each in `works_lands`, written once and
never changed (`apps/api/src/play/lands.ts`). The play service asks a stored
state which records it names (`Played.needs`; a yard on the guild land names
none, found without reading it) and reads it with them; a catch-up worker is
given them with the job. Leaf holds the 64 records asked for last in memory, as
text and as read, so each is read from the database once while in use. A state
naming a record Leaf does not have does not read: Leaf logs which, and leaves it
as it is, still due.

`GET /land/<id>` (no sign-in: a land holds nothing of any player) answers the
record's text as `application/json`, `Cache-Control: public, max-age=31536000,
immutable`, or `404` with `no-store` for an id Leaf does not have. The Works'
page fetches the record of a yard it is given before reading the yard
(`apps/works/src/lands.ts`), a visit too. While the country is shut the table is
empty, so every id is `404`.

### The country's homes

While the country is open a player takes a site of the plan for their home,
and from then on their Works yard stands there, on its own land
(`apps/api/src/country/homes.ts`, `docs/COUNTRY.md` 6 and 8). Shut, every
route below is `404` with `country_shut`, and nothing is written.

| Route                                        | What it returns                                                                                               |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `GET /v1/game/country/towns/{town}/homes`    | The town's home sites, free or not, holding the yard or not, and the home.                                    |
| `POST /v1/game/country/homes`                | Takes `{ "site": <id> }` for a home, or moves one; answers its land and rev.                                  |
| `GET /v1/game/country/towns/{town}/claims`   | The town's claims: site, kind, owner's name. Needs no session.                                                |
| `GET /v1/game/country/towns/{town}/lands`    | Each site's land record, taken or free (its natural land). No session.                                        |
| `GET /v1/game/country/lands/{land}`          | Where the yard on a land record stands, and whose it is. Needs no session.                                    |
| `GET /v1/game/country/stills/{site}`         | The yard on a site as Leaf last kept it, not run. Needs no session.                                           |
| `GET /v1/game/country/towns/{town}/outposts` | A town's home sites as outposts, the next one's price and why not yet.                                        |
| `POST /v1/game/country/outposts`             | Takes `{ "site": <id> }` as an outpost; answers its land and rev.                                             |
| `DELETE /v1/game/country/outposts/{site}`    | Gives up the player's outpost there, while only its house stands.                                             |
| `GET /v1/game/country/places`                | The player's home and outposts, with the drive to each from the home's gate.                                  |
| `POST /v1/game/country/routes`               | Joins a loading dock and a cart dock in two of the player's yards by road; answers the route's name and dock. |
| `POST /v1/game/country/routes/carts`         | Takes `{ "route", "price" }`: buys the route of that name another cart; answers its carts and rev.            |
| `GET /v1/game/country/stills?sites=`         | Up to 16 sites' stills at once, each with the tag the page holds.                                             |
| `GET /v1/game/country/routes`                | Every cart route in the country, with a tag (`304` when held). No session.                                    |

- **The sites a player may take** (`{ "town", "home", "yard", "sites": [{ "site",
"kind", "free", "holds", "yours" }], "move" }`): every home site of an open town, whether it
  is somebody's, and whether it holds the player's yard (the plots it owns, has
  cleared, is clearing or has smog on, `holds`). A yard within the first ring is
  held by every site, so nothing is worked out for it; for one that has reached
  further, which sites hold it is seconds of work, done on the sites' thread
  and kept (what is being worked out is held apart from the answers kept, so
  none is worked out twice), and answered meanwhile `202` with `{ "code": "coming", "seconds" }`
  and `Retry-After`. Where fewer than 20 free home sites of the open towns hold
  the yard, the capital's answer lists its second-kind sites that hold it too
  (`"kind": "second"`). A player with a home is answered `"home": <site>`, the
  sites as for anybody with their own `"yours": true`, and `"move": { "allowed",
"code", "message", "from" }`: whether they may move it now, and if not why
  (`bought_land`, `moved_lately`) and from when; `"move"` is null for a player
  with no home. `"yard"` says whether the player has a Works yard at all: one with
  none is offered a site to start one on (the Works' page by Guild Town's gate).
- **Taking one**: the site's land is made on the sites' thread (`siteLand`
  under the home rule, as a land record), then in the yard's one transaction
  the record is kept, the claim kept (`world_claims`, migration 55) and the yard
  placed on the land and kept, or a new yard made there for a player with none.
  It answers `{ "site", "town", "land", "rev" }`, `land` the record's id
  (`GET /land/<id>`). Refused with `409`, keeping nothing: `site_taken`,
  `town_not_open`, `does_not_hold` (the message names the plot), `has_home`,
  `not_offered` (a second-kind site not offered to the yard: they are
  offered only to a yard fewer than 20 home sites hold, and only those whose
  land passes every check a home's land is held to, `SOUND_SECONDS`),
  `land_not_made` ("This site's land could not be made. Choose another site.":
  Leaf logs `country_land_not_made` and offers the site no more); `404`
  `no_such_site`; `400` `invalid_site` for a body that names no site; `202`
  while a part of the plan it needs is not kept yet.
- **Moving one**: the same call, for a player with a home, while every plot
  their yard holds is a guild plot (it holds none of its site's own land) and a
  day has passed since they last moved (the first take is no move). The yard
  goes to the new site as it went to the first, and in the one transaction the
  old claim is let go and the new kept (`moved_at`, migration 56); the old land
  record stays. Refused, keeping nothing, as a take is (`site_taken` for the
  player's own site too), and `bought_land` (naming a plot of the site's own)
  or `moved_lately` (saying from when).
- **Where a yard stands** (`{ "site", "kind", "town", "x", "y", "w", "h",
"gate": [x, y], "name" }`, in the country's tiles): the claim whose yard
  stands on a land record, for a page holding the yard (the player's own or one
  visited); `404` `no_such_claim` for a land on no claim, one a move left among
  them. Kept by a browser for 5 seconds, as a home can move.
- **A still** (`{ "site", "land", "rev", "tag", "rules", "state" }`): the yard that
  stands on a site as Leaf last kept it (`apps/api/src/country/stills.ts`), for
  a page drawing a neighbour's yard frozen. Nothing is caught up, run or
  written: `state` is what a visit is given (`{ "yard", "clock" }`), at the
  moment the yard was kept (`Game.still`), so it depends on `rev` alone. Its
  `tag` is the rev and 12 hex of a hash of whose yard it is on which land
  (`tagOf`): revisions are each player's own, and two yards holding the same
  plots are placed on one land record, so a site another player took could hold
  a yard at the rev a page holds, on the same land. Sent with the tag as `ETag`;
  asked with it in `If-None-Match`, an unchanged yard is `304` with no body. Kept by a browser for 10 seconds, and by Leaf: the last
  still of each site (the 256 asked for last), as sent, is given as it is for
  those 10 seconds, then the yard's rev is read again (one row) and the still
  made again only if it moved on. `404` `no_such_claim` for a site that is
  nobody's, or whose yard is not kept.
- **Several stills** (`?sites=<id>,<id>&held=<tag>,<tag>`, `held` optional,
  each empty for none held): `{ "rules", "stills": [...] }` in the order asked,
  each a still (`{ "site", "land", "rev", "tag", "state" }`), the same as the
  tag held (`{ "site", "tag", "same": true }`) or none (`{ "site", "none": true }`).
  At most 16 sites (`STILLS_AT_ONCE`), else `400` `invalid_sites`. A site is
  written as a number is (no 0 before it), else it is no site: `404`
  `no_such_site` in the path, `400` `invalid_sites` in the list.
- **Outposts** (`docs/COUNTRY.md` 8 and 10, `outpost-keeping.ts`): every town but the
  capital takes them, on its home sites (`outpostTown`). The list is
  `{ "town", "sites": [{ "site", "free", "yours", "drive" }], "price", "refused" }`:
  the next outpost's price (null past the third), and why one may not be taken
  now (null: it may). `drive` is the drive to the site from the player's home's
  gate, `{ "lanes", "roads" }`: its tiles through the towns' lanes at either end
  (each site's gate to its town's square) and along the roads between the
  squares, as a cart route between them goes (`legsOf`). They add up to the
  route's length (`routeLength`), which a route card says, so a drive has one
  length wherever it is said, and its time is each part at its own pace (core's
  `PACES`, `driveSeconds`). Null for a player with no home, or where no way joins
  them. A town's drives from a home are worked out together on the sites' thread
  (about 0.1 s a town) and kept for the 256 towns and homes asked for last, `202`
  meanwhile. `GET /v1/game/country/places` answers the player's places the same
  way, `{ "places": [{ "site", "kind", "town", "drive" }] }`: the home first
  (`"kind": "home"`, `"drive": { "lanes": 0, "roads": 0 }`), then each outpost in
  the yard's order with its drive from the home's gate; none for a player with
  no home. Taking one makes the site's land on the sites' thread under
  its town's kind's rule, then in the yard's one transaction keeps the record,
  the claim (kind `outpost`) and the yard with its new outpost and house, and
  posts its Coins, keyed as a command's are; asked again for the player's own
  outpost, it answers as taken and moves nothing. It answers as a home's take
  does; refused with `409` `site_taken`, `town_not_open`, `no_home`, `too_many`,
  `not_yet` (its tier's commission not done), `not_enough_coins` or
  `land_not_made` (as a home's), `404` `no_such_site`, `202` while a part is not kept. Giving one up answers `{ "rev" }`,
  or `409` `not_yours` or `not_bare` (something stands on it but its house).
- **The claims of a town** (`{ "town", "claims": [{ "site", "kind", "name" }]
}`, `name` null while Leaf knows none), kept by a browser for 5 seconds.
- **Marks.** Each claim is a mark in the country's room at its site's gate
  (`site:<id>`: the site, its kind, its owner's player id and name, its land
  record), put as Leaf starts, as a home is taken or moved, and each minute (one
  refresh at a time), so a name
  that changed or a claim a merge let go changes the room within the minute. A
  merge keeps the claims of the Works yard that stays.
- **The sites' thread** opens the country's region from the parts Leaf keeps
  in `PLANS_DIR` (it works no part out; a part not kept yet is "coming"),
  started at the first question and kept. On the seed's capital it holds about
  16 MB once opened, up to about 90 MB while a land is made; which of the 425
  home sites hold a yard is 2 to 5 seconds, a home's land 0.3 to 0.5 seconds,
  a second-kind site's 0.7 to 1.6.

### Trying the game on this machine

```sh
for app in town works battler; do (cd apps/$app && bun build index.html --outdir /tmp/play/$app --minify); done
bun apps/api/test/play.ts 4000 /tmp/play --crowd 6
```

The games Leaf plays are served as in production; The Little Raid needs it, and
opened with no Leaf answering shows a card saying so. Its screenshot tours
start one of these servers each (`apps/battler/review/tour.ts`).

This runs the real app at `http://127.0.0.1:4000/play/town/`, on a database in
memory, with the tests' stand-ins for the backend, Sierra and Mojang, so nothing
leaves the machine. It first plays a day: a member called Tester raids, wars,
finishes and rerolls quests, reaches a level and a dozen milestones, beside four
other members who raid and war with them and on their own. Two of the four are
then in the game (Birchwood in town, Mossling at the table) and stay so, and
two left a while ago and doze in town (Fernhollow three hours ago, Quillon
forty minutes ago, last at the Works). Pebblefoot, who is not in the guild, is
in town too, as a guest. Birchwood and Pebblefoot are in the town's live room
as well (`/v1/game/live`), walking about it: Birchwood round the square, and
Pebblefoot from spot to spot.

- The cookie `seq_session=tester` is Tester's session; any other, or none, is
  signed out. `/sign-in?return_to=<address>` sets it and goes back, as the
  website's sign-in does, and it is the `sign_in` that `hello` gives.
  `/sign-out?return_to=<address>` clears it and ends the session, as the
  website's does, until Tester signs in again: a live connection of theirs is
  closed as signed out once Leaf asks again.
- Each of the others has a session of their own, `as-<name>` in small letters:
  `/sign-in?as=quillon&return_to=<address>` sets it, for a second page as
  somebody else.
- `PUBLIC_ORIGIN` is `http://127.0.0.1:4000`.
- Ctrl-C, or SIGTERM, stops it as a deploy stops Leaf: live connections are told
  Leaf is restarting (1012), and event streams end, before the server goes.
- `--guest`: Tester is signed in but not in the guild, so they play as a guest.
- `--down`: the backend can't be asked who Tester is, so they answer 503.
- `--busy`: every minute a few of the four finish a raid together, for the guild's news.
- `--admin`: the backend knows one more session, `staff`, of Warden, a website
  admin not in the guild, so that
  `curl -H 'Authorization: Bearer staff' http://127.0.0.1:4000/v1/game/admin/activity`
  shows who played; `/sign-in?as=warden` signs a page in as them.
- `--crowd <n>`: n more members, each in a skin of their own, in the town's live
  room and walking about it along its paths: stopping a few seconds at each
  spot, now and then sitting on a log by the fire a while, and now and then
  waving, cheering, laughing or sending a heart. They say where they are only
  by being in the room. Every third is on a phone.
- `--at <place>:<n>[:<away>],...`: n more members at each game with a place in
  town (`works`, `table`, `grove`), saying so every half minute; the first `away`
  of each never do anything, so Leaf has them away. `--at works:8:2` has eight at
  the Works, two of them away.
- `--dice <n>`: Leaf's dice fall the same way every time from `n`, so a tour plays the same game each run.

For the tours it also serves `POST /test/play/raid` with `{ "stage": [...] }`,
which stages a moment at Tester's raid table that play does not reach by
itself (a run from a chosen seed, more acorns, a figure handed over, a new
member; `apps/api/test/stage-raid.ts`), and `POST /test/play/works`, which
does the same in Tester's yard (a yard kept part-way through the story or a new
one, a time away, a standing order filled; `apps/api/test/stage-works.ts`), and
`POST /test/play/town`, in Tester's town and camp (a new member's town, a
lived-in camp, a caller waiting, a time away, a full mailbox, Coins to shop
with; `apps/api/test/stage-town.ts`). The guild's own Leaf has no such route.

## Who played: the staff's view

Leaf records when players come, where they go in the game and for how long,
for the staff alone, to see how the game is played, to answer "what happened
to my game", and to notice anything out of the ordinary. It keeps no IP
address, browser string, where a player walks or what they point at. The
rules are `packages/core/src/visits.ts`; the store is `apps/api/src/activity`.

- **Visits** (`visits`): each stay in a place (`town`, `camp`, `works`,
  `table`). One opens when a player comes into one of Live's rooms of a place,
  or when their page says it is there (`PUT /v1/game/presence`), and is heard
  of again while they stay: by the room every 30 seconds, and by each call. It
  closes when they leave the room or their grace runs out, when they come to
  another place (a player has one open visit at most), or, not heard of for 90
  seconds, at the last time it was. A page's call in the place of the room a
  player then comes into is the same visit, the room's from then on. Each Leaf
  process has an id of its own (`instance`), and a visit is the one's that last
  heard of it. A deploy is nobody's leaving: Leaf stopping closes none, and hands
  its own open visits over before any connection closes (`Visits.handOver`): one
  a room of its kept is heard of at that moment and is no room's from then, and
  each is written with what its player last did. The next Leaf goes on with each
  as its player comes back, in the same visit, begun when it was; whoever does
  not come back is closed 90 seconds on, at the last time they were heard of.
- **Sessions** (`sessions`): visits by one player less than five minutes apart
  are one sitting: its start and end (null while a visit of it is open), its
  seconds, the seconds in each place (`places`, JSON) and `device`, `phone` or
  `desktop` as the page said when the session began (null when it said
  nothing), all kept up to date as its visits open and close.
- **Players** (`players_seen`): one row a player: first and last seen, all
  their seconds, their sessions, and their name and whether a guest as last
  known, written each time Leaf hears of them.
- **Time in each game** (`time_in`, migration 28, for a person's card): each
  stretch of a visit, from when it was last heard of to when it is heard of
  again or closes, goes to its place's game (`GAME_AT`: `town` and `camp` are
  the town's, `table` the raid's) as time played, or as time AFK when the
  player had done nothing for 5 minutes before it began (`playing`). Doing
  something is a batch with a command that is not a chore, or in a live room
  a move that goes somewhere (not a first move, nor a turn on the spot) or an
  act; Leaf hears it as it happens (`Visits.acted`, from a room at most every
  10 seconds) and writes it on the open visit (`acted_at`) as the visit is
  heard of, so the Leaf taking over in a deploy goes on from it. Kept for good.
  It began from what Leaf had: the time pages called each game since
  migration 23 as played, and the rest of each player's visits since as AFK.
- **Things done** (`activity`): what each game's commands log through the play
  service (`Done.log`), as JSON, by the names in `LOGGED` in core. A raid run
  is `raid_started` (`trail`), a `raid_room` for each room fought (`room`,
  `kind`, `won`, `resolve` left, the fight's `seconds`) and `raid_ended`
  (`trail`, `rooms_won`, `ended`: `won`, `lost` or `left`, and the `coins` it
  paid); the Works logs `works_plot` and `works_plan` (what was bought, and its
  `price`), `works_order` for a standing order handed over (`order`, `title`,
  `pay`) and `works_story` for each story order finished (`order`, its number
  in the story, `title`, `pay`).
- **Commands** (`command_days`): how many of each player's commands the play
  service did and how many it refused, by the UTC day. One sent again and
  answered from before is not counted again.

Every minute Leaf closes the visits gone silent, and removes up to 1,000 of the
visits, and as many of the sessions, that ended 180 days ago; the things done
180 days ago are removed whenever new ones are written (at most 1,000 of a
player's are written a UTC day); players are kept for good. Each write of
visits closes up to 100 gone silent first, and a read of the report closes them
all. A live room's word that everybody in it is still there is written 100
players to a transaction, so that no other write waits for more.

`GET /v1/game/admin/activity?days=<n>` lets in only a session the backend marks
as a website admin, and refuses anyone else with 403 `staff_only`. It covers
the last `n` UTC days, today the last (7 when left out, at most 90; one that is
not a whole number of 1 or more gets 400 `invalid_days`), and answers:

| Field     | What it holds                                                                                                                                                                                          |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `now`     | Leaf's clock.                                                                                                                                                                                          |
| `here`    | Who is in which place now: `id`, `name`, `guest`, `place`, `since`.                                                                                                                                    |
| `players` | Everyone with time in the period, most first: `first_seen_at`, `last_seen_at`, `seconds_total` (ever), `sessions` and `seconds` in the period, `places` (seconds), and `done`, their last five things. |
| `days`    | Each day, oldest first: `players`, `new_players`, `sessions` begun, `hours`, and `places` (hours), to two places; a visit across midnight counts on both days.                                         |
| `raid`    | `began`: runs begun in the period; `runs`: how many runs won how many rooms (so far, for one still going).                                                                                             |
| `works`   | `began`: players who first went to the Works in the period; `players`: how many of those there in it have filled how many story orders.                                                                |
| `odd`     | What is out of the ordinary, newest first: `id`, `name`, `rule`, `at` and `value`.                                                                                                                     |

The rules of `odd` (`ODD_RULES` in core) are a list to look at; nothing is done
about them:

| `rule`              | When                                                                  | `at`                   | `value`     |
| ------------------- | --------------------------------------------------------------------- | ---------------------- | ----------- |
| `coins_in_an_hour`  | A player's Coins rose more than 5,000 in an hour (the most each day). | The hour's first entry | Coins risen |
| `sessions_in_a_day` | More than 20 sessions begun in a UTC day.                             | The day                | Sessions    |
| `long_visit`        | A visit longer than 12 hours, ended or not.                           | When it began          | Its seconds |
| `refused_in_a_day`  | More commands refused than done in a day.                             | The day                | Refused     |

Coins are read from the ledger (`coin_entries`), leaving out Coins brought over
by hand from the old saves (`import:<player>`); refused commands from
`command_days`. What other players see of someone stays what it was: in town
now, or dozed off a while ago.

### A staff grant of a pull prize

`POST /v1/game/admin/grants` gives a player one of the pull game's prizes by
hand, as a pull would give it, for nothing. Like the report it lets in only a
website admin (403 `staff_only` for anyone else). The body:

```json
{ "player": "<Leaf id>", "figure": "crab40", "copies": 2, "dry": true }
```

`figure` is one of the raid's figures by its id, or `banner` a banner's id for
its headliner (one of the two); `copies` is 1 to 7, 1 when left out; with
`dry` true nothing is written and the answer says what it would do. It is a
`grant` command to the player's pulls, which only this route sends (no page
can), done through the play service as a batch is: the pulls' state holds the
copies (what the Grove shows), the awards follow from that state
(`pull:<prize>`, `copies:<prize>:<n>`, which the raid's roster and the camp
read) in the same transaction, and it is logged to the player's activity as
`pulls_granted` with `prize`, `copies`, `have`, and who gave it (`by`, `name`),
which the report's `done` shows. No Leaf, Seeds, counter or history changes.

The answer: `dry`, `player` (`id`, `name`), `prize` as the pull game names it,
`rarity`, `copies`, `had` and `have` (copies before and after), the `awards`
that follow, `by` (`id`, `name`) and `at`. A prize not open yet on Leaf's clock
gets 409 `not_released` ("Not released until 6 December."), one no release has
409 `no_such_prize`, a player Leaf has not seen 404 `no_such_player`, and a
body that is not one 400 `invalid_grant`. The grant takes one of the player's
batches, so while their commands come faster than Leaf takes them it gets 429
`slow_down`; ask again.

From where Leaf runs, the same grant without a website session (it is Leaf's own
`grantPrize` on Leaf's database beside the server; each write is kept only over
the `rev` it was made from):

```sh
bun apps/api/scripts/grant.ts <player id> figure=<id> | banner=<id> by=<staff Leaf id> [copies=1] [dry]
```

## Moving over

The few players with progress in the old saves (the `saves` table) had their
Little Raid and their Coins brought over once, by hand, on 22 November 2026,
with a tool that has since been deleted: each one's Coins as one ledger entry
keyed `import:<player>`, and their table as their `raid` play state with
everything drawn afresh. Nothing in the product reads an old save, and an old
slot takes no more writes once its game has moved.

Their yards were brought over the same way the same day: each as the
player's `works` play state, standing at Leaf's clock, with a new seed. That
tool is deleted too.

Their towns and camps were brought over once too: each as the player's `town`
play state, every thing standing given an id, the callers and the stream
afresh. That tool is deleted too.

## Rules the code is built on

1. **Leaf moves only through the ledger.** Every change to a balance is one
   row in `ledger_entries`, written with `postEntry`. Nothing else writes to
   `accounts`; a database trigger keeps it equal to the sum of the entries.
2. **The ledger is append-only.** Mistakes are corrected with a reversal entry,
   never by editing or deleting.
3. **Every write names the fact it records.** An idempotency key identifies the
   real-world event, such as one raid completion for one player, so a retry or
   a repeated report can never pay twice.
4. **Leaf is a whole number.** Use the `Leaf` type for amounts.
5. **A player is Leaf's `PlayerId`, and an account is a login.** A player who
   first came with a Minecraft account has that account's UUID; one who came
   with Discord alone has a random one. A Minecraft UUID from outside (a
   session, a feed, the backend) is a `MinecraftId`, and `Logins` says which
   player it signs in as: never use one as a player. Usernames are attributes;
   never key on them.
6. **Numbers that tune the game are data, not code.** Rates, prices and odds
   live in one place, not as literals scattered through handlers.
7. **Error responses are `{ "code", "message" }`.** Clients branch on `code`.
   JSON field names are `snake_case`, as in the other Sequoia services.
8. **Trust comes from the server.** Never credit Leaf on the word of a game
   client alone.
9. **Rules live in `packages/core`, I/O lives in `apps/api`.** Anything that
   decides an amount, an outcome or whether an action is allowed is a pure
   function in `core`, with a test beside it. The `apps/api` tests run against
   a real SQLite database in memory, with the production migrations; the
   database is never mocked.
10. **Writes that belong together share a transaction.** An activity, the Leaf
    it pays and the quest progress it causes are written by one
    `sql.withTransaction`, so none of them exists without the others.

## Deploying

Merging to `main` deploys. Coolify on the Sequoia server builds the
`Dockerfile` and replaces the running container; the app is `sequoia-leaf-prod`
in the `sequoia-leaf` project. The server applies new migrations when it
starts, before it takes requests.

A migration is a file in `apps/api/migrations` named `NNNN_name.ts` whose
default export is an Effect that runs its statements one `sql` call each: the
SQLite client runs a single statement per call, so a script of several is cut
short silently. Effect's migrator applies the ones a database has not seen, in
order, in one transaction, and records them in `effect_sql_migrations`.
`0010_schema.ts` is the whole schema as of migration 10, which every running
database had reached when the earlier migrations were folded into it; a new
database starts there. Changes go in `0011_name.ts` and up.

The app's settings and the DNS record are written down in [`infra/`](infra/)
as OpenTofu configuration. What the Coolify app is set up with:

- **A volume at `/data`** (`leaf-data`), which holds the database and survives
  deploys. The image runs as an unprivileged user that owns `/data`.
- **`PUBLIC_DIR`**, set by the image. `PUBLIC_ORIGIN` and `GAME_SIGN_IN_URL`
  are left at their defaults, which are production's.
- **`BACKEND_URL=http://sequoia-backend:8081`**, the backend's address on the
  server's private Docker network, so the credit feed and session checks never
  leave the machine.
- **`BACKEND_INTERNAL_TOKEN`**, the backend's `APP_INTERNAL_API_TOKEN`.
  Sierra takes the same token.
- **`SIERRA_URL=http://sequoia-sierra:8082`**, Sierra's internal API on the
  same network, for the awards feed.
- **`LEAF_RATES_WEBHOOK_URL`**, a webhook in the Branchmasters' #lets-go-gambling.
  At each start Leaf builds a rate card from the rules it runs with, posts it
  there once and edits that message whenever the card changes (it remembers the
  message in `announcements`). Add a line to `RULE_CHANGES` in
  `packages/core/src/rules.ts` with each change to the rates, so the card says
  what changed. Like the other secrets, it is set by hand in Coolify, runtime
  only, and kept out of `infra/`.
- **The network alias `sequoia-leaf`**, so other services on the server can
  reach it at `http://sequoia-leaf:3000`.
- **The domain `https://leaf.seqwawa.com`**. Its DNS record points straight at
  the server and is not proxied by Cloudflare; the certificate comes from
  Let's Encrypt.

The server logs one JSON object per line to stdout, which Coolify shows as the
app's logs: `started`, each run of a feed sync with what it recorded
(`credit_sync`, `achievement_sync`), each `snapshot`, every error with its
cause, and `stopped`, with how long each part of its stop took.

During a deploy the old and the new container run side by side for a few
seconds on the same database file. That is safe: SQLite locks the file between
them, and the credit sync's lease lets only one of them read the feed.
Otherwise the service is built to run as a single instance.

A game's state the new container wrote in a shape the old one cannot read is
answered 409 `state_unreadable` by the old one; a page asks again each second
for 30 seconds, as it does a Leaf without the play service (`play.ts` in the
kit), and shows the card for it only after.

A deploy starts the new container, waits for it to answer `/healthz`, and then
stops the old one with SIGTERM. The proxy in front (Traefik) shares requests
between every running container of the app and drops one only once it has
exited, so until the old process has exited, it is sent about half of all
requests, and the ones it can no longer answer fail with 502. So Leaf stops at
once, from the top down (`main.ts`, `serveLeaf` in `app.ts`):

1. Live closes this process's open visits and tells every player Leaf is
   restarting (1012). Their pages reconnect, to the new container.
2. Every event stream ends (`OpenStreams.end`). Its client reconnects too.
3. The HTTP server stops listening. A request already being answered has 200 ms
   to finish; whatever is still open then is closed.
4. The scheduled work is interrupted. A sync cut short rolls back its
   transaction and lets go of its lease, so nothing is left half written.
5. The database is closed, folding its write-ahead log back in, and the process
   exits 0, logging `stopped`.

Should that take longer than two seconds, the process exits anyway, with 1,
having logged `stop_overdue` and the part it was waiting for.

It used to linger. Bun's graceful stop waited up to eight seconds for open
responses to finish, and an event stream never finishes by itself, so the old
process stopped listening at once and then ran on, answering nothing. A deploy
measured from outside (`/healthz` four times a second) and on the server (the
containers' states twice a second):

```text
+15.8 s  the new container starts
+21.0 s  the new container is healthy; both are up
+26.6 s  the first 502; from here 12 of about 33 requests fail
+34.8 s  the last 502
+35.2 s  the old container is gone
```

From SIGTERM to exit, on this machine, with the real server and each kind of
connection players hold open:

| Open when it is told to stop                 | Before | Now    |
| -------------------------------------------- | ------ | ------ |
| Nothing                                      | 24 ms  | 23 ms  |
| A member's event stream                      | 8.0 s  | 17 ms  |
| The guild's event stream                     | 8.0 s  | 18 ms  |
| A live connection                            | 21 ms  | 20 ms  |
| A request in flight (waiting on the backend) | 2.5 s  | 215 ms |
| All four                                     | 8.0 s  | 230 ms |

On a deploy, that should leave only the requests the proxy sends the old
container in that fraction of a second to fail, where it was half of them for
eight seconds.

To run the image anywhere else:

```sh
docker build --tag sequoia-leaf .
docker run --publish 3000:3000 --volume leaf-data:/data --env BACKEND_INTERNAL_TOKEN=... sequoia-leaf
```

## Monitoring

Leaf is watched by Sequoia's monitoring stack (the `sequoia-monitor` repository):
Prometheus reads its metrics, Loki keeps its log lines, a probe asks
`https://leaf.seqwawa.com/healthz` from outside, and the `Leaf` dashboard in
Grafana shows them together.

**Metrics** are Prometheus text at `GET /metrics` on a listener of their own,
`LEAF_METRICS_BIND` (`0.0.0.0:9095` by default; the backend's services use 9091
to 9094). Nothing routes to it: the image does not publish the port and Traefik
has no label for it, so only Prometheus, on Coolify's `coolify` network, reaches
it as `sequoia-leaf:9095`. Leaf does not start if it cannot bind it; port 3000
answers `/metrics` with 404. The series (no label holds a player, a yard or a
path as it was asked):

| Series                                                                                                           | Labels                                                                                                         | What                                                                                                                                                                                                                                                                 |
| ---------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `http_requests_total`, `http_request_duration_seconds`                                                           | `method`, `route` (the template; `unmatched` for none), `status`                                               | Each answer, to its head; Live's opening once, as 101 or its refusal                                                                                                                                                                                                 |
| `background_job_runs_total`, `background_job_failures_total`, `background_job_last_success_timestamp_seconds`    | `name`                                                                                                         | `credit_sync`, `achievement_sync`, `snapshot`, `snapshot_offsite`, `silent_visits`, `tend_sweep`, `restand`, `missed_levels`, `rate_card`. A run did something, or failed; the snapshot's and the offsite copy's last success are read from the files as Leaf starts |
| `leaf_live_players`, `leaf_live_connections`, `leaf_live_rooms`                                                  |                                                                                                                | Who is in Live now                                                                                                                                                                                                                                                   |
| `leaf_live_opened_total`, `leaf_live_closed_total`, `leaf_live_handoffs_total`, `leaf_live_frames_dropped_total` | `how` (`page`, `drop`, `leaf`) on closed                                                                       | Connections, and frames that could not be taken                                                                                                                                                                                                                      |
| `leaf_live_refused_total`                                                                                        | `reason` (the code)                                                                                            | Openings turned away before their upgrade                                                                                                                                                                                                                            |
| `leaf_live_ticks_total`, `leaf_live_rooms_flushed_total`                                                         |                                                                                                                | Live's ticks, and the rooms that sent a snapshot at one: their rates' ratio is rooms flushed a tick                                                                                                                                                                  |
| `leaf_live_frames_sent_total`, `leaf_live_bytes_sent_total`                                                      | `kind` (`motion`, `about`)                                                                                     | Frames given to players' connections, and their bytes: rooms' snapshots, and who is about                                                                                                                                                                            |
| `leaf_play_commands_total`                                                                                       | `game`, `outcome` (`taken`, `refused`, `failed`, `slow`, `invalid`)                                            | Play commands; a rule's refusal is counted, never logged                                                                                                                                                                                                             |
| `leaf_play_job_seconds`                                                                                          | `game`, `kind` (`open`, `visit`, `batch`, `tend`), `phase` (`queue`, `simulation`, `codec`, `sqlite`, `other`) | Where each play job's time went; a catch-up's slices summed in it                                                                                                                                                                                                    |
| `leaf_play_slice_seconds`                                                                                        | `game`, `kind`, `phase` (`queue`, `simulation`)                                                                | Each slice of a catch-up on the workers: its wait for a turn, and its run                                                                                                                                                                                            |
| `leaf_play_overdue_seconds`                                                                                      | `game`                                                                                                         | How long the state due a tend longest has been due                                                                                                                                                                                                                   |
| `leaf_page_errors_total`, `leaf_page_errors_dropped_total`                                                       | `page`, `kind`; `limit`                                                                                        | Pages' reports of their failures, and those let go                                                                                                                                                                                                                   |
| `leaf_event_loop_delay_{p50,p99,max}_seconds`                                                                    |                                                                                                                | The event loop's delay over the last 15 seconds                                                                                                                                                                                                                      |
| `leaf_database_bytes`                                                                                            | `file` (`database`, `wal`)                                                                                     | The database's files                                                                                                                                                                                                                                                 |
| `process_*`                                                                                                      |                                                                                                                | CPU, memory, threads and file descriptors, as the Rust services name them                                                                                                                                                                                            |

**Log lines worth knowing**, besides those under [Deploying](#deploying): each is
one JSON object, with `level` and `annotations`.

- `http_error`: every 5xx answer, once, with `method`, `route`, `status`,
  `code` and `ms`; an `ERROR` with the defect behind it in `cause` for a 500, a
  `WARN` otherwise. Never a body, a cookie or a header.
- `http_slow`: a `WARN` for any other answer that took over a second.
- `live_refused`: a `WARN` for each Live opening turned away, with its `code`,
  `status` and the `player` when known.
- `page_error`: a `WARN` for each page's report (`POST /v1/game/page-errors`,
  sent by the kit's `report.ts`): the `player` when signed in, `page`, `kind`
  (`error`, `rejection`, `sign_in`, `no_server`, `first_read`, `reloads`,
  `live`, `assets`), the rules' `version`, `browser`, `message` and the first of the
  `stack`, with no query strings. Leaf keeps ten a minute from a player (pages
  not signed in share one such allowance) and sixty a minute in all.
- `call_trouble`: an `INFO` for a page's report of kind `call`, through the same
  route and allowances: how greeting Discord in a call went wrong or slow,
  before anyone is signed in, as `trouble` (`<why> platform=<desktop|mobile>`
  and what else the page found): `sdk_import` (its SDK did not load),
  `sdk_threw` (it would not start), `ready_slow` (no READY in 15 s; the page
  waits on), `ready_late` (it came), `ready_unparsed` (a READY came that the
  SDK did not take), `authorize_failed` (with Discord's code). Discord's SDK
  2.5.0 is patched (`patches/`) to take a READY for a player with no picture
  (`user.avatar: null`), which it otherwise drops, never greeting the page
  (discord/embedded-app-sdk#386).
- `live`, once a minute, as above; `tended`, `credit_sync`, `snapshot`, and
  each job's failure as an `ERROR` naming the job.

In Grafana's Explore, on Loki, every line of Leaf's across deploys is
`{app="sequoia-leaf-prod"} | json`; its warnings and errors are
`{app="sequoia-leaf-prod", level=~"WARN|ERROR"}`, and one kind of line is, for
example, `{app="sequoia-leaf-prod"} | json | message="page_error"`.

## Backups

Every six hours the server writes a snapshot, a complete copy of the database
consistent as of one moment, to `/data/backups`, and keeps the newest 28, which
is a week. Another process makes each one (`apps/api/src/backup/vacuum.ts`),
reading the database file beside Leaf, so Leaf goes on answering meanwhile. A
snapshot is an ordinary SQLite file. To restore one, stop the app
in Coolify, copy the snapshot over `/data/leaf.db`, delete `leaf.db-wal` and
`leaf.db-shm` beside it, and start the app.

When the four `BACKUP_S3_*` variables are set, each new snapshot is also
copied off the server to that bucket (`apps/api/src/backup/offsite.ts`), and
the name of the one copied last is kept beside them in `offsite-copied`. A
failed attempt, whether the snapshots could not be read, the bucket did not take
one, or `offsite-copied` could not be written, is logged as an `ERROR` with its
`reason` (`snapshots_unreadable`, `upload_failed` or `record_not_written`) and
`last_copied_at`, counted as a failure of `snapshot_offsite`, and
the whole attempt is made again ten minutes later. No directory yet is no
snapshot, not a failure. Only the newest snapshot is copied, so if the bucket is
unreachable for longer than six hours, the snapshots taken meanwhile are
skipped, apart from the last. Leaf never deletes anything in the bucket; give it a rule that
deletes old copies. The local snapshots protect against a bad deploy, the
copies against losing the server.

To restore from the bucket, download a copy with any S3 client, or from the
Cloudflare dashboard for R2, and restore it as above.

## Corrections in the ledger

Two corrections were run by hand on 2026-11-19 and their code removed afterwards
(see sequoia-leaf#18 and #23). Their entries stay in the ledger, with memos that
name them:

- **Raid shares** (#18): the credit feed had paid each raid member the whole
  party's rating. Overpaid raids were reversed (`undo:raid:<completion>:<player>`)
  and the member's share paid in their place (`raid:<completion>:<player>:share`);
  levels the lower XP no longer reached were reversed (`undo:level:<player>:<level>`),
  so reaching one again pays it again (`level:<player>:<level>:2`).
- **Guild shares** (#23): the feed had split each raid's rating among allies in
  the party too. Members were paid the rest of their share
  (`raid:<completion>:<player>:guild-share`), and every earn of the 16 players who
  were never in Sequoia was reversed (`undo:<key>`).

At each start Leaf pays the levels reached and not paid for (`missed_levels`).
It looks only at the accounts with an entry since its last look that changed
their XP or their level payouts, and at every such account once more when the
level rules change; it records how far it got (`level_checks`) a hundred
accounts at a time, so one stopped halfway goes on at the next start, and then
on to the newest entry. Each check takes the record with a number of its own and
writes it only while it is still its own, so two at once (in a deploy) never
skip a payout. A correction run by hand is looked at the same way at the next
start.

## License

GNU Affero General Public License, version 3 only (`AGPL-3.0-only`). See
[LICENSE](LICENSE).
