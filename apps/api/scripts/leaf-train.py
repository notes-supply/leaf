"""Pause writer restarts, publish once, or return to automatic promotion."""
import argparse
from datetime import datetime, timedelta, timezone
import json
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
REPO = "notes-supply/leaf"
HOLD = "refs/heads/leaf-release-hold"
MARKER = "chore(release): hold Leaf"
UTC = timezone.utc


def run(*cmd):
    return subprocess.check_output(cmd, cwd=ROOT, timeout=30, text=True).strip()


def marker():
    # The original marker pointed directly to main. Such a hold still blocks everything.
    ref = run("gh", "api", f"repos/{REPO}/git/matching-refs/{HOLD.removeprefix('refs/')}",
              "--jq", f'.[] | select(.ref == "{HOLD}") | .object.sha')
    if not ref:
        return "", None
    message = run("gh", "api", f"repos/{REPO}/git/commits/{ref}", "--jq", ".message")
    title, _, body = message.partition("\n\n")
    if title != MARKER:
        return ref, {"mode": "all", "until": None}
    return ref, json.loads(body)


def active(hold):
    return hold is not None and (hold["until"] is None or hold["until"] > time.time())


def describe(hold):
    if hold["until"] is None:
        return "All releases held until ./leaf resume (legacy hold)"
    until = datetime.fromtimestamp(hold["until"], UTC).strftime("%Y-%m-%d %H:%M:%S UTC")
    scope = "Writer" if hold["mode"] == "writer" else "All releases"
    return f'{scope} held by {hold["by"]} until {until} — {hold["why"]}'


def notice():
    try:
        _, hold = marker()
        return describe(hold) if active(hold) else ""
    except (OSError, KeyError, ValueError, TypeError, subprocess.SubprocessError):
        return "Could not read the release hold."


def deadline(value, now):
    if value is None:
        return int(now.timestamp()) + 1800
    parts = value.split(":")
    if len(parts) not in (2, 3) or not all(p.isdigit() for p in parts):
        sys.exit("Use a UTC time like 11:43 or 11:43:44.")
    end = now.replace(hour=int(parts[0]), minute=int(parts[1]),
                      second=int(parts[2]) if len(parts) == 3 else 0, microsecond=0)
    if end <= now:
        end += timedelta(days=1)
    return int(end.timestamp())


def dispatch(branch="main", rush=False):
    run("gh", "workflow", "run", "release.yml", "-R", REPO, "--ref", branch,
        "-f", "rush=" + ("true" if rush else "false"))


def wake(sha):
    # A separate Actions job, outside the publishing queue. An old timer cannot
    # resume a newer hold. For long holds hand off before the job time limit.
    ref, hold = marker()
    if ref != sha or not hold or hold["until"] is None:
        return
    time.sleep(min(4 * 3600, max(0, hold["until"] - time.time())))
    ref, hold = marker()
    if ref == sha:
        dispatch(HOLD.removeprefix("refs/heads/") if active(hold) else "main")


def control(args):
    if args.action == "rush":
        dispatch(rush=True)
        print("Release requested for main. Hold unchanged.")
        return
    ref, hold = marker()
    if args.action == "resume":
        if ref:
            run("git", "push", "--quiet", "--force-with-lease=" + HOLD + ":" + ref, "origin", ":" + HOLD)
        dispatch()
        print("Automatic promotion on. Release requested for main.")
        return
    if active(hold):
        print(describe(hold))
        return
    hold = {"by": args.by or run("git", "config", "user.name"), "why": args.why,
            "until": deadline(args.until, datetime.now(UTC)), "mode": "all" if args.all else "writer"}
    run("git", "fetch", "--quiet", "origin", "main")
    main = run("git", "rev-parse", "origin/main")
    sha = run("git", "commit-tree", main + "^{tree}", "-p", main, "-m", MARKER, "-m", json.dumps(hold))
    run("git", "push", "--quiet", "--force-with-lease=" + HOLD + ":" + ref, "origin", sha + ":" + HOLD)
    print(describe(hold))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="action", required=True)
    pause = commands.add_parser("hold", description="The name and reason go in a public Git commit.")
    pause.add_argument("--by", help="builder or role, defaults to Git name")
    pause.add_argument("--why", default="batching releases")
    pause.add_argument("--until", help="next HH:MM[:SS] UTC, defaults to 30 minutes from now")
    pause.add_argument("--all", action="store_true", help="hold pages too")
    commands.add_parser("resume")
    commands.add_parser("rush")
    commands.add_parser("policy")
    commands.add_parser("wake").add_argument("sha")
    args = parser.parse_args()
    try:
        if args.action == "policy":
            _, hold = marker()
            print(hold["mode"] if active(hold) else "off")
        elif args.action == "wake":
            wake(args.sha)
        else:
            control(args)
    except (OSError, ValueError, IndexError, KeyError, TypeError, subprocess.SubprocessError):
        sys.exit("Could not finish. Check the UTC time, leaf-release-hold branch and latest Release run.")
