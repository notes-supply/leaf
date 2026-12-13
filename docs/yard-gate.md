# Compare a change with live Works yards

From a Leaf checkout with thasus access, run `./leaf gate 855` for a PR head or `./leaf gate HEAD` for a
committed local revision. The base is freshly fetched `origin/main`. Use `--base REF` to change it.
Both sides run the same recorder from this checkout. Only changes committed in Git are compared.

One short-lived Job on the volume's node takes a read-only snapshot of Works yards and lands.
Only the init container mounts the database. The rule processes receive their source over stdin
and read the private copy in memory. They have no service account token or network access.
The job takes at most 4 cores and 2 GiB and expires after 360 seconds. If another gate owns the
name, let it finish. The client removes its own Job on exit.

Success means every yard ran the full hour on both sides and matched. Differences list an ordinal
within this snapshot, a field and a delta for numeric values. A failed or partial run gives no proof.
Keep diagnostics on a controlled machine. Report only totals publicly. For an intended change, judge
the changed fields and run the change's own dry run. This comparison alone does not measure server memory.
