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
