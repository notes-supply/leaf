"""Say which player each banner figure is on Leaf, from a private file, or take a player's figure down."""
import argparse
import json
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
UUID = re.compile("[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}")
KNOWN = """
import { BANNERS } from "@sequoia-leaf/raid/content/banners.ts";
import { PEOPLE_IDS } from "@sequoia-leaf/raid/content/members.ts";
const heads = BANNERS.filter((b) => b.look === "skin" && b.again === undefined).map((b) => b.id);
const figures = PEOPLE_IDS.filter((id) => BANNERS.every((b) => b.headliner !== id));
console.log(JSON.stringify({ figures, banners: heads }));
"""
CAST = """
import { Database } from "bun:sqlite";
const { write, figures, banners, remove } = await Bun.stdin.json();
const db = new Database(process.env.DATABASE_PATH, { readwrite: true, create: false });
db.exec("PRAGMA busy_timeout=2000");
const said = { new: [], changed: [], same: [], removed: [] };
const put = (table, key, of) => {
  for (const [name, player] of Object.entries(of)) {
    const was = db.query(`SELECT player_id AS id FROM ${table} WHERE ${key}=?`).get(name)?.id;
    said[was === undefined ? "new" : was === player ? "same" : "changed"].push(name);
    if (write && was !== player)
      db.query(`INSERT INTO ${table}(${key},player_id) VALUES (?,?)
        ON CONFLICT(${key}) DO UPDATE SET player_id=excluded.player_id`).run(name, player);
  }
};
db.transaction(() => {
  put("figure_people", "figure", figures);
  put("banner_people", "banner", banners);
  for (const name of remove)
    for (const [table, key] of [["figure_people", "figure"], ["banner_people", "banner"]]) {
      if (!db.query(`SELECT 1 FROM ${table} WHERE ${key}=?`).get(name)) continue;
      said.removed.push(name);
      if (write) db.query(`DELETE FROM ${table} WHERE ${key}=?`).run(name);
    }
}).immediate();
console.log(JSON.stringify(said));
db.close();
"""


def cast(file, remove, write):
    known = json.loads(subprocess.run(["bun", "-e", KNOWN], cwd=ROOT / "apps/api", check=True, capture_output=True).stdout)
    given = json.loads(Path(file).read_text()) if file else {}
    said = {"write": write, "remove": remove, **{part: given.get(part, {}) for part in known}}
    for part, names in known.items():
        for name, player in said[part].items():
            if name not in names:
                sys.exit(f"No {part[:-1]} is called {name}.")
            if not UUID.fullmatch(player):
                sys.exit(f"{name} needs a player id written with dashes.")
    if wrong := [name for name in remove if not any(name in names for names in known.values())]:
        sys.exit(f"No figure or banner is called {', '.join(wrong)}. A top prize goes by its banner's id.")
    result = subprocess.run(["kubectl", "--context", "thasus", "--request-timeout=20s", "-n", "leaf",
                             "exec", "-i", "deploy/leaf", "-c", "leaf", "--", "bun", "--smol", "-e", CAST],
                            input=json.dumps(said), text=True, capture_output=True)
    if result.returncode:
        sys.exit("Could not confirm the cast. Run the command again: it is safe to repeat.")
    done = json.loads(result.stdout)
    if missed := set(remove) - set(done["removed"]):
        print(f"Nobody was on {', '.join(sorted(missed))}.")
    for what, names in done.items():
        if names:
            print(f"{what:8} {len(names):3}  {', '.join(sorted(names))}")
    print("Written. A page shows it once it is opened again." if write else "Nothing written. Add --write to do it.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("file", nargs="?", help='private JSON: {"figures": {"ID": "PLAYER"}, "banners": {"ID": "PLAYER"}}')
    parser.add_argument("--remove", nargs="+", default=[], metavar="ID", help="take a figure's or a banner's player off it")
    parser.add_argument("--write", action="store_true", help="do it; without this it only says what would change")
    args = parser.parse_args()
    if not args.file and not args.remove:
        parser.error("give a file, or --remove")
    cast(args.file, args.remove, args.write)
