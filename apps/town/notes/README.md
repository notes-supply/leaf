# Patch notes

Each file here (`<id>.json`) is one entry in the in-game News tab. In Discord it is a line in the day's digest, or, with `"post": "now"`, a post of its own as soon as it is out (`.github/workflows/news.yml`). Never delete an old note.

Notes follow the game's own rules for words too (`docs/game-text.md`).

## Writing style

A note is a guildmate posting in the Discord, not a company. CI's note writer reads this section as its whole brief on voice (`apps/town/review/note-writer.ts`), so a change here changes every note it writes.

- Lower case is fine. Keep it short.
- Dry and a bit funny: one joke a note at most, and none when nothing is funny.
- The facts stay exact: what changed, the key or button as the game names it, prices as numbers.
- A fix may own up lightly ("our bad"), but not every fix, and never as a sign-off line tacked on the end.
- Every sentence in `lines` and `more` is 25 words or fewer (`apps/town/src/notes-words.test.ts`).
- Never hype words, never more than one emoji, never a member's name or a joke about a real person, never mean about players.
- Never file names, PR numbers or code words.

It must not read as machine-written. Type it the way a person types a quick message: say the thing, maybe one dry aside, stop.

- No long dashes, and no hyphen standing in for one. Use a period or a comma.
- No "not X, but Y", "it's not just X" or "not only".
- No lists of three for rhythm.
- No stock phrases: "say goodbye to", "level up", "game-changer", "seamless", "dive in", "we're excited", "buckle up".
- No question to open a note, and no tidy moral or punchline to close every one.
- No exclamation marks in a row, and no emoji as decoration.
- No reassurance: "that's for good", "everyone sees it".
- No bracketed aside that explains a joke.

The writer refuses a note with a long dash or one of those phrases (`SLOP` in `apps/town/review/note-writer.ts`).

Examples:

- title "the town stopped being a slideshow"; lines "walking around town is smooth now. the camera used to wobble like it had three coffees."
- title "you can talk now (be nice)"; lines "there's a chat in town. press Enter, type, regret." and "a very judgy robot reads every line first, so keep it wholesome."
- title "the knowing cone has opinions"; lines "new in the shop: ask the Knowing Cone anything and everyone nearby sees its answer." and "500 Leaf. it is never wrong. it is sometimes rude."
- title "camps stopped freezing, our bad"; lines "leaving a camp right as you arrived used to freeze the page. now it just takes you back."

## Who writes it

CI does (`.github/workflows/note.yml`). On a pull request from a branch of this repository that adds no file here and has no `no-note` label, Claude Haiku reads the change and either writes a note, committed to the pull request's branch as `apps/town/notes/<id>.json`, or labels the pull request `no-note` and says why in the job summary. Pull before you push again. To ask again, remove the label. To write a note yourself, add the file: the writer then stays out. Notes come for new features, changes players see or feel, and fixes to things players could hit; refactors, tests, CI, docs, server work with nothing to see yet and switches that ship off get none.

There is no API key: the job signs in with its GitHub OIDC token through Workload Identity Federation (the Claude Console's federation rule for this repository). A failed sign-in writes nothing and says why in the job summary. `bun apps/town/review/note-writer-eval.ts` runs the same prompt over the merged pull requests in `note-writer-eval.json` and prints what it would have written.

## Schema

```json
{
  "id": "my-update",
  "at": "2026-12-02T00:00Z",
  "title": "Short, clear title",
  "lines": ["One or two short sentences summarizing the change."],
  "more": [
    {
      "head": "Optional details heading",
      "points": ["Short bullet explaining how to use it or what else changed."]
    }
  ]
}
```
