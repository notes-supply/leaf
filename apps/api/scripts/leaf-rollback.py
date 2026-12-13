"""Revert one main commit without changing the working tree or restoring SQLite."""
import argparse
import re
import runpy
import subprocess
import sys
from pathlib import Path

ops = runpy.run_path(str(Path(__file__).with_name("leaf-ship.py")))
run, root = ops["run"], ops["ROOT"]


def git(*args):
    return run("git", *args)


def reverse_tree(sha, main):
    if sha not in git("rev-list", "--first-parent", main).splitlines():
        sys.exit("Choose a commit on main's first-parent history.")
    parent = git("rev-parse", sha + "^1")
    files = git("diff", "--name-only", "--no-renames", parent, sha).splitlines()
    if any(f.startswith("apps/api/migrations/") for f in files):
        sys.exit("This release has a migration. Fix forward without reverting the schema.")
    # Apply the inverse of sha on top of current main, retaining subsequent changes.
    tree = git("merge-tree", "--write-tree", "--merge-base=" + sha, main, parent)
    if tree == git("rev-parse", main + "^{tree}"):
        sys.exit("Already reverted.")
    return tree


def rollback(ref, dark, rehearse):
    git("fetch", "--quiet", "origin", "main")
    main = git("rev-parse", "origin/main")
    sha = git("rev-parse", "--verify", ref + "^{commit}")
    tree = reverse_tree(sha, main)
    title = "revert: " + git("show", "-s", "--format=%s", sha)[:110]
    branch = f"rollback/{sha[:12]}-on-{main[:12]}"
    head = git("commit-tree", tree, "-p", main, "-m", title, "-m", "This reverts commit " + sha + ".")
    # Comparing both rule trees also catches a rollback to a reader older than live yards.
    subprocess.run([root / "leaf", "gate", head, "--base", main], cwd=root, check=True)
    if git("ls-remote", "--refs", "origin", "refs/heads/main").split()[0] != main:
        sys.exit("Main moved during the gate. Run the rollback again.")
    if rehearse:
        print(f"Rehearsed {sha} on {main}. Gate passed. No branch or PR published.")
        return
    git("push", "origin", head + ":refs/heads/" + branch)
    url = run("gh", "pr", "create", "-R", ops["REPO"], "--base", "main", "--head", branch,
              *(["--label", "no-note"] if dark else []), "--title", title, "--body", "Revert " + sha + " on " + main + ". The private yard comparison passed.")
    print(url, flush=True)
    number = int(url.split("/")[-1])
    return ops["ship"](number, head, base=main)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("sha")
    parser.add_argument("--no-note", action="store_true", help="label a dark rollback")
    parser.add_argument("--rehearse", action="store_true", help="run the real gate without pushing or opening a PR")
    args = parser.parse_args()
    if not re.fullmatch("[a-f0-9]{8,40}", args.sha):
        parser.error("pass at least 8 hexadecimal digits of the main commit to undo")
    try:
        rollback(args.sha, args.no_note, args.rehearse)
    except (OSError, ValueError, subprocess.SubprocessError):
        sys.exit("Could not complete the rollback. Check the gate, conflicts and any open rollback PR.")
