"""Give a player Leaf from the staff: one ledger entry, without XP. The same reason never pays a player twice."""
import argparse
import json
import re
import subprocess
import sys

UUID = re.compile("[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}")
MOST = 1_000_000
GIVE = """
import { Database } from "bun:sqlite";
const { player, amount, why, write } = await Bun.stdin.json();
const db = new Database(process.env.DATABASE_PATH, { readwrite: true, create: false });
db.exec("PRAGMA busy_timeout=2000");
const key = `staff:gift:${player}:${why}`;
const balance = () => db.query("SELECT balance FROM accounts WHERE player_id=?").get(player)?.balance ?? 0;
const give = db.transaction(() => {
  const seen = db.query("SELECT name, guest FROM players_seen WHERE player_id=?").get(player);
  if (!seen) return { is: "unknown" };
  const said = { name: seen.name, guest: seen.guest === 1, had: balance() };
  const discordOnly = db.query(`SELECT 1 FROM leaf_ids AS m WHERE m.player_id=? AND m.for_discord=1
    AND NOT EXISTS (SELECT 1 FROM logins AS l WHERE l.kind='minecraft' AND l.player_id=m.player_id)`).get(player);
  if (discordOnly) return { is: "discord" };
  const past = db.query("SELECT balance_delta AS amount FROM ledger_entries WHERE idempotency_key=?").get(key);
  if (past) return { is: "given", ...said, amount: past.amount, has: said.had };
  if (!write) return { is: "dry", ...said, amount, has: said.had + amount };
  db.query(`INSERT INTO ledger_entries
    (player_id,kind,balance_delta,xp_delta,origin,idempotency_key,actor,memo,created_at)
    VALUES (?,'earn',?,0,'staff',?,'staff',?,?)`).run(player, amount, key, why, Date.now());
  return { is: "written", ...said, amount, has: balance() };
});
console.log(JSON.stringify(give.immediate()));
db.close();
"""


def give(player, amount, why, write):
    if not UUID.fullmatch(player):
        sys.exit("The player needs a Leaf id written with dashes.")
    if not 1 <= amount <= MOST:
        sys.exit(f"Give from 1 to {MOST:,} Leaf.")
    result = subprocess.run(["kubectl", "--context", "thasus", "--request-timeout=20s", "-n", "leaf",
                             "exec", "-i", "deploy/leaf", "-c", "leaf", "--", "bun", "--smol", "-e", GIVE],
                            input=json.dumps({"player": player, "amount": amount, "why": why, "write": write}),
                            text=True, capture_output=True)
    if result.returncode:
        sys.exit("Could not confirm the gift. Run the same command again: it never pays twice.")
    done = json.loads(result.stdout)
    if done["is"] == "unknown":
        sys.exit("Leaf does not know that player.")
    if done["is"] == "discord":
        sys.exit("They signed in with Discord only, and Leaf would keep their player from joining the Minecraft "
                 "account they link later. Give it once they have linked one.")
    print(f'{done["name"]}{" (guest)" if done["guest"] else ""}: {done["had"]:,} to {done["has"]:,} Leaf')
    print({
        "dry": "Nothing written. Add --write to do it.",
        "given": f'Nothing written: they already got {done["amount"]:,} Leaf for this reason.',
        "written": f'Given {done["amount"]:,} Leaf. Their page shows it once it is opened again.',
    }[done["is"]])


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("player", help="Leaf player id")
    parser.add_argument("amount", type=int, help="whole Leaf")
    parser.add_argument("why", help="a short reason, kept in the ledger")
    parser.add_argument("--write", action="store_true", help="do it; without this it only says what would change")
    args = parser.parse_args()
    give(args.player, args.amount, args.why, args.write)
