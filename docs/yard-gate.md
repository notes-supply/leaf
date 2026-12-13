# Compare a change with live Works yards

From a Leaf checkout with thasus access, run `./leaf gate 855` for a PR head or `./leaf gate HEAD` for a
committed local revision. The base is freshly fetched `origin/main`. Use `--base REF` to change it.
Both sides run the same recorder from this checkout. Only changes committed in Git are compared.

One short-lived Job on the volume's node takes a read-only snapshot of Works yards and lands.
Only the init container mounts the database. The rule processes receive their source over stdin
and read the private copy in memory. They have no service account token or network access.
The job takes at most 4 cores and 2 GiB and expires after 360 seconds. If the slot is busy, the
command waits up to 16 minutes for it. The client removes its own Job on exit.

Success means every yard ran the full hour on both sides and matched. Differences list an ordinal
within this snapshot, a field and a delta for numeric values. A failed or partial run gives no proof.
Keep diagnostics on a controlled machine. Report only totals publicly. For an intended change, judge
the changed fields and run the change's own dry run. This comparison alone does not measure server memory.

## Open a private preview

Use `./leaf preview HEAD --yard 1` or replace HEAD with a PR number. Add `--hour` to advance the yard
by one hour or `--outposts` to enable that switch in the rehearsal. Open the printed localhost link on
the same machine. The ordinal is relative to a fresh snapshot and can change between runs.

The checkout needs its usual Bun dependencies. It builds public pages from the selected commit.
The test listener and recorder from this checkout run with that revision's code and the deployed
image's API dependencies. One yard is loaded on a synthetic test account. Other accounts, payments,
balances and world claims are simulated or absent. Nothing writes back to the original.

Keep the preview and any pictures private. It shares the gate slot and runs for up to 15 minutes
with 2 cores and 2 GiB. Press Ctrl-C as soon as you finish to return the slot.
