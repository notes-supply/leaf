# Compare a change with live Works yards

From a Leaf checkout with thasus access, run `./leaf gate 855` for a PR head or `./leaf gate HEAD` for a
committed local revision. The base is freshly fetched `origin/main`. Use `--base REF` to change it.
Both sides run the same recorder from this checkout. Only changes committed in Git are compared.

One short-lived Job on the volume's node takes a read-only snapshot of Works yards and lands.
Only the init container mounts the database. The rule processes receive their source over stdin
and read the private copy in memory. They have no service account token or network access.
The job takes at most 4 cores and 2 GiB. It expires after 10 minutes for the full comparison and
6 minutes for a dry run. The command waits up to 16 minutes for a busy slot and removes its own Job on exit.

Success means every yard ran the full hour on both sides and matched. Differences list an ordinal
within this snapshot, a field and a delta for numeric values. A failed or partial run gives no proof.
Keep diagnostics on a controlled machine. Report only totals publicly. For an intended change, judge
the changed fields and run the change's own dry run. This comparison alone does not measure server memory.

## Run the revision's own dry run

Use `./leaf gate 913 --dry fell-refund` to check a ledger calculation, or
`./leaf gate HEAD --dry world` to check every yard's land and each claim's site.
The command runs one script at the selected commit. Use the ordinary gate separately for the hour comparison.
Run all production dry runs here. Never run a script or simulation in the serving pod.

For a new dry run, commit `apps/api/test/NAME-dry-run.ts` with a line like this one.

```ts
// leaf-dry: play_state works_lands world_homes world_regions world_stood? -> yards moved returned lost
```

- List tables on the left and count names on the right. A missing table stops the run unless marked
  with `?` for a pending migration. A missing optional table stays absent in the snapshot.
- Read `process.argv[2]` with `new Database(path, { readonly: true })` from `bun:sqlite`. The reader
  copies all rows of just those tables in one transaction, including committed WAL changes. This is
  a data copy without indexes, triggers or constraints. The deployed image supplies the first region
  and API dependencies. Request `world_regions` for the regions grown since.
- Print one JSON object with exactly those keys and nonnegative safe integer values. Use exit 0 for
  success or 1 for a failed check whose counts should still be seen. On a crash, the Job returns
  the exception kind and up to 8 source locations. The command recovers literal error messages from
  the selected revision. Dynamic values, member rows and the script’s raw logs stay in the Job.
  The original felling script has a reader for its two summary lines.
- Run `./leaf gate HEAD --dry NAME` before pushing or replace HEAD with the PR number. The same
  slot and time limit apply. Code and snapshot share 128 MiB of temporary storage.

## Open a private preview

Run `./leaf preview HEAD --outposts` and open the printed localhost link on the same machine.
It signs you in to Works with a settled yard eligible for its first outpost. The test account starts
on that yard's own site with 1,000,000 test Coins. Take a gate on the map, build a loading dock
there and a cart dock at Home, then use **Send to** on the loading dock to join them.
`bun apps/works/review/outpost-shots.ts --preview HEAD` runs this trip in Chromium without pictures.
Set `PREVIEW_CARTS=1` to wait the extra 190 seconds and check for carts drawn on the road.

Replace HEAD with a PR number or another commit. Add `--hour` to advance the yard by one hour.
`--yard N` always selects that exact ordinal, even if it cannot take a gate. Ordinals can change
between snapshots. Without `--outposts`, the default is yard 1 and the test purse is unchanged.

The checkout needs its usual Bun dependencies. It builds public pages from the selected commit.
The test listener and recorder from this checkout run with that revision's code and the deployed
image's API dependencies. The reader copies only the selected yard, its land, its home site and
the public grown regions. The rehearsal restores the home and any held outposts to a synthetic
account. Other members, their claims and their balances stay out. Nothing writes back to the original.

Keep the preview and any pictures private. It shares the gate slot and runs for up to 15 minutes
with 2 cores and 2 GiB. Press Ctrl-C as soon as you finish to return the slot.
