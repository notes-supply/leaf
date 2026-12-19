# Patch notes

Each file here (`<id>.json`) is one entry in the in-game News tab. Only a break, a gift or something every player must act on gets `"post": "now"`, which sends Discord the full note as soon as the release is live. Leave it out for everything else, new features included, so Discord can group them. Never delete an old note.

Notes follow the game's own rules for words too (`docs/game-text.md`).

## Writing style

A note is a guildmate posting in the Discord, not a company. CI's note writer reads this section as its whole brief on voice (`apps/town/review/note-writer.ts`), so a change here changes every note it writes.

- Lower case is fine. Keep it short.
- A title names the thing and what changed. Make sense to someone who reads only that line.
- Write for a member who has never opened this part of the game. Say where it is and how to get there before what changed. Leave out names the game has not shown them yet.
- Keep jokes in the body. One dry aside at most, and none when nothing is funny.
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

- title "Arms reach 1 to 4 tiles each way"; lines "Press an Arm and set Pick up and Drop separately. Shorter trips are faster."
- title "The research tree fits a phone"; lines "Tap Find to search for a study. Pinch to zoom in on it."
- title "Town chat opens with Enter"; lines "Press Enter to talk to people in town. A very judgy robot reads each line first."
- title "You can leave a camp as soon as you arrive"; lines "Leaving right as you arrived used to freeze the page. Now it takes you back."

## Who writes it

CI does (`.github/workflows/note.yml`). On a pull request from a branch of this repository that adds no file here and has no `no-note` label, the same writer as Discord reads the change and either writes a note, committed to the pull request's branch as `apps/town/notes/<id>.json`, or labels the pull request `no-note` and says why in the job summary. Pull before you push again. To ask again, remove the label. To write a note yourself, add the file: the writer then stays out. Write only about changes members can see or feel. Fixes to something first shipped that UTC day get no separate note. Nor do tests, CI, docs or features still switched off.

There is no API key: the job signs in with its GitHub OIDC token through Workload Identity Federation (the Claude Console's federation rule for this repository). A failed sign-in writes nothing and says why in the job summary. `bun apps/town/review/note-writer-eval.ts` runs the same prompt over the merged pull requests in `note-writer-eval.json` and prints what it would have written.

## When Discord gets a post

Delivery is off unless the Actions repository variable `LEAF_LANDING_NEWS` is `true`. On first activation, group the old digest backlog into one post with `gh variable set LEAF_LANDING_NEWS -R notes-supply/leaf --body true && gh workflow run news.yml -R notes-supply/leaf --ref main -f catch_up=true`. Set the variable to `false` to stop new delivery jobs. This leaves the News tab, patch note writer and read-only replays available.

After a Release succeeds, News checks the build served by Town and the writer's health. It records when each note first became available. A hold or a future date keeps it out until it is live. A note marked `"post": "now"` goes alone straight away. Other notes go together after 20 quiet minutes, 90 minutes from the first one or midnight UTC, whichever comes first. A release with no new notes leaves those times alone.

When nothing in a group deserves a headline, the job records that decision and leaves the notes unposted. They join the closing count of the next ordinary post with a headline. At 00:00 UTC, any fixes still waiting from the previous day go in one line. An immediate note never takes that count. The waiting job renews at most every 4 hours so a missed scheduled run cannot strand fixes.

Only the waiting job can be replaced. The next release, a half-hour recovery check or `gh workflow run news.yml --ref main -f resume=true` picks up the original times. The poster saves the exact message in Actions for 90 days before sending. Each configured webhook gets the same copy.

Headlines in a group are for things members can now do or will notice on their own. Small fixes share one count at the end. A rejected draft goes back to the writer once with the failed check. If the second draft fails or the writer is offline, up to 5 notes supply their own headings and one sentence each. Prices and progression come first, then actions to try, then numbers. Newer notes break ties.

The original commit holds a success mark per note and channel. One mark proves the whole saved post arrived and lets the next run fill in missing marks. A refused post stays queued. If the job loses Discord's reply, it flags that channel and holds that post so a retry cannot send it twice. Check the channel against the saved post. Use its first note's id and commit, and the channel key from the failed job. Run just the matching command, then resume.

```sh
# Present in Discord
gh api "repos/{owner}/{repo}/statuses/$sha" -f state=success -f context="news/$channel/$id" -f description="Posted to Discord"
# Absent from Discord
gh api "repos/{owner}/{repo}/statuses/$sha" -f state=success -f context="news/attempt/$channel/$id" -f description=missing
```

For a read-only replay use `gh workflow run news.yml -f replay=YYYY-MM-DD -f through=FULL_MAIN_SHA`. The artifact includes each post, its character count and its fallback. Times use the end of each promoted Release run as the closest historical record of when it went live. Add `-f evaluate=true` to judge the original changes on their original bases. Neither replay job has a webhook or permission to write receipts.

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
