# Shipping from a Leaf checkout

1. Run `./leaf check` and judge your pictures or other evidence. Use `./leaf gate HEAD` for rule, save or server memory changes. Open the PR. Use `./leaf read NUMBER` for the head and findings.
2. Run `./leaf ship NUMBER FULL_HEAD_SHA` once. Green PRs from worktrees of the same clone line up in arrival order. Only the first can update or merge. If main moves, ship merges it into the remote PR branch and keeps your place through fresh checks. Your local branch, files and index stay put. A failing check, conflict or someone else's push stops the ship and frees the place.
3. Ship checks the head, reviews and CI under the release lock. The green CI job must name the exact Git tree proposed against current main, including every Works journey the change needs. If ship stops on findings, judge them and fix anything players would hit. To continue, use the command it prints with the latest head.
4. Ship squash-merges at the checked head, waits for Release and verifies the signed revision, running images and recent errors. After an interruption use the latest head from `./leaf read NUMBER` to resume. A later release may include this commit. For a merge that changed no runtime inputs, ship verifies the existing pod.

Allow 15 minutes for each round of CI plus time in line. `--wait SECONDS` sets a single wait budget instead. `--wait 0` ships only if ready immediately. A rollback remains pinned to the main it gated. Fork authors must update their own branches.

Shipping needs Python 3, Git, an authenticated GitHub CLI with access to run Actions, and access to thasus. The commands read and merge only in notes-supply/leaf.

## Group several merges

Automatic publication is immediate. For a memory watch run
`./leaf hold --by "performance lead" --why "memory watch" --until 11:43:44`.
The deadline is the next occurrence of that UTC time. Defaults are the Git name, "batching releases"
and 30 minutes. Use public wording. The marker branch stores the label and reason in a commit.
`./leaf status` and `./leaf ship` show the hold. A second hold reports the current one.

Pages can still ship if the writer image stays pinned and deployment files are unchanged since the
last promotion. A pending server change keeps the combined release on hold. Use `--all` to hold pages
too. A hold cannot stop a release already past its final promotion check.

A separate Actions job requests publication of main at expiry. Every release checks the time itself.
`./leaf rush` requests one publication without changing the hold. `./leaf resume` ends it early and
requests publication. A marker from an older checkout holds everything until resumed manually.
Check `./leaf status SHA --wait 180` for a runtime change. An unchanged tree keeps the previous image.
