"""Set a runtime world switch for subsequent operations on Leaf."""
import argparse
import subprocess
import sys

# A single short transaction. The old entries remain as the audit history.
FLIP = """
import { Database } from "bun:sqlite";
const [name, mode] = process.argv.slice(1);
if (!["WORLD_OUTPOSTS","WORLD_GROW"].includes(name) || !["on","off","default"].includes(mode)) process.exit(2);
const db = new Database(process.env.DATABASE_PATH, { readwrite:true, create:false });
db.exec("PRAGMA busy_timeout=2000");
const set = db.transaction(() => {
  const last = db.query("SELECT value FROM world_switches WHERE name=? ORDER BY id DESC LIMIT 1").get(name);
  const from = last?.value == null ? "default" : last.value ? "on" : "off";
  const at = Date.now();
  if (from !== mode) {
    db.query("INSERT INTO world_switches(name,value,at) VALUES (?,?,?)")
      .run(name,mode === "default" ? null : Number(mode === "on"),at);
  }
  return {name, from, to:mode, at};
});
console.log(JSON.stringify(set.immediate()));
db.close();
"""

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("name", choices=["WORLD_OUTPOSTS", "WORLD_GROW"])
    parser.add_argument("mode", choices=["on", "off", "default"])
    args = parser.parse_args()
    result = subprocess.run(["kubectl", "--context", "thasus", "--request-timeout=20s", "-n", "leaf",
                             "exec", "deploy/leaf", "-c", "leaf", "--", "bun", "--smol", "-e",
                             FLIP, args.name, args.mode], stderr=subprocess.DEVNULL)
    if result.returncode:
        sys.exit("Could not confirm the switch. Repeat the command to set the same value again.")
