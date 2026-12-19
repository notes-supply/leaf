#!/usr/bin/env python3
"""Queue green PRs across worktrees and ship the exact merge tree CI checked."""
import argparse
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager, ExitStack
from dataclasses import dataclass, field
import fcntl
import json
import os
import re
import runpy
from statistics import median
import subprocess
import sys
import time
from pathlib import Path
from uuid import uuid4

ROOT = Path(__file__).resolve().parents[3]
REPO = "notes-supply/leaf"
notice = runpy.run_path(str(Path(__file__).with_name("leaf-train.py")))["notice"]


def run(*cmd, **options):
    return subprocess.check_output(cmd, cwd=ROOT, text=True, timeout=30, **options).strip()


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


CHECKS = """
fragment Checks on StatusCheckRollup {
  state
  contexts(first:100, after:$after) {
    pageInfo {hasNextPage endCursor}
    nodes {
      ... on CheckRun {
        name conclusion
        steps(first:4) @include(if:$reviews) {nodes {name}}
      }
      ... on StatusContext { context state targetUrl @include(if:$reviews) }
    }
  }
}
"""


def all_checks(commit, reviews):
    rollup = commit["statusCheckRollup"] or {}
    contexts = rollup.get("contexts", {})
    while contexts.get("pageInfo", {}).get("hasNextPage"):
        page = json.loads(run("gh", "api", "graphql", "-f", "oid=" + commit["oid"],
                              "-f", "after=" + contexts["pageInfo"]["endCursor"],
                              "-F", f"reviews={str(reviews).lower()}", "-f", """
        query=query($oid:GitObjectID!, $reviews:Boolean!, $after:String!) {
          repository(owner:"notes-supply",name:"leaf") {
            object(oid:$oid) { ... on Commit {statusCheckRollup {...Checks}} }
          }
        }
        """.strip() + CHECKS))["data"]["repository"]["object"]["statusCheckRollup"]
        contexts["nodes"].extend(page["contexts"]["nodes"])
        contexts["pageInfo"] = page["contexts"]["pageInfo"]
        if page["state"] != rollup["state"]:
            return "PENDING"
    return check_state(rollup)


def read(number, *, reviews=True):
    data = json.loads(run("gh", "api", "graphql", "-F", f"number={number}",
                          "-F", f"reviews={str(reviews).lower()}", "-f", """
        query=query($number:Int!, $reviews:Boolean!, $after:String) {
          repository(owner:"notes-supply",name:"leaf") {
            pullRequest(number:$number) {
              title headRefOid baseRefName state isDraft reviewDecision mergeCommit {oid}
              headRefName baseRefOid isCrossRepository mergeable @include(if:$reviews)
              baseRef @include(if:$reviews) {target {oid}}
              potentialMergeCommit @include(if:$reviews) {
                oid tree {oid} parents(first:2) {nodes {oid}}
              }
              first:commits(first:1) @include(if:$reviews) {nodes {commit {author {name email}}}}
              commits(last:1) {nodes {commit {oid statusCheckRollup {...Checks}}}}
              reviewThreads(first:100) @include(if:$reviews) {
                nodes {isResolved isOutdated path line comments(first:1) {nodes {bodyText author {login}}}}
                pageInfo {hasNextPage}
              }
            }
          }
        }
    """.strip() + CHECKS))["data"]["repository"]["pullRequest"]
    nodes = data["commits"]["nodes"]
    checks = all_checks(nodes[0]["commit"], reviews) if nodes else "MISSING"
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
            print(f"Release https://github.com/{REPO}/actions/runs/{run_id} for {sha}", flush=True)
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
    print(status.stdout, end="", flush=True)
    if status.returncode or not re.search(r"^current, .*errors=0 ", status.stdout, re.M):
        sys.exit("Merge complete. Check the rollout or the current boot's errors above.")
    return f"Release https://github.com/{REPO}/actions/runs/{run_id} verified {sha}"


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
    nodes = data["commits"]["nodes"]
    if data["state"] == "CLOSED":
        sys.exit("GitHub closed this PR without recording a merge. Check the commit on main.")
    if not nodes or nodes[0]["commit"]["oid"] != expected:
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
def ticket(common, number, entry=None):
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
        if entry:
            json.dump(entry, live)
            live.flush()
    with live:
        try:
            yield path
        finally:
            path.unlink(missing_ok=True)
            reply(path).unlink(missing_ok=True)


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


def jobs_for(run_id, attempt):
    size = 25
    page = 1
    while True:
        jobs = api(f"actions/runs/{run_id}/attempts/{attempt}/jobs?per_page={size}&page={page}")
        yield from jobs["jobs"]
        if page * size >= jobs["total_count"]:
            break
        page += 1


STAMP = "Check all jobs including journeys on "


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
    for job in jobs_for(run_id, workflow["run_attempt"]):
        if job["name"] == "ci" and job["head_sha"] == head and job["conclusion"] == "success":
            return any(s["name"] == stamp and s["conclusion"] == "success" for s in job["steps"])
    return False


def tested(data, merge) -> bool | None:
    jobs = data["commits"]["nodes"][0]["commit"]["statusCheckRollup"]["contexts"]["nodes"]
    stamp = STAMP + merge["tree"]["oid"]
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


def reply(path):
    return path.with_name("reply-" + path.name)


def write_json(path, value):
    tmp = path.with_name("." + path.name + "-" + uuid4().hex)
    tmp.write_text(json.dumps(value))
    tmp.replace(path)


def common_dir():
    return Path(run("git", "rev-parse", "--path-format=absolute", "--git-common-dir"))


def history(common, number):
    return common / "leaf-ship-history" / f"{number}.json"


def stats():
    cutoff = time.time() - 86400
    rows = []
    for path in (common_dir() / "leaf-ship-history").glob("*.json"):
        row = json.loads(path.read_text())
        if row.get("verified", 0) >= cutoff:
            rows.append(row)
    print(f"Last 24h, {len(rows)} verified PRs in this clone (seconds)")
    if rows:
        def line(label, values):
            print(f"{label:>8} " + " ".join(f"{key}={value:g}" for key, value in values))

        fields = ("queued", "ci", "rollout")
        for row in sorted(rows, key=lambda x: x["verified"]):
            line(f'#{row["number"]}', [(k, row[k]) for k in fields])
        for name, fn in [("median", median), ("worst", max)]:
            line(name, [(k, fn(r[k] for r in rows)) for k in fields])


@dataclass
class Rider:
    path: Path
    number: int
    head: str
    started: float
    ci: float
    until: float | None
    branch: str = ""
    title: str = ""
    author: dict | None = None
    queued: float = field(init=False)

    def __post_init__(self):
        # The queue ends when this ticket is picked up. Reading reviews,
        # preparing Git objects and checking thasus are not time in line.
        self.queued = max(0, time.monotonic() - self.started - self.ci)

    def live(self):
        try:
            with self.path.open() as owner:
                return not acquire(owner) and (self.until is None or time.monotonic() < self.until)
        except FileNotFoundError:
            return False

    def tell(self, **result):
        if self.path.exists():
            write_json(reply(self.path), result)

    def reject(self, reason):
        message = f"#{self.number} left the group. {reason} Check ./leaf read {self.number}."
        print(message, flush=True)
        self.tell(error=message)


def waiting(mine):
    # A rollback, immediate-only request or pre-batching ship is a FIFO barrier.
    riders = []
    with (mine.parent / "order").open("a") as order:
        fcntl.flock(order, fcntl.LOCK_EX)
        for path in sorted(mine.parent.glob("[0-9]*-*")):
            if path < mine:
                continue
            try:
                with path.open() as owner:
                    if acquire(owner):
                        continue
                    entry = owner.read()
            except FileNotFoundError:
                continue
            if not entry or reply(path).exists():
                break
            rider = Rider(path, **json.loads(entry))
            if any(other.number == rider.number for other in riders):
                break
            riders.append(rider)
    return riders


def save(common, row):
    try:
        path = history(common, row["number"])
        path.parent.mkdir(exist_ok=True)
        write_json(path, row)
    except OSError as error:
        print(f"Could not record ship times ({error})", flush=True)


def finish(common, rows, tip):
    # Record the mapping before waiting. A second ship of an intermediate
    # commit must follow the one push that actually started Release.
    merged = time.time()
    records = []
    for rider, sha in rows:
        row = dict(number=rider.number, head=rider.head, commit=sha, tip=tip, merged=merged,
                   queued=round(rider.queued), ci=round(rider.ci))
        save(common, row)
        records.append(row)
        print(f"On main #{rider.number} {sha} in {tip}", flush=True)
    release = rollout(tip)
    verified = time.time()
    for row in records:
        row.update(verified=verified, rollout=round(verified - merged))
        save(common, row)
    return release


def resume(common, number, expected, data):
    path = history(common, number)
    row = json.loads(path.read_text()) if path.exists() else None
    sha = data["mergeCommit"]["oid"]
    if row and sha in (row["commit"], row["tip"]) and expected in (row["head"], row["commit"]):
        rollout(row["tip"])
        if "verified" not in row:
            now = time.time()
            row.update(verified=now, rollout=round(now - row["merged"]))
            save(common, row)
        return
    validate(data, expected)
    rollout(sha)


def has_findings(data):
    threads = data["reviewThreads"]
    return threads["pageInfo"]["hasNextPage"] or any(
        not t["isResolved"] and not t["isOutdated"] for t in threads["nodes"]
    )


def parallel(fn, items):
    # Wait for every in-flight call, including on failure, before cleanup.
    with ThreadPoolExecutor(max_workers=4) as pool:
        return list(pool.map(fn, items))


def ready(riders):
    keep = []
    snapshots = parallel(read, (r.number for r in riders))
    for rider, (data, checks) in zip(riders, snapshots):
        if not rider.live():
            rider.reject("The caller left or ran out of time.")
            continue
        try:
            validate(data, rider.head)
        except SystemExit as error:
            rider.reject(error)
            continue
        if data["state"] != "OPEN" or checks != "SUCCESS":
            rider.reject(f'{data["state"]}, checks={checks}.')
        elif rider.branch and rider.branch != data["headRefName"]:
            rider.reject("The PR changed branches.")
        elif has_findings(data):
            rider.reject(f"Read the findings before ./leaf ship {rider.number} {rider.head}.")
        elif data["isCrossRepository"] or data["headRefName"] in ("main", "leaf-release-hold"):
            raise RuntimeError("Cannot group a fork or release branch")
        else:
            rider.branch = data["headRefName"]
            rider.title = data["title"]
            rider.author = data["first"]["nodes"][0]["commit"]["author"]
            keep.append(rider)
    return keep


@dataclass
class Candidate:
    rows: list[tuple[Rider, str]]
    tree: str

    @property
    def tip(self):
        return self.rows[-1][1]


def compose(main, riders, *, retry=False):
    """Make one linear squash per PR. No checkout, index or remote writes."""
    parent = main
    rows = []
    for rider in riders:
        try:
            tree = run("git", "merge-tree", "--write-tree", parent, rider.head)
        except subprocess.CalledProcessError as error:
            if error.returncode != 1:
                raise
            if retry:
                return None
            earlier = "".join(f" #{r.number}" for r, _ in rows)
            rider.reject(f"Conflict applying this head after main {main[:9]}{earlier}. Resolve it first.")
            continue
        author = rider.author or {}
        identity = {}
        if author.get("name") and author.get("email"):
            identity = dict(GIT_AUTHOR_NAME=author["name"], GIT_AUTHOR_EMAIL=author["email"])
        title = " ".join(rider.title.split())
        parent = run("git", "commit-tree", tree, "-p", parent, "-m", f"{title} (#{rider.number})",
                     env={**os.environ, **identity})
        rows.append((rider, parent))
    return Candidate(rows, tree) if rows else None


def push_refs(changes):
    leases = [f"--force-with-lease=refs/heads/{branch}:{old}" for branch, old, _ in changes]
    refs = [f"{new}:refs/heads/{branch}" for branch, _, new in changes]
    run("git", "push", "--quiet", "--atomic", *leases, "origin", *refs)


def set_base(rider, branch):
    pr = api(f"pulls/{rider.number}", "--method", "PATCH", "-f", "base=" + branch)
    if pr["base"]["ref"] != branch or pr["head"]["ref"] != rider.branch or pr["state"] != "open":
        raise RuntimeError(f"#{rider.number} changed while preparing the group")


def synchronized(stage, rows):
    # GitHub can deliver synchronize several seconds after accepting the
    # push. Restoring main too soon starts another CI run for each squash.
    # Patch note skips both jobs on the temporary base and names that base
    # only for this event. Check every head in one request, without a runner.
    missing = {sha for _, sha in rows}
    for delay in (0, 2, 3, 5, 10, 20):
        if delay:
            time.sleep(delay)
        runs = api("actions/workflows/note.yml/runs?event=pull_request&status=skipped"
                   "&exclude_pull_requests=true&per_page=100")["workflow_runs"]
        missing.difference_update(run["head_sha"] for run in runs if run["display_title"] == stage)
        if not missing:
            return
    numbers = ", ".join(f"#{r.number}" for r, sha in rows if sha in missing)
    raise RuntimeError(f"GitHub did not acknowledge the prepared heads for {numbers}")


def prepared(pair):
    rider, sha = pair
    for delay in (0, 1, 2, 4, 8):
        if delay:
            time.sleep(delay)
        data, _ = read(rider.number)
        commits = data["commits"]["nodes"]
        if (data["baseRefName"] == "main" and data["headRefOid"] == sha
                and commits and commits[0]["commit"]["oid"] == sha):
            try:
                validate(data, sha)
            except SystemExit as error:
                raise RuntimeError(f"#{rider.number} {error}") from error
            if data["state"] == "OPEN" and data["headRefName"] == rider.branch and not has_findings(data):
                return
            break
    raise RuntimeError(f"#{rider.number} did not confirm the prepared head on main")


def publish(main, candidate):
    # A simultaneous push to main and the PR heads closes the PRs with empty
    # diffs. GitHub must see the squash heads *before* they reach main.
    rows = candidate.rows
    if (run("git", "rev-parse", candidate.tip + "^{tree}") != candidate.tree
            or run("git", "rev-parse", f"{candidate.tip}~{len(rows)}") != main):
        raise RuntimeError("The proposed push differs from the checked tree or base")
    changes = []
    for rider, sha in rows:
        run("git", "update-ref", f"refs/leaf-ship/original/{rider.number}/{rider.head}", rider.head)
        changes.append((rider.branch, rider.head, sha))

    # Use a copy of the exact base during the one synchronize event. CI
    # already checked the combined diff and the original PRs have their notes.
    stage = "leaf-ship/prepare-" + uuid4().hex
    push_refs([(stage, "", main)])
    try:
        try:
            parallel(lambda pair: set_base(pair[0], stage), rows)
            push_refs(changes)
            synchronized(stage, rows)
        finally:
            # Even a partial retarget must be undone. Never delete a base
            # while there might still be a PR pointing at it.
            parallel(lambda pair: set_base(pair[0], "main"), rows)
            push_refs([(stage, main, "")])
        parallel(prepared, rows)
        if not all(r.live() for r, _ in rows):
            raise RuntimeError("A caller left during publication")
        # No PR ref should change here. Include their exact leases to reject
        # a concurrent push when Git negotiates the update to main.
        push_refs([("main", main, candidate.tip)] + [(b, sha, sha) for b, _, sha in changes])
    except BaseException:
        # A lost response is not a failed push. Otherwise put back only our
        # own writes, without overwriting a builder who pushed in the meantime.
        if live_main() == candidate.tip:
            return
        remote = run("git", "ls-remote", "--refs", "origin", *("refs/heads/" + b for b, _, _ in changes))
        heads = {ref: sha for sha, ref in (line.split() for line in remote.splitlines())}
        for branch, original, squash in changes:
            if heads.get("refs/heads/" + branch) == squash:
                try:
                    push_refs([(branch, squash, original)])
                except subprocess.SubprocessError:
                    print(f"Could not restore {branch}. Original head {original}.", flush=True)
        raise


def confirmed(pair):
    rider, sha = pair
    try:
        data, _ = read(rider.number, reviews=False)
        if data["state"] == "MERGED" and data["headRefOid"] == sha:
            return True
    except (OSError, KeyError, ValueError, TypeError, subprocess.SubprocessError):
        pass
    return False


@contextmanager
def unlocked(lock):
    fcntl.flock(lock, fcntl.LOCK_UN)
    try:
        yield
    finally:
        fcntl.flock(lock, fcntl.LOCK_EX)


def checked_trees(run_id, head, expected, deadline):
    while True:
        job = api(f"actions/runs/{run_id}")
        if (job["head_sha"] != head or job["event"] != "workflow_dispatch"
                or job["path"] != ".github/workflows/ship.yml"):
            raise RuntimeError("Unexpected shared CI run")
        if job["status"] == "completed":
            break
        left = deadline - time.monotonic()
        if left <= 0:
            raise TimeoutError("Shared CI timed out")
        time.sleep(min(left, 10))
    if job["conclusion"] not in ("success", "failure"):
        raise RuntimeError("Shared CI " + str(job["conclusion"]))
    # Actions can finish a workflow before its attempt's job list includes
    # the last steps. Read that same attempt again, never rerun the tests.
    for delay in (0, 2, 4, 8, 16):
        if delay:
            if time.monotonic() + delay >= deadline:
                break
            print(f"Waiting for the CI tree stamps on run {run_id}", flush=True)
            time.sleep(delay)
        results = {}
        for check in jobs_for(run_id, job["run_attempt"]):
            if check["head_sha"] != head or not check["name"].endswith(" / ci"):
                continue
            for step in check.get("steps", []):
                if step["name"].startswith(STAMP) and step["conclusion"] == check["conclusion"] in ("success", "failure"):
                    results[step["name"][len(STAMP):]] = step["conclusion"]
        if results.keys() == expected:
            if job["conclusion"] == "failure" and "failure" not in results.values():
                raise RuntimeError("Shared run failed outside the candidates' CI jobs")
            return results
        if results.keys() - expected:
            break
    raise RuntimeError(f"No complete CI proof at https://github.com/{REPO}/actions/runs/{run_id}")


def shared_ci(main, candidates, riders, lock):
    # Project each candidate onto a single parent. CI compares HEAD^1 to
    # HEAD, so passing the last squash would only check the last PR's diff.
    commits = [run("git", "commit-tree", c.tree, "-p", main, "-m", "Check " + c.tip) for c in candidates]
    head = commits[0]
    if len(commits) > 1:
        parents = [arg for sha in commits for arg in ("-p", sha)]
        head = run("git", "commit-tree", main + "^{tree}", *parents, "-m", "Check independent omissions")
    branch = "leaf-ship/" + uuid4().hex
    ref = "refs/heads/" + branch
    run("git", "push", "--quiet", "--force-with-lease=" + ref + ":", "origin", head + ":" + ref)
    try:
        with unlocked(lock):
            start = time.monotonic()
            try:
                result = api("actions/workflows/ship.yml/dispatches", "-H", "X-GitHub-Api-Version: 2026-03-10",
                             "-f", "ref=" + branch, "-f", "inputs[base]=" + main,
                             "-f", "inputs[candidates]=" + json.dumps(commits))
                run_id = result["workflow_run_id"]
                url = f"https://github.com/{REPO}/actions/runs/{run_id}"
                print("Shared CI", url, "for", *(f"#{r.number}" for r in riders), flush=True)
                deadline = min(start + 900, riders[0].until or start + 900)
                results = checked_trees(run_id, head, {c.tree for c in candidates}, deadline)
            finally:
                elapsed = time.monotonic() - start
                for rider in riders:
                    rider.ci += elapsed
        return next((c for c in candidates if results[c.tree] == "success"), None), url
    finally:
        try:
            run("git", "push", "--quiet", f"--force-with-lease={ref}:{head}", "origin", ":" + ref)
        except (OSError, subprocess.SubprocessError):
            print(f"Could not remove temporary branch {branch}", flush=True)


def busy_release():
    runs = api("actions/workflows/release.yml/runs?branch=main&per_page=10")["workflow_runs"]
    return next((f"release {r['id']}" for r in runs if r["status"] != "completed"), None)


def before_merge():
    reason = notice()
    if reason:
        print(reason, flush=True)
    subprocess.run([ROOT / "leaf", "status"], cwd=ROOT, check=True, stdout=subprocess.DEVNULL)


def combine(riders, lock):
    while riders:
        main = live_main()
        riders = ready(riders)
        if not riders:
            return
        run("git", "fetch", "--quiet", "--no-tags", "--no-write-fetch-head", "origin",
            main, *(r.head for r in riders))
        full = compose(main, riders)
        if not full:
            return
        riders = [r for r, _ in full.rows]
        winner, first = shared_ci(main, [full], riders, lock)
        if not winner:
            # No search through a series of red builds. Try all single
            # omissions at once. On an interaction prefer the older PRs.
            current = ready(riders)
            if current != riders or live_main() != main:
                riders = current
                continue
            if len(riders) == 1:
                riders[0].reject(f"CI failed on main {main[:9]} at {first}.")
                return
            alternatives = [c for omit in reversed(riders)
                            if (c := compose(main, [r for r in riders if r != omit], retry=True))]
            if not alternatives:
                raise RuntimeError(f"No clean subset after {first}")
            winner, second = shared_ci(main, alternatives, riders, lock)
            if not winner:
                raise RuntimeError(f"No green subset after {first} and {second}")

        before_merge()
        current = ready(riders)
        if current != riders or live_main() != main:
            print("Queue or main moved. Rechecking the remaining group.", flush=True)
            riders = current
            continue
        if busy_release():
            raise RuntimeError("Another release started during shared CI")
        if not all(r.live() for r in riders):
            continue
        publish(main, winner)
        return winner, riders, first


def batch(common, mine, lock):
    riders = []
    try:
        riders = waiting(mine)
        if len(riders) < 2:
            return False
        result = combine(riders, lock)
    except Exception as error:
        # Everything before the atomic push is disposable. Opt this entire
        # group out so the next ticket won't retry the same broken batch.
        reason = f"Shared ship failed ({error}). Falling back to one PR at a time."
        if not riders:
            print(reason, flush=True)
        for rider in riders:
            if not reply(rider.path).exists():
                rider.tell(fallback=reason, ci=rider.ci)
        return bool(riders)

    if result:
        winner, checked, first = result
        for rider in checked:
            if all(other != rider for other, _ in winner.rows):
                rider.reject(f"Shared CI failed at {first} and passed without #{rider.number}.")
        # Never try another merge on a rollout error.
        try:
            release = finish(common, winner.rows, winner.tip)
        except (Exception, SystemExit) as error:
            for rider, sha in winner.rows:
                rider.tell(error=f"#{rider.number} on main {sha} in {winner.tip}. Rollout unverified. {error}")
        else:
            for (rider, sha), merged in zip(winner.rows, parallel(confirmed, winner.rows)):
                if merged:
                    rider.tell(done=f"#{rider.number} merged {sha} in {winner.tip}. {release}")
                else:
                    rider.tell(error=f"#{rider.number} on main {sha} in {winner.tip}. {release}. "
                                     f"GitHub did not confirm the PR merge. Check ./leaf read {rider.number}.")
    return True


def attempt(common, rider, base, waited, requested, deadline, group_lock):
    """Under the release lock, ship now or return what to wait for and the head to follow."""
    number, expected = rider.number, rider.head
    data, checks = read(number)
    if data["state"] == "MERGED":
        resume(common, number, expected, data)
        return None, expected
    validate(data, expected)
    if checks != "SUCCESS":
        return pending(number, data, checks), expected
    if (waited or base) and has_findings(data):
        sys.exit(f"Read the findings above before ./leaf ship {number} {expected}.")

    main = live_main()
    if base and (main != base or data["baseRefOid"] != base):
        sys.exit(f"Main moved since the rollback gate. Review ./leaf read {number} before shipping.")
    merge = proposed(data, main)
    proof = tested(data, merge) if merge else False
    if proof is None:
        return "the dispatched ci job to finish", expected
    if proof:
        before_merge()
        if live_main() != main:
            return "the new main after the final check", expected
    # Another caller can turn green while we check GitHub and thasus. Take
    # one last snapshot before updating a lone branch or publishing a squash.
    if group_lock is not None and batch(common, rider.path, group_lock):
        return None, expected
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

    result = api(f"pulls/{number}/merge", "--method", "PUT", "-f", "merge_method=squash", "-f", "sha=" + expected)
    if not result.get("merged"):
        sys.exit("The merge did not complete.")
    finish(common, [(rider, result["sha"])], result["sha"])
    return None, expected


def pending(number, data, checks):
    if checks not in ("PENDING", "EXPECTED", "MISSING", "AWAITING_CI"):
        sys.exit(f"#{number} checks={checks}. Check ./leaf read {number}.")
    return f"checks ({remaining(data, checks)})"


def ship(number, expected, *, base=None, wait=None):
    common = common_dir()
    started = time.monotonic()
    deadline = started + (900 if wait is None else wait)
    previous = mine = old = None
    requested = set()
    solo = bool(base) or wait == 0
    ci = 0
    checking_since = None

    def pause(reason, *, checking=False):
        nonlocal previous, checking_since
        if reason != previous:
            print(f"#{number} waiting for {reason}", flush=True)
            previous = reason
        now = time.monotonic()
        left = deadline - now
        if left <= 0:
            sys.exit(f"Still waiting for {reason}. No merge requested.")
        if checking and checking_since is None:
            checking_since = started if mine is None else now
        time.sleep(min(left, 10))

    with ExitStack() as turn, (common / "leaf-ship.lock").open("a") as lock:
        while True:
            if mine:
                first = ahead(mine)
                if reply(mine).exists():
                    message = json.loads(reply(mine).read_text())
                    if "done" in message:
                        print(message["done"], flush=True)
                        return
                    if "error" in message:
                        sys.exit(message["error"])
                    print(message["fallback"], flush=True)
                    solo, ci = True, message["ci"]
                    reply(mine).unlink()
                    if wait is None:
                        deadline = time.monotonic() + 900
                if first:
                    if wait is None or history(common, number).exists():
                        deadline = time.monotonic() + 900
                    pause(f"ship #{first} ahead in the queue")
                    continue
                if wait is not None and time.monotonic() >= deadline:
                    sys.exit(f"#{number} ran out of time before merging. Check ./leaf read {number}.")

            data, checks = read(number, reviews=False)
            # Ignore a cached read of our previous head until the push is visible.
            if old and data["state"] == "OPEN" and (
                data["headRefOid"] == old or (
                    data["headRefOid"] == expected and data["commits"]["nodes"][0]["commit"]["oid"] == old
                )
            ):
                pause("GitHub to show " + expected[:9], checking=True)
                continue
            old = None
            if data["state"] != "MERGED":
                validate(data, expected)
                if checks != "SUCCESS":
                    pause(pending(number, data, checks), checking=True)
                    continue

            if checking_since is not None:
                ci += time.monotonic() - checking_since
                checking_since = None
            if mine is None:
                if not ci:
                    started = time.monotonic()
                solo = solo or data["state"] == "MERGED" or data["isCrossRepository"]
                entry = dict(number=number, head=expected, started=started, ci=ci,
                             until=deadline if wait is not None else None)
                mine = turn.enter_context(ticket(common, number, None if solo else entry))
                if ahead(mine):
                    continue
            if not acquire(lock):
                pause("another local ship")
                continue
            try:
                if data["state"] == "MERGED":
                    return resume(common, number, expected, data)
                reason = busy_release()
                updated = expected
                if not reason:
                    if not solo and batch(common, mine, lock):
                        continue
                    rider = Rider(mine, number, expected, started, ci, None)
                    reason, updated = attempt(common, rider, base, previous, requested, deadline,
                                              None if solo else lock)
                    if reply(mine).exists():
                        continue
                    solo = True
            finally:
                fcntl.flock(lock, fcntl.LOCK_UN)
            if not reason:
                return
            if updated != expected:
                old, expected = expected, updated
                if wait is None:
                    deadline = time.monotonic() + 900
            pause(reason, checking=not reason.startswith("release "))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("number", nargs="?", type=int)
    parser.add_argument("sha", nargs="?")
    parser.add_argument("--read", action="store_true")
    parser.add_argument("--stats", action="store_true", help="show the last 24 hours of verified ships in this clone")
    parser.add_argument("--wait", type=int, help="total seconds to wait (default 900 per check run, plus queue time)")
    args = parser.parse_args()
    try:
        if args.stats:
            stats()
        elif not args.number:
            parser.error("pass the PR number")
        elif args.read:
            read(args.number)
        elif args.sha and re.fullmatch("[a-f0-9]{40}", args.sha):
            ship(args.number, args.sha, wait=args.wait)
        else:
            parser.error("pass the full head from ./leaf read NUMBER")
    except (OSError, subprocess.SubprocessError, KeyError, ValueError, TypeError) as error:
        sys.exit(f"Could not complete the request ({type(error).__name__}). Check ./leaf read {args.number}.")
