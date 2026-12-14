#!/usr/bin/env python3
"""Queue green PRs across worktrees and ship the exact merge tree CI checked."""
import argparse
from contextlib import contextmanager, ExitStack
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
              headRefName baseRefOid isCrossRepository mergeable @include(if:$reviews)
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
                  ... on StatusContext { context state targetUrl @include(if:$reviews) }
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


@contextmanager
def ticket(common, number):
    """Only green heads join. The file lock dies with the ship, even on SIGKILL."""
    line = common / "leaf-ship-queue"
    line.mkdir(exist_ok=True)
    # Publish in order. A later ticket can never see an earlier one unlocked
    # between creation and admission. No lock on the directory during CI.
    with (line / "order").open("a") as order:
        fcntl.flock(order, fcntl.LOCK_EX)
        path = line / f"{time.monotonic_ns():020d}-{number}"
        live = path.open("x")
        fcntl.flock(live, fcntl.LOCK_EX)
    with live:
        try:
            yield path
        finally:
            path.unlink(missing_ok=True)


def ahead(mine):
    for path in sorted(mine.parent.glob("[0-9]*-*")):
        if path >= mine:
            break
        try:
            with path.open() as live:
                if not acquire(live):
                    return path.name.split("-")[-1]
                path.unlink(missing_ok=True)  # its owner exited without cleanup
        except FileNotFoundError:
            pass
    return None


def refresh(data, main):
    """Update just the remote branch. Leave all worktrees, indexes and local branches alone."""
    head, branch = data["headRefOid"], data["headRefName"]
    if data["isCrossRepository"] or branch == "main":
        sys.exit("Cannot update a fork or main as a PR branch.")
    ref = "refs/heads/" + branch
    run("git", "fetch", "--quiet", "--no-tags", "--no-write-fetch-head", "origin", head, main)
    if run("git", "merge-base", head, main) == main:
        return head
    try:
        tree = run("git", "merge-tree", "--write-tree", head, main)
    except subprocess.CalledProcessError:
        sys.exit(f"Cannot merge main {main[:9]} into {branch} cleanly. Resolve the conflict first.")
    updated = run("git", "commit-tree", tree, "-p", head, "-p", main, "-m", f"Merge main into {branch}")
    # Always fast-forward. Check the exact parent even if someone reset the
    # branch to an older ancestor while the merge was being prepared.
    try:
        run("git", "push", "--quiet", f"--force-with-lease={ref}:{head}", "origin", f"{updated}:{ref}")
    except subprocess.CalledProcessError:
        sys.exit(f"Could not update {branch} at {head}. Check the current head.")
    return updated


def proposed(data, main):
    if data["baseRef"]["target"]["oid"] != main or data["baseRefOid"] != main:
        return None
    if data["mergeable"] == "CONFLICTING":
        sys.exit("This head conflicts with main. Resolve the conflict first.")
    merge = data["potentialMergeCommit"]
    if merge and [p["oid"] for p in merge["parents"]["nodes"]] == [main, data["headRefOid"]]:
        return merge


def dispatched(run_id, head, stamp) -> bool | None:
    """Verify the linked CI attempt. Its status can arrive before the job finishes."""
    workflow = api(f"actions/runs/{run_id}")
    if (workflow["head_sha"] != head or workflow["event"] != "workflow_dispatch"
            or workflow["path"] != ".github/workflows/ci.yml"):
        return False
    if workflow["status"] != "completed":
        return None  # Don't cancel the run by dispatching another copy.
    if workflow["conclusion"] != "success":
        return False
    attempt = workflow["run_attempt"]
    page = 1
    while True:
        jobs = api(f"actions/runs/{run_id}/attempts/{attempt}/jobs?per_page=100&page={page}")
        for job in jobs["jobs"]:
            if job["name"] == "ci" and job["head_sha"] == head and job["conclusion"] == "success":
                return any(s["name"] == stamp and s["conclusion"] == "success" for s in job["steps"])
        if page * 100 >= jobs["total_count"]:
            return False
        page += 1


def tested(data, merge) -> bool | None:
    jobs = data["commits"]["nodes"][0]["commit"]["statusCheckRollup"]["contexts"]["nodes"]
    stamp = "Check all jobs including journeys on " + merge["tree"]["oid"]
    if any(step["name"] == stamp for j in jobs if j.get("name") == "ci" and j["conclusion"] == "SUCCESS"
           for step in j["steps"]["nodes"]):
        return True
    # A dispatch is absent from the PR's CheckRuns. Only follow the run the
    # green ci status names, and never take the status itself as proof.
    for j in jobs:
        if j.get("context") == "ci" and j["state"] == "SUCCESS":
            target = re.fullmatch(rf"https://github\.com/{REPO}/actions/runs/([0-9]+)", j.get("targetUrl") or "")
            if target:
                return dispatched(target[1], data["headRefOid"], stamp)
    return False


def live_main():
    return run("git", "ls-remote", "--refs", "origin", "refs/heads/main").split()[0]


def attempt(number, expected, base, waited, requested, deadline):
    """Under the release lock, ship now or return what to wait for and the head to follow."""
    runs = api("actions/workflows/release.yml/runs?branch=main&per_page=10")["workflow_runs"]
    busy = next((r for r in runs if r["status"] != "completed"), None)
    if busy:
        return f"release {busy['id']}", expected
    data, checks = read(number)
    validate(data, expected)
    if data["state"] == "MERGED":
        rollout(data["mergeCommit"]["oid"])
        return None, expected
    if checks != "SUCCESS":
        return pending(number, data, checks), expected
    threads = data["reviewThreads"]
    if (waited or base) and (threads["pageInfo"]["hasNextPage"] or any(
        not t["isResolved"] and not t["isOutdated"] for t in threads["nodes"]
    )):
        sys.exit(f"Read the findings above before ./leaf ship {number} {expected}.")

    main = live_main()
    if base and (main != base or data["baseRefOid"] != base):
        sys.exit(f"Main moved since the rollback gate. Review ./leaf read {number} before shipping.")
    merge = proposed(data, main)
    proof = tested(data, merge) if merge else False
    if proof is None:
        return "the dispatched ci job to finish", expected
    if not proof:
        # GitHub sometimes keeps proposing an old base even for a clean PR.
        # A fresh head starts normal PR checks and invalidates every old green.
        reason = f"CI on the merge with main {main[:9]}"
        if time.monotonic() >= deadline:
            return reason, expected
        if not base and main not in requested:
            updated = refresh(data, main)
            requested.add(main)
            if updated != expected:
                print(f"Added main {main[:9]}. To resume use ./leaf ship {number} {updated}", flush=True)
                return reason, updated
        if not merge:
            return "GitHub to compute the proposed merge", expected
        # The head already includes main, e.g. a patch note committed by CI.
        tree = merge["tree"]["oid"]
        if tree not in requested:
            run("gh", "workflow", "run", "ci.yml", "--repo", REPO,
                "--ref", data["headRefName"], "-f", "merge=" + merge["oid"])
            requested.add(tree)
        return reason, expected

    reason = notice()
    if reason:
        print(reason, flush=True)
    subprocess.run([ROOT / "leaf", "status"], cwd=ROOT, check=True, stdout=subprocess.DEVNULL)
    if live_main() != main:
        return "the new main after the final check", expected
    result = api(f"pulls/{number}/merge", "--method", "PUT", "-f", "merge_method=squash", "-f", "sha=" + expected)
    if not result.get("merged"):
        sys.exit("The merge did not complete.")
    print(f'Merged {result["sha"]}', flush=True)
    rollout(result["sha"])
    return None, expected


def pending(number, data, checks):
    if checks not in ("PENDING", "EXPECTED", "MISSING", "AWAITING_CI"):
        sys.exit(f"#{number} checks={checks}. Check ./leaf read {number}.")
    return f"checks ({remaining(data, checks)})"


def ship(number, expected, *, base=None, wait=None):
    common = Path(run("git", "rev-parse", "--path-format=absolute", "--git-common-dir"))
    deadline = time.monotonic() + (900 if wait is None else wait)
    previous = mine = old = None
    requested = set()

    def pause(reason):
        nonlocal previous
        if reason != previous:
            print(f"#{number} waiting for {reason}", flush=True)
            previous = reason
        left = deadline - time.monotonic()
        if left <= 0:
            sys.exit(f"Still waiting for {reason}. No merge requested.")
        time.sleep(min(left, 10))

    with ExitStack() as turn, (common / "leaf-ship.lock").open("a") as lock:
        while True:
            data, checks = read(number, reviews=False)
            # Ignore a cached read of our previous head until the push is visible.
            if old and data["state"] == "OPEN" and (
                data["headRefOid"] == old or (
                    data["headRefOid"] == expected and data["commits"]["nodes"][0]["commit"]["oid"] == old
                )
            ):
                pause("GitHub to show " + expected[:9])
                continue
            old = None
            validate(data, expected)
            if data["state"] != "MERGED" and checks != "SUCCESS":
                pause(pending(number, data, checks))
                continue

            if mine is None:
                mine = turn.enter_context(ticket(common, number))
            first = ahead(mine)
            if first:
                if wait is None:
                    deadline = time.monotonic() + 900
                pause(f"ship #{first} ahead in the queue")
                continue
            if not acquire(lock):
                pause("another local ship")
                continue
            try:
                if data["state"] == "MERGED":
                    return rollout(data["mergeCommit"]["oid"])
                reason, updated = attempt(number, expected, base, previous, requested, deadline)
            finally:
                fcntl.flock(lock, fcntl.LOCK_UN)
            if not reason:
                return
            if updated != expected:
                old, expected = expected, updated
                if wait is None:
                    deadline = time.monotonic() + 900
            pause(reason)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("number", type=int)
    parser.add_argument("sha", nargs="?")
    parser.add_argument("--read", action="store_true")
    parser.add_argument("--wait", type=int, help="total seconds to wait (default 900 per check run, plus queue time)")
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
