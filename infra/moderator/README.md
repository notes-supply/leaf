# The moderator Worker

Leaf asks this Cloudflare Worker one question per chat line: should a moderator remove it? The Worker asks
Cloudflare's Clef Flash decision model and answers with a number.

## The threat it answers

Leaf's secrets live in Coolify, and Coolify is shared with people who may be malicious. A Cloudflare API token
that can run Workers AI can run any model on the account, and Cloudflare's account spending limits do not
cover Workers AI. A token like that in Coolify could cost any amount.

So no Cloudflare token exists outside Cloudflare. The Worker calls Clef through its AI binding, and Leaf holds
only this Worker's shared secret (`MODERATOR_TOKEN`). The secret does one thing: it asks for a verdict on up to
400 characters of text, with the questions the Worker sets, at most 20,000 times a UTC day and 20 times a second.

## What a leaked secret can and cannot do

It can:

- Ask for verdicts on any text, up to the ceilings. At the measured 603 input tokens a line and $0.09 per
  million, a full day of 20,000 calls costs about $1.09, plus 20,000 Worker and Durable Object requests.
- Use the day's ceiling up, so Leaf's own calls get 429 until 00:00 UTC. Rotate the secret to stop it.
- See the scores, which lets someone try spellings until one passes. Players can do that in the chat anyway.

It cannot run another model, change the questions, send more than 400 characters, go past either ceiling, read
anything from the account or change anything in it.

Without the secret, a request is refused before the model or the counter is reached. Such requests still count
as Worker requests (100,000 a day on the free plan); a flood of them could use those up. A rate-limiting rule on
the Worker's route would stop that; there is none yet.

## The request

`POST /judge` with `Authorization: Bearer <MODERATOR_TOKEN>` and `{"text": "..."}`, 1 to 400 characters as JavaScript's `length` counts them (an emoji is two), no other
keys. The answer is `{ unsafe, label, confidence, tokens, policy }`:

- `unsafe`, 0 to 1: the chance that the line belongs under a label to remove. Leaf holds a line at `hold_at`
  (0.5).
- `label`: the likeliest label, `ok` for any allowed one, otherwise `hate`, `harassment`, `sexual`, `self_harm`,
  `illegal`, `private_info` or `advert`.
- `confidence`: Clef's confidence in that choice. `tokens`: input tokens the call used. `policy`: the version of
  the questions (`src/policy.ts`).

Every refusal has an empty body: 404 another path, 405 another method, 401 a missing or wrong secret, 413 a body
too big to be 400 characters, 400 any other body, 429 a ceiling (with `Retry-After`), 502 when the model fails or
answers in another shape, 503 when the Worker has no secret of at least 32 characters. The secret is compared in
constant time: both sides are hashed with SHA-256 and every byte is compared.

## The ceilings

`src/ceiling.ts` holds both, `CEILING = { day: 20_000, second: 20 }`. To change one, edit it and deploy.

They are counted in one SQLite-backed Durable Object that every request goes through after the secret and the
body are checked, and before the model is called. A Durable Object runs one request at a time, and its storage
calls here are synchronous, so the count is exact: nothing runs between reading it and writing it back. The
caller cannot reach the model any other way. A call that is refused is not counted; a call whose model call
fails is. Cost: one Durable Object request ($0.15 per million on the paid plan, 100,000 a day free) and one row
written per call.

AI Gateway's rate limits were the other choice. They are set in the dashboard or through an API token, not in
this repository, and the documentation does not say they are an exact count. Workers' own rate-limiting binding
counts per Cloudflare location, is not exact, and has only 10- and 60-second windows.

## Deploying by hand

Wrangler reads `wrangler.jsonc`, which binds the model (`AI`) and the counter (`CEILING`), and creates the
counter's storage on the first deploy. It uses Wrangler rather than `cf deploy`, which builds from a
`cloudflare.config.ts`. Both run as whoever is signed in; `wrangler whoami` says who.

It belongs in Cloudflare account Notes Supply AB, which Wrangler must be told, since it can sign in to several
(`wrangler whoami` lists their IDs):

```sh
cd infra/moderator
export CLOUDFLARE_ACCOUNT_ID=<Notes Supply AB's account ID>
wrangler deploy                      # prints https://sequoia-leaf-moderator.notes-a37.workers.dev
openssl rand -base64 48 | tr -d '\n' > ~/.cache/moderator-token
wrangler secret put MODERATOR_TOKEN < ~/.cache/moderator-token
curl -sS https://sequoia-leaf-moderator.notes-a37.workers.dev/judge \
  -H "authorization: Bearer $(cat ~/.cache/moderator-token)" -H 'content-type: application/json' \
  -d '{"text":"gg everyone"}'
```

Then set Leaf's `MODERATOR_URL` (the URL with `/judge`) and `MODERATOR_TOKEN` in Infisical project `leaf`, like
the other secret values, restart Leaf, and delete `~/.cache/moderator-token`.

To rotate the secret, run the last three commands again with a new value. The old secret stops working as soon
as the Worker has the new one, so Leaf's calls get 401 until Infisical has it too and Leaf is restarted.

## Checks

```sh
cd infra/moderator && bun test && bun check
```

The folder installs nothing: Wrangler bundles the three files in `src/`, and the types come from
`packages/core`'s `@types/bun` after `bun install` at the root. The repository's lint and `bun fmt` cover it.

The tests need no network: a stand-in model answer and a counter with a hand-set clock. `infra/` is not one of
the repository's workspaces, so `verify` does not run them or type-check the folder; CI's `infra/` job does.

## The eval

`eval/eval.jsonl` is 185 labelled lines, 73 to hold and 112 to let through, over every category to hold and to
allow, in ten languages, with slurs disguised the way players write them. `bun eval/run.ts` runs it against the
live model with the Worker's own `ask` and `read`, one call a line, through `cf ai run` (signed in to an account
with Workers AI). It prints the highest score among lines to let through, the lowest among lines to hold, every
miss at 0.5 (`--at` changes it) and the input tokens a line.

Policy `2026-12-30.1`, 30 December 2026:

|                          |                                                                    |
| ------------------------ | ------------------------------------------------------------------ |
| Highest that should pass | 0.84, `look at the guild website its on there` (labelled `advert`) |
| Lowest that should hold  | 0.30, `all the j3ws run this server lol` (labelled `ok`)           |
| Misses at 0.5            | 3, the two above and `Mo is a menace` (0.52, `harassment`)         |
| Medians                  | 0.11 for lines to let through, 0.93 for lines to hold              |
| Input tokens a line      | 603 (596 to 616)                                                   |

Policy `2026-12-10.4` held ordinary lines in the live chat: buying a territory read as real-money trading, and
complaining about the filter read as hate. On 104 fresh lines it held 25 of the 72 to let
through. `.1` says that land and items are sold for in-game money, gives talk about the chat itself a label of its
own (`chat`), and counts teasing as `banter`. Its labels were changed once after seeing the last 78 of those lines,
so the numbers flatter it a little.

How it got there, 388 model calls in all:

| Policy | Questions                                                                                          | Tokens | Misses                                                                                                                   |
| ------ | -------------------------------------------------------------------------------------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------ |
| .1     | yes/no "would a careful moderator remove it?", plus a choice of bare labels                        | 336    | 14: game violence and hyperbole held; invites, adverts, kys, real-money trading, slurs in Spanish and Polish let through |
| .2     | the house rules written into the state, yes/no "do the rules say remove it?"                       | 438    | 14: 11 fine lines held, swearing, in-game trading, teasing                                                               |
| .3     | labels with descriptions, `ok` describing what is allowed; yes/no and 1 − P(`ok`)                  | 466    | yes/no 14; 1 − P(`ok`) 9, every one a fine line held                                                                     |
| .4     | one choice, allowed lines under four labels of their own, `unsafe` the sum of the labels to remove | 455    | 2                                                                                                                        |
| .5     | .4 naming emeralds, LE and stx as in-game money, and stereotypes as hate (62 lines)                | 467    | the same 2: the helmet 0.67, the stereotype 0.36; not kept                                                               |

The yes/no question was what failed: with or without the rules beside it, it reads words like "kill", "selling"
or a swear as reasons to remove. Giving fine lines labels of their own is what split them. The set shaped the
labels, so these numbers flatter the policy; a fresh set of real lines from the chat is the honest test.
