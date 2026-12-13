# Shipping from a Leaf checkout

1. Run `./leaf read NUMBER` for the PR head, checks and current review findings. Read the findings and fix what would affect players.
2. Run `./leaf ship NUMBER FULL_HEAD_SHA`. The command takes a lock shared by local worktrees and checks the head and CI again. It squash-merges at that SHA, waits for Release, then checks the signed revision, running image and recent errors with `./leaf status`.
3. If interrupted after the merge, run the same command again. It resumes the release check. A later release may include this commit. For a merge that changed no runtime inputs, the command verifies the existing pod instead.

The commands need Python 3, Git, an authenticated GitHub CLI and access to thasus. They read and merge only in notes-supply/leaf. When the deployment is busy, leave the current writer to finish before shipping again.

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
