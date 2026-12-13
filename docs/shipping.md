# Shipping from a Leaf checkout

1. Run `./leaf check` and judge your pictures or other evidence. Use `./leaf gate HEAD` for rule, save or server memory changes. Open the PR. Use `./leaf read NUMBER` for the head and findings.
2. Run `./leaf ship NUMBER FULL_HEAD_SHA` as soon as the head is ready for CI. It waits up to 15 minutes for green checks and previous releases without holding the ship lock. Use `--wait 0` for an immediate answer. A failed check or changed head stops the command.
3. The command checks the head, CI and reviews again under the local worktree lock. If it waited and there are findings, it stops for your judgment. Address anything players would hit. If the head is still good, repeat the command. It squash-merges at that SHA, waits for Release, then checks the signed revision, running images and recent errors with `./leaf status`.
4. If interrupted after merging, run the same command again. It resumes the release check. A later release may include this commit. For a merge that changed no runtime inputs, the command verifies the existing pod.

For a PR with Works journeys, the green CI job records the Git tree the browsers played. If main has changed the proposed tree, ship starts CI on the new merge and releases the lock while it waits. It keeps your head unchanged. A conflict, a fork that needs updating or a last-second change outside the lock stops the merge.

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
