# Undo one main commit

Run `./leaf rollback SHA` with the main commit that introduced the problem. If several PRs shipped
together, use the individual PR's squash SHA from `git log --first-parent origin/main`. Use
`--no-note` for a dark change. The command applies the inverse to current main in Git's object
store. The working tree and live database are untouched. It gates the resulting commit, opens a
PR and uses the same shipping checks as `./leaf ship`. The rollback ships alone so the base
that passed the gate stays fixed.

Use `./leaf rollback SHA --rehearse` to build the inverse and run the live yard comparison without
pushing a branch, opening a PR or merging. The full command rechecks main while holding the ship
lock immediately before merging. If another builder shipped first, check the new base.

A conflict, migration or failed gate stops before publication. Fix forward when newer saves or
schema changes require it. If main moves, the PR changes or review findings need judgment, inspect
the printed PR and its current head before continuing. During a release hold use `./leaf rush`
after merging. Check the signed result with `./leaf status SHA --wait 180` using the new merge SHA.
