# Shipping from a Leaf checkout

1. Run `./leaf read NUMBER` for the PR head, checks and current review findings. Read the findings and fix what would affect players.
2. Run `./leaf ship NUMBER FULL_HEAD_SHA`. The command takes a lock shared by local worktrees and checks the head and CI again. It squash-merges at that SHA, waits for Release, then checks the signed revision, running image and recent errors with `./leaf status`.
3. If interrupted after the merge, run the same command again. It resumes the release check. A later release may include this commit. For a merge that changed no runtime inputs, the command verifies the existing pod instead.

The commands need Python 3, Git, an authenticated GitHub CLI and access to thasus. They read and merge only in notes-supply/leaf. When the deployment is busy, leave the current writer to finish before shipping again.

## Group several merges

Automatic publication is immediate. `./leaf hold` creates a marker branch. A release checks it
before building and again just before promotion. It cannot stop a rollout already past that point.
Merge the changes as usual. A held merge reports that it is still waiting for a release.

`./leaf rush` requests one publication of current main and leaves the marker alone.
`./leaf resume` removes the marker and requests a release so a held merge never needs an
empty commit. Both request a workflow run. Use `./leaf status SHA --wait 180` for a runtime
change. An unchanged tree keeps the previous image. A newer main can supersede an in-flight build.
