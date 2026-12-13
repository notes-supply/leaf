#!/usr/bin/env python3
"""Compare a PR or git revision with main on thasus, without bringing any saves home."""
import argparse
import base64
from contextlib import contextmanager
import json
from pathlib import Path
import re
import subprocess
import sys
import time
import uuid

ROOT = Path(__file__).resolve().parents[3]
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


def job(image, node, ticket, seconds=360, cores=4):
    def container(name, program, reader=False):
        mounts = [{"name": "work", "mountPath": "/work"}]
        if reader:
            mounts.append({"name": "data", "mountPath": "/data", "readOnly": True})
        return {
            "name": name, "image": image, "workingDir": "/work", "volumeMounts": mounts,
            "command": ["bun", "--smol", "-e", program],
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
        "initContainers": [container("snapshot", SNAPSHOT, True)],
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
def session(seconds=360, cores=4):
    ticket = uuid.uuid4().hex
    source = kube("get", "deployment/leaf", "-o",
                  'jsonpath={.spec.template.spec.containers[?(@.name=="leaf")].image}{" "}{.spec.template.spec.nodeSelector.kubernetes\\.io/hostname}')
    image, node = source.split()
    if not re.fullmatch(r"ghcr.io/notes-supply/leaf@sha256:[a-f0-9]{64}", image):
        sys.exit("Expected the pinned Leaf image.")
    spec = job(image, node, ticket, seconds, cores)
    # The fixed name is the cluster-wide lock. A failed create cannot delete another run.
    acquire(spec)
    try:
        until = time.monotonic() + 40
        while time.monotonic() < until:
            pods = json.loads(kube("get", "pods", "-l", "run=" + ticket, "-o", "json"))["items"]
            if pods and pods[0]["status"]["phase"] == "Failed":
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


def gate(payload):
    with session() as pod:
        kube("exec", "-i", pod, "-c", "gate", "--", "bun", "-e", INSTALL, data=payload)
        result = subprocess.run([*KUBE, "--request-timeout=360s", "exec", pod, "-c", "gate",
                                 "--", "bun", "-e", COMPARE], stdout=subprocess.PIPE, timeout=365)
        if result.returncode not in (0, 1) or not result.stdout:
            sys.exit("Gate incomplete. Check the Job limits and the two rule revisions.")
        report = json.loads(result.stdout)
        print(json.dumps(report, separators=(",", ":")))
        return 0 if result.returncode == 0 and report.get("passed") is True else 1


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("revision", help="PR number or commit")
    parser.add_argument("--base", default="origin/main")
    args = parser.parse_args()
    try:
        git("fetch", "--quiet", "origin", "main")
        base, head = revision(args.base), revision(args.revision)
        print(f"Works {base[:10]}..{head[:10]}", end=" ", flush=True)
        sys.exit(gate(code(base, head)))
    except (OSError, ValueError, subprocess.SubprocessError):
        sys.exit("Gate incomplete. No verdict.")
