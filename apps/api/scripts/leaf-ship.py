#!/usr/bin/env python3
"""Wait for checks, then lock local worktrees for the merge and rollout."""
import argparse
import fcntl
import json
import re
import runpy
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
REPO = "notes-supply/leaf"
notice = runpy.run_path(str(Path(__file__).with_name("leaf-train.py")))["notice"]


def run(*cmd):
    return subprocess.check_output(cmd, cwd=ROOT, text=True, timeout=30).strip()


def api(path, *args):
    return json.loads(run("gh", "api", f"repos/{REPO}/{path}", *args))


def check_state(rollup):
    state = rollup.get("state", "MISSING")
    contexts = rollup.get("contexts", {})
    jobs = contexts.get("nodes", [])
    # Labelling a new PR no-note cancels the writer and replaces it with a
    # skipped run on the same head. GitHub still counts the cancelled copy.
    if state == "FAILURE" and not contexts.get("pageInfo", {}).get("hasNextPage"):
        skipped = {j.get("name") for j in jobs if j.get("conclusion") == "SKIPPED"}
        replaced = [j for j in jobs if j.get("conclusion") == "CANCELLED"
                    and j.get("name") in {"write", "land"} & skipped]
        if replaced:
            results = {j.get("conclusion", j.get("state")) for j in jobs if j not in replaced}
            other = results - {"SUCCESS", "SKIPPED"}
            if other <= {None, "EXPECTED", "PENDING"}:
                state = "PENDING" if other else "SUCCESS"
    if state == "SUCCESS" and not any(
        j.get("name", j.get("context")) == "ci" and j.get("conclusion", j.get("state")) == "SUCCESS"
        for j in jobs
    ):
        return "AWAITING_CI"
    return state


def read(number, *, reviews=True):
    data = json.loads(run("gh", "api", "graphql", "-F", f"number={number}",
                          "-F", f"reviews={str(reviews).lower()}", "-f", """
        query=query($number:Int!, $reviews:Boolean!) {
          repository(owner:"notes-supply",name:"leaf") {
            pullRequest(number:$number) {
              headRefOid baseRefName state isDraft reviewDecision mergeCommit {oid}
              headRefName baseRefOid isCrossRepository
              baseRef @include(if:$reviews) {target {oid}}
              potentialMergeCommit @include(if:$reviews) {
                oid tree {oid} parents(first:2) {nodes {oid}}
              }
              commits(last:1) {nodes {commit {oid statusCheckRollup {
                state contexts(first:100) {pageInfo {hasNextPage} nodes {
                  ... on CheckRun {
                    name conclusion
                    steps(first:4) @include(if:$reviews) {nodes {name}}
                  }
                  ... on StatusContext { context state }
                }}
              }}}}
              reviewThreads(first:100) @include(if:$reviews) {
                nodes {isResolved isOutdated path line comments(first:1) {nodes {bodyText author {login}}}}
                pageInfo {hasNextPage}
              }
            }
          }
        }
    """.strip()))["data"]["repository"]["pullRequest"]
    commit = data["commits"]["nodes"][0]["commit"]
    checks = check_state(commit["statusCheckRollup"] or {})
    if not reviews:
        return data, checks
    findings = []
    for thread in data["reviewThreads"]["nodes"]:
        if thread["isResolved"] or thread["isOutdated"]:
            continue
        comment = thread["comments"]["nodes"][0]
        author = (comment["author"] or {}).get("login", "review")
        summary = " ".join(comment["bodyText"].split())[:160]
        findings.append(f'{author} {thread["path"]}:{thread["line"]} {summary}')
    if data["reviewThreads"]["pageInfo"]["hasNextPage"]:
        findings.append("more threads on GitHub")
    print(f'#{number} {data["state"]} {data["headRefOid"]} checks={checks} '
          f'review={data["reviewDecision"] or "-"} findings={len(findings)}', *findings, sep=" | ", flush=True)
    return data, checks


def rollout(sha):
    # A docs-only merge intentionally leaves the current signed artifact in place.
    deadline = time.monotonic() + 240
    while time.monotonic() < deadline:
        runs = api(f"actions/workflows/release.yml/runs?head_sha={sha}&event=push&per_page=1")["workflow_runs"]
        if runs and runs[0]["status"] == "completed":
            run_id = runs[0]["id"]
            if runs[0]["conclusion"] != "success":
                sys.exit(f"Merged {sha}, release {run_id} {runs[0]['conclusion']}")
            jobs = api(f"actions/runs/{run_id}/jobs")["jobs"]
            steps = {s["name"]: s["conclusion"] for job in jobs for s in job.get("steps", [])}
            if steps.get("Release held") == "success":
                reason = notice()
                if reason:
                    sys.exit(f"Merged {sha}. {reason}. Use ./leaf rush or ./leaf resume.")
                print("Release was held. Checking the resumed rollout.", flush=True)
            if steps.get("Has anything changed since the last promotion?") == "success" and (
                steps.get("Build and push the image") == "skipped"
            ):
                # Flux may still be catching up to the tag seen by the release workflow.
                retained = [name.split()[-1] for name, result in steps.items()
                            if result == "success" and re.fullmatch(r"Retained signed release [0-9a-f]{40}", name)]
                if len(retained) != 1:
                    sys.exit("No runtime change, but could not identify the retained release. Check ./leaf status.")
                sha = retained[0]
                print(f"No runtime change. Checking {sha}.", flush=True)
            break
        time.sleep(5)
    else:
        sys.exit(f"Merged {sha}, no completed Release run within 240 s")
    run("git", "fetch", "--quiet", "origin", "main")
    status = subprocess.run([ROOT / "leaf", "status", *([sha] if sha else []), "--wait", "180"],
                            cwd=ROOT, stdout=subprocess.PIPE, text=True)
    print(status.stdout, end="")
    if status.returncode or not re.search(r"^current, .*errors=0 ", status.stdout, re.M):
        sys.exit("Merge complete. Check the rollout or the current boot's errors above.")


def remaining(data, fallback):
    rollup = data["commits"]["nodes"][0]["commit"]["statusCheckRollup"] or {}
    jobs = rollup.get("contexts", {}).get("nodes", [])
    pending = {c.get("name") or c.get("context") for c in jobs
               if c.get("conclusion", c.get("state")) in (None, "PENDING", "EXPECTED")}
    return ", ".join(sorted(filter(None, pending))) or fallback


def validate(data, expected):
    if data["baseRefName"] != "main" or data["headRefOid"] != expected:
        sys.exit("Wrong base or head moved. Read the current PR.")
    if data["state"] == "MERGED":
        return
    if data["commits"]["nodes"][0]["commit"]["oid"] != expected:
        sys.exit("Head and checks disagree.")
    if data["state"] != "OPEN" or data["isDraft"] or data["reviewDecision"] in (
        "CHANGES_REQUESTED", "REVIEW_REQUIRED"
    ):
        sys.exit("This head is not ready to ship.")


def acquire(lock):
    try:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        return True
    except BlockingIOError:
        return False


def journeys(data):
    """Return the proposed merge and whether its tree still needs a visit."""
    jobs = data["commits"]["nodes"][0]["commit"]["statusCheckRollup"]["contexts"]["nodes"]
    if not any(j.get("name", "").startswith("journeys (") for j in jobs):
        return None, False
    current = data["baseRef"]["target"]["oid"]
    if current != data["baseRefOid"]:
        sys.exit(f"GitHub still proposes main {data['baseRefOid'][:9]}, now {current[:9]}. Update the branch with main.")
    merge = data["potentialMergeCommit"]
    if not merge or [p["oid"] for p in merge["parents"]["nodes"]] != [data["baseRefOid"], data["headRefOid"]]:
        sys.exit("GitHub has no merge of this head with current main. Check for conflicts and try again.")
    stamp = "Check all jobs including journeys on " + merge["tree"]["oid"]
    tested = any(step["name"] == stamp for j in jobs if j.get("name") == "ci" and j["conclusion"] == "SUCCESS"
                 for step in j["steps"]["nodes"])
    return merge, not tested


def ship(number, expected, *, base=None, wait=900):
    common = run("git", "rev-parse", "--path-format=absolute", "--git-common-dir")
    deadline = time.monotonic() + wait
    previous = None
    requested = set()
    with (Path(common) / "leaf-ship.lock").open("a") as lock:
        # Never queue a green PR behind another builder's tests. Only read the
        # review threads at the end, while checking the head again under lock.
        while True:
            data, checks = read(number, reviews=False)
            validate(data, expected)
            ready = data["state"] == "MERGED" or checks == "SUCCESS"
            if ready and not acquire(lock):
                reason = "another local ship"
            elif ready:
                if data["state"] == "MERGED":
                    return rollout(data["mergeCommit"]["oid"])
                runs = api("actions/workflows/release.yml/runs?branch=main&per_page=10")["workflow_runs"]
                busy = next((r for r in runs if r["status"] != "completed"), None)
                if busy:
                    reason = f"release {busy['id']}"
                else:
                    data, checks = read(number)
                    validate(data, expected)
                    if data["state"] == "MERGED":
                        return rollout(data["mergeCommit"]["oid"])
                    if checks != "SUCCESS":
                        sys.exit("Checks changed while waiting. Read the current PR.")
                    if base and data["baseRefOid"] != base:
                        sys.exit(f"Main moved since the rollback gate. Review ./leaf read {number} before shipping.")
                    merge, stale = journeys(data)
                    if not stale:
                        break
                    # The normal CI dispatch also checks patch-note commits.
                    # Never move the builder's head, or reuse a green run on a
                    # different tree while the new check is getting started.
                    tree = merge["tree"]["oid"]
                    reason = f"journeys on {tree[:9]} with main {data['baseRefOid'][:9]}"
                    if tree not in requested:
                        if data["isCrossRepository"] or time.monotonic() >= deadline:
                            sys.exit(f"Need {reason}. Update the branch with main before shipping.")
                        run("gh", "workflow", "run", "ci.yml", "--repo", REPO,
                            "--ref", data["headRefName"], "-f", "merge=" + merge["oid"])
                        requested.add(tree)
                fcntl.flock(lock, fcntl.LOCK_UN)
            elif checks in ("PENDING", "EXPECTED", "MISSING", "AWAITING_CI"):
                reason = f"checks ({remaining(data, checks)})"
            else:
                sys.exit(f"#{number} checks={checks}. Check ./leaf read {number}.")
            if reason != previous:
                print(f"#{number} waiting for {reason}", flush=True)
                previous = reason
            left = deadline - time.monotonic()
            if left <= 0:
                sys.exit(f"Still waiting for {reason}. No merge requested.")
            time.sleep(min(left, 10))

        threads = data["reviewThreads"]
        if (previous or base) and (threads["pageInfo"]["hasNextPage"] or any(
            not t["isResolved"] and not t["isOutdated"] for t in threads["nodes"]
        )):
            sys.exit(f"Read the findings above before ./leaf ship {number} {expected}.")
        reason = notice()
        if reason:
            print(reason, flush=True)
        subprocess.run([ROOT / "leaf", "status"], cwd=ROOT, check=True, stdout=subprocess.DEVNULL)
        # A merge outside the local lock can move main during the status check.
        if (merge or base) and run("git", "ls-remote", "--refs", "origin", "refs/heads/main").split()[0] != data["baseRefOid"]:
            sys.exit("Main moved during the final check. Run the same ship command again.")
        result = api(f"pulls/{number}/merge", "--method", "PUT", "-f", "merge_method=squash", "-f", "sha=" + expected)
        if not result.get("merged"):
            sys.exit("The merge did not complete.")
        print(f'Merged {result["sha"]}', flush=True)
        rollout(result["sha"])


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("number", type=int)
    parser.add_argument("sha", nargs="?")
    parser.add_argument("--read", action="store_true")
    parser.add_argument("--wait", type=int, default=900, help="seconds for checks and other releases (default 900)")
    args = parser.parse_args()
    try:
        if args.read:
            read(args.number)
        elif args.sha and re.fullmatch("[a-f0-9]{40}", args.sha):
            ship(args.number, args.sha, wait=args.wait)
        else:
            parser.error("pass the full head from ./leaf read NUMBER")
    except (OSError, subprocess.SubprocessError, KeyError, ValueError, TypeError) as error:
        sys.exit(f"Could not complete the request ({type(error).__name__}). Check ./leaf read {args.number}.")
