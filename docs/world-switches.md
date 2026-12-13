# World switches

The lead can change these settings without deploying. Run the command from a Leaf checkout with
thasus access. It prints the previous override, new override and time. A repeated setting is a no-op.

- `./leaf flip WORLD_OUTPOSTS on` offers new outposts. Use `off` to stop new takes. Existing outposts
  still work and can be given up.
- `./leaf flip WORLD_GROW off` stops automatic growth after the current sweep. Use `on` to let the next
  sweep run. Sweeps start on claims, on startup and every 10 minutes.
- Use `default` in place of `on` or `off` to follow the deployment again. To undo a flip, set the
  previous override shown in the receipt.

Each change is an append to the switch history in SQLite. No public route writes it. The switches
affect an open world only. Opening the world itself still loads the map at startup.
