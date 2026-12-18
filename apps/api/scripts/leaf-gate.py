#!/usr/bin/env python3
"""Compare Works rules or run a committed dry run on thasus. Private snapshots stay in the Job."""
import argparse
import base64
from contextlib import contextmanager
import json
from pathlib import Path
import re
import runpy
import subprocess
import sys
import time
import uuid

ROOT = Path(__file__).resolve().parents[3]
BUN = runpy.run_path(str(Path(__file__).with_name("bun-options.py")))["OPTIONS"]
KUBE = ["kubectl", "--context", "thasus", "--request-timeout=20s", "-n", "leaf"]
NAME = "leaf-gate"
EXACT = "packages/factory/review/exact.ts"

# Only the fixed init container sees the database, on a read-only mount. No immutable=1:
# the writer's WAL matters. Close the read transaction before doing any simulation.
SNAPSHOT = """
import { Database } from "bun:sqlite";
import { mkdirSync, writeFileSync } from "node:fs";
try {
  const db = new Database("/data/leaf.db", { readonly: true });
  db.exec("PRAGMA query_only=ON; BEGIN");
  mkdirSync("yards/lands", { recursive: true });
  let n = 0;
  for (const {state} of db.query("SELECT state FROM play_state WHERE game='works' ORDER BY player_id").iterate()) {
    writeFileSync("yards/" + String(++n).padStart(6, "0") + ".json", state);
  }
  for (const {id,body} of db.query("SELECT id,body FROM works_lands").iterate()) {
    if (!/^[a-f0-9]{64}$/.test(id)) throw new Error();
    writeFileSync("yards/lands/" + id + ".txt", body);
  }
  db.exec("ROLLBACK");
  db.close();
  if (!n) throw new Error();
} catch {
  console.error("Could not take a complete read-only Works snapshot.");
  process.exitCode = 1;
}
"""

# A preview exposes just one yard to the requested revision. Use the signed image's
# reader and rules here. Never pass a member identity, balance or session to the rig.
PREVIEW = """
import { Database } from "bun:sqlite";
import { mkdirSync, writeFileSync } from "node:fs";
import * as F from "/app/packages/factory/src/index.ts";
try {
  const db = new Database("/data/leaf.db", { readonly: true });
  db.exec("PRAGMA query_only=ON; BEGIN");
  const land = db.query("SELECT body FROM works_lands WHERE id=?");
  const rows = db.query(`SELECT s.state, h.site FROM play_state s
    LEFT JOIN world_homes h ON h.player_id=s.player_id WHERE s.game='works'
    AND (? OR h.site IS NOT NULL) ORDER BY s.player_id LIMIT ? OFFSET ?`);
  let picked = false;
  for (const {state, site} of rows.iterate(ordinal, ordinal ? 1 : -1, ordinal ? ordinal-1 : 0)) {
    const records = F.landsNamed(state).map(id => [id, land.get(id).body]);
    if (!ordinal) {
      // A fresh gate needs a settled yard with the commission already done.
      if (records.length !== 1) continue;
      const lands = new Map(records.map(([id,body]) => [id, F.landFromRecord(body,id)]));
      const {history, stamp, ...raw} = JSON.parse(state);
      const yard = F.FACTORY.decode(JSON.stringify(raw), lands);
      if (!yard || yard.outposts.length || F.outpostRefusal(yard, 1000000)) continue;
    }
    mkdirSync("yards/lands", { recursive: true });
    writeFileSync("yards/yard.json", state);
    writeFileSync("yards/home", JSON.stringify(site));
    for (const [id,body] of records) writeFileSync("yards/lands/" + id + ".txt", body);
    picked = true;
    break;
  }
  if (!picked) throw new Error();
  mkdirSync("regions");
  for (const row of db.query("SELECT region, file, ground, sites, height FROM world_regions ORDER BY region").iterate()) {
    const dir = "regions/" + row.region + "/";
    mkdirSync(dir);
    writeFileSync(dir+"world.json",row.file);
    for (const name of ["ground","sites","height"]) writeFileSync(dir+name+".png",row[name]);
  }
  db.exec("ROLLBACK");
  db.close();
} catch {
  console.error("Could not copy the selected yard and public world.");
  process.exitCode = 1;
}
"""

INSTALL_SOURCE = """
import { cpSync, mkdirSync, readdirSync, rmSync, symlinkSync } from "node:fs";
const bytes = Buffer.from(await Bun.stdin.arrayBuffer());
rmSync("src", { recursive: true, force: true });
await new Bun.Archive(bytes).extract("src");
// Dry runs use the deployed first region. Preview already built its browser with those same files.
if (process.argv[1] === "dry") cpSync("/app/packages/world/data", "src/packages/world/data", { recursive: true });
mkdirSync("src/node_modules/@sequoia-leaf", { recursive: true });
for (const name of readdirSync("src/packages")) {
  symlinkSync("../../packages/" + name, "src/node_modules/@sequoia-leaf/" + name);
}
for (const name of ["effect","@effect"]) {
  symlinkSync("/app/apps/api/node_modules/" + name, "src/node_modules/" + name);
}
"""

# Only literal table names enter the reader. A trailing ? denotes a table
# introduced by a pending migration. Keep the WAL visible and the source read-only.
DRY_SNAPSHOT = r"""
import { Database, constants } from "bun:sqlite";
try {
  const db = new Database("snapshot.db",
    constants.SQLITE_OPEN_READWRITE | constants.SQLITE_OPEN_CREATE | constants.SQLITE_OPEN_URI);
  db.run("ATTACH DATABASE ? AS live", [source]);
  db.exec("BEGIN");
  const exists = db.query("SELECT 1 FROM live.sqlite_schema WHERE type='table' AND name=?");
  for (const spec of tables) {
    const name = spec.replace(/\?$/, "");
    if (!/^[a-z][a-z0-9_]*$/.test(name)) throw new Error();
    if (!exists.get(name)) {
      if (spec.endsWith("?")) continue;
      throw new Error();
    }
    db.run('CREATE TABLE main."' + name + '" AS SELECT * FROM live."' + name + '"');
  }
  db.exec("COMMIT");
  db.close();
} catch {
  console.error("Could not copy the requested tables.");
  process.exitCode = 1;
}
"""

# Keep both streams in the Job. An exception can name a save, as can Bun's
# source excerpt. Send only the kind and verified positions in the revision.
DRY_RUN = r"""
import { realpathSync } from "node:fs";
const [script, ...fields] = process.argv.slice(1);
const files = new Set(new Bun.Glob("**/*.ts").scanSync({cwd: "src"}));
async function tail(stream) {
  let end = "";
  const decoder = new TextDecoder();
  for await (const chunk of stream) end = (end + decoder.decode(chunk, { stream: true })).slice(-16384);
  return end;
}

async function crash(end) {
  const root = realpathSync("src") + "/";
  const lines = end.split("\n");
  const i = lines.findLastIndex(line => /^(?:error|Error|RangeError|TypeError|SyntaxError|ReferenceError):/.test(line));
  if (i < 0) return null;
  const frames = [];
  for (const line of lines.slice(i + 1)) {
    const m = /^\s+at (?:[^()]*\()?([^()]+):(\d+):(\d+)\)?$/.exec(line);
    if (!m || !m[1].startsWith(root)) continue;
    const file = m[1].slice(root.length);
    if (!/^(?:[\w-]+\/)*[\w.-]+\.ts$/.test(file) || !files.has(file)) continue;
    const row = Number(m[2]), col = Number(m[3]);
    const source = (await Bun.file(m[1]).text()).split("\n")[row - 1];
    if (!source || !col || col > source.length + 1) continue;
    frames.push([file, row, col]);
    if (frames.length === 8) break;
  }
  return frames.length ? [lines[i].split(":")[0], frames] : null;
}
try {
  const child = Bun.spawn([process.execPath, script, process.cwd() + "/snapshot.db"], {
    cwd: "src", stdin: "ignore", stdout: "pipe", stderr: "pipe"
  });
  const [out, end, status] = await Promise.all([new Response(child.stdout).text(), tail(child.stderr), child.exited]);
  const output = out.trim();
  const failure = status && await crash(end);
  if (failure) {
    console.log(JSON.stringify(failure));
    process.exit(3);
  }
  if ((status !== 0 && status !== 1) || !output || output.length > 65536) throw new Error();
  let counts;
  if (script === "apps/api/test/fell-refund-dry-run.ts") {
    // #913 predates the JSON convention. Its next lines include per-member rows.
    const [first, second] = output.split("\n");
    const a = /^Works yards: (\d+); unreadable (\d+); that paid for felling (\d+); settled already (\d+)\.$/.exec(first);
    const b = /^Felled more than 10 at a place: (\d+)\. Owed: (\d+) yards, (\d+) Coins in all\.$/.exec(second);
    counts = [...a.slice(1), ...b.slice(1)].map(Number);
  } else {
    const result = JSON.parse(output);
    if (!result || typeof result !== "object" || Array.isArray(result) ||
        Object.keys(result).length !== fields.length) throw new Error();
    counts = fields.map(key => result[key]);
  }
  if (counts.length !== fields.length || !counts.every(n => Number.isSafeInteger(n) && n >= 0)) throw new Error();
  console.log(JSON.stringify(counts));
  process.exitCode = status;
} catch {
  process.exitCode = 2;
}
"""

# Transport source code in, never a snapshot out. Both sides use the same recorder.
INSTALL = """
import { mkdirSync, symlinkSync } from "node:fs";
const {trees, exact} = JSON.parse(await Bun.stdin.text());
for (const [dir, data] of Object.entries(trees)) {
  await new Bun.Archive(Buffer.from(data, "base64")).extract(dir);
  mkdirSync(dir + "/node_modules/@sequoia-leaf", { recursive: true });
  symlinkSync("../../packages/core", dir + "/node_modules/@sequoia-leaf/core");
  await Bun.write(dir + "/packages/factory/review/exact.ts", exact);
}
"""

COMPARE = """
import { resolve } from "node:path";
const exact = dir => resolve(dir, "packages/factory/review/exact.ts");
const record = dir => Bun.spawn(["bun", exact(dir), "record", "yards", "--private", "--pair"], {
  stdout: Bun.file(dir + ".log"), stderr: "ignore"
}).exited;
const codes = await Promise.all(["base", "head"].map(record));
if (codes.some(code => code !== 0)) process.exit(2);
const check = Bun.spawn(["bun", exact("base"), "gate", "yards", "base.log", "head.log"], {
  stdout: "inherit", stderr: "ignore"
});
process.exit(await check.exited);
"""


def job(image, node, ticket, seconds=360, cores=4, *, preview=None, tables=None):
    snapshot = SNAPSHOT if preview is None else f"const ordinal = {int(preview)};\n" + PREVIEW

    if tables is not None:
        snapshot = ('const source = "file:/data/leaf.db?mode=ro"; const tables = '
                    + json.dumps(tables) + ";\n" + DRY_SNAPSHOT)

    def container(name, program, reader=False):
        mounts = [{"name": "work", "mountPath": "/work"}]
        if reader:
            mounts.append({"name": "data", "mountPath": "/data", "readOnly": True})
        return {
            "name": name, "image": image, "workingDir": "/work", "volumeMounts": mounts,
            "command": ["bun", "--smol", "-e", program],
            "env": [{"name": key, "value": value} for key, value in BUN.items()],
            "resources": {
                "requests": {"cpu": "250m", "memory": "256Mi"},
                "limits": {"cpu": "500m" if reader else str(cores), "memory": "256Mi" if reader else "2Gi"},
            },
            "securityContext": {"allowPrivilegeEscalation": False, "readOnlyRootFilesystem": True,
                                "capabilities": {"drop": ["ALL"]}},
        }

    labels = {"app.kubernetes.io/name": NAME, "run": ticket}
    # No service, no Leaf or Alloy selectors. The namespace default denies all traffic.
    pod = {
        "automountServiceAccountToken": False, "enableServiceLinks": False,
        "nodeSelector": {"kubernetes.io/hostname": node}, "restartPolicy": "Never",
        "terminationGracePeriodSeconds": 2,
        "securityContext": {"runAsNonRoot": True, "runAsUser": 1000, "runAsGroup": 1000,
                            "seccompProfile": {"type": "RuntimeDefault"}},
        "volumes": [
            {"name": "data", "persistentVolumeClaim": {"claimName": "leaf-data", "readOnly": True}},
            {"name": "work", "emptyDir": {"medium": "Memory", "sizeLimit": "128Mi"}},
        ],
        "initContainers": [container("snapshot", snapshot, True)],
        "containers": [container("gate", f'await Bun.sleep({(seconds+5)*1000})')],
    }
    return {
        "apiVersion": "batch/v1", "kind": "Job", "metadata": {"name": NAME, "labels": labels},
        "spec": {"backoffLimit": 0, "activeDeadlineSeconds": seconds, "ttlSecondsAfterFinished": 15,
                 "template": {"metadata": {"labels": labels}, "spec": pod}},
    }


def git(*args):
    return subprocess.check_output(["git", *args], cwd=ROOT, timeout=30)


def revision(ref):
    if ref.isdecimal() and len(ref) < 8:
        number = int(ref)
        ref = f"refs/leaf/pr/{number}"
        git("fetch", "--quiet", "origin", f"+refs/pull/{number}/head:{ref}")
    return git("rev-parse", "--verify", "--end-of-options", ref + "^{commit}").decode().strip()


def code(base, head):
    def archive(sha):
        data = git("archive", "--format=tar.gz", sha, "packages/core/src", "packages/core/build",
                   "packages/core/package.json", "packages/factory/src", "packages/factory/package.json")
        return base64.b64encode(data).decode()

    return json.dumps({"trees": {"base": archive(base), "head": archive(head)},
                       "exact": (ROOT / EXACT).read_text()}).encode()


def kube(*args, data=None):
    return subprocess.check_output(KUBE + list(args), input=data, timeout=25).decode().strip()


def acquire(spec):
    deadline = time.monotonic() + 960
    while True:
        result = subprocess.run([*KUBE, "create", "-f", "-"], input=json.dumps(spec).encode(),
                                capture_output=True, timeout=25)
        if result.returncode == 0:
            return
        if b"AlreadyExists" not in result.stderr:
            sys.exit("Could not start the isolated Job. Check thasus access.")
        left = int(deadline - time.monotonic())
        if left <= 0:
            sys.exit("The gate slot stayed busy for 16 minutes.")
        print("Another gate or preview is running. Waiting for its slot.", file=sys.stderr, flush=True)
        subprocess.run([*KUBE, f"--request-timeout={left}s", "wait", "job/" + NAME, "--for=delete",
                        f"--timeout={left}s"], stdout=subprocess.DEVNULL, check=True, timeout=left + 5)


@contextmanager
def session(seconds=360, cores=4, *, preview=None, tables=None):
    ticket = uuid.uuid4().hex
    source = kube("get", "deployment/leaf", "-o",
                  'jsonpath={.spec.template.spec.containers[?(@.name=="leaf")].image}{" "}{.spec.template.spec.nodeSelector.kubernetes\\.io/hostname}')
    image, node = source.split()
    if not re.fullmatch(r"ghcr.io/notes-supply/leaf@sha256:[a-f0-9]{64}", image):
        sys.exit("Expected the pinned Leaf image.")
    spec = job(image, node, ticket, seconds, cores, preview=preview, tables=tables)
    # The fixed name is the cluster-wide lock. A failed create cannot delete another run.
    acquire(spec)
    try:
        until = time.monotonic() + 40
        while time.monotonic() < until:
            pods = json.loads(kube("get", "pods", "-l", "run=" + ticket, "-o", "json"))["items"]
            if pods and pods[0]["status"]["phase"] == "Failed":
                if tables is not None:
                    sys.exit("Snapshot failed. Check the table names and size of the selection.")
                if preview is not None:
                    sys.exit("Preview snapshot failed. Check the yard number or availability of a settled yard.")
                sys.exit("Snapshot failed. No comparison ran.")
            if pods and pods[0]["status"]["phase"] == "Running":
                break
            time.sleep(1)
        else:
            sys.exit("Gate did not start within 40 seconds.")
        pod = pods[0]["metadata"]["name"]
        yield pod
    finally:
        kube("delete", "jobs", "-l", "run=" + ticket, "--cascade=foreground", "--wait=false")


def exception_tail(head, report):
    kind, frames = json.loads(report)
    if kind not in ("error", "Error", "RangeError", "TypeError", "SyntaxError", "ReferenceError"):
        return "Dry run crashed."
    message = "dynamic message withheld"
    stack = []
    for path, row, column in frames[:8]:
        if (not re.fullmatch(r"(?:[\w-]+/)*[\w.-]+\.ts", path) or type(row) is not int
                or type(column) is not int or row < 1 or column < 1):
            continue
        if not stack:
            # Only display a string literal from the pinned revision. The
            # exception's runtime text is never transported, even on a crash.
            lines = git("show", head + ":" + path).decode().splitlines()
            if row <= len(lines):
                literal = re.search(r"""throw\s+(?:new\s+)?\w*Error\(\s*(["'])((?:(?!\1)[^\\\x00-\x1f]){1,200})\1\s*\)""",
                                    lines[row - 1])
                if literal:
                    message = literal[2]
        stack.append(f"  at {path}:{row}:{column}")
    return "\n".join([f"{kind}: {message}", *stack])


def dry_run(head, script, tables, fields):
    source = git("archive", "--format=tar.gz", head, "apps/api", "packages", "package.json", "tsconfig.base.json")
    with session(tables=tables) as pod:
        kube("exec", "-i", pod, "-c", "gate", "--", "bun", "-e", INSTALL_SOURCE, "dry", data=source)
        result = subprocess.run([*KUBE, "--request-timeout=360s", "exec", pod, "-c", "gate",
                                 "--", "bun", "-e", DRY_RUN, script, *fields], capture_output=True, timeout=365)
        if result.returncode == 3 and result.stdout:
            sys.exit(exception_tail(head, result.stdout))
        if result.returncode not in (0, 1) or not result.stdout:
            sys.exit("Dry run did not return valid counts. Check the script on a fixture.")
        counts = json.loads(result.stdout)
        if not isinstance(counts, list) or not all(type(n) is int and 0 <= n < 2**53 for n in counts):
            sys.exit("Invalid dry run counts.")
        print(json.dumps(dict(zip(fields, counts, strict=True)), separators=(",", ":")))
        return result.returncode


def dry(head, name):
    script = name if "/" in name else f"apps/api/test/{name.removesuffix('-dry-run.ts')}-dry-run.ts"
    if not re.fullmatch(r"apps/api/test/[a-z0-9][a-z0-9-]*-dry-run\.ts", script):
        sys.exit("Use a dry-run name or apps/api/test/NAME-dry-run.ts.")
    text = git("show", head + ":" + script).decode()
    if script == "apps/api/test/fell-refund-dry-run.ts":
        tables = ["play_state", "coin_entries", "merges", "works_fell_refunds?"]
        fields = ["yards", "unread", "paid", "settled", "pastTen", "owed", "coins"]
    else:
        match = re.search(r"^// leaf-dry: (.+) -> (.+)$", text, re.MULTILINE)
        if not match:
            sys.exit("Declare the snapshot and totals with // leaf-dry: play_state works_lands -> yards unread")
        tables, fields = (part.split() for part in match.groups())
    if (not tables or not fields or len(fields) != len(set(fields))
            or not all(re.fullmatch(r"[a-z][a-z0-9_]*\??", t) for t in tables)
            or not all(re.fullmatch(r"[a-z][A-Za-z0-9_]*", f) for f in fields)):
        sys.exit("Invalid table or count declaration.")
    print(f"{script} {head[:10]}", end=" ", flush=True)
    return dry_run(head, script, tables, fields)


def gate(payload):
    # Both revisions simulate every yard for an hour. The full snapshot can
    # take longer than six minutes even with the biggest factories first.
    seconds = 600
    with session(seconds=seconds) as pod:
        kube("exec", "-i", pod, "-c", "gate", "--", "bun", "-e", INSTALL, data=payload)
        result = subprocess.run([*KUBE, f"--request-timeout={seconds}s", "exec", pod, "-c", "gate",
                                 "--", "bun", "-e", COMPARE], stdout=subprocess.PIPE, timeout=seconds + 5)
        if result.returncode not in (0, 1) or not result.stdout:
            sys.exit("Gate incomplete. Check the Job limits and the two rule revisions.")
        report = json.loads(result.stdout)
        print(json.dumps(report, separators=(",", ":")))
        return 0 if result.returncode == 0 and report.get("passed") is True else 1


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("revision", help="PR number or commit")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--base", default="origin/main")
    mode.add_argument("--dry", metavar="NAME", help="run a committed dry run on its declared tables")
    args = parser.parse_args()
    try:
        git("fetch", "--quiet", "origin", "main")
        head = revision(args.revision)
        if args.dry is not None:
            sys.exit(dry(head, args.dry))
        base = revision(args.base)
        print(f"Works {base[:10]}..{head[:10]}", end=" ", flush=True)
        sys.exit(gate(code(base, head)))
    except (OSError, ValueError, subprocess.SubprocessError):
        sys.exit("Gate incomplete. No verdict.")
