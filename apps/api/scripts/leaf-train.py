"""Pause releases, publish once, or return to automatic promotion."""
import argparse
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
HOLD = "refs/heads/leaf-release-hold"


def run(*cmd):
    return subprocess.check_output(cmd, cwd=ROOT, timeout=30, text=True).strip()


def control(action):
    if action != "rush":
        held = run("git", "ls-remote", "--refs", "origin", HOLD).split()
        if action == "hold":
            if not held:
                main = run("git", "ls-remote", "--refs", "origin", "refs/heads/main").split()[0]
                run("git", "fetch", "--quiet", "origin", main)
                run("git", "push", "--quiet", "--force-with-lease=" + HOLD + ":", "origin", main + ":" + HOLD)
            print("Automatic promotion on hold. Already published releases still roll out.")
            return
        if held:
            run("git", "push", "--quiet", "--force-with-lease=" + HOLD + ":" + held[0], "origin", ":" + HOLD)
    run("gh", "workflow", "run", "release.yml", "-R", "notes-supply/leaf", "--ref", "main",
        "-f", "rush=" + ("true" if action == "rush" else "false"))
    print("Release requested for main." + (" Hold unchanged." if action == "rush" else " Automatic promotion on."))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=["hold", "rush", "resume"])
    try:
        control(parser.parse_args().action)
    except (OSError, IndexError, subprocess.SubprocessError):
        sys.exit("Could not finish. Check the leaf-release-hold branch and the latest Release run.")
