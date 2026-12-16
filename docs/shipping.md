# Shipping from a Leaf checkout

1. Run `./leaf check` and judge your pictures or other evidence. Use `./leaf gate HEAD` for rule, save or server memory changes. Open the PR. Use `./leaf read NUMBER` for the head and findings.
2. Run `./leaf ship NUMBER FULL_HEAD_SHA` once. Green PRs from worktrees of the same clone queue in arrival order. Only live callers take part. The first takes all waiting green heads when the previous release clears. A lone PR ships as before. If its tested tree is stale, ship updates the remote branch with main and waits for fresh checks.
3. For a group, ship makes one squash per PR and checks the combined tree against main in one Ship run. A conflict drops the later PR. If CI fails, one more run checks each possible single omission in parallel. Ship takes the first green result, preferring earlier PRs. The omitted builder gets the failed run link. If the shared machinery fails, the callers say why and ship individually.
4. Ship checks heads, reviews, CI and main again before publishing. A changed head or unread finding leaves the group. Judge findings, fix anything players would hit and use the latest head from `./leaf read NUMBER` to resume. A moving main needs a fresh proof.
5. Ship temporarily targets a copy of main while it moves each remote PR branch to its own squash. It restores the main target and checks that GitHub sees those heads before advancing main in one push. Each update requires the expected SHA. Ship verifies the PRs were marked merged. The original heads stay in the shared clone under `refs/leaf-ship/original/NUMBER/SHA`. Local branches, files and indexes stay put.
6. Each caller gets its own commit and the shared Release result. Ship checks the signed revision, running images and recent errors once. A later release may include this commit. With no runtime changes it verifies the retained release. After an interruption use the latest head from `./leaf read NUMBER` to resume.

Allow 15 minutes per CI run plus queue time. `--wait SECONDS` sets a single wait budget instead. `--wait 0` ships only if ready immediately. Rollbacks always ship alone on the main they gated. Fork authors must update their own branches.

Use `./leaf ship --stats` from any worktree for the last 24 hours of verified PRs in this clone, including the median and worst times. The numbers are seconds in line after turning green (queued), waiting on checks including retries (ci), and from merge to verified rollout (rollout). Rechecking a release does not count it twice.

Shipping needs Python 3, Git, an authenticated GitHub CLI with access to run Actions, and access to thasus. The commands read and merge only in notes-supply/leaf.

## Hold automatic publication

Green PRs ship together automatically. A hold delays publication across separate pushes to main.
For a memory watch run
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
